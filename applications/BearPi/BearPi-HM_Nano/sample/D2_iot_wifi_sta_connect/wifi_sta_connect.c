/*
 * Copyright (c) 2020 Nanjing Xiaoxiongpai Intelligent Technology Co., Ltd.
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *    http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

/*
 * ============================================================
 * D2：Wi-Fi STA 连接热点
 * ------------------------------------------------------------
 * 开发板工作在 STA（Station，客户端）模式：
 *   1. 打开 Wi-Fi；
 *   2. 扫描周围 2.4G 热点；
 *   3. 在扫描结果里找 SELECT_WIFI_SSID；
 *   4. 调用 ConnectTo 连接；
 *   5. 等待连接成功；
 *   6. 启动 DHCP，向路由器申请 IP；
 *   7. 拿到 IP 后，这个线程进入最后的常驻循环。
 *
 * 注意：
 *   - Hi3861 只支持 2.4G，不支持 5G；
 *   - 校园网 Portal 认证、企业级认证通常连不上；
 *   - 连接成功后，D3/D4/D5 才能做 Socket/MQTT；
 *   - 最后那个 for(;;) 不是“死机”，而是让任务常驻，
 *     真正要写的业务代码应该放在那个循环里。
 * ============================================================
 */

#include <stdio.h>
#include <string.h>
#include <unistd.h>

#include "lwip/netif.h"
#include "lwip/netifapi.h"
#include "lwip/ip4_addr.h"
#include "lwip/api_shell.h"

#include "cmsis_os2.h"
#include "hos_types.h"
#include "wifi_device.h"
#include "wifiiot_errno.h"
#include "ohos_init.h"

/* 扫描/连接最多等待 15 秒，避免一直卡在等待循环里。 */
#define DEF_TIMEOUT 15
/* sleep() 的时间单位是秒，这里抽成宏，便于阅读。 */
#define ONE_SECOND 1

static void WiFiInit(void);
static void WaitSacnResult(void);
static int WaitConnectResult(void);
static void OnWifiScanStateChangedHandler(int state, int size);
static void OnWifiConnectionChangedHandler(int state, WifiLinkedInfo *info);
static void OnHotspotStaJoinHandler(StationInfo *info);
static void OnHotspotStateChangedHandler(int state);
static void OnHotspotStaLeaveHandler(StationInfo *info);

/*
 * 下面三个变量会被 Wi-Fi 回调函数修改，所以定义成文件级全局变量：
 *   g_staScanSuccess：扫描完成标志，1=扫描结果已就绪；
 *   g_ConnectSuccess：连接成功标志，1=已经连上目标热点；
 *   ssid_count       ：本次扫描到的热点数量。
 *
 * 主任务和回调运行在不同上下文，简单 int 标志在这里足够用；
 * 如果改成复杂共享数据，应该加互斥锁或消息队列。
 */
static int g_staScanSuccess = 0;
static int g_ConnectSuccess = 0;
static int ssid_count = 0;

/* Wi-Fi 事件表：把回调函数登记进去，再交给 RegisterWifiEvent 注册。 */
WifiEvent g_wifiEventHandler = {0};

/* 保存最近一次 Wi-Fi API 的返回码，便于打印错误原因。 */
WifiErrorCode error;

/* STA 网卡名。Hi3861 的 STA 网卡在 lwIP 里叫 wlan0。 */
#define SELECT_WLAN_PORT "wlan0"

/*
 * 要连接的 2.4G 热点信息：
 *   SELECT_WIFI_SSID        ：热点名，必须和扫描结果完全一致；
 *   SELECT_WIFI_PASSWORD    ：热点密码；
 *   SELECT_WIFI_SECURITYTYPE：加密方式，普通 WPA2 用 WIFI_SEC_TYPE_PSK。
 *
 * 这三个宏是 D2 唯一必须按实际网络修改的地方。
 */
#define SELECT_WIFI_SSID "QiMeng"
#define SELECT_WIFI_PASSWORD "12348765"
#define SELECT_WIFI_SECURITYTYPE WIFI_SEC_TYPE_PSK

/*
 * Wi-Fi STA 主任务。
 *
 * 这个函数只负责“把板子连上网”，不负责业务。
 * 最后拿到 IP 后不会退出，而是进入文件末尾的 for(;;) 常驻循环，
 * 后续 MQTT/Socket 业务应放在那里。
 */
