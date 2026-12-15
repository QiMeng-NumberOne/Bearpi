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
 * 案例名称：D1 物联网——WiFi AP 热点（板子当路由器）
 * 案例功能：把开发板变成 WiFi 热点 + UDP 回显服务器：
 *   ① 创建热点 BearPi（密码 0987654321）
 *   ② 启动 DHCP 服务器：板子自己是网关 192.168.1.1，
 *      手机连上热点后自动分配 IP
 *   ③ 开 UDP 服务器（端口 8888）：收到数据原样回发
 * 验证方法：手机连接热点 BearPi → 网络调试助手向
 *   192.168.1.1:8888 发数据 → 板子回显相同内容
 *
 * 核心知识点：
 *   1. AP 模式 vs STA 模式：
 *      AP（本案例）= 板子当路由器，别人连它；
 *      STA（D2）= 板子当设备，连别人的路由器
 *   2. WiFi 事件回调（又是"登记"模式！）：
 *      RegisterWifiEvent 登记三个回调：
 *      设备加入热点 / 设备离开热点 / 热点状态变化
 *   3. DHCP 服务器：给连入的设备自动分配 IP
 *   4. Socket 四件套（UDP）：socket/bind/recvfrom/sendto
 *      UDP 无连接、快、不保证可靠（D4 会与 TCP 对比）
 *   5. lwIP 协议栈实战首秀：netifapi 系列接口
 * ============================================================
 */

#include <stdio.h>
#include <string.h>
#include <unistd.h>

#include "cmsis_os2.h"
#include "ohos_init.h"

#include "wifi_device.h"      /* WiFi 设备接口 */
#include "wifi_hotspot.h"     /* 热点（AP）接口：EnableHotspot 等 */
#include "wifi_error_code.h"  /* WiFi 错误码 */
#include "lwip/netifapi.h"    /* lwIP 网络栈接口：网卡配置、DHCP */

/* 热点名称（手机搜 WiFi 时看到的名字） */
#define AP_SSID "BearPi"
/* 热点密码（WPA2 加密） */
#define AP_PSK  "0987654321"

#define ONE_SECOND 1
#define DEF_TIMEOUT 15

/* 前向声明：三个热点事件回调函数 */
static void OnHotspotStaJoinHandler(StationInfo *info);
static void OnHotspotStateChangedHandler(int state);
static void OnHotspotStaLeaveHandler(StationInfo *info);

/* 板子的网卡句柄（热点模式的网卡名叫 "ap0"） */
static struct netif *g_lwip_netif = NULL;
/* 热点启用成功标志（设备加入时自增、离开时自减） */
static int g_apEnableSuccess = 0;
/* WiFi 事件表：把三个回调函数填进去，交给 RegisterWifiEvent 登记 */
WifiEvent g_wifiEventHandler = {0};
WifiErrorCode error;

