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
 * 案例名称：B6 基础外设——UART 串口自发自收
 * 案例功能：UART1 发送 "Hello, BearPi!"，用杜邦线把
 *   UART1 的 TX 和 RX 短接（发出的数据绕回自己的接收端），
 *   再读回并打印——验证串口收发链路完整可用。
 *   运行现象：串口调试助手（UART0 调试口）每 1 秒打印
 *   "Uart1 read data:Hello, BearPi!"
 *
 * 核心知识点：
 *   1. UART（通用异步收发器）：两线通信——TX（发送）+ RX（接收）
 *   2. 异步 vs 同步：UART 没有时钟线，双方靠"约定波特率"对齐
 *      ——对比 I2C 有 SCL 时钟线（同步通信）
 *   3. 串口帧格式：波特率 9600 + 8 数据位 + 1 停止位 + 无校验
 *      （收发双方必须配置完全一致，否则乱码）
 *   4. UartInit / UartWrite / UartRead 三件套
 *   5. 自发自收：TX-RX 短接是串口调试的经典手段——
 *      "发出去 → 自己收回来"验证硬件链路
 *   6. 板载两个串口的分工：UART0 = 调试口（printf 走它，
 *      USB Type-C 连电脑）；UART1 = 业务口（GPS 等外设，
 *      D13 案例的 GPS 就用 UART1）
 * ============================================================
 */

#include <stdio.h>      /* printf() 标准输入输出（走 UART0 调试口） */
#include <string.h>     /* strlen() 计算发送数据长度 */
#include <unistd.h>     /* usleep() 微秒延时 */

#include "ohos_init.h"  /* APP_FEATURE_INIT 宏：登记应用初始化入口函数 */
#include "cmsis_os2.h"  /* CMSIS-RTOS2 标准接口：osThreadNew 等 */
#include "wifiiot_errno.h"    /* 错误码定义：WIFI_IOT_SUCCESS 等 */
#include "wifiiot_gpio.h"     /* GPIO 基础接口 */
#include "wifiiot_gpio_ex.h"  /* GPIO 扩展接口 */
#include "wifiiot_adc.h"      /* ADC 接口（本例未直接使用，保留为模板） */
#include "wifiiot_uart.h"     /* UART 接口：UartInit/UartWrite/UartRead */

/* 线程栈大小：8KB（接收缓冲区 1000 字节在栈上，栈必须给足！） */
#define UART_TASK_STACK_SIZE 1024 * 8
/* 线程优先级：25 */
#define UART_TASK_PRIO 25
/* 接收缓冲区大小：1000 字节 */
#define UART_BUFF_SIZE 1000

/* 要发送的数据（\r\n = 回车换行，串口工具里显示换行） */
static const char *data = "Hello, BearPi!\r\n";

/***** UART 任务 *****/
/*
 * UART_Task：初始化 UART1 → 循环"发送 → 读回 → 打印"
 */
static void UART_Task(void)
{
    /* 接收缓冲区：1000 字节的局部数组（在栈上！所以栈给了 8KB） */
    uint8_t uart_buff[UART_BUFF_SIZE] = {0};
    uint8_t *uart_buff_ptr = uart_buff;
    uint32_t ret;

    /* UART 通信参数结构体——串口帧格式四要素：
     * 收发双方必须完全一致，任何一项对不上都会乱码 */
    WifiIotUartAttribute uart_attr = {

        //baud_rate: 9600
        .baudRate = 9600,   /* 波特率：每秒传 9600 个 bit。
                             * 异步通信没有时钟线，全靠双方按同一速率
                             * 数"位"，所以波特率必须约定一致 */

        //data_bits: 8bits
        .dataBits = 8,      /* 数据位：每帧 8 位数据（一字节） */

        .stopBits = 1,      /* 停止位：每帧 1 位（标志一帧结束） */

        .parity = 0,        /* 校验位：0 = 无校验（还可选奇校验/偶校验，
                             * 用于检测传输错误，一般不用） */
    };

    //Initialize uart driver
    /* 初始化 UART1：
     *   参数1：WIFI_IOT_UART_IDX_1 —— 用 UART1
     *          （UART0 是调试口，printf 就是走它的；UART1 留给业务）
     *   参数2：&uart_attr —— 上面配好的帧格式参数
     *   参数3：NULL —— 扩展属性（默认）
     * 注意：本案例没有显式调 IoSetFunc 配置引脚复用——
     *   UartInit 内部自动把 UART1 的 TX/RX 引脚复用配好了 */
    ret = UartInit(WIFI_IOT_UART_IDX_1, &uart_attr, NULL);
    if (ret != WIFI_IOT_SUCCESS)
    {
        printf("Failed to init uart! Err code = %d\n", ret);
        return;
    }

    printf("UART Test Start\n");
    while (1)
    {
        printf("=======================================\r\n");
        printf("*************UART_example**************\r\n");
        printf("=======================================\r\n");

        //通过串口1发送数据
        /* 发送：UartWrite(串口号, 数据指针, 数据长度)
         * 把 "Hello, BearPi!" 从 UART1 的 TX 脚发出去
         * 因为 TX 和 RX 被杜邦线短接，数据绕一圈回到 RX 脚 */
        UartWrite(WIFI_IOT_UART_IDX_1, (unsigned char *)data, strlen(data));
 
        //通过串口1接收数据
        /* 接收：UartRead(串口号, 缓冲区, 期望读取长度)
         * 把 RX 脚收到的字节读进 uart_buff（刚发出的数据绕回来了） */
        UartRead(WIFI_IOT_UART_IDX_1, uart_buff_ptr, UART_BUFF_SIZE);

        /* 打印读回的内容（printf 走 UART0 调试口，
         * 所以串口助手上能看到 UART1 收发的全过程） */
        printf("Uart1 read data:%s", uart_buff_ptr);

        usleep(1000000);    /* 每秒收发一轮 */
    }
}

/***** 入口函数 *****/
/*
 * UART_ExampleEntry()：创建 UART_Task 线程
 *   - 由 APP_FEATURE_INIT 登记，系统启动阶段自动调用
 */
static void UART_ExampleEntry(void)
{
    osThreadAttr_t attr;

    attr.name = "UART_Task";                /* 线程名 */
    attr.attr_bits = 0U;                    /* 附加属性位：默认 */
    attr.cb_mem = NULL;                     /* TCB 内存：内核自动分配 */
    attr.cb_size = 0U;                      /* 控制块大小：忽略 */
    attr.stack_mem = NULL;                  /* 栈内存：内核自动分配 */
    attr.stack_size = UART_TASK_STACK_SIZE; /* 栈大小：8KB（接收缓冲在栈上） */
    attr.priority = UART_TASK_PRIO;         /* 优先级：25 */

    if (osThreadNew((osThreadFunc_t)UART_Task, NULL, &attr) == NULL)
    {
        printf("[ADCExample] Falied to create UART_Task!\n");
    }
}

/*
 * 将 UART_ExampleEntry 登记到系统的"应用特性初始化"阶段：
 * 系统启动到 app.feature 阶段时自动调用（只执行一次）
 */
APP_FEATURE_INIT(UART_ExampleEntry);