static BOOL WifiSTATask(void)
{
    /* 保存扫描结果，最多 WIFI_SCAN_HOTSPOT_LIMIT 个热点。 */
    WifiScanInfo *info = NULL;
    unsigned int size = WIFI_SCAN_HOTSPOT_LIMIT;

    /* lwIP 的 STA 网卡对象，DHCP 和 IP 查询都要用它。 */
    static struct netif *g_lwip_netif = NULL;

    /* 添加热点时填写的配置：SSID、密码、加密方式。 */
    WifiDeviceConfig select_ap_config = {0};

    /* 上电后等 2 秒，等 Wi-Fi 驱动和系统服务稳定，避免第一次扫描失败。 */
    osDelay(200);
    printf("<--System Init-->\r\n");

    //初始化WIFI
    WiFiInit();

    /*
     * 打开 STA 模式。
     * 注意：EnableWifi 只是打开 Wi-Fi 模块，还没有连接任何热点；
     * 连接要等后面的 Scan/AddDeviceConfig/ConnectTo。
     */
    if (EnableWifi() != WIFI_SUCCESS)
    {
        printf("EnableWifi failed, error = %d\n", error);
        return -1;
    }

    /* 确认 STA 已经处于激活状态，否则后面的扫描没有意义。 */
    if (IsWifiActive() == 0)
    {
        printf("Wifi station is not actived.\n");
        return -1;
    }

    //分配空间，保存WiFi信息
    info = malloc(sizeof(WifiScanInfo) * WIFI_SCAN_HOTSPOT_LIMIT);
    if (info == NULL)
    {
        return -1;
    }

    /*
     * 扫描周围热点。
     *
     * Scan() 是异步的：调用后立刻返回，真正结果由
     * OnWifiScanStateChangedHandler 回调通知。
     * 所以这里用 do-while：
     *   先发起扫描 → 等待回调把 g_staScanSuccess 置 1；
     *   如果 15 秒内没扫到，再重来一次。
     */
    do{
        // 重置标志，避免上一轮的结果影响这一轮判断。
        ssid_count = 0;
        g_staScanSuccess = 0;

        // 发起扫描（异步）。
        Scan();

        // 最多等 15 秒，期间每秒检查一次 g_staScanSuccess。
        WaitSacnResult();

        // 扫描完成后，把结果拷贝到 info 数组。
        error = GetScanInfoList(info, &size);

    }while(g_staScanSuccess != 1);

    //打印WiFi列表
    printf("********************\r\n");
    for(uint8_t i = 0; i < ssid_count; i++)
    {
        printf("no:%03d, ssid:%-30s, rssi:%5d\r\n", i+1, info[i].ssid, info[i].rssi/100);
    }
    printf("********************\r\n");

    
    /*
     * 在扫描结果里找目标 SSID。
     *
     * 注意：不能直接拿 SELECT_WIFI_SSID 去 ConnectTo，
     * 必须先把扫描到的热点信息 AddDeviceConfig，
     * 拿到 networkId（result），再用 ConnectTo(networkId) 连接。
     */
    for(uint8_t i = 0; i < ssid_count; i++)
    {
        if (strcmp(SELECT_WIFI_SSID, info[i].ssid) == 0)
        {
            int result;   /* AddDeviceConfig 返回的 networkId */

            printf("Select:%3d wireless, Waiting...\r\n", i+1);

            /*
             * 把扫描到的 SSID 和代码里配置的密码、加密方式组合成
             * WifiDeviceConfig。密码不要从扫描结果里取，扫描结果不提供密码。
             */
            strcpy(select_ap_config.ssid, info[i].ssid);
            strcpy(select_ap_config.preSharedKey, SELECT_WIFI_PASSWORD);
            select_ap_config.securityType = SELECT_WIFI_SECURITYTYPE;

            /* 先登记热点配置，成功后才拿到 networkId。 */
            if (AddDeviceConfig(&select_ap_config, &result) == WIFI_SUCCESS)
            {
                /* ConnectTo 只是发起连接，WaitConnectResult 才负责等结果。 */
                if (ConnectTo(result) == WIFI_SUCCESS && WaitConnectResult() == 1)
                {
                    printf("WiFi connect succeed!\r\n");

                    /* 找到 STA 网卡，后面 DHCP 要用。 */
                    g_lwip_netif = netifapi_netif_find(SELECT_WLAN_PORT);
                    break;
                }
            }
        }

        /*
         * 扫描列表遍历完还没找到目标 SSID：
         * 说明热点没开、是 5G、距离太远，或者 SSID 写错。
         * 这里选择让任务停住，不继续做 DHCP。
         */
        if(i == ssid_count-1)
        {
            printf("ERROR: No wifi as expected\r\n");
            while(1) osDelay(100);
        }
    }

    /*
     * 连接上 Wi-Fi 只是“链路通了”，还没有 IP。
     * 这里启动 DHCP 客户端，由路由器分配 IP、网关、DNS。
     */
    if (g_lwip_netif)
    {
        dhcp_start(g_lwip_netif);
        printf("begain to dhcp");
    }

    /*
     * 等待 DHCP 绑定成功。
     * dhcp_is_bound 返回 ERR_OK 才说明板子真正拿到了 IP；
     * 没有 IP 时，后面的 Socket/MQTT 都做不了。
     */
    for(;;)
    {
        if(dhcp_is_bound(g_lwip_netif) == ERR_OK)
        {
            printf("<-- DHCP state:OK -->\r\n");

            /* 打印当前 IP、掩码、网关、DNS，方便局域网调试。 */
            netifapi_netif_common(g_lwip_netif, dhcp_clients_info_show, NULL);
            break;
        }

        printf("<-- DHCP state:Inprogress -->\r\n");
        osDelay(100);
    }

    /*
     * ========================================================
     * 最后的常驻循环：不是死机，也不是“必须写 empty loop”
     * --------------------------------------------------------
     * 走到这里说明已经连上 Wi-Fi 且拿到 IP。
     * 如果直接 return，任务会正常结束（不是死机），
     * 但后面就没有这个业务线程了；示例保留常驻循环，
     * 方便把 Socket/MQTT/传感器业务继续放在这里。
     *
     * 这里可以换成真正的业务，例如：
     *   - 周期读取传感器（D2 本身不读，D3~D13 才读）；
     *   - 每 1 秒发一次 UDP/TCP；
     *   - 连接 MQTT、订阅命令、发布遥测；
     *   - 检查网络断线并重连。
     *
     * 关键原则：
     *   1. 循环里必须 osDelay 或阻塞等待，不能空转占 CPU；
     *   2. 不要在这里写 while(1); 这种忙等；
     *   3. 业务耗时长时，建议再创建独立线程，而不是全塞在这里。
     * ========================================================
     */
    //执行其他操作：当前示例没有业务，只让任务每 1 秒让出 CPU 一次
    for(;;)
    {
        osDelay(100);   // 100 tick × 10ms = 1 秒
    }

}