/***** WiFi AP 主任务 *****/
static BOOL WifiAPTask(void)
{
    //延时2S便于查看日志
    /* 开机延时 2 秒（200 tick × 10ms）：等 WiFi 驱动就绪 + 便于看日志 */
    osDelay(200);

    //注册wifi事件的回调函数
    /* ① 登记 WiFi 事件回调（又是"登记"模式！）：
     *   把三个函数地址填进事件表 → RegisterWifiEvent 交给 WiFi 框架
     *   - OnHotspotStaJoin：有设备连上热点时，框架自动调用
     *   - OnHotspotStaLeave：设备断开时自动调用
     *   - OnHotspotStateChanged：热点状态变化时自动调用
     *   之后不需要任何轮询——事件发生时系统主动"喊"这些函数 */
    g_wifiEventHandler.OnHotspotStaJoin = OnHotspotStaJoinHandler;
    g_wifiEventHandler.OnHotspotStaLeave = OnHotspotStaLeaveHandler;
    g_wifiEventHandler.OnHotspotStateChanged = OnHotspotStateChangedHandler;
    error = RegisterWifiEvent(&g_wifiEventHandler);
    if (error != WIFI_SUCCESS)
    {
        printf("RegisterWifiEvent failed, error = %d.\r\n",error);
        return -1;
    }
    printf("RegisterWifiEvent succeed!\r\n");

    //设置指定的热点配置
    /* ② 配置热点参数（热点"长什么样"） */
    HotspotConfig config = {0};

    strcpy(config.ssid, AP_SSID);               /* 热点名："BearPi" */
    strcpy(config.preSharedKey, AP_PSK);        /* 密码："0987654321" */
    config.securityType = WIFI_SEC_TYPE_PSK;    /* 加密方式：WPA2-PSK */
    config.band = HOTSPOT_BAND_TYPE_2G;         /* 频段：2.4GHz */
    config.channelNum = 7;                      /* 信道：7 */

    error = SetHotspotConfig(&config);
    if (error != WIFI_SUCCESS)
    {
        printf("SetHotspotConfig failed, error = %d.\r\n", error);
        return -1;
    }
    printf("SetHotspotConfig succeed!\r\n");

    //启动wifi热点模式
    /* ③ 启动热点：此刻手机就能搜到 "BearPi" 了 */
    error = EnableHotspot();
    if (error != WIFI_SUCCESS)
    {
        printf("EnableHotspot failed, error = %d.\r\n", error);
        return -1;
    }
    printf("EnableHotspot succeed!\r\n");

    //检查热点模式是否使能
    if (IsHotspotActive() == WIFI_HOTSPOT_NOT_ACTIVE)
    {
        printf("Wifi station is not actived.\r\n");
        return -1;
    }
    printf("Wifi station is actived!\r\n");

    //启动dhcp
    /* ④ 配置板子自己的网卡 + 启动 DHCP 服务器：
     *   找到热点模式的网卡 "ap0"
     *   → 设板子自己的 IP 为 192.168.1.1（网关、掩码 255.255.255.0）
     *   → 启动 DHCP 服务器：手机连上热点后自动分到 192.168.1.x */
    g_lwip_netif = netifapi_netif_find("ap0");
    if (g_lwip_netif)
    {
        ip4_addr_t bp_gw;
        ip4_addr_t bp_ipaddr;
        ip4_addr_t bp_netmask;

        IP4_ADDR(&bp_gw, 192, 168, 1, 1);           /* 网关：192.168.1.1（板子自己） */
        IP4_ADDR(&bp_ipaddr, 192, 168, 1, 1);       /* 板子 IP：192.168.1.1 */
        IP4_ADDR(&bp_netmask, 255, 255, 255, 0);    /* 子网掩码 */

        err_t ret = netifapi_netif_set_addr(g_lwip_netif, &bp_ipaddr, &bp_netmask, &bp_gw);
        if(ret != ERR_OK)
        {
            printf("netifapi_netif_set_addr failed, error = %d.\r\n", ret);
            return -1;
        }
        printf("netifapi_netif_set_addr succeed!\r\n");

        /* 启动 DHCP 服务器：连入热点的设备自动获得 IP */
        ret = netifapi_dhcps_start(g_lwip_netif, 0, 0);
        if(ret != ERR_OK)
        {
            printf("netifapi_dhcp_start failed, error = %d.\r\n", ret);
            return -1;
        }
        printf("netifapi_dhcps_start succeed!\r\n");
    }

    /****************以下为UDP服务器代码***************/
    /* ⑤ UDP 回显服务器（Socket 四件套） */
    //在sock_fd 进行监听
    int sock_fd;
    //服务端地址信息
    struct sockaddr_in server_sock;

    //创建socket
    /* 创建套接字：
     *   AF_INET：IPv4 地址族
     *   SOCK_DGRAM：数据报套接字 = UDP（无连接、快、不保证可靠）
     *   0：默认协议 */
    if ((sock_fd = socket(AF_INET, SOCK_DGRAM, 0)) == -1)
    {
        perror("socket is error.\r\n");
        return -1;
    }

    bzero(&server_sock, sizeof(server_sock));
    server_sock.sin_family = AF_INET;               /* IPv4 */
    server_sock.sin_addr.s_addr = htonl(INADDR_ANY); /* 监听所有网卡的地址 */
    server_sock.sin_port = htons(8888);             /* 端口 8888 */

    //调用bind函数绑定socket和地址
    /* 绑定：把套接字和"端口 8888"绑在一起——
     * 之后发到 192.168.1.1:8888 的数据都会进入这个套接字 */
    if (bind(sock_fd, (struct sockaddr *)&server_sock, sizeof(struct sockaddr)) == -1)
    {
        perror("bind is error.\r\n");
        return -1;
    }

    int ret;
    char recvBuf[512] = {0};        /* 接收缓冲区 */
    //客户端地址信息
    struct sockaddr_in client_addr; /* 存放"数据是谁发来的"（对方 IP+端口） */
    int size_client_addr= sizeof(struct sockaddr_in);

    while (1)
    {
        printf("Waiting to receive data...\r\n");
        memset(recvBuf, 0, sizeof(recvBuf));
        /* 收数据（阻塞等待）：UDP 无连接，所以要同时拿到
         * 数据内容 + 发送方的地址（才知道回发给谁） */
        ret = recvfrom(sock_fd, recvBuf, sizeof(recvBuf), 0, (struct sockaddr*)&client_addr,(socklen_t*)&size_client_addr);
        if(ret < 0)
        {
            printf("UDP server receive failed!\r\n");
            return -1;
        }
        printf("receive %d bytes of data from ipaddr = %s, port = %d.\r\n", ret, inet_ntoa(client_addr.sin_addr), ntohs(client_addr.sin_port));
        printf("data is %s\r\n",recvBuf);

        /* 回显：把收到的数据原样发回发送方 */
        ret = sendto(sock_fd, recvBuf, strlen(recvBuf), 0, (struct sockaddr *)&client_addr, sizeof(client_addr));
        if (ret < 0)
        {
            printf("UDP server send failed!\r\n");
            return -1;
        }
    }
    /*********************END********************/
}

