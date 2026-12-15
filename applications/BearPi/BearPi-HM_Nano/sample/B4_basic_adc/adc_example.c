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
 * 案例名称：B4 基础外设——ADC 采集电压
 * 案例功能：用 ADC（模数转换器）读取按键脚上的电压，
 *           串口每 1 秒打印一次电压值：
 *   - 不按 F1 键：上拉电阻把引脚拉到约 3.3V
 *   - 按住 F1 键：按键把引脚接地 → 电压变 0V
 *
 * 核心知识点：
 *   1. ADC（Analog-to-Digital Converter）模数转换：
 *      把连续的模拟电压"量化"成数字值。
 *      对比 GPIO 数字信号（只有 0/1 两态），
 *      ADC 能读出 0~3.3V 之间的连续任意值
 *   2. 分辨率 12 位：满量程分成 2^12 = 4096 个台阶
 *   3. AdcRead 五参数：通道/缓冲区/平均模式/电流偏置/超时
 *   4. 电压换算公式：data × 1.8 × 4 / 4096
 *      （原始值 × 参考电压 × 分压系数 ÷ 满量程）
 *   5. 8 次采样取平均：ADC 抗干扰的常用工程手段
 * ============================================================
 */

#include <stdio.h>      /* printf() 标准输入输出 */
#include <string.h>     /* 字符串处理（本例未直接使用，保留为模板） */
#include <unistd.h>     /* usleep() 微秒延时 */
#include <math.h>       /* 数学库（本例保留，未直接使用） */

#include "ohos_init.h"  /* APP_FEATURE_INIT 宏：登记应用初始化入口函数 */
#include "cmsis_os2.h"  /* CMSIS-RTOS2 标准接口：osThreadNew 等 */
#include "wifiiot_gpio_ex.h"  /* GPIO 扩展接口：IoSetPull 上下拉 */
#include "wifiiot_errno.h"    /* 错误码定义：WIFI_IOT_SUCCESS 等 */
#include "wifiiot_adc.h"      /* ADC 接口：AdcRead 等 */

/* 线程栈大小：8KB（有 printf 和浮点运算，栈给足） */
#define ADC_TASK_STACK_SIZE 1024 * 8
/* 线程优先级：24 */
#define ADC_TASK_PRIO 24

/***** 获取电压值函数 *****/
/*
 * GetVoltage()：采样一次 ADC 并换算成实际电压（单位 V）
 * 返回值：float 电压值，如 3.283 表示 3.283V
 */
static float GetVoltage(void)
{
    unsigned int ret;
    unsigned short data;    /* 12 位采样原始值（0~4095） */

    /* AdcRead 五参数逐一看：
     *   参数1：WIFI_IOT_ADC_CHANNEL_5 —— ADC 通道 5
     *          （ADC 有自己的通道编号体系，与 GPIO 编号不同，
     *            通道 5 对应按键 F1 所在的引脚）
     *   参数2：&data —— 采样结果存到这里（12 位原始值）
     *   参数3：WIFI_IOT_ADC_EQU_MODEL_8 —— 8 次采样取平均
     *          （连续采 8 次求平均，抑制随机干扰——抗干扰的工程手段）
     *   参数4：WIFI_IOT_ADC_CUR_BAIS_DEFAULT —— 电流偏置（默认设置）
     *   参数5：0xff —— 超时时间 */
    ret = AdcRead(WIFI_IOT_ADC_CHANNEL_5, &data, WIFI_IOT_ADC_EQU_MODEL_8, WIFI_IOT_ADC_CUR_BAIS_DEFAULT, 0xff);
    if (ret != WIFI_IOT_SUCCESS)
    {
        printf("ADC Read Fail\n");
    }

    /* 电压换算公式逐项拆：
     *   实际电压 = data × 1.8 × 4 / 4096
     *     ├─ data：12 位原始值（0~4095），占满量程的 data/4096
     *     ├─ 1.8：ADC 参考电压 1.8V（采样电路的满量程）
     *     ├─ ×4：板子上 ADC 输入有 4:1 分压电阻，
     *     │       采样电路看到的电压 = 实际电压 ÷ 4，
     *     │       所以实际电压 = 采样电压 × 4
     *     └─ 4096：12 位 ADC 的满量程台阶数（2 的 12 次方）
     * 例：data=2048（半量程）→ 2048/4096 × 1.8 × 4 = 3.6V */
    return (float)data * 1.8 * 4 / 4096.0;
}

/***** ADC 采样线程 *****/
/*
 * ADCTask：每 1 秒采样一次并打印电压
 *   不按键时上拉电阻保持引脚约 3.3V；按住 F1 时引脚接地变 0V
 */
static void ADCTask(void)
{
    float voltage;

    //上拉，让按键未按下时GPIO_11保持高电平状态
    /* 给 GPIO_11（按键脚）配上拉电阻（与 B2 按键同理）：
     *   - 松键：上拉电阻把引脚稳定拉到 3.3V → ADC 读到高电压
     *   - 按键：按键把引脚短路到地 → ADC 读到 0V
     * 这样"按不按键"就变成了电压的连续读数变化 */
    IoSetPull(WIFI_IOT_IO_NAME_GPIO_11, WIFI_IOT_IO_PULL_UP);

    while (1)
    {
        printf("=======================================\r\n");
        printf("***************ADC_example*************\r\n");
        printf("=======================================\r\n");

        //获取电压值
        /* 采样一次并换算成电压，%.3f 保留 3 位小数 */
        voltage = GetVoltage();
        printf("vlt:%.3fV\n", voltage);

        //延时1s
        /* 睡 1 秒再采下一次（阻塞延时，CPU 让给其他任务） */
        usleep(1000000);
    }
}

/***** 入口函数 *****/
/*
 * ADCExampleEntry()：创建 ADCTask 线程
 *   - 由 APP_FEATURE_INIT 登记，系统启动阶段自动调用
 */
static void ADCExampleEntry(void)
{
    osThreadAttr_t attr;

    attr.name = "ADCTask";                  /* 线程名 */
    attr.attr_bits = 0U;                    /* 附加属性位：默认 */
    attr.cb_mem = NULL;                     /* TCB 内存：内核自动分配 */
    attr.cb_size = 0U;                      /* 控制块大小：忽略 */
    attr.stack_mem = NULL;                  /* 栈内存：内核自动分配 */
    attr.stack_size = ADC_TASK_STACK_SIZE;  /* 栈大小：8KB（printf+浮点运算需要） */
    attr.priority = ADC_TASK_PRIO;          /* 优先级：24 */

    if (osThreadNew((osThreadFunc_t)ADCTask, NULL, &attr) == NULL)
    {
        printf("[ADCExample] Falied to create ADCTask!\n");
    }
}

/*
 * 将 ADCExampleEntry 登记到系统的"应用特性初始化"阶段：
 * 系统启动到 app.feature 阶段时自动调用（只执行一次）
 */
APP_FEATURE_INIT(ADCExampleEntry);