/*
 * 注册 Wi-Fi 事件回调。
 *
 * Wi-Fi 操作大多是异步的：
 *   Scan()/ConnectTo() 只是“发起”；
 *   真正结果通过下面这些回调通知。
 *
 * STA 模式实际用到的是 Scan 和 Connection 两个回调；
 * AP 相关回调（HotspotStaJoin/Leave/StateChanged）在 D2 里不会触发，
 * 但 WifiEvent 结构体是共用的，一起注册不会影响 STA。
 */
static void WiFiInit(void)
{
    printf("<--Wifi Init-->\r\n");
    g_wifiEventHandler.OnWifiScanStateChanged = OnWifiScanStateChangedHandler;
    g_wifiEventHandler.OnWifiConnectionChanged = OnWifiConnectionChangedHandler;
    g_wifiEventHandler.OnHotspotStaJoin = OnHotspotStaJoinHandler;
    g_wifiEventHandler.OnHotspotStaLeave = OnHotspotStaLeaveHandler;
    g_wifiEventHandler.OnHotspotStateChanged = OnHotspotStateChangedHandler;

    error = RegisterWifiEvent(&g_wifiEventHandler);
    if (error != WIFI_SUCCESS)
    {
        printf("register wifi event fail!\r\n");
    }
    else
    {
        printf("register wifi event succeed!\r\n");
    }
}

/*
 * 扫描完成回调。
 * state：扫描状态（示例不关心具体值）；
 * size ：本次扫描到的热点数量。
 *
 * 只要 size > 0，就说明有结果，主任务可以继续 GetScanInfoList。
 */
