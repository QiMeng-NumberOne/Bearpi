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
 * 案例名称：A1 内核开发——任务管理（线程挂起/恢复/终止演示）
 *
 * 案例功能：演示线程控制三件套：
 *   - osThreadSuspend()  挂起线程（"外挂式暂停"，被挂起者毫无感知）
 *   - osThreadResume()   恢复线程
 *   - osThreadTerminate()终止线程（删除 TCB）
 *
 * 程序流程：
 *   threadHi（高优先级）：打印 → 延时 → 挂起自己 → 被恢复 → 自杀
 *   threadLo（低优先级）：循环 10 次尝试恢复 threadHi → 自杀
 *
 * 预期现象（串口）：
 *   enter threadHi
 *   threadHi delay done
 *   enter threadLo
 *   threadHi resume success!          ← 恢复瞬间，高优先级抢占 threadLo
 *   enter threadLo
 *   threadHi resume failed (已终止)    ← 之后 9 次恢复失败：线程已死
 *   ...（重复 8 次）
 *   （此后串口安静——两个线程都自杀了）
 * ============================================================
 */

#include <stdio.h>      /* printf() 标准输入输出 */
#include <string.h>     /* 字符串处理（本例未直接使用，保留为模板） */
#include <unistd.h>     /* usleep() 微秒延时（本例未直接使用，保留为模板） */

#include "ohos_init.h"  /* APP_FEATURE_INIT 宏：登记应用初始化入口函数 */
#include "cmsis_os2.h"  /* CMSIS-RTOS2 标准线程接口 */

/* 全局变量：保存两个线程的 ID（句柄）。
 * 线程之间的 Suspend/Resume/Terminate 操作必须知道对方的 ID，
 * 所以创建时把 osThreadNew 的返回值存到全局变量里 */
osThreadId_t threadHiID;
osThreadId_t threadLoID;

/***** 高优先级线程 *****/
/*
 * threadHi 的生命线：
 *   ① 打印进入 → 延时 10ms → 打印延时完成
 *   ② osThreadSuspend(自己)：把自己挂起，从此阻塞，CPU 让给 threadLo
 *   ③ 被 threadLo 恢复后，从 Suspend 的下一行继续执行
 *   ④ 打印恢复成功 → osThreadTerminate(自己)：自杀，线程结束
 */
void threadHi(void)
{
    printf("enter threadHi\r\n");
    osDelay(1);   

    printf("threadHi delay done\r\n");
    osThreadSuspend(threadHiID);        

    printf("threadHi resume success!\r\n");  
    osThreadTerminate(threadHiID);     
    
    printf("this line never prints\r\n"); 
}

void threadLo(void)
{
    for (int i = 0; i < 10; i++)
    {
        printf("enter threadLo\r\n");                    
    }

    printf("threadHi suspend success!\r\n");
    osThreadResume(threadHiID);        
    osThreadTerminate(threadLoID);     
    printf("this line never prints\r\n");  
}

static void Thread_example(void)
{
    osThreadAttr_t attr;

    /* -------- 创建高优先级线程 threadHi -------- */
    attr.name = "threadHi";
    attr.attr_bits = 0U;
    attr.cb_mem = NULL;
    attr.cb_size = 0U;
    attr.stack_mem = NULL;
    attr.stack_size = 1024 * 4;          /* 栈大小：4KB */
    attr.priority = 25;                  /* 高优先级 */

    threadHiID = osThreadNew((osThreadFunc_t)threadHi, NULL, &attr);
    if (threadHiID == NULL)
    {
        printf("Falied to create threadHi!\n");
    }

    /* -------- 创建低优先级线程 threadLo -------- */
    attr.name = "threadLo";
    attr.priority = 24;                  /* 低优先级 */

    threadLoID = osThreadNew((osThreadFunc_t)threadLo, NULL, &attr);
    if (threadLoID == NULL)
    {
        printf("Falied to create threadLo!\n");
    }
}

/*
 * 将 Thread_example 登记到系统的"应用特性初始化"阶段：
 * 系统启动流程执行到 app.feature 阶段时会自动调用该函数
 */
APP_FEATURE_INIT(Thread_example);

