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
 * 案例名称：A2 内核开发——软件定时器
 * 案例功能：创建两个周期定时器，每隔固定时间触发一次回调：
 *   - 定时器1：每 1 秒回调一次，打印 Timer1_Callback
 *   - 定时器2：每 3 秒回调一次，打印 Timer2_Callback
 *
 * 核心知识点：
 *   1. 软件定时器：由内核 tick 心跳驱动的定时机制，
 *      到点后由内核自动"叫"你的回调函数，不用自己写线程
 *   2. 对比 usleep：usleep 是"线程自己睡一觉"（阻塞），
 *      软件定时器是"登记一个到点回调"（不占线程）
 *   3. osTimerNew() 创建（登记）定时器；osTimerStart() 启动
 *   4. 周期模式（osTimerPeriodic）会自动重复触发
 *   5. Hi3861 上定时器单位：1 tick = 10ms，100U = 1 秒
 *   6. 回调函数在定时器中断上下文执行，必须"短平快"
 * ============================================================
 */

#include <stdio.h>      /* printf() 标准输入输出 */
#include <string.h>     /* 字符串处理（本例未直接使用，保留为模板） */
#include <unistd.h>     /* usleep() 微秒延时（本例未直接使用，保留为模板） */

#include "ohos_init.h"  /* APP_FEATURE_INIT 宏：登记应用初始化入口函数 */
#include "cmsis_os2.h"  /* CMSIS-RTOS2 标准接口：osTimerNew/osTimerStart 等 */

/* 全局变量：作为定时器回调函数的参数传入（本例回调中未真正使用） */
uint32_t exec1, exec2;

/***** 定时器1 回调函数 *****/
/*
 * 回调函数 Timer1_Callback：
 *   - 固定格式：void 函数名(void *arg)，arg 是创建定时器时传入的参数
 *   - 由内核在"到点"时自动调用，不需要（也不能）自己调用它
 *   - 运行在定时器中断上下文中：必须快速返回，
 *     不能调 usleep/osDelay 等阻塞函数，也不能干重活
 *     （官方例程在这里直接 printf 仅用于教学演示，
 *       实际工程中应尽量短，或用消息队列转发给任务处理）
 */
void Timer1_Callback(void *arg)
{
    (void)arg;   /* 明确表示参数未使用，避免编译器警告 */
    printf("This is BearPi Harmony Timer1_Callback!\r\n");
}

/***** 定时器2 回调函数 *****/
/*
 * 回调函数 Timer2_Callback：功能同上，属于定时器2
 */
void Timer2_Callback(void *arg)
{
    (void)arg;
    printf("This is BearPi Harmony Timer2_Callback!\r\n");
}

/***** 定时器创建 *****/
/*
 * Timer_example()：定时器创建入口函数
 *   - 由 APP_FEATURE_INIT 登记，系统启动阶段自动调用
 *   - 只负责"创建并启动"两个定时器，之后立刻返回；
 *     之后每隔一段时间，内核会自动调用对应的回调函数
 */
static void Timer_example(void)
{
    osTimerId_t id1, id2;     /* 定时器 ID（句柄）：创建成功后用于操作该定时器 */
    uint32_t timerDelay;      /* 定时周期（单位：tick，Hi3861 上 1 tick = 10ms） */
    osStatus_t status;        /* 操作返回值：osOK 表示成功 */

    /* -------- 创建定时器1：每 1 秒触发一次 -------- */
    exec1 = 1U;               /* 传给回调函数的参数（本例回调中未使用） */

    /* osTimerNew(回调函数, 模式, 回调参数, 属性)
     *   - 模式 osTimerPeriodic = 周期模式（到点后自动循环触发）
     *     另一种模式 osTimerOnce = 单次模式（只触发一次）
     *   - 返回值 NULL 表示创建失败（内存不足等原因）
     *   - 注意：创建只是"登记"——定时器还不会走，必须再调 osTimerStart */
    id1 = osTimerNew(Timer1_Callback, osTimerPeriodic, &exec1, NULL);
    if (id1 != NULL)
    {
        timerDelay = 100U;
        status = osTimerStart(id1, timerDelay);
        if (status != osOK)
        {
            printf("Timer1 start failed!\r\n"); 
        }
    }

    /* -------- 创建定时器2：每 3 秒触发一次 -------- */
    exec2 = 1U;
    id2 = osTimerNew(Timer2_Callback, osTimerPeriodic, &exec2, NULL);
    if (id2 != NULL)
    {
        timerDelay = 300U;
        status = osTimerStart(id2, timerDelay);
        if (status != osOK)
        {
            printf("Timer2 start failed!\r\n"); 
        }
    }

    osDelay(1000U);
    
    status = osTimerStop(id1);
    if (status != osOK)
    {
        printf("Timer1 stop failed!\r\n"); 
    }else{
        printf("Timer1 stop success!\r\n"); 
    }
    osDelay(1000U);
    
    status = osTimerStart(id1, timerDelay);
    if (status != osOK)
    {
        printf("Timer1 start failed!\r\n"); 
    }else{
        printf("Timer1 start success!\r\n"); 
    }
    osDelay(1000U);

    status = osTimerDelete(id1);
    if (status != osOK)
    {
        printf("Timer1 delete failed!\r\n"); 
    }else{
        printf("Timer1 delete success!\r\n"); 
    }

    osDelay(1000U); 
    status = osTimerStop(id2);
    if (status != osOK)
    {
        printf("Timer2 stop failed!\r\n"); 
    }
    printf("Timer example done!\r\n");

}

/*
 * 将 Timer_example 登记到系统的"应用特性初始化"阶段：
 * 系统启动到 app.feature 阶段时自动调用（只执行一次），
 * 之后由两个定时器周期性地触发各自的回调函数
 */
APP_FEATURE_INIT(Timer_example);