static void OnWifiScanStateChangedHandler(int state, int size)
{
    (void)state;   // 显式忽略参数，避免编译器 warning

    if (size > 0)
    {
        ssid_count = size;
        g_staScanSuccess = 1;   // 通知主任务：扫描结果好了
    }
    return;
}

/*
 * 连接状态变化回调。
 * state > 0 表示连接成功；0 表示断开/失败。
 *
 * 失败最常见的原因是密码错、SSID 错、热点是 5G，
 * 或者校园网需要 Portal 认证。
 */
static void OnWifiConnectionChangedHandler(int state, WifiLinkedInfo *info)
{
    (void)info;   // 本示例只关心成功/失败，不解析 info

    if (state > 0)
    {
        g_ConnectSuccess = 1;   // 通知 WaitConnectResult：可以继续 DHCP
        printf("callback function for wifi connect\r\n");
    }
    else
    {
        printf("connect error,please check password\r\n");
    }
    return;
}

/* D2 是 STA 模式，不会自己开 AP，所以下面三个 AP 回调只做占位。 */
static void OnHotspotStaJoinHandler(StationInfo *info)
{
    (void)info;
    printf("STA join AP\n");
    return;
}

static void OnHotspotStaLeaveHandler(StationInfo *info)
{
    (void)info;
    printf("HotspotStaLeave:info is null.\n");
    return;
}

static void OnHotspotStateChangedHandler(int state)
{
    printf("HotspotStateChanged:state is %d.\n", state);
    return;
}

/*
 * 等待扫描完成。
 *
 * Scan() 不会阻塞，所以这里每秒检查一次 g_staScanSuccess：
 *   - 回调把它置 1：立刻返回；
 *   - 15 秒都没置 1：打印 timeout 后返回，主任务会重新扫描。
 *
 * 注意函数名 WaitSacnResult 是官方示例的历史拼写（Sacn），不要改。
 */
static void WaitSacnResult(void)
{
    int scanTimeout = DEF_TIMEOUT;

    while (scanTimeout > 0)
    {
        sleep(ONE_SECOND);   // 让出 CPU 1 秒，不是忙等
        scanTimeout--;

        if (g_staScanSuccess == 1)
        {
            printf("WaitSacnResult:wait success[%d]s\n", (DEF_TIMEOUT - scanTimeout));
            break;
        }
    }

    if (scanTimeout <= 0)
    {
        printf("WaitSacnResult:timeout!\n");
    }
}

/*
 * 等待连接结果。
 *
 * 返回 1：连接成功；
 * 返回 0：15 秒超时，通常是密码错/信号差/热点不可用。
 */
static int WaitConnectResult(void)
{
    int ConnectTimeout = DEF_TIMEOUT;

    while (ConnectTimeout > 0)
    {
        sleep(1);            // 每秒查一次回调设置的标志
        ConnectTimeout--;

        if (g_ConnectSuccess == 1)
        {
            printf("WaitConnectResult:wait success[%d]s\n", (DEF_TIMEOUT - ConnectTimeout));
            break;
        }
    }

    if (ConnectTimeout <= 0)
    {
        printf("WaitConnectResult:timeout!\n");
        return 0;
    }

    return 1;
}

/*
 * 应用入口：创建 Wi-Fi STA 任务。
 *
 * APP_FEATURE_INIT 会在系统 app.feature 阶段自动调用这个函数，
 * 所以业务代码没有 main()。
 *
 * 线程参数：
 *   stack_size = 10240：Wi-Fi 扫描/连接和 printf 比较吃栈，给 10KB；
 *   priority   = 24   ：普通优先级，低于系统关键服务。
 */
static void WifiClientSTA(void)
{
    osThreadAttr_t attr;

    attr.name = "WifiSTATask";
    attr.attr_bits = 0U;
    attr.cb_mem = NULL;
    attr.cb_size = 0U;
    attr.stack_mem = NULL;
    attr.stack_size = 10240;
    attr.priority = 24;

    if (osThreadNew((osThreadFunc_t)WifiSTATask, NULL, &attr) == NULL)
    {
        printf("Falied to create WifiSTATask!\n");
    }
}

/*
 * 把 WifiClientSTA 登记到系统启动流程。
 * 系统启动到 app.feature 阶段时会自动调用它，不需要 main()。
 */
APP_FEATURE_INIT(WifiClientSTA);