/***** 热点事件回调一：有设备连入热点 *****/
/*
 * HotspotStaJoinTask：设备连入后，打印当前所有已连接设备的 MAC 地址
 */
static void HotspotStaJoinTask(void)
{
    static char macAddress[32] = {0};
    StationInfo stainfo[WIFI_MAX_STA_NUM] = {0};
    StationInfo *sta_list_node = NULL;
    unsigned int size = WIFI_MAX_STA_NUM;

    /* 获取当前连在热点上的设备列表 */
    error = GetStationList(stainfo, &size);
    if (error != WIFI_SUCCESS) {
        printf("HotspotStaJoin:get list fail, error is %d.\r\n", error);
        return;
    }
    sta_list_node = stainfo;
    for (uint32_t i = 0; i < size; i++, sta_list_node++) {
        unsigned char* mac = sta_list_node->macAddress;
        snprintf(macAddress, sizeof(macAddress), "%02X:%02X:%02X:%02X:%02X:%02X", mac[0], mac[1], mac[2], mac[3], mac[4], mac[5]);
        printf("HotspotSta[%d]: macAddress=%s.\r\n",i, macAddress);
    }
    g_apEnableSuccess++;
}

/*
 * OnHotspotStaJoinHandler：设备连入时框架自动调用（中断/回调上下文，不能干重活）
 * 所以这里只创建一个线程，把"打印设备列表"的活交给线程干
 * ——这就是"回调只递眼色，线程才是干活的"的标准姿势！
 */
static void OnHotspotStaJoinHandler(StationInfo *info)
{
    if (info == NULL) {
        printf("HotspotStaJoin:info is null.\r\n");
    }
    else {
        printf("New Sta Join\n");
        osThreadAttr_t attr;
        attr.name = "HotspotStaJoinTask";
        attr.attr_bits = 0U;
        attr.cb_mem = NULL;
        attr.cb_size = 0U;
        attr.stack_mem = NULL;
        attr.stack_size = 2048;
        attr.priority = 24;
        if (osThreadNew((osThreadFunc_t)HotspotStaJoinTask, NULL, &attr) == NULL) {
            printf("HotspotStaJoin:create task fail!\r\n");
        }
    }
    return;
}

/***** 热点事件回调二：设备离开热点 *****/
static void OnHotspotStaLeaveHandler(StationInfo *info)
{
    if (info == NULL) {
        printf("HotspotStaLeave:info is null.\r\n");
    }
    else {
        static char macAddress[32] = {0};
        unsigned char* mac = info->macAddress;
        snprintf(macAddress, sizeof(macAddress), "%02X:%02X:%02X:%02X:%02X:%02X", mac[0], mac[1], mac[2], mac[3], mac[4], mac[5]);
        /* 打印离开设备的 MAC 和断开原因 */
        printf("HotspotStaLeave: macAddress=%s, reason=%d.\r\n", macAddress, info->disconnectedReason);
        g_apEnableSuccess--;
    }
    return;
}

/***** 热点事件回调三：热点状态变化 *****/
static void OnHotspotStateChangedHandler(int state)
{
    printf("HotspotStateChanged:state is %d.\r\n", state);
    if (state == WIFI_HOTSPOT_ACTIVE) {
        printf("wifi hotspot active.\r\n");       /* 热点已激活 */
    } else {
        printf("wifi hotspot noactive.\r\n");     /* 热点未激活/被关闭 */
    }
}

/***** 入口函数 *****/
/*
 * Wifi_AP_Demo()：创建 WifiAPTask 线程
 *   - 由 APP_FEATURE_INIT 登记，系统启动阶段自动调用
 *   - 栈给 10240（10KB）：WiFi 相关任务吃栈大
 */
static void Wifi_AP_Demo(void)
{
    osThreadAttr_t attr;

    attr.name = "WifiAPTask";
    attr.attr_bits = 0U;
    attr.cb_mem = NULL;
    attr.cb_size = 0U;
    attr.stack_mem = NULL;
    attr.stack_size = 10240;      /* 10KB：WiFi 协议栈相关操作吃栈 */
    attr.priority = 25;

    if (osThreadNew((osThreadFunc_t)WifiAPTask, NULL, &attr) == NULL)
    {
        printf("Falied to create WifiAPTask!\r\n");
    }
}

/*
 * 将 Wifi_AP_Demo 登记到系统的"应用特性初始化"阶段：
 * 系统启动到 app.feature 阶段时自动调用（只执行一次）
 */
APP_FEATURE_INIT(Wifi_AP_Demo);
