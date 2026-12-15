# C 系列学习笔记总览

C 系列是 **E53 传感器/执行器案例**，可以看成 B 系列零件的“产品化组装”：

```text
B1 GPIO 输出/输入  ─┐
B3 PWM             ─┼─► C 系列：初始化引脚 → 读传感器 → 换算物理量 → 判断阈值 → 控制执行器
B4 ADC             ─┤
B5 I2C             ─┘
```

C1 已单独整理，本文档是 C2～C6 的索引和横向对比；每个案例的详细笔记见对应文件。

## 一、C1～C6 一览

| 案例 | 扩展板 | 传感器/执行器 | 总线/引脚 | 核心知识点 |
|---|---|---|---|---|
| [C1](C1.md) | E53_SF1 | MQ2 烟雾 + 蜂鸣器 | ADC6；GPIO8/PWM1 | 分压反推内阻、幂函数浓度换算、校准 R0 |
| [C2](C2.md) | E53_IA1 | SHT30 温湿度、BH1750 光照、电机、补光灯 | I2C1（GPIO0/1）；GPIO8/14 | I2C 多从机、CRC 校验、传感器公式、阈值控制 |
| [C3](C3.md) | E53_SC1 | BH1750 光照、LED | I2C1（GPIO0/1）；GPIO7 | 单传感器最小系统、光照换算、LED 控制 |
| [C4](C4.md) | E53_SC2 | MPU6050 加速度/温度、双 LED | I2C1（GPIO0/1）；GPIO7/8 | 寄存器读写、16 位有符号数、倾角/震动判断 |
| [C5](C5.md) | E53_IS1 | 人体红外、蜂鸣器 | GPIO7 输入中断；GPIO8/PWM1 | GPIO 中断、回调、事件标志、ISR 只做短事 |
| [C6](C6.md) | E53_IA1 + 护花使者 | 土壤湿度、空气温湿度、光照、水泵、风扇、补光 | ADC6；I2C0（GPIO9/10）；I2C1（GPIO0/1）；GPIO5/8/14 | 双扩展板引脚冲突、双 I2C、执行器极性 |

## 二、C 系列的统一套路

每个 C 案例基本都遵循同一个骨架：

```c
APP_FEATURE_INIT(ExampleEntry);
  └─ 创建 Example_Task（8KB 栈，优先级 25）
       ├─ XXX_Init()        初始化 GPIO / I2C / PWM / ADC
       └─ while (1) {
              XXX_Read_Data()   读原始数据
              换算成物理量      电压 / ppm / lux / ℃ / % / g
              阈值判断
              XXX_StatusSet()   控制灯 / 电机 / 蜂鸣器
              usleep(1000000)   1 秒后再读
          }
```

理解 C 系列，重点不是背每个 API，而是记住这四层：

1. **引脚层**：`IoSetFunc` 把 GPIO 拨到普通 GPIO、I2C、PWM、ADC 身份；
2. **总线层**：I2C 读写寄存器、ADC 读电压、GPIO 读电平/中断；
3. **换算层**：原始值 → 物理量（公式、CRC、字节序、有符号数）；
4. **业务层**：阈值判断、执行器控制、延时/线程。

## 三、C 系列共用的引脚

| 功能 | 引脚 | 出现案例 |
|---|---|---|
| I2C1 SDA/SCL | GPIO0/GPIO1 | C2、C3、C4、C6 |
| I2C0 SDA/SCL | GPIO10/GPIO9 | C6 |
| E53 LED/继电器 | GPIO7 | C3、C4、C5 输入 |
| E53 电机/蜂鸣器 | GPIO8 | C1、C2、C4、C5、C6 |
| E53 补光灯 | GPIO14 | C2、C6 |
| ADC6 | GPIO13 | C1、C6 |
| 抽水电机 | GPIO5 | C6 |

> 注意：同一块 BearPi 上不要同时插两个占用同一引脚的 E53 板。C6 是“双扩展板”特例，必须按教程改线/改 I2C。

## 四、C 系列的编译方式

以 C2 为例：

1. 打开 `applications/BearPi/BearPi-HM_Nano/sample/BUILD.gn`；
2. 只保留一个 C 目标，例如：

```gn
"C2_e53_ia1_temp_humi_pls:e53_ia1_example",
```

3. 编译：

```bash
python build.py BearPi-HM_Nano
```

4. 烧录 `out/BearPi-HM_Nano/Hi3861_wifiiot_app_allinone.bin`；
5. 串口 115200，按 RESET 看日志。

C6 的目标名是：

```gn
"C6_e53_flower_ia1:e53_flower_ia1_example",
```

C6 默认没有写进 `sample/BUILD.gn`，需要自己加。

## 五、建议阅读顺序

```text
C1 烟雾（ADC + 蜂鸣器）
  → C3 光照（最小 I2C 系统）
  → C2 温湿度 + 光照 + 执行器（I2C 多从机）
  → C4 加速度（寄存器读写 + 有符号数）
  → C5 人体红外（GPIO 中断 + 事件标志）
  → C6 双扩展板（引脚冲突 + 双 I2C + 综合业务）
```

C6 是 C 系列的“综合关”，建议先把 C2、C3、C4、C5 单独跑通，再动双扩展板。
