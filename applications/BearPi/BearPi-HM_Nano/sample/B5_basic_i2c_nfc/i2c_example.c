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
 * 案例名称：B5 基础外设——I2C 通信（读写板载 NFC 标签）
 * 案例功能：通过 I2C 总线驱动板载 NFC 芯片（NT3H 系列），
 *   向 NFC 标签写入一条文本和一条网址，
 *   用带 NFC 功能的手机"碰一碰"开发板即可读出内容并打开网页
 *
 * 核心知识点：
 *   1. I2C 总线：两根线（SDA 数据 + SCL 时钟），主从结构，
 *      一个主机可挂多个从设备（靠从机地址区分），
 *      按协议传输字节数据——对比 GPIO 只传 0/1 电平
 *   2. 引脚复用进阶：GPIO_0/1 拨到 I2C1_SDA/SCL 身份后，
 *      由 I2C 控制器硬件自动产生协议波形，CPU 不用手动抠时序
 *   3. I2cInit/I2cSetBaudrate：初始化 I2C 并设置通信速率 400kbps
 *   4. NFC：无源标签（手机靠近时电磁感应供电），NDEF 数据格式
 *   5. 驱动分层：nfc.h 驱动库内部封装了 I2C 读写和 NDEF 编码，
 *      上层只调 storeText/storeUrihttp 两个"写内容"接口
 * ============================================================
 */

#include <stdio.h>      /* printf() 标准输入输出 */
#include <string.h>     /* 字符串处理（内容为字符串） */
#include <unistd.h>     /* usleep() 微秒延时 */

#include "ohos_init.h"  /* APP_FEATURE_INIT 宏：登记应用初始化入口函数 */
#include "cmsis_os2.h"  /* CMSIS-RTOS2 标准接口：osThreadNew 等 */
#include "wifiiot_errno.h"    /* 错误码定义 */
#include "wifiiot_gpio.h"     /* GPIO 基础接口：GpioInit */
#include "wifiiot_gpio_ex.h"  /* GPIO 扩展接口：IoSetFunc 复用 */
#include "wifiiot_i2c.h"      /* I2C 基础接口：I2cInit/I2cSetBaudrate */
#include "wifiiot_i2c_ex.h"   /* I2C 扩展接口 */
#include "nfc.h"              /* NFC 芯片驱动库：storeText/storeUrihttp */

/* 线程栈大小：8KB */
#define I2C_TASK_STACK_SIZE 1024 * 8
/* 线程优先级：25 */
#define I2C_TASK_PRIO 25

/* 要写入 NFC 标签的文本内容（手机碰一碰后显示这段文字） */
#define TEXT "Welcome to BearPi-HM_Nano!"
/* 要写入 NFC 标签的网址（手机碰一碰后自动打开该网页） */
#define WEB "harmonyos.com"

/***** I2C + NFC 任务 *****/
/*
 * I2CTask：初始化 I2C 总线 → 向 NFC 标签写入文本和网址 → 循环提示
 */
static void I2CTask(void)
{
    uint8_t ret;
    GpioInit();                          /* 打开 GPIO 模块总电源 */

    //GPIO_0复用为I2C1_SDA
    /* 引脚复用：GPIO_0 拨到 I2C1_SDA 身份（I2C 总线的数据线）
     * GPIO_1 拨到 I2C1_SCL 身份（I2C 总线的时钟线）
     * 之后这两根脚由 I2C 控制器硬件接管——调 I2cWrite/I2cRead 时，
     * 硬件自动在两根线上产生起始位/数据位/应答位等协议波形 */
    IoSetFunc(WIFI_IOT_IO_NAME_GPIO_0, WIFI_IOT_IO_FUNC_GPIO_0_I2C1_SDA);

    //GPIO_1复用为I2C1_SCL
    IoSetFunc(WIFI_IOT_IO_NAME_GPIO_1, WIFI_IOT_IO_FUNC_GPIO_1_I2C1_SCL);

    //baudrate: 400kbps
    /* 初始化 I2C1 总线，通信速率 400000 bps = 400kbps
     *（I2C 标准速率 100k、快速模式 400k——速率越高传得越快） */
    I2cInit(WIFI_IOT_I2C_IDX_1, 400000);

    /* 单独设置波特率（与 I2cInit 第二参数作用相同，这里再设一次） */
    I2cSetBaudrate(WIFI_IOT_I2C_IDX_1, 400000);

    printf("I2C Test Start\n");

    /* 向 NFC 标签写入文本：
     *   参数1：NDEFFirstPos —— 写入 NDEF 存储区的起始位置
     *   参数2：要写入的文本内容（uint8_t 指针）
     *  返回值 1 = 成功；0 = 失败
     * 注意：这里看不到一行 I2cWrite/I2cRead——
     *   nfc.h 驱动库内部封装了两层：
     *     上层：storeText 只管"写什么内容"
     *     中层：NDEF 数据格式编码（文本记录的标准格式）
     *     底层：I2cWrite/I2cRead 字节级读写 NFC 芯片
     *   ——这就是驱动分层：每层只干自己那层的事 */
    ret = storeText(NDEFFirstPos, (uint8_t *)TEXT);
    if (ret != 1)
    {
        printf("NFC Write Data Falied :%d ", ret);
    }

    /* 向 NFC 标签写入网址（URI 记录）：
     *   参数1：NDEFLastPos —— 写入 NDEF 存储区的末尾位置
     *          （文本占头、网址占尾，两条记录互不覆盖）
     *   参数2：网址内容
     * 手机碰一碰时：读出文本记录 + 打开 URI 记录指向的网页 */
    ret = storeUrihttp(NDEFLastPos, (uint8_t *)WEB);
    if (ret != 1)
    {
        printf("NFC Write Data Falied :%d ", ret);
    }

    while (1)
    {
        printf("=======================================\r\n");
        printf("***********I2C_NFC_example**********\r\n");
        printf("=======================================\r\n");
        /* 提示用户操作：此时 NFC 标签已写入完毕，
         * 手机靠近即可读（NFC 通信距离只有几厘米） */
        printf("Please use the mobile phone with NFC function close to the development board!\r\n");
        usleep(1000000);                 /* 每 1 秒提示一次 */
    }
}

/***** 入口函数 *****/
/*
 * I2CExampleEntry()：创建 I2CTask 线程
 *   - 由 APP_FEATURE_INIT 登记，系统启动阶段自动调用
 */
static void I2CExampleEntry(void)
{
    osThreadAttr_t attr;

    attr.name = "I2CTask";                  /* 线程名 */
    attr.attr_bits = 0U;                    /* 附加属性位：默认 */
    attr.cb_mem = NULL;                     /* TCB 内存：内核自动分配 */
    attr.cb_size = 0U;                      /* 控制块大小：忽略 */
    attr.stack_mem = NULL;                  /* 栈内存：内核自动分配 */
    attr.stack_size = I2C_TASK_STACK_SIZE;  /* 栈大小：8KB */
    attr.priority = I2C_TASK_PRIO;          /* 优先级：25 */

    if (osThreadNew((osThreadFunc_t)I2CTask, NULL, &attr) == NULL)
    {
        printf("Falied to create I2CTask!\n");
    }
}

/*
 * 将 I2CExampleEntry 登记到系统的"应用特性初始化"阶段：
 * 系统启动到 app.feature 阶段时自动调用（只执行一次）
 */
APP_FEATURE_INIT(I2CExampleEntry);
