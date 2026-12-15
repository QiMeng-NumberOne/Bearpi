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
 * 案例名称：A3 内核开发——事件管理（事件标志）
 * 案例功能：两个线程通过"事件标志组"通信：
 *   - 发送线程：每 100ms 把标志位 0 置 1（宣布"事件发生"）
 *   - 接收线程：永久等待标志位 0 被置 1，收到后打印
 *
 * 核心知识点：
 *   1. 事件标志组：本质是一个 32 位的"公告板"，
 *      每个 bit 代表一种事件（0=没发生，1=发生了），
 *      一个标志组最多可表达 32 种不同事件
 *   2. 线程间同步三件套的区别：
 *      - 事件标志：表达"发生了什么情况"（32 种情况的位图）
 *      - 信号量：表达"资源有多少"（计数）
 *      - 消息队列：传递数据
 *   3. osEventFlagsSet() 置位 = 发事件；
 *      osEventFlagsWait() 等待 = 收事件
 *   4. 等待模式：osFlagsWaitAny 任一置位即唤醒；
 *                osFlagsWaitAll 全部置位才唤醒
 *   5. 等待成功后默认自动清除标志位（可指定 osFlagsNoClear 保留）
 * ============================================================
 */

#include <stdio.h>      /* printf() 标准输入输出 */
#include <string.h>     /* 字符串处理（本例未直接使用，保留为模板） */
#include <unistd.h>     /* usleep() 微秒延时（本例未直接使用，保留为模板） */

#include "ohos_init.h"  /* APP_FEATURE_INIT 宏：登记应用初始化入口函数 */
#include "cmsis_os2.h"  /* CMSIS-RTOS2 标准接口：osEventFlagsNew/Set/Wait 等 */

#define FLAG_BUTTON  0x00000001U   /* bit0: 模拟"按键按下" */
#define FLAG_GPS     0x00000002U   /* bit1: 模拟"GPS定位完成" */

static osEventFlagsId_t evtAny;    /* 事件组1：演示"任一"等待 */
static osEventFlagsId_t evtAll;    /* 事件组2：演示"全部"等待 */

/* 模拟按键任务：每 2 秒"按键事件"发生一次 */
static void ButtonTask(void)
{
    while (1)
    {
        osEventFlagsSet(evtAny, FLAG_BUTTON);
        osEventFlagsSet(evtAll, FLAG_BUTTON);
        printf("[按键] 事件 BUTTON 发生\r\n");
        usleep(2000000);
    }
}

/* 模拟GPS任务：每 5 秒"定位完成事件"发生一次 */
static void GpsTask(void)
{
    while (1)
    {
        osEventFlagsSet(evtAny, FLAG_GPS);
        osEventFlagsSet(evtAll, FLAG_GPS);
        printf("[GPS ] 事件 GPS 发生\r\n");
        usleep(5000000);
    }
}

/* 任一等待任务：BUTTON 或 GPS 任意一个发生就醒 */
static void WaitAnyTask(void)
{
    while (1)
    {
        uint32_t flags;
        flags = osEventFlagsWait(evtAny, FLAG_BUTTON | FLAG_GPS,
                                 osFlagsWaitAny, osWaitForever);
        if (flags & FLAG_BUTTON)
            printf("[任一] 等到了 BUTTON\r\n");
        if (flags & FLAG_GPS)
            printf("[任一] 等到了 GPS\r\n");
    }
}

/* 全部等待任务：BUTTON 和 GPS 都发生才醒 */
static void WaitAllTask(void)
{
    while (1)
    {
        osEventFlagsWait(evtAll, FLAG_BUTTON | FLAG_GPS,
                         osFlagsWaitAll, osWaitForever);
        printf("[全部] BUTTON 和 GPS 都发生了!\r\n");
    }
}

static void EventExtDemo(void)
{
    osThreadAttr_t attr;

    evtAny = osEventFlagsNew(NULL);     /* 必须在线程创建前创建好 */
    evtAll = osEventFlagsNew(NULL);

    attr.attr_bits = 0U;
    attr.cb_mem = NULL;  attr.cb_size = 0U;
    attr.stack_mem = NULL; attr.stack_size = 4096;
    attr.priority = 24;

    attr.name = "ButtonTask";
    osThreadNew((osThreadFunc_t)ButtonTask, NULL, &attr);   /* 注意强转！ */
    attr.name = "GpsTask";
    osThreadNew((osThreadFunc_t)GpsTask, NULL, &attr);
    attr.name = "WaitAnyTask";
    osThreadNew((osThreadFunc_t)WaitAnyTask, NULL, &attr);
    attr.name = "WaitAllTask";
    osThreadNew((osThreadFunc_t)WaitAllTask, NULL, &attr);
}

APP_FEATURE_INIT(EventExtDemo);