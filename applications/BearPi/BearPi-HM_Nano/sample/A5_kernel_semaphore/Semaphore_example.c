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
 * 案例名称：A5 内核开发——信号量
 * 案例功能：演示"1 个生产者 + 2 个消费者"的信号量同步：
 *   - 生产者线程（Thread_Semaphore1）：每 1 秒发 2 张"票"
 *   - 消费者线程（Thread_Semaphore2/3）：等票、拿票、打印
 *
 * 核心知识点：
 *   1. 信号量 = 一个"计数器"（想象成一叠票）：
 *      - osSemaphoreRelease() = 发一张票（计数 +1），并唤醒一个等待者
 *      - osSemaphoreAcquire()  = 领一张票（计数 -1）；没有票就阻塞等待
 *   2. 对比之前学的三件套：
 *      - 事件标志：表达"发生了什么情况"（32 位位图）
 *      - 信号量：表达"资源有多少"（计数）← 本例
 *      - 消息队列：传递数据
 *   3. osSemaphoreNew(4, 0, NULL)：最多 4 张票，初始 0 张
 *   4. 释放 2 次 = 2 个等待者都能拿到 → 同步执行；
 *      释放 1 次 = 只有 1 张票 → 两个消费者竞争，交替拿到
 * ============================================================
 */

#include <stdio.h>      /* printf() 标准输入输出 */
#include <string.h>     /* 字符串处理（本例未直接使用，保留为模板） */
#include <unistd.h>     /* usleep() 微秒延时（本例未直接使用，保留为模板） */

#include "ohos_init.h"  /* APP_FEATURE_INIT 宏：登记应用初始化入口函数 */
#include "cmsis_os2.h"  /* CMSIS-RTOS2 标准接口：osSemaphoreNew/Release/Acquire 等 */

static osSemaphoreId_t sem1;

/* 低优先级线程：抢到票后干 5 段重活，干完才放票 */
static void LowTask(void)
{
    int seg;
    while (1)
    {
        osSemaphoreAcquire(sem1, osWaitForever);
        printf("[Low ] 拿到票，开始干重活（共5段）...\r\n");
        for (seg = 1; seg <= 5; seg++)
        {
            for (volatile int i = 0; i < 30000000; i++)
            {
            }
            printf("[Low ] 进度 %d/5 段完成\r\n", seg);
        }
        printf("[Low ] 干完了，放票!\r\n"); 
        osSemaphoreRelease(sem1);
        usleep(1000000);
    }
}

/* 高优先级线程：先睡 1 秒（制造时间差），然后等票 */
static void HighTask(void)
{
    usleep(1000000);  
    printf("[High] 醒来，尝试获取信号量...\r\n");
    while (1)
    {
        osSemaphoreAcquire(sem1, osWaitForever);   
        printf("[High] 拿到票了!!!（看到这行说明翻转已解除）\r\n");
        osSemaphoreRelease(sem1);
        usleep(1000000);
    }
}

/* 中优先级线程：先睡 1 秒，醒来后忙循环永不睡觉 */
static void MidTask(void)
{
    volatile int heart = 0;
    usleep(1000000);  
    printf("[Mid ] 醒来，开始霸占CPU（忙循环）...\r\n");

    while (1)
    {
        for (volatile int i = 0; i < 50000000; i++)
        {
        }
        heart++;
        printf("[Mid ] 仍在霸占CPU（第%d个周期）\r\n", heart);
    }
}

/* 初始化入口：创建信号量 + 三个线程 */
static void PriorityInversionDemo(void)
{
    osThreadAttr_t attr;

    attr.attr_bits = 0U;
    attr.cb_mem = NULL;
    attr.cb_size = 0U;
    attr.stack_mem = NULL;
    attr.stack_size = 4096;

    /* 先创建信号量：最多 1 张、初始 1 张（当作一把锁） */
    sem1 = osSemaphoreNew(1, 1, NULL);

    attr.name = "LowTask";
    attr.priority = 24;        /* 低 */
    osThreadNew((osThreadFunc_t)LowTask, NULL, &attr);

    attr.name = "MidTask";
    attr.priority = 26;        /* 中 */
    osThreadNew((osThreadFunc_t)MidTask, NULL, &attr);

    attr.name = "HighTask";
    attr.priority = 27;        /* 高 */
    osThreadNew((osThreadFunc_t)HighTask, NULL, &attr);
}

APP_FEATURE_INIT(PriorityInversionDemo);
