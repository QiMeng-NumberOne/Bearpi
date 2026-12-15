# BearPi-HM Nano 项目代码梳理与二次开发手册

> 适用仓库：`D:\MyProject\bearpi\bearpi-hm_nano`（Gitee `bearpi/bearpi-hm_nano` 快照）
>
> 阅读范围：以应用层 `applications/BearPi/BearPi-HM_Nano` 的 30+ 个示例、驱动、头文件和构建脚本为主；向下追溯到 Hi3861 的 `app_main`、OpenHarmony 启动框架、WiFi/GPIO/I2C/UART/ADC/PWM/Flash 接口、Flash 分区表和链接脚本。OpenHarmony 其余内核与服务代码不逐行展开，只说明与本板业务相关的启动链路。
>
> 结论先行：这是 **OpenHarmony 1.0 + LiteOS-M + Hi3861 的 C 语言工程**，不是 DevEco/ArkTS 应用工程；所有示例通过 `APP_FEATURE_INIT()` 注册，系统启动时自动执行，示例本身没有 `main()`。同一固件一次只能启用一个示例，切换示例改 `sample/BUILD.gn` 后重新编译。

---

## 目录

1. [项目简介与功能范围](#1-项目简介与功能范围)
2. [小熊派硬件资源占用](#2-小熊派硬件资源占用)
3. [编译、烧录与调试环境](#3-编译烧录与调试环境)
4. [整体文件结构与文件分工](#4-整体文件结构与文件分工)
5. [程序运行流程](#5-程序运行流程)
6. [外设驱动清单与驱动逻辑](#6-外设驱动清单与驱动逻辑)
7. [关键变量、宏定义与中断/回调](#7-关键变量宏定义与中断回调)
8. [已发现的问题与二次开发风险](#8-已发现的问题与二次开发风险)
9. [预留接口与可扩展点位](#9-预留接口与可扩展点位)
10. [快速排障清单](#10-快速排障清单)

---

## 1. 项目简介与功能范围

### 1.1 项目定位

本仓库是 **BearPi-HM Nano（小熊派鸿蒙季）** 的完整 OpenHarmony 1.0 源码树，主控为海思 **Hi3861V100**（RISC-V，160 MHz，Wi-Fi SoC）。应用层位于：

```text
applications/BearPi/BearPi-HM_Nano/
├── docs/       原理图、芯片手册、E53 原理图、课程 PPT、快速上手文档
└── sample/     30+ 个可切换的示例工程
```

`sample/BUILD.gn` 是“示例选择器”：只把 `features` 中未注释的一项编进固件。当前源码默认启用的是 **D1 Wi-Fi AP 热点**：

```gn
"D1_iot_wifi_ap:wifi_ap"
```

其余示例全部被注释。**注意：`out/BearPi-HM_Nano/` 里的现成固件并不是 D1，而是上一次 B2 按键示例的构建产物**（`out/BearPi-HM_Nano/build.log:7` 编译的是 `B2_basic_button/button_example.o`，`:552` 显示 `BUILD SUCCESS`）。因此直接烧录 `out/` 里的 `allinone.bin` 会得到 B2 的行为，不是当前源码选择的 D1。烧录前必须重新编译。

### 1.2 功能矩阵

示例按 A/B/C/D/Z 五类组织，覆盖“内核 → 基础外设 → E53 传感器 → 网络/云平台 → 开发者贡献”：

| 类别 | 编号 | 功能 | 关键外设/协议 |
|---|---|---|---|
| 内核 | A1 | 线程创建、挂起、恢复、终止、优先级 | CMSIS-RTOS2 线程 |
| 内核 | A2 | 软件定时器创建/停止/重启/删除 | `osTimer*` |
| 内核 | A3 | 事件标志“任一/全部”等待（扩展实验） | `osEventFlags*` |
| 内核 | A4 | 互斥锁与优先级继承 | `osMutex*` |
| 内核 | A5 | 信号量演示优先级翻转（扩展实验） | `osSemaphore*` |
| 内核 | A6 | 消息队列 | `osMessageQueue*` |
| 基础 | B1 | GPIO 输出，LED 闪烁 | GPIO2 |
| 基础 | B2 | 按键中断控制 LED | GPIO11/12 下降沿中断 |
| 基础 | B3 | PWM 呼吸灯 | GPIO2 复用 PWM2 |
| 基础 | B4 | ADC 读取 F1 按键电压 | ADC 通道 5 |
| 基础 | B5 | I2C 读写板载 NFC，写入文本/网址 | I2C1，NT3H1201 |
| 基础 | B6 | UART1 自发自收 | UART1，9600 8N1 |
| E53 | C1 | 烟雾传感器 MQ2 + 蜂鸣器 | ADC6、PWM1 |
| E53 | C2 | 温湿度 SHT30 + 光照 BH1750 + 电机/LED | I2C1、GPIO8/14 |
| E53 | C3 | 光照 BH1750 + LED | I2C1、GPIO7 |
| E53 | C4 | 六轴 MPU6050 + 双 LED | I2C1、GPIO7/8 |
| E53 | C5 | 人体红外 + 蜂鸣器 | GPIO7 上升沿中断、PWM1 |
| E53 | C6 | “护花使者”双 E53：土壤湿度 + SHT30 + BH1750 + 水泵/风扇/补光 | ADC6、I2C0、I2C1、GPIO5/8/14 |
| 物联网 | D1 | Wi-Fi AP 热点 + DHCP + UDP 回显 | Wi-Fi AP、lwIP、Socket |
| 物联网 | D2 | Wi-Fi STA 扫描/连接/ DHCP | Wi-Fi STA、lwIP |
| 物联网 | D3 | UDP 客户端 | Socket UDP |
| 物联网 | D4 | TCP 服务端 | Socket TCP |
| 物联网 | D5 | Paho-MQTT 客户端 | MQTT 3.1.1 |
| 物联网 | D6 | 华为 IoTDA（OceanConnect）属性上报/命令下发 | Paho + 自定义 profile |
| 物联网 | D7 | 中国移动 OneNET MQTT | OneNET `$dp` |
| 物联网 | D8 | 智慧烟感（华为云） | E53_SF1 + IoTDA |
| 物联网 | D9 | 智慧路灯（华为云） | E53_SC1 + IoTDA |
| 物联网 | D10 | 智慧井盖（华为云） | E53_SC2 + IoTDA |
| 物联网 | D11 | 智慧人体感应（华为云） | E53_IS1 + IoTDA |
| 物联网 | D12 | 智慧农业（华为云） | E53_IA1 + IoTDA |
| 物联网 | D13 | 智慧物流 GPS（华为云） | E53_ST1 + UART1 |
| 开发者 | Z1 | Hi3861 UART1 带超时收发 | `hi_uart_*` |
| 开发者 | Z2 | 内部 Flash 读写测试 | `FlashRead/FlashWrite` |
| 模板 | Zx | 开发者贡献模板（不参与构建，代码不完整） | — |
| 入门 | my_first_app | Hello World | `SYS_RUN` |

### 1.3 重要事实

- **没有 `main()`**：业务入口由 `APP_FEATURE_INIT()` 登记到 `.zinitcall.app.feature2.init` 段，系统启动到应用特性阶段时统一调用；`my_first_app` 用的是更早的 `SYS_RUN()`。
- **不是“一个固件同时跑 30 个功能”**：示例之间大量复用 GPIO7/8/14、I2C1、ADC6、PWM1，同时启用会互相覆盖，必须一次只选一个。
- **示例代码存在“教学注释 + 扩展实验”混合**：A1/A2/A3/A5 已不是最原始的示例，A3/A5 被改成扩展演示；C1/C2/C3 等驱动中有不少注释与实际引脚不符（见第 8 节）。
- **两套云接入栈**：D6/D7 在示例目录内自带 MQTT 封装；D8–D13 使用 `third_party/iot_link` 的 `oc_mqtt_al` + `oc_mqtt_profile`。

---

## 2. 小熊派硬件资源占用

### 2.1 主控规格

| 项目 | 参数 |
|---|---|
| 芯片 | Hi3861V100 / Hi3861，QFN-32，5 mm × 5 mm |
| CPU | 32 位 RISC-V，最高 160 MHz |
| 存储 | SRAM 352 KB、ROM 288 KB、片内 Flash 2 MB |
| Wi-Fi | 2.4 GHz，IEEE 802.11 b/g/n，STA + AP，AP 最多 6 个 STA |
| GPIO | 15 个（GPIO0–GPIO14） |
| ADC | 7 路（通道 0–6 可用，通道 7 为边界） |
| PWM | 6 路（PWM0–PWM5） |
| I2C | 2 路（I2C0/I2C1） |
| UART | 3 路（UART0/UART1/UART2） |
| SPI | 2 路（SPI0/SPI1） |
| 其他 | 1 路 SDIO、1 路 I2S、内置 PA/LNA |
| 供电 | 2.3–3.6 V；IO 支持 1.8 V/3.3 V |

来源：`applications/BearPi/BearPi-HM_Nano/docs/quick-start/BearPi-HM_Nano开发板介绍.md:44-56`，以及根目录 `README.md:17-24`。

### 2.2 板载资源

| 资源 | 说明 | 代码中的使用 |
|---|---|---|
| 红色 LED | 接 GPIO2，高电平点亮 | B1/B2/B3 |
| 用户按键 F1 | 接 GPIO11，外部上拉，按下接地，下降沿 | B2；B4 用 ADC5 读其电压 |
| 用户按键 F2 | 接 GPIO12，外部上拉，按下接地，下降沿 | B2 |
| NFC | NT3H1201（2K）I2C 标签 + 板载天线，7 位地址 0x55 | B5 |
| E53 接口 | 标准 10/20 pin 扩展口，含 I2C、UART、GPIO、ADC、3.3 V/5 V | C1–C6、D8–D13 |
| USB | Type-C，CH340 USB 转串口，用于供电/烧录/调试 | 全部 |
| 复位键 | RESET，烧录时按一下进入下载 | 烧录 |
| Wi-Fi | Hi3861 内置 | D1–D13 |

### 2.3 GPIO/外设占用总表

下表是“代码中实际出现”的占用，不是原理图全量引脚表；未列出的 GPIO 不一定引出到排针。

| 功能 | 引脚/通道 | 复用/方向 | 使用示例 | 说明 |
|---|---|---|---|---|
| 板载 LED | GPIO2 | GPIO 输出；B3 复用 PWM2 | B1、B2、B3 | 高电平点亮 |
| F1 按键 | GPIO11 | GPIO 输入，上拉，下降沿中断 | B2 | 同时是 ADC 通道 5 |
| F2 按键 | GPIO12 | GPIO 输入，上拉，下降沿中断 | B2 | — |
| NFC NT3H | GPIO0 = I2C1_SDA，GPIO1 = I2C1_SCL | I2C1，400 kbps | B5 | 7 位地址 0x55 |
| E53 LED_SW | GPIO7 | GPIO 输出 | C3、C4、D9、D10 | SC1 灯 / SC2 D1 |
| E53 INT | GPIO7 | GPIO 输入，上拉，上升沿中断 | C5、D11 | 人体红外输出 |
| E53 Motor_SW/蜂鸣器 | GPIO8 | GPIO 输出或 PWM1 | C1、C2、C5、C6、D8、D10、D11、D12、D13 | 蜂鸣器/电机/SC2 D2 |
| E53 LED（补光） | GPIO14 | GPIO 输出 | C2、C6、D12 | 高电平点亮 |
| E53 ADC6 | ADC 通道 6 | 模拟输入 | C1、C6、D8 | MQ2 / 土壤湿度 |
| E53 ADC2 | ADC 通道 2 | 模拟输入 | 未使用 | 预留 |
| E53 UART | GPIO5 = UART1_RXD，GPIO6 = UART1_TXD | UART1 | B6、D13、Z1 | 9600 或 115200 |
| I2C0 | GPIO9 = I2C0_SCL，GPIO10 = I2C0_SDA | I2C0，400 kbps | C6 | 花匠 SHT30 |
| 抽水电机 | GPIO5 | GPIO 输出，低电平有效 | C6 | 与 UART1_RXD 冲突 |
| 调试串口 | GPIO3 = UART0_TXD，GPIO4 = UART0_RXD | UART0，115200 8N1 | 所有示例的 `printf` | D13 把 GPIO4 设成普通输出 |
| 空闲 GPIO | GPIO13 | — | 未使用 | 芯片侧唯一完全未占用 |
| SPI | SPI0/SPI1 | — | 未使用 | SDK 可按需初始化 |
| I2S/SDIO | — | — | 未使用 | — |
| PWM0/3/4/5 | 可映射到 GPIO7/9、GPIO0/12、GPIO1、GPIO14 | — | 未使用 | 需要改引脚复用 |

关键复用枚举来自 `base/iot_hardware/interfaces/kits/wifiiot_lite/wifiiot_gpio_ex.h`：

- GPIO0 可作 `UART1_TXD`、`SPI1_CK`、`PWM3_OUT`、`I2C1_SDA` 等；
- GPIO1 可作 `UART1_RXD`、`SPI1_RXD`、`PWM4_OUT`、`I2C1_SCL` 等；
- GPIO2 可作 `UART1_RTS_N`、`SPI1_TXD`、`PWM2_OUT` 等；
- GPIO5 可作 `UART1_RXD`、`SPI0_CSN`、`PWM2_OUT`、`I2S0_MCLK` 等；
- GPIO8 可作 `UART1_RTS_N`、`SPI0_TXD`、`PWM1_OUT`、`I2S0_WS` 等；
- GPIO9/10 可作 I2C0、SPI0、SDIO、I2S0 等；
- GPIO14 可作 `UART0_RXD`、`PWM5_OUT`、`I2C0_SCL` 等。

> 结论：**GPIO2/7/8/14 是板载与 E53 的“黄金引脚”**，几乎所有案例都在这四根线上做文章；GPIO0/1 是 I2C1 固定搭配；GPIO11/12 被按键占用。二次开发选引脚时，先查这张表，再查 `wifiiot_gpio_ex.h` 的复用枚举。

### 2.4 E53 接口引脚

E53 标准接口（以 `docs/quick-start/BearPi-HM_Nano 护花使者案例教程（双扩展板集成方式）.md:25-35` 和 `B6_basic_uart/README.md:58-62` 为准）：

| E53 引脚 | 名称 | 方向 | 板上对应 |
|---|---|---|---|
| 1 | LED_SW | OUT | GPIO7 |
| 2 | INT | OUT | GPIO7（输入） |
| 3 | Motor_SW | OUT | GPIO8 |
| 4 | IIC_SCL | OUT/IN | GPIO1（I2C1_SCL） |
| 5 | IIC_SDA | OUT/IN | GPIO0（I2C1_SDA） |
| 6 | GND | PWR | GND |
| 7 | V3.3 | PWR | 3.3 V |
| 8 | GND | PWR | GND |
| 9 | V5.0 | PWR | 5 V |
| 18 | UART_TXD | OUT | GPIO6（UART1_TXD） |
| 19 | UART_RXD | IN | GPIO5（UART1_RXD） |
| 其他 | ADC6 / ADC2 | 模拟 | ADC 通道 6 / 2 |

> 注意：E53 的 UART 与“花匠”的抽水电机都落在 GPIO5；`C6` 把 GPIO5 配成普通输出后，UART1 的 RX 就失效了。这是双扩展板集成的典型冲突点。

### 2.5 资源冲突矩阵（重点）

| 冲突 | 涉及示例 | 说明 |
|---|---|---|
| GPIO2：LED vs PWM2 | B1/B2 vs B3 | 同一根引脚，功能不同，不能同时用 |
| GPIO7：LED 输出 vs 红外输入 | C3/C4/D9/D10 vs C5/D11 | 方向相反，不能同时用 |
| GPIO8：蜂鸣器 PWM vs 电机/LED | C1/C5/D8/D11/D13 vs C2/C4/C6/D10/D12 | 同一引脚不同执行器 |
| GPIO14：补光灯 / PWM5 / UART0_RXD 复用 | C2/C6/D12 | 当前 UART0 默认在 GPIO4，GPIO14 仅在被重映射时才与调试串口冲突；做补光灯时不要再把 GPIO14 切到 UART0 |
| GPIO5：抽水电机 vs UART1_RXD | C6 vs B6/D13/Z1 | C6 把 GPIO5 拉成输出，UART1 收不到数据 |
| GPIO4：UART0_RXD vs D13 输出 | 所有调试串口 vs D13 | D13 把 GPIO4 设为普通输出并拉低，调试串口“能打印但不能收” |
| I2C1：NFC vs E53 传感器 | B5 vs C2/C3/C4/C6/D6/D7/D8–D13 | 同一条 I2C1 总线，地址不同可以共存，但不要同时初始化成不同速率/模式 |
| ADC6：MQ2 vs 土壤 | C1/D8 vs C6 | 同一通道，接不同扩展板 |
| UART1：GPS vs AT 命令口 | D13 vs 系统 `peripheral_init` | 系统启动时先把 UART1 初始化为 115200 的 AT 口，D13 再改成 9600 |

### 2.6 Flash 分区（2 MB）

默认分区表在 `vendor/hisi/hi3861/hi3861/platform/system/partition_table/flash_partition_table.c:25-52`。如果工厂 NV 区里存了分区表，则以工厂表为准；下面是默认值：

| 分区 | 起始地址 | 大小 | 用途 |
|---|---:|---:|---|
| BOOT | 0x000000 | 0x8000（32 KB） | Boot |
| FACTORY_NV | 0x008000 | 0x2000（8 KB） | 工厂 NV |
| NORMAL_NV | 0x00A000 | 0x2000（8 KB） | 普通 NV |
| NORMAL_NV_BACKUP | 0x00C000 | 0x1000（4 KB） | NV 备份 |
| KERNEL_A | 0x00D000 | 0xE4000（912 KB） | 内核 A |
| KERNEL_B | 0x0F1000 | 0xF2000（968 KB） | 内核 B |
| HILINK | 0x1E3000 | 0x2000（8 KB） | HiLink |
| FILE_SYSTEM | 0x1E5000 | 0xB000（44 KB） | 文件系统 |
| USER_RESERVE | 0x1F0000 | 0x5000（20 KB） | 用户保留 |
| HILINK_PKI | 0x1F5000 | 0x2000（8 KB） | HiLink PKI |
| CRASH_INFO | 0x1F7000 | 0x1000（4 KB） | 死机信息 |
| BOOT_BACK | 0x1F8000 | 0x8000（32 KB） | Boot 备份 |

`Z2_hi3861_flash_ylc` 的写法是：

```c
FlashWrite(addr - 0x400000, len, buf, 1);
```

`FlashRead/FlashWrite` 的第一个参数是 **flashOffset**，不是 CPU 地址（`wifiiot_flash.h:49-74`）。Z2 把 `0x600000` 当作“CPU 地址”，减去 `0x400000` 后得到 `0x200000` 附近的偏移；`0x600000-200` 最终落在 `0x1FFF38`，已经在 **BOOT_BACK** 分区内。这样会破坏 boot 备份，二次开发不要照抄这个地址，建议改用 `USER_RESERVE`（0x1F0000，20 KB）并自己做磨损/校验。

---

## 3. 编译、烧录与调试环境

### 3.1 开发软件与工具链

| 环节 | 工具/版本 | 说明 |
|---|---|---|
| 编辑 | VS Code | Windows 端写代码，可通过 SFTP/Samba 同步到 Ubuntu |
| 编译主机 | Ubuntu 16.04 及以上 64 位，bash | OpenHarmony 1.0 的 GN/Ninja 构建 |
| 交叉编译器 | `gcc_riscv32` 7.3.0 | Hi3861 是 RISC-V；仅支持静态链接 libgcc |
| 构建工具 | Python 3.7+（推荐 3.8.5）、SCons 3.0.4+、GN、Ninja | `python build.py` 会调用 GN/Ninja/SCons |
| Python 包 | kconfiglib 13.2+、pycryptodome、six、ecdsa | 镜像签名、配置 |
| 串口 | CH340/CH341SER 驱动、MobaXterm/PuTTY | 调试串口 UART0，115200 8N1 |
| 烧录 | HiBurn（Windows） | 串口 921600，Auto burn |
| 抓包/网络调试 | 网络调试助手、MQTT.fx 等 | D1–D5 验证 |

### 3.2 芯片型号与产品配置

- 芯片：**Hi3861V100**（Hi3861 系列）。
- 产品配置：`build/lite/product/BearPi-HM_Nano.json:2-5`：
  - `board: hi3861v100`
  - `kernel: liteos_riscv`
  - `compiler: gcc`
- 平台配置：`build/lite/platform/hi3861v100_liteos_riscv/platform.json`。
- 应用组件：`//applications/BearPi/BearPi-HM_Nano/sample:app`（`BearPi-HM_Nano.json:10`）。

### 3.3 编译命令

在仓库根目录执行：

```bash
python build.py BearPi-HM_Nano
```

成功时日志出现 `BUILD SUCCESS`。产物目录：

```text
out/BearPi-HM_Nano/
├── Hi3861_wifiiot_app_allinone.bin   ← HiBurn 选这个
├── Hi3861_wifiiot_app_burn.bin
├── Hi3861_wifiiot_app_ota.bin
├── Hi3861_wifiiot_app_vercfg.bin
├── Hi3861_boot_signed.bin
├── Hi3861_boot_signed_B.bin
├── Hi3861_loader_signed.bin
├── Hi3861_wifiiot_app.map             ← 符号/段大小分析
├── Hi3861_wifiiot_app.asm             ← 反汇编
└── build.log
```

构建链路：

```text
build.py
  → build/lite/build.py
    → 读取 product JSON / platform JSON
    → GN 生成 build.ninja
    → Ninja 编译 OpenHarmony 各子系统
    → SCons 编译 Hi3861 SDK / 链接 / 签名
    → 生成 allinone.bin
```

示例的链接依赖：

| 示例 | 额外依赖 |
|---|---|
| A/B/C 系列 | 仅 CMSIS-RTOS2 + `wifiiot_lite` 外设接口（B5 额外带 NFC 源文件） |
| D1–D4 | lwIP/Socket（`lwip_sack`） |
| D5/D6/D7 | `//third_party/paho_mqtt:pahomqtt_static` + cJSON |
| D8–D13 | `//third_party/iot_link:iot_link`（内部再依赖 paho/mqtt_al/dtls_al/queue） |

### 3.4 烧录步骤（HiBurn）

1. Type-C 连接开发板，安装 CH340 驱动，确认 Windows 设备管理器出现 COM 口。
2. 打开 HiBurn，`Refresh`，选择 COM 口。
3. `Setting → Com settings`，波特率设为 **921600**。
4. `Select file` 选择 `out/BearPi-HM_Nano/Hi3861_wifiiot_app_allinone.bin`。
5. 勾选 `Auto burn`，点击 `Connect`。
6. 按一下开发板 `RESET`，等待下载。
7. 出现 `Execution Successful` 后点击 `Disconnect`。
8. 用 MobaXterm/PuTTY 打开同一 COM 口，**115200 8N1** 查看日志。

> 烧录前务必确认 `out/` 是最新构建。当前仓库的 `out/` 是 B2 的旧产物，见 1.1 节。

### 3.5 调试手段

| 手段 | 用途 |
|---|---|
| UART0 `printf` | 主调试通道，115200；所有示例的日志都从这里输出 |
| `out/.../Hi3861_wifiiot_app.map` | 查符号地址、段大小、库链接情况 |
| `out/.../Hi3861_wifiiot_app.asm` | 反汇编定位异常 PC |
| `out/.../build.log` | 查编译/链接/签名过程，确认实际参与编译的示例 |
| `hi_shell` / AT | 默认未启用；启用后与 UART1 复用，注意冲突 |
| 逻辑分析仪/示波器 | 测 PWM、I2C、UART 波形 |
| 万用表 | 测 E53 3.3 V/5 V、ADC 电压 |

---

## 4. 整体文件结构与文件分工

### 4.1 顶层目录

```text
bearpi-hm_nano/
├── applications/                 # 应用层，BearPi 示例都在这里
│   └── BearPi/BearPi-HM_Nano/
│       ├── docs/                 # 原理图、芯片手册、E53 原理图、PPT、快速上手
│       └── sample/               # 30+ 个示例 + BUILD.gn 选择器
├── base/                         # OpenHarmony 基础子系统
│   ├── startup/                  # 启动框架：HOS_SystemInit、bootstrap、syspara
│   ├── iot_hardware/             # wifiiot_lite 外设接口（GPIO/I2C/UART/ADC/PWM/Flash）
│   ├── hiviewdfx/                # hilog/hievent
│   ├── security/                 # hichainsdk、app_verify、crypto
│   └── global/                   # resmgr_lite
├── foundation/                   # 系统服务
│   ├── communication/            # wifi_lite、softbus_lite
│   └── distributedschedule/      # samgr_lite
├── kernel/liteos_m/              # LiteOS-M 内核 + CMSIS-RTOS2 适配
├── third_party/                  # paho_mqtt、cJSON、iot_link、lwIP、mbedtls、musl 等
├── utils/native/lite/            # kv_store、file、ohos_init.h
├── vendor/hisi/hi3861/           # Hi3861 SDK：boot、驱动、Wi-Fi、分区、链接脚本
├── build/lite/                   # GN/Ninja 构建框架、product/platform JSON
└── out/BearPi-HM_Nano/           # 构建产物（当前为旧 B2 构建）
```

### 4.2 应用层目录

```text
applications/BearPi/BearPi-HM_Nano/sample/
├── BUILD.gn                      # ★ 示例选择器：一次只取消注释一个
├── README.md                     # 示例总表
├── A1_kernal_thread/             # thread_example.c + BUILD.gn + README
├── A2_kernel_timer/
├── A3_kernel_event/
├── A4_kernel_mutex/
├── A5_kernel_semaphore/
├── A6_kernel_message/
├── B1_basic_led_blink/
├── B2_basic_button/
├── B3_basic_pwm_led/
├── B4_basic_adc/
├── B5_basic_i2c_nfc/             # i2c_example.c + nfc/ 驱动库
├── B6_basic_uart/
├── C1_e53_sf1_mq2/               # src/E53_SF1.c + include/E53_SF1.h + example
├── C2_e53_ia1_temp_humi_pls/
├── C3_e53_sc1_pls/
├── C4_e53_sc2_axis/
├── C5_e53_is1_infrared/
├── C6_e53_flower_ia1/            # src/flower.c + include/flower.h + example
├── D1_iot_wifi_ap/
...
├── D13_iot_cloud_oc_gps/         # src/E53_ST1.c + include/E53_ST1.h + example
├── Z1_hi3861_uart_ylc/
├── Z2_hi3861_flash_ylc/
├── Zx_Developer/                 # 模板，不参与构建
└── my_first_app/                 # Hello World
```

### 4.3 每个 `.c/.h` 的职责

#### A 系列（内核）

| 文件 | 职责 | 入口/关键点 |
|---|---|---|
| [thread_example.c](applications/BearPi/BearPi-HM_Nano/sample/A1_kernal_thread/thread_example.c) | 线程创建、挂起、恢复、终止 | `threadHi` 优先级 25，`threadLo` 24；`APP_FEATURE_INIT(Thread_example)` |
| [Timer_example.c](applications/BearPi/BearPi-HM_Nano/sample/A2_kernel_timer/Timer_example.c) | 两个周期软件定时器，含停止/重启/删除扩展 | `Timer1_Callback` 100 tick，`Timer2_Callback` 300 tick |
| [Event_example.c](applications/BearPi/BearPi-HM_Nano/sample/A3_kernel_event/Event_example.c) | 事件标志“任一/全部”扩展演示 | 4 个线程，`evtAny`/`evtAll`，bit0/bit1 |
| [Mutex_example.c](applications/BearPi/BearPi-HM_Nano/sample/A4_kernel_mutex/Mutex_example.c) | 互斥锁 + 优先级继承 | 高/中/低优先级 26/25/24，`mutex_id` |
| [Semaphore_example.c](applications/BearPi/BearPi-HM_Nano/sample/A5_kernel_semaphore/Semaphore_example.c) | 信号量 + 优先级翻转演示 | `sem1` 最大 1 初始 1；低 24、中 26、高 27 |
| [Message_example.c](applications/BearPi/BearPi-HM_Nano/sample/A6_kernel_message/Message_example.c) | 消息队列，传递结构体 | 16 个消息，`MSGQUEUE_OBJ_t`，两个线程 |
| `BUILD.gn` | 编译为 `libthread_example.a` 等 | 每个目录一个 `static_library` |

#### B 系列（基础外设）

| 文件 | 职责 | 关键点 |
|---|---|---|
| [led_example.c](applications/BearPi/BearPi-HM_Nano/sample/B1_basic_led_blink/led_example.c) | GPIO2 输出闪烁 | 1 s 高/1 s 低；线程栈 512 |
| [button_example.c](applications/BearPi/BearPi-HM_Nano/sample/B2_basic_button/button_example.c) | GPIO11/12 下降沿中断控制 LED | `F1_Pressed` 点亮，`F2_Pressed` 熄灭 |
| [pwm_example.c](applications/BearPi/BearPi-HM_Nano/sample/B3_basic_pwm_led/pwm_example.c) | GPIO2 复用 PWM2，占空比 0→100% | `PwmStart(PWM2, i, 40000)`，每档 1 s |
| [adc_example.c](applications/BearPi/BearPi-HM_Nano/sample/B4_basic_adc/adc_example.c) | ADC5 读 F1 电压 | `data * 1.8 * 4 / 4096`，8 次平均 |
| [i2c_example.c](applications/BearPi/BearPi-HM_Nano/sample/B5_basic_i2c_nfc/i2c_example.c) | I2C1 初始化 + 写 NFC 文本/网址 | `storeText`、`storeUrihttp` |
| [B5 nfc/NT3H.c](applications/BearPi/BearPi-HM_Nano/sample/B5_basic_i2c_nfc/nfc/NT3H.c) | NT3H 底层 I2C 读写、页读写、头/配置/ SRAM | `readTimeout`/`writeTimeout`，写后 300 ms 延时 |
| [B5 nfc/NT3H.h](applications/BearPi/BearPi-HM_Nano/sample/B5_basic_i2c_nfc/nfc/NT3H.h) | NT3H 地址/页/错误码/NDEF 数据结构 | 0x55；`NFC_PAGE_SIZE=16`；`RecordPosEnu` |
| [B5 nfc/nfc.c](applications/BearPi/BearPi-HM_Nano/sample/B5_basic_i2c_nfc/nfc/nfc.c) | 上层 API：`storeText`、`storeUrihttp` | 组装 `NDEFDataStr` 后调 `NT3HwriteRecord` |
| [B5 nfc/ndef/ndef.c](applications/BearPi/BearPi-HM_Nano/sample/B5_basic_i2c_nfc/nfc/ndef/ndef.c) | NDEF 记录写入：首条/追加/中间/末条 | `firstRecord`、`addRecord`、`writeUserPayload` |
| [B5 nfc/ndef/ndef.h](applications/BearPi/BearPi-HM_Nano/sample/B5_basic_i2c_nfc/nfc/ndef/ndef.h) | `NT3HwriteRecord` 声明 | — |
| [B5 nfc/ndef/rtd/nfcForum.c](applications/BearPi/BearPi-HM_Nano/sample/B5_basic_i2c_nfc/nfc/ndef/rtd/nfcForum.c) | NDEF 记录头/Text/URI 负载编码 | `composeRtdText`、`composeRtdUri`、MB/ME 位 |
| [B5 nfc/ndef/rtd/nfcForum.h](applications/BearPi/BearPi-HM_Nano/sample/B5_basic_i2c_nfc/nfc/ndef/rtd/nfcForum.h) | NDEF 头/记录结构、位掩码 | `NDEF_START_BYTE=0x03`，`NDEF_END_BYTE=0xFE` |
| [B5 nfc/ndef/rtd/rtdText.c](applications/BearPi/BearPi-HM_Nano/sample/B5_basic_i2c_nfc/nfc/ndef/rtd/rtdText.c) | Text RTD 准备（en 语言） | `prepareText` |
| [B5 nfc/ndef/rtd/rtdText.h](applications/BearPi/BearPi-HM_Nano/sample/B5_basic_i2c_nfc/nfc/ndef/rtd/rtdText.h) | Text RTD 类型 | `RtdTextTypeStr` |
| [B5 nfc/ndef/rtd/rtdUri.c](applications/BearPi/BearPi-HM_Nano/sample/B5_basic_i2c_nfc/nfc/ndef/rtd/rtdUri.c) | URI RTD 准备（http://www.） | `prepareUrihttp` |
| [B5 nfc/ndef/rtd/rtdUri.h](applications/BearPi/BearPi-HM_Nano/sample/B5_basic_i2c_nfc/nfc/ndef/rtd/rtdUri.h) | URI 前缀枚举/结构 | `UriTypeE` |
| [B5 nfc/ndef/rtd/rtdTypes.h](applications/BearPi/BearPi-HM_Nano/sample/B5_basic_i2c_nfc/nfc/ndef/rtd/rtdTypes.h) | Text/URI 联合类型 | `RTD_TEXT='T'`，`RTD_URI='U'` |
| [uart_example.c](applications/BearPi/BearPi-HM_Nano/sample/B6_basic_uart/uart_example.c) | UART1 自发自收 | 9600 8N1；TX/RX 短接；1 s 一次 |

> B5 的 `BUILD.gn` 实际引用的是 `nfc/ndef/...`，不是 `nfc/def/...`；某些文件浏览器/工具会把中间目录显示成 `def`，以 `BUILD.gn:16-22` 为准。

#### C 系列（E53 传感器/执行器）

| 文件 | 职责 | 关键点 |
|---|---|---|
| [E53_SF1.h](applications/BearPi/BearPi-HM_Nano/sample/C1_e53_sf1_mq2/include/E53_SF1.h) | 烟雾板 API/状态枚举 | `Init_E53_SF1`、`Get_MQ2_PPM`、`Beep_StatusSet` |
| [E53_SF1.c](applications/BearPi/BearPi-HM_Nano/sample/C1_e53_sf1_mq2/src/E53_SF1.c) | MQ2 ADC 采样、RS/R0 换算、PPM、蜂鸣器 PWM | ADC6；PWM1 GPIO8；`CAL_PPM=20`、`RL=1` |
| [e53_sf1_example.c](applications/BearPi/BearPi-HM_Nano/sample/C1_e53_sf1_mq2/e53_sf1_example.c) | 1 s 读 PPM，>16 开蜂鸣器 | 开机 1 s 校准 |
| [E53_IA1.h](applications/BearPi/BearPi-HM_Nano/sample/C2_e53_ia1_temp_humi_pls/include/E53_IA1.h) | 温湿度/光照板 API/数据结构 | `SHT30_Addr=0x44`、`BH1750_Addr=0x23` |
| [E53_IA1.c](applications/BearPi/BearPi-HM_Nano/sample/C2_e53_ia1_temp_humi_pls/src/E53_IA1.c) | SHT30 CRC/温湿度换算、BH1750 读光、电机/LED | I2C1；GPIO8 电机、GPIO14 灯 |
| [e53_ia1_example.c](applications/BearPi/BearPi-HM_Nano/sample/C2_e53_ia1_temp_humi_pls/e53_ia1_example.c) | 1 s 读三参数，光照<20 开灯，湿度>70 或温度>35 开电机 | 全局 `E53_IA1_Data` |
| [E53_SC1.h](applications/BearPi/BearPi-HM_Nano/sample/C3_e53_sc1_pls/include/E53_SC1.h) | 光照板 API | `E53_SC1_Read_Data` |
| [E53_SC1.c](applications/BearPi/BearPi-HM_Nano/sample/C3_e53_sc1_pls/src/E53_SC1.c) | BH1750 初始化/读值、GPIO7 灯 | I2C1 400 kbps |
| [e53_sc1_example.c](applications/BearPi/BearPi-HM_Nano/sample/C3_e53_sc1_pls/e53_sc1_example.c) | 1 s 读 Lux，<20 开灯 | — |
| [E53_SC2.h](applications/BearPi/BearPi-HM_Nano/sample/C4_e53_sc2_axis/include/E53_SC2.h) | MPU6050 寄存器/API/数据结构 | 0x68；加速度 0x3B、温度 0x41、WHO_AM_I 0x75 |
| [E53_SC2.c](applications/BearPi/BearPi-HM_Nano/sample/C4_e53_sc2_axis/src/E53_SC2.c) | MPU6050 初始化/读加速度/温度、双 LED | I2C1；GPIO7/8；量程 ±16 g |
| [e53_sc2_example.c](applications/BearPi/BearPi-HM_Nano/sample/C4_e53_sc2_axis/e53_sc2_example.c) | 1 s 读数据，±100 阈值判断倾斜，切换 LED | 首次读值作为基准 |
| [E53_IS1.h](applications/BearPi/BearPi-HM_Nano/sample/C5_e53_is1_infrared/include/E53_IS1.h) | 人体红外 API/回调类型 | `E53_IS1_CallbackFunc` |
| [E53_IS1.c](applications/BearPi/BearPi-HM_Nano/sample/C5_e53_is1_infrared/src/E53_IS1.c) | GPIO7 上升沿中断注册、蜂鸣器 PWM1 | 回调由上层传入 |
| [e53_is1_example.c](applications/BearPi/BearPi-HM_Nano/sample/C5_e53_is1_infrared/e53_is1_example.c) | 中断置事件位，线程等事件后蜂鸣 300 tick | `evt_id`、`FLAGS_MSK1` |
| [flower.h](applications/BearPi/BearPi-HM_Nano/sample/C6_e53_flower_ia1/include/flower.h) | 花匠数据结构/API | Lux/Smo/Humidity/Temperature |
| [flower.c](applications/BearPi/BearPi-HM_Nano/sample/C6_e53_flower_ia1/src/flower.c) | 双 I2C：I2C0 SHT30、I2C1 BH1750；ADC6 土壤；GPIO5 水泵、GPIO8 风扇、GPIO14 补光 | 水泵低电平有效 |
| [e53_flower_ia1_example.c](applications/BearPi/BearPi-HM_Nano/sample/C6_e53_flower_ia1/e53_flower_ia1_example.c) | 1 s 读四参数，温度>10 开风扇 | 只控制风扇，水泵/补光未闭环 |

> C6 的 `BUILD.gn` 目标名是 `e53_flower_ia1_example`，但 `sample/BUILD.gn` 里根本没有 C6 这一行；要编译 C6，需要手动加：
> `"C6_e53_flower_ia1:e53_flower_ia1_example"`。

#### D 系列（网络与云）

| 文件 | 职责 | 关键点 |
|---|---|---|
| [wifi_ap.c](applications/BearPi/BearPi-HM_Nano/sample/D1_iot_wifi_ap/wifi_ap.c) | AP 热点 + DHCP 服务 + UDP 8888 回显 | SSID `BearPi`，密码 `0987654321`，信道 7，IP 192.168.1.1 |
| [wifi_sta_connect.c](applications/BearPi/BearPi-HM_Nano/sample/D2_iot_wifi_sta_connect/wifi_sta_connect.c) | STA 扫描/匹配/连接/DHCP | 目标 `BearPi`/`0987654321`；超时 15 s |
| [udp_client_demo.c](applications/BearPi/BearPi-HM_Nano/sample/D3_iot_udp_client/udp_client_demo.c) | UDP 客户端 | 服务器 192.168.0.175:8888，10 s 一次 |
| [wifi_connect.c](applications/BearPi/BearPi-HM_Nano/sample/D3_iot_udp_client/src/wifi_connect.c) | 通用 STA 连接函数 `WifiConnect(ssid, psk)` | D3/D4/D5/D6/D7/D8–D13 各自有一份副本 |
| [tcp_server_demo.c](applications/BearPi/BearPi-HM_Nano/sample/D4_iot_tcp_server/tcp_server_demo.c) | TCP 服务端 | 8888，backlog 10，recv/send 各 2 s |
| [iot_mqtt.c](applications/BearPi/BearPi-HM_Nano/sample/D5_iot_mqtt/iot_mqtt.c) | Paho MQTT 客户端 | Broker 192.168.0.176:1883，`pubtopic`/`substopic`，QoS2 |
| [oc_mqtt.h](applications/BearPi/BearPi-HM_Nano/sample/D6_iot_cloud_oc/include/oc_mqtt.h) | 华为 OC MQTT 封装 API/枚举/结构 | 服务器 117.78.5.125:1883；`OC_SERVER_URL` 是 OneNET 地址（未用） |
| [oc_mqtt.c](applications/BearPi/BearPi-HM_Nano/sample/D6_iot_cloud_oc/src/oc_mqtt.c) | Paho 连接、订阅/发布、属性/命令 Topic 组装 | `oc_mqtt_profile_*`，`$oc/devices/...` |
| [oc_mqtt_profile_package.h](applications/BearPi/BearPi-HM_Nano/sample/D6_iot_cloud_oc/include/oc_mqtt_profile_package.h) | profile JSON 打包函数声明 | — |
| [oc_mqtt_profile_package.c](applications/BearPi/BearPi-HM_Nano/sample/D6_iot_cloud_oc/src/oc_mqtt_profile_package.c) | 用 cJSON 拼属性/命令响应 JSON | `services`/`properties`/`paras` |
| [iot_cloud_oc_sample.c](applications/BearPi/BearPi-HM_Nano/sample/D6_iot_cloud_oc/iot_cloud_oc_sample.c) | 农业案例：传感器线程 + 主线程 + 命令队列 | `Agriculture` 服务，5 个属性，2 个命令 |
| [E53_IA1.c](applications/BearPi/BearPi-HM_Nano/sample/D6_iot_cloud_oc/src/E53_IA1.c) | D6 专用 IA1 驱动副本 | `E53_IA1_Read_Data(E53_IA1_Data_TypeDef*)`，与 C2 签名不同 |
| [onenet.h](applications/BearPi/BearPi-HM_Nano/sample/D7_iot_cloud_onenet/include/onenet.h) | OneNET MQTT API/设备信息结构 | 183.230.40.39:6002 |
| [onenet_mqtt.c](applications/BearPi/BearPi-HM_Nano/sample/D7_iot_cloud_onenet/src/onenet_mqtt.c) | OneNET MQTT 连接、`$dp` 数据打包/上传 | 3 字节头 `0x03 + len_hi + len_lo` |
| [iot_cloud_onenet_sample.c](applications/BearPi/BearPi-HM_Nano/sample/D7_iot_cloud_onenet/iot_cloud_onenet_sample.c) | 上报线程 + 传感器线程 | 1 s 上传、2 s 采样；数据竞争 |
| [E53_IA1.c](applications/BearPi/BearPi-HM_Nano/sample/D7_iot_cloud_onenet/src/E53_IA1.c) | D7 专用 IA1 驱动副本 | 与 C2 类似，但 `E53_IA1_Read_Data()` 无参 |
| [D8 iot_cloud_oc_sample.c](applications/BearPi/BearPi-HM_Nano/sample/D8_iot_cloud_oc_smoke/iot_cloud_oc_sample.c) | 智慧烟感：MQ2 + 蜂鸣器 + IoTDA | 服务 `Smoke`；命令 `Smoke_Control_Beep` |
| [D9 iot_cloud_oc_sample.c](applications/BearPi/BearPi-HM_Nano/sample/D9_iot_cloud_oc_light/iot_cloud_oc_sample.c) | 智慧路灯：BH1750 + LED + IoTDA | 服务 `Light`；命令 `Light_Control_Led` |
| [D10 iot_cloud_oc_sample.c](applications/BearPi/BearPi-HM_Nano/sample/D10_iot_cloud_oc_manhole_cover/iot_cloud_oc_sample.c) | 智慧井盖：MPU6050 + 双 LED + IoTDA | 服务 `Manhole_Cover`；无命令 |
| [D11 iot_cloud_oc_sample.c](applications/BearPi/BearPi-HM_Nano/sample/D11_iot_cloud_oc_infrared/iot_cloud_oc_sample.c) | 人体感应：GPIO7 中断 + 蜂鸣器 + IoTDA | 服务 `Infrared`；单线程 |
| [D12 iot_cloud_oc_sample.c](applications/BearPi/BearPi-HM_Nano/sample/D12_iot_cloud_oc_agriculture/iot_cloud_oc_sample.c) | 智慧农业：IA1 + IoTDA | 服务 `Agriculture`；命令 light/motor |
| [D13 iot_cloud_oc_sample.c](applications/BearPi/BearPi-HM_Nano/sample/D13_iot_cloud_oc_gps/iot_cloud_oc_sample.c) | 智慧物流：GPS + IoTDA | 服务 `Track`；命令 `Track_Control_Beep` |
| [E53_ST1.c](applications/BearPi/BearPi-HM_Nano/sample/D13_iot_cloud_oc_gps/src/E53_ST1.c) | GPS UART1 初始化、NMEA GPRMC 解析、蜂鸣器 | 9600 8N1；只解析经纬度 |
| [E53_ST1.h](applications/BearPi/BearPi-HM_Nano/sample/D13_iot_cloud_oc_gps/include/E53_ST1.h) | GPS 数据结构/API | `gps_msg`、`E53_ST1_Data_TypeDef` |
| [wifi_connect.h](applications/BearPi/BearPi-HM_Nano/sample/D3_iot_udp_client/include/wifi_connect.h) | `WifiConnect` 声明 | 各 D 工程各有一份 |

D8–D13 每个工程还带一份本地 E53 驱动和 `wifi_connect` 副本：

| 工程 | 本地驱动源文件 | 本地头文件 | 对应 C 系列 |
|---|---|---|---|
| D8 | [src/E53_SF1.c](applications/BearPi/BearPi-HM_Nano/sample/D8_iot_cloud_oc_smoke/src/E53_SF1.c) | [include/E53_SF1.h](applications/BearPi/BearPi-HM_Nano/sample/D8_iot_cloud_oc_smoke/include/E53_SF1.h)、`include/E53_IA1.h`（未使用） | C1 |
| D9 | [src/E53_SC1.c](applications/BearPi/BearPi-HM_Nano/sample/D9_iot_cloud_oc_light/src/E53_SC1.c) | [include/E53_SC1.h](applications/BearPi/BearPi-HM_Nano/sample/D9_iot_cloud_oc_light/include/E53_SC1.h) | C3 |
| D10 | [src/E53_SC2.c](applications/BearPi/BearPi-HM_Nano/sample/D10_iot_cloud_oc_manhole_cover/src/E53_SC2.c) | [include/E53_SC2.h](applications/BearPi/BearPi-HM_Nano/sample/D10_iot_cloud_oc_manhole_cover/include/E53_SC2.h) | C4 |
| D11 | [src/E53_IS1.c](applications/BearPi/BearPi-HM_Nano/sample/D11_iot_cloud_oc_infrared/src/E53_IS1.c) | [include/E53_IS1.h](applications/BearPi/BearPi-HM_Nano/sample/D11_iot_cloud_oc_infrared/include/E53_IS1.h) | C5 |
| D12 | [src/E53_IA1.c](applications/BearPi/BearPi-HM_Nano/sample/D12_iot_cloud_oc_agriculture/src/E53_IA1.c) | [include/E53_IA1.h](applications/BearPi/BearPi-HM_Nano/sample/D12_iot_cloud_oc_agriculture/include/E53_IA1.h) | C2（`Read_Data` 改为指针参数） |
| D13 | [src/E53_ST1.c](applications/BearPi/BearPi-HM_Nano/sample/D13_iot_cloud_oc_gps/src/E53_ST1.c) | [include/E53_ST1.h](applications/BearPi/BearPi-HM_Nano/sample/D13_iot_cloud_oc_gps/include/E53_ST1.h) | 无（GPS 专用） |

> 每个 D8–D13 目录也各有一份 `src/wifi_connect.c` 和 `include/wifi_connect.h`，内容与 D3 的 278 行版本基本一致。

> D8–D13 的 `wifi_connect.c` 是同一份 278 行代码的拷贝；D8–D12 的 E53 驱动是 C 系列驱动的拷贝（存在签名/注释/逻辑分叉，见第 8 节），D13 的 `E53_ST1` 是独立 GPS 驱动。二次开发应把它们抽成公共组件，而不是继续复制。

#### Z 系列与模板

| 文件 | 职责 | 关键点 |
|---|---|---|
| [uart_hi3861.c](applications/BearPi/BearPi-HM_Nano/sample/Z1_hi3861_uart_ylc/uart_hi3861.c) | UART1 带超时收发（115200） | `hi_uart_read_timeout(...,20ms)`；收到一帧或缓冲满返回 |
| [flash_example.c](applications/BearPi/BearPi-HM_Nano/sample/Z2_hi3861_flash_ylc/flash_example.c) | 内部 Flash 写/读一次 | 地址换算有风险，见 2.6 |
| [zx_developer_sample.c](applications/BearPi/BearPi-HM_Nano/sample/Zx_Developer/src/zx_developer_sample.c) | 开发者模板 | 缺头文件、`ZX_Demo` 未定义、`APP_FEATURE_INIT` 里死循环；不参与构建 |
| [hello_world.c](applications/BearPi/BearPi-HM_Nano/sample/my_first_app/hello_world.c) | Hello World | `SYS_RUN(HelloWorld)`，比 `APP_FEATURE_INIT` 更早执行 |

### 4.4 框架与板级关键文件

| 文件 | 作用 |
|---|---|
| [ohos_init.h](utils/native/lite/include/ohos_init.h) | `APP_FEATURE_INIT`/`SYS_RUN` 等启动段宏 |
| [system_init.c](base/startup/services/bootstrap_lite/source/system_init.c) | `HOS_SystemInit()` 的 7 个启动阶段 |
| [bootstrap_service.c](base/startup/services/bootstrap_lite/source/bootstrap_service.c) | 收到 `BOOT_SYS_COMPLETED` 后调用 `INIT_APP_CALL(service/feature)` |
| [app_main.c](vendor/hisi/hi3861/hi3861/app/wifiiot_app/src/app_main.c) | Hi3861 的 `app_main()`：外设/Flash/NV/Wi-Fi/启动 OpenHarmony |
| [app_io_init.c](vendor/hisi/hi3861/hi3861/app/wifiiot_app/init/app_io_init.c) | 板级默认引脚复用：UART0/1/2、SPI、I2C、PWM、I2S、SDIO |
| [flash_partition_table.c](vendor/hisi/hi3861/hi3861/platform/system/partition_table/flash_partition_table.c) | 2 MB Flash 默认分区表 |
| [link.ld.S](vendor/hisi/hi3861/hi3861/build/link/link.ld.S) | 链接脚本，KEEP 各 `.zinitcall.*` 段 |
| [BearPi-HM_Nano.json](build/lite/product/BearPi-HM_Nano.json) | 产品配置：board/kernel/compiler/子系统 |
| [platform.json](build/lite/platform/hi3861v100_liteos_riscv/platform.json) | 平台组件与依赖 |
| [sample/BUILD.gn](applications/BearPi/BearPi-HM_Nano/sample/BUILD.gn) | 示例选择器（当前 D1） |

---

## 5. 程序运行流程

### 5.1 上电到 `app_main`

```text
上电
  → Boot ROM（芯片固化）
  → Hi3861_boot_signed.bin（Boot）
  → Hi3861_loader_signed.bin（Loader）
  → Hi3861_wifiiot_app_allinone.bin（应用）
  → app_main()
```

`app_main()` 的关键顺序（`app_main.c:400-497`）：

1. 打印 SDK 版本。
2. `peripheral_init()`：
   - 关时钟门控、初始化 Flash；
   - 初始化 UART1 为 115200 的 AT 口；
   - `app_io_init()` 配置默认引脚复用（UART0 GPIO3/4、UART1 GPIO5/6、I2C0 GPIO9/10、PWM1 GPIO8 等）；
   - 初始化 cipher、DMA、I2C0（100 kbps）、I2S、SPI0（2 MHz）、PWM1。
3. `peripheral_init_no_sleep()`。
4. 工厂 NV、Flash 分区表、普通 NV、OTA、文件系统。
5. 事件、SAL、看门狗、低功耗、AT/Diag/Shell。
6. `tcpip_init()`（lwIP）。
7. `hi_wifi_init(2, 2)`。
8. `HOS_SystemInit()`。

> 重要：系统启动时 **UART1 已经被初始化为 115200 的 AT 命令口**。B6/D13 再调用 `UartInit(UART1, 9600, ...)` 会重新配置；如果同时启用 AT/Shell，会冲突。

### 5.2 OpenHarmony 启动阶段

`HOS_SystemInit()`（`system_init.c:19-28`）：

```c
MODULE_INIT(bsp);       // 板级
MODULE_INIT(device);    // 设备
MODULE_INIT(core);      // 内核
SYS_INIT(service);      // 系统服务（注册 bootstrap 等）
SYS_INIT(feature);      // 系统特性
MODULE_INIT(run);       // SYS_RUN 阶段
SAMGR_Bootstrap();      // 启动服务框架
```

`SAMGR_Bootstrap()` 初始化所有系统服务；当系统服务全部初始化完成，bootstrap 服务收到 `BOOT_SYS_COMPLETED`，执行：

```c
INIT_APP_CALL(service);   // app.service 段
INIT_APP_CALL(feature);   // app.feature 段 ← APP_FEATURE_INIT 在这里
```

`APP_FEATURE_INIT(func)` 展开为：

```c
static const InitCall __zinitcall_app_feature_func
    __attribute__((section(".zinitcall.app.feature2.init"))) = func;
```

链接脚本 `link.ld.S:346-352` 把 `.zinitcall.app.feature0..4.init` 收集到 `__zinitcall_app_feature_start/end`，bootstrap 服务按段顺序逐个调用。

### 5.3 `SYS_RUN` 与 `APP_FEATURE_INIT` 的区别

| 宏 | 段 | 执行时机 | 典型用途 |
|---|---|---|---|
| `SYS_RUN(func)` | `.zinitcall.run2.init` | `MODULE_INIT(run)`，在 `SAMGR_Bootstrap()` 之前 | 最早的业务入口，如 `my_first_app` |
| `APP_FEATURE_INIT(func)` | `.zinitcall.app.feature2.init` | `SAMGR_Bootstrap()` 完成系统服务后 | 绝大多数 BearPi 示例 |
| `APP_FEATURE_INIT_PRI(func, prio)` | `.zinitcall.app.feature{prio}.init` | 同上，按 0→4 顺序 | 需要控制多个 feature 的先后 |

**约束**：`APP_FEATURE_INIT` 的回调运行在 bootstrap 服务任务上下文，不能在里面写死循环；正确做法是“创建线程后立刻返回”。`Zx_Developer` 的 `while(1);` 会让启动流程卡死，所以它不参与构建。

### 5.4 主循环模型

除 B2、D11 外，示例的典型结构是：

```c
static void XxxTask(void) {
    Init();                 // 外设初始化
    while (1) {
        Read/Control();     // 业务
        usleep(...) / osDelay(...);
    }
}

static void XxxEntry(void) {
    osThreadAttr_t attr = {...};
    osThreadNew((osThreadFunc_t)XxxTask, NULL, &attr);
}
APP_FEATURE_INIT(XxxEntry);
```

- 没有 `main()`；
- `APP_FEATURE_INIT` 只负责创建线程；
- 线程里是死循环 + 阻塞延时；
- 中断/回调只做“置事件/置队列”，重活交给线程。

### 5.5 各示例入口与主循环

| 示例 | 入口（`APP_FEATURE_INIT`） | 线程/栈/优先级 | 主循环行为 |
|---|---|---|---|
| A1 | `Thread_example` | `threadHi` 4 KB/25，`threadLo` 4 KB/24 | Hi 延时→挂起自己；Lo 打印 10 次→恢复 Hi→自杀 |
| A2 | `Timer_example` | 无新线程（定时器回调） | 定时器1 100 tick、定时器2 300 tick；10 s 后停止/重启/删除 timer1，再停 timer2 |
| A3 | `EventExtDemo` | 4 个线程，4 KB/24 | Button 2 s 置 bit0，GPS 5 s 置 bit1；WaitAny/WaitAll 两个消费者 |
| A4 | `Mutex_example` | 3 个线程，4 KB，26/25/24 | 高/低线程抢锁，中线程周期性打印并延时，观察互斥锁/优先级继承 |
| A5 | `PriorityInversionDemo` | 3 个线程，4 KB，24/26/27 | 低线程持信号量做长活，中线程霸占 CPU，高线程等信号量 |
| A6 | `Message_example` | 2 个线程，10 KB/25 | 生产者 100 tick 发一条，消费者永久等 |
| B1 | `LedExampleEntry` | 512 B/25 | GPIO2 1 s 翻转 |
| B2 | `ButtonExampleEntry` | 无新线程 | 注册 F1/F2 下降沿中断，中断里点灯/灭灯 |
| B3 | `PWMExampleEntry` | 4 KB/25 | PWM2 占空比 0→40000，步长 1000，每档 1 s |
| B4 | `ADCExampleEntry` | 8 KB/24 | 1 s 读 ADC5，打印电压 |
| B5 | `I2CExampleEntry` | 8 KB/25 | 初始化 I2C1，写 NFC 文本+网址，之后 1 s 提示 |
| B6 | `UART_ExampleEntry` | 8 KB/25 | UART1 发 `Hello, BearPi!`，读回并打印，1 s 一次 |
| C1 | `ExampleEntry` | 8 KB/25 | 1 s 读 PPM，>16 开蜂鸣器 |
| C2 | `ExampleEntry` | 8 KB/25 | 1 s 读 Lux/湿度/温度，控制灯/电机 |
| C3 | `ExampleEntry` | 8 KB/25 | 1 s 读 Lux，<20 开灯 |
| C4 | `ExampleEntry` | 8 KB/25 | 1 s 读加速度/温度，±100 判断倾斜，切换 LED |
| C5 | `ExampleEntry` | 8 KB/25 | 等事件位，蜂鸣 300 tick（3 s） |
| C6 | `ExampleEntry` | 10 KB/25 | 1 s 读土壤/光照/温湿度，温度>10 开风扇 |
| D1 | `Wifi_AP_Demo` | 10 KB/25 | AP + DHCP + UDP 8888 回显，阻塞 `recvfrom` |
| D2 | `WifiClientSTA` | 10 KB/24 | 扫描→匹配 `BearPi`→连接→DHCP→打印 IP→空转 |
| D3 | `UDPClientDemo` | 10 KB/普通 | 10 s 发一次，再收 |
| D4 | `TCPServerDemo` | 10 KB/普通 | accept 后 recv/send，各 2 s |
| D5 | `MQTT_Demo` | 10 KB/普通 | 连接→订阅→每 50 tick 发布 |
| D6 | `OC_Demo` | 主 10 KB/24，传感器 2 KB/25 | 传感器 3 s 入队；主线程处理命令/上报 |
| D7 | `MQTT_Demo` | 两个 10 KB/普通 | 上报 1 s，采样 2 s |
| D8 | `OC_Demo` | 主 10 KB/24，传感器 4 KB/25 | 3 s 读 PPM；云命令控制蜂鸣器 |
| D9 | `OC_Demo` | 主 10 KB/24，传感器 4 KB/25 | 3 s 读 Lux；云命令控制 LED |
| D10 | `OC_Demo` | 主 10 KB/24，传感器 4 KB/25 | 3 s 读 MPU6050；倾斜上报 |
| D11 | `OC_Demo` | 单线程 10 KB/24 | 等 GPIO7 事件；蜂鸣 500 tick 后上报 |
| D12 | `OC_Demo` | 主 10 KB/24，传感器 **2 KB**/25 | 3 s 读 IA1；云命令控制灯/电机 |
| D13 | `OC_Demo` | 主 10 KB/24，传感器 4 KB/25 | 3 s 读 GPS；上报经纬度；云命令控制蜂鸣器 |
| Z1 | `UART_ExampleEntry` | 2 KB/15 | UART1 115200，20 ms 超时收一帧并回显 |
| Z2 | `in_flash_test` | 无新线程 | 写 200 字节到 Flash 末尾，读回打印 |
| my_first_app | `HelloWorld`（`SYS_RUN`） | 无 | 打印一次 |
| Zx | `ZX_Demo`（未定义） | 无 | `while(1);`，不参与构建 |

---

## 6. 外设驱动清单与驱动逻辑

### 6.1 GPIO

**接口**：`GpioInit`、`GpioSetDir`、`GpioSetOutputVal`、`GpioGetInputVal`、`IoSetFunc`、`IoSetPull`、`GpioRegisterIsrFunc`。

**驱动逻辑**：

1. `GpioInit()` 打开 GPIO 模块。
2. `IoSetFunc(gpio, func)` 把引脚从默认复用切到目标功能（普通 GPIO、I2C、PWM、UART）。
3. `GpioSetDir` 设输入/输出；输入可 `IoSetPull` 配上/下拉。
4. 输出用 `GpioSetOutputVal`；输入用 `GpioGetInputVal`。
5. 中断用 `GpioRegisterIsrFunc(id, WIFI_IOT_INT_TYPE_EDGE, 极性, callback, arg)`。

**示例**：

- B1：GPIO2 输出，1 s 翻转。
- B2：GPIO11/12 输入上拉，下降沿中断；回调里直接点灯/灭灯。
- C5/D11：GPIO7 输入上拉，上升沿中断；回调只 `osEventFlagsSet`，线程处理蜂鸣。

**注意**：

- `GpioRegisterIsrFunc` 的回调运行在中断上下文，不能 `printf` 大量内容、不能阻塞；示例 B2 在回调里 `printf`，教学可用，工程上应改为置事件/队列。
- 同一引脚不能同时做输入和输出；C3/C4 与 C5 都占 GPIO7，不能同时启用。

### 6.2 PWM

**接口**：`PwmInit(port)`、`PwmStart(port, duty, freq)`、`PwmStop(port)`。

**语义**（`hi_pwm.c:162-182`）：

- `freq` 是分频值（16 位）；按默认 160 MHz 时钟，PWM 周期 = `freq / 160 MHz`，频率 = `160 MHz / freq`；
- `duty` 是高电平计数，占空比 = `duty / freq`；
- 要求 `0 < duty <= freq`，且 `freq != 0`。

**示例**：

- B3：`PwmStart(PWM2, i, 40000)`，i=0..40000，占空比 0–100%，PWM 频率 4 kHz。
- C1/C5/D8/D11/D13：`PwmStart(PWM1, 20000, 40000)`，50% 占空比、4 kHz，驱动蜂鸣器。
- C2/C4：GPIO8 作为普通输出控制电机/LED，不再用 PWM。

**注意**：

- PWM 输出前必须先 `IoSetFunc` 把引脚切到对应 PWM 通道，再 `GpioSetDir` 输出，再 `PwmInit`。
- `PwmStart` 的 `duty` 不能为 0；B3 从 i=0 开始，第一次调用会返回参数错误（代码未检查），实际亮度从 i=1000 开始。

### 6.3 ADC

**接口**：`AdcRead(channel, &data, equModel, curBais, rstCnt)`。

- 12 位分辨率，`data` 0–4095；
- `equModel` 可选 1/2/4/8 次平均；
- `curBais` 默认自动；
- `rstCnt` 0–0xFF0，单位 334 ns（头文件要求，示例用 0xFF）。

**换算**：

```c
voltage = data * 1.8 * 4 / 4096.0;
```

- 1.8 V 是 ADC 参考；
- ×4 是板上 4:1 分压；
- 4096 是 12 位满量程。

**示例**：

- B4：ADC5 读 F1，松键约 3.3 V，按下约 0.2 V。
- C1：ADC6 读 MQ2，`RS=(5-v)/v*RL`，`ppm=613.9*pow(RS/R0,-2.074)`。
- C6：ADC6 读土壤，`Smo = adc/1500*100`。
- D8：ADC6 读 MQ2，校准后上报 ppm。

**注意**：

- ADC 通道与 GPIO 编号不是一回事；ADC5 对应 GPIO11，ADC6 对应 E53 的 ADC6 引脚。
- `AdcRead` 的 `rstCnt` 示例用 `0xff`，不是时间毫秒。
- 土壤湿度公式 `adc/1500*100` 是经验值，未做 3.3 V 归一化，换板/换土需要重新标定。

### 6.4 I2C

**接口**：`I2cInit(id, baudrate)`、`I2cSetBaudrate`、`I2cWrite`、`I2cRead`、`I2cWriteread`。

**设备地址**（7 位）：

| 设备 | 地址 | 总线 | 示例 |
|---|---:|---|---|
| NT3H1201 NFC | 0x55 | I2C1 | B5 |
| BH1750 光照 | 0x23 | I2C1（C2/C3/C6/D6/D7/D9/D12）；C6 的 BH1750 仍在 I2C1 | C2/C3/C6/D6/D7/D9/D12 |
| SHT30 温湿度 | 0x44 | I2C1（C2/D6/D7/D12）；C6 用 I2C0 | C2/C6/D6/D7/D12 |
| MPU6050 | 0x68 | I2C1 | C4/D10 |

**驱动逻辑**：

- 先 `IoSetFunc(GPIO0, I2C1_SDA)`、`IoSetFunc(GPIO1, I2C1_SCL)`；
- `I2cInit(I2C1, 400000)`；
- 写：`sendBuf/sendLen`；读：`receiveBuf/receiveLen`；写后读：`I2cWriteread`；
- 地址参数用 `(addr << 1) | 0x00` 写、`| 0x01` 读。

**各传感器细节**：

- **BH1750**：初始化命令 `0x01`（上电），测量命令 `0x10`（连续高分辨率），延时 180 ms，读 2 字节，`Lux = raw / 1.2`。
- **SHT30**：初始化 `0x22 0x36`（周期测量），读 6 字节（温度 2 + CRC + 湿度 2 + CRC），CRC 多项式 `0x131`，温度 `175*raw/65535 - 45`，湿度 `100*raw/65535`。
- **MPU6050**：复位 `PWR_MGMT_1=0x80`，唤醒 `0x00`，关中断/FIFO/I2C 主模式，配置 DLPF、±16 g、中断引脚；读 `0x3B` 6 字节加速度、`0x41` 2 字节温度；`WHO_AM_I=0x75` 应为 0x68；温度 `((raw+13200)/280)-13`。
- **NT3H**：页大小 16 字节，用户区 0x01–0x77，配置 0x7A，SRAM 0xF8–0xFB；每次写后 `usleep(300000)` 等芯片内部写完成；NDEF 记录首条/追加/中间/末条由 `ndefPosition` 控制。

**注意**：

- I2C1 上挂了 NFC、BH1750、SHT30、MPU6050，地址不冲突即可共存；但不同扩展板的 SHT30 可能在同一地址，不能同时接。
- C6 用 I2C0（GPIO9/10）接 SHT30，是为了避开 I2C1 上的 IA1；这是双扩展板集成的关键改动。
- 代码中 `I2cWrite` 的返回值多数未检查，传感器未接时不会报错，只会读到 0/0xFF。

### 6.5 UART

**接口**：`UartInit(id, &attr, NULL)`、`UartWrite`、`UartRead`；Z1 直接用 `hi_uart_init`、`hi_uart_read_timeout`、`hi_uart_write`。

**分配**：

| 串口 | 引脚 | 用途 | 参数 |
|---|---|---|---|
| UART0 | GPIO3 TX / GPIO4 RX | 调试 `printf` | 115200 8N1 |
| UART1 | GPIO5 RX / GPIO6 TX | E53 UART / GPS / AT | B6/D13 9600；Z1 115200 |
| UART2 | GPIO11 TX / GPIO12 RX | 默认未用 | — |

**驱动逻辑**：

- `UartInit` 配置波特率/数据位/停止位/校验；
- `UartWrite` 阻塞发送；
- `UartRead` 阻塞读，直到读满或超时（具体看底层实现）；B6 读 1000 字节，靠 TX/RX 短接回环；
- Z1 用 `hi_uart_read_timeout` 做 20 ms 超时，收完一帧或缓冲满返回。

**注意**：

- 系统启动时 UART1 已被 `peripheral_init` 配成 115200 AT 口；D13 改成 9600 后，AT 功能不可用。
- D13 把 GPIO4（UART0_RXD）设成普通输出并拉低，调试串口仍能发送（TX 不受影响），但接收被破坏。
- B6 需要把 E53 的 UART_TX/RX 用杜邦线短接，否则读不到数据。

### 6.6 NFC

**分层**：

```text
i2c_example.c
  → nfc.c        storeText / storeUrihttp
    → ndef.c     NT3HwriteRecord（首条/追加/中间/末条）
      → nfcForum.c  NDEF 记录头 + Text/URI 负载编码
        → NT3H.c  页读写 / I2C 超时
          → wifiiot_i2c.c  I2cWrite / I2cWriteread
```

**流程**：

1. GPIO0/1 复用 I2C1，400 kbps。
2. `storeText(NDEFFirstPos, TEXT)`：写第一条 Text 记录。
3. `storeUrihttp(NDEFLastPos, WEB)`：追加 URI 记录。
4. 手机 NFC 碰一碰，读取 NDEF 文本/网址。

**注意**：

- NT3H 写一页后必须等 300 ms，否则连续写会失败。
- NDEF 首条记录的 header 里有总长度；追加记录时要先读回头部再更新，代码已处理。
- B5 的 README 把 SCL/SDA 写反了（README 说 SCL=GPIO0、SDA=GPIO1；代码是 SDA=GPIO0、SCL=GPIO1），以代码为准。

### 6.7 Wi-Fi

**STA 连接流程**（`wifi_connect.c:53-168`）：

1. `osDelay(200)` 等 Wi-Fi 驱动就绪。
2. 注册事件回调：扫描状态、连接状态、AP 事件。
3. `EnableWifi()`、`IsWifiActive()`。
4. `Scan()`，等 `OnWifiScanStateChanged` 置 `g_staScanSuccess`。
5. `GetScanInfoList`，打印 SSID/RSSI。
6. 匹配目标 SSID，`AddDeviceConfig` → `ConnectTo`。
7. 等 `OnWifiConnectionChanged` 置 `g_ConnectSuccess`。
8. `netifapi_netif_find("wlan0")`，`dhcp_start`，等 `dhcp_is_bound`。
9. 打印 IP，返回。

**AP 流程**（D1）：

1. 注册 AP 事件回调。
2. `HotspotConfig`：SSID/PSK/WPA2/2.4G/信道 7。
3. `SetHotspotConfig` → `EnableHotspot` → `IsHotspotActive`。
4. `netifapi_netif_find("ap0")`，设 IP 192.168.1.1/24，`netifapi_dhcps_start`。
5. `socket(AF_INET, SOCK_DGRAM)` → `bind(8888)` → `recvfrom` → `sendto` 回显。

**注意**：

- 只支持 2.4 GHz；5 GHz SSID 扫不到。
- `WifiConnect` 里 `malloc` 的 `info` 没有 `free`，每次调用泄漏约 `sizeof(WifiScanInfo)*WIFI_SCAN_HOTSPOT_LIMIT`。
- 找不到目标 SSID 时 `while(1) osDelay(100)` 死等，不会返回；产品代码应加超时/重试。

### 6.8 Socket / MQTT / 云平台

| 示例 | 协议 | 服务器 | 关键 API |
|---|---|---|---|
| D1 | UDP 服务端 | 板子 192.168.1.1:8888 | `socket/bind/recvfrom/sendto` |
| D3 | UDP 客户端 | 192.168.0.175:8888 | `socket/sendto/recvfrom` |
| D4 | TCP 服务端 | 板子 :8888 | `socket/bind/listen/accept/recv/send` |
| D5 | MQTT | 192.168.0.176:1883 | Paho `MQTTClientInit/Connect/Subscribe/Publish` |
| D6 | 华为 IoTDA | 117.78.5.125:1883 | 自定义 `oc_mqtt_profile_*` + Paho |
| D7 | OneNET | 183.230.40.39:6002 | Paho + `$dp` 自定义负载 |
| D8–D13 | 华为 IoTDA | 117.78.5.125:1883 | `iot_link` 的 `oc_mqtt_profile_*` |

**D6 数据模型**：

- 服务 `Agriculture`
- 属性：`Temperature`、`Humidity`、`Luminance`、`LightStatus`、`MotorStatus`
- 命令：`Agriculture_Control_light`（参数 `Light`）、`Agriculture_Control_Motor`（参数 `Motor`）
- 上报 Topic：`$oc/devices/{device_id}/sys/properties/report`
- 命令响应 Topic：`$oc/devices/{device_id}/sys/commands/response/request_id={id}`

**D7 数据模型**：

- 数据流：`Temperature`、`Humidity`、`Luminance`
- Topic：`$dp`
- 负载：`0x03 + len_hi + len_lo + JSON`（`{"Temperature":25}`）

**D8–D13 数据模型**：

| 示例 | service_id | 属性 | 命令 |
|---|---|---|---|
| D8 | `Smoke` | `Smoke_Value`（字符串）、`BeepStatus` | `Smoke_Control_Beep` |
| D9 | `Light` | `Luminance`（int）、`LightStatus` | `Light_Control_Led` |
| D10 | `Manhole_Cover` | `Temperature`、`Accel_x/y/z`、`Cover_Status`（Tilt/Level） | 无 |
| D11 | `Infrared` | `Infrared_Status`（Intrude/Safe） | 无 |
| D12 | `Agriculture` | `Temperature`、`Humidity`、`Luminance`、`LightStatus`、`MotorStatus` | `Agriculture_Control_light`、`Agriculture_Control_Motor` |
| D13 | `Track` | `Longitude`、`Latitude`、`BeepStatus` | `Track_Control_Beep` |

> D8–D13 都是 **明文 1883，无 DTLS**；`connect_para.security.type = EN_DTLS_AL_SECURITY_TYPE_NONE`。量产要上 TLS/DTLS 时，需要改 `dtls_al` 配置和证书。

### 6.9 Flash

**接口**：`FlashRead(offset, size, buf)`、`FlashWrite(offset, size, buf, doErase)`、`FlashErase(offset, size)`。

- `offset` 是 Flash 偏移，不是 CPU 地址；
- `FlashErase` 的 `size` 必须是 4000 字节的倍数（头文件注释）；
- 写前如需擦除，`doErase=1`。

**Z2 示例**：

```c
in_flash_write(0x600000 - 200, str, strlen(str) + 1);
in_flash_read(0x600000 - 200, buf, 200);
```

实际偏移 = `0x600000 - 200 - 0x400000 = 0x1FFF38`，落在 BOOT_BACK 分区。**不要照抄**；建议用 `USER_RESERVE`（0x1F0000，20 KB）或 `kv_store`。

---

## 7. 关键变量、宏定义与中断/回调

### 7.1 关键宏

| 宏 | 值 | 文件 | 作用 |
|---|---|---|---|
| `AP_SSID` | `"BearPi"` | `wifi_ap.c:54` | D1 热点名 |
| `AP_PSK` | `"0987654321"` | `wifi_ap.c:56` | D1 热点密码 |
| `SELECT_WIFI_SSID` | `"BearPi"` | `wifi_sta_connect.c:51` | D2 目标 SSID |
| `SELECT_WIFI_PASSWORD` | `"0987654321"` | `wifi_sta_connect.c:52` | D2 密码 |
| `_PROT_` | `8888` | D3/D4 | UDP/TCP 端口 |
| `TCP_BACKLOG` | `10` | `tcp_server_demo.c:26` | TCP 监听队列 |
| `CLIENT_ID` / `USERNAME` / `PASSWORD` | 华为云设备三元组 | `D6/iot_cloud_oc_sample.c:40-42` | D6 接入 |
| `CONFIG_APP_SERVERIP` | `"117.78.5.125"` | D8–D13 | 华为云标准版 |
| `CONFIG_APP_SERVERPORT` | `"1883"` | D8–D13 | MQTT 明文端口 |
| `CONFIG_APP_DEVICEID` / `CONFIG_APP_DEVICEPWD` | 设备 ID/密钥 | D8–D13 | 每台设备不同 |
| `ONENET_INFO_DEVID` / `AUTH` / `APIKEY` | OneNET 设备信息 | `D7/iot_cloud_onenet_sample.c:28-30` | D7 接入 |
| `TEXT` / `WEB` | `"Welcome to BearPi-HM_Nano!"` / `"harmonyos.com"` | `i2c_example.c:55-57` | B5 写入 NFC |
| `PWM_TASK_STACK_SIZE` | 512（B3 实际用 4096） | `pwm_example.c:26,71` | B3 栈 |
| `ADC_TASK_STACK_SIZE` | `1024*8` | `adc_example.c:49` | B4 栈 |
| `UART_BUFF_SIZE` | 1000 | `uart_example.c:57` | B6 接收缓冲 |
| `CAL_PPM` / `RL` | 20 / 1 | `E53_SF1.c:27-28` | MQ2 校准 |
| `SHT30_Addr` / `BH1750_Addr` | 0x44 / 0x23 | `E53_IA1.h:40-42` | I2C 地址 |
| `MPU6050_SLAVE_ADDRESS` | 0x68 | `E53_SC2.h:38` | MPU6050 地址 |
| `MSGQUEUE_OBJECTS` | 16 | A6/D6 | 队列深度 |
| `FLAGS_MSK1` | `0x00000001U` | C5/D11 | 事件位 0 |
| `UART_TIMEOUT_MS` | 20 | Z1 | 串口读超时 |
| `CONFIG_QUEUE_TIMEOUT` | `5*1000` | D8–D13 | 入队超时（ms） |

### 7.2 关键全局变量

| 变量 | 类型 | 文件 | 作用 |
|---|---|---|---|
| `threadHiID` / `threadLoID` | `osThreadId_t` | A1 | 线程句柄 |
| `exec1` / `exec2` | `uint32_t` | A2 | 定时器回调参数 |
| `evtAny` / `evtAll` | `osEventFlagsId_t` | A3 | 两个事件组 |
| `mutex_id` | `osMutexId_t` | A4 | 互斥锁 |
| `sem1` | `osSemaphoreId_t` | A5 | 信号量 |
| `mid_MsgQueue` | `osMessageQueueId_t` | A6 | 消息队列 |
| `g_wifiEventHandler` | `WifiEvent` | D1/D2/wifi_connect | Wi-Fi 回调表 |
| `g_lwip_netif` | `struct netif *` | D1/D2 | lwIP 网卡 |
| `g_apEnableSuccess` | `int` | D1 | 连入 STA 计数 |
| `g_staScanSuccess` / `g_ConnectSuccess` | `int` | D2/wifi_connect | 扫描/连接完成标志 |
| `ssid_count` | `int` | D2/wifi_connect | 扫描到的 AP 数 |
| `mq_client` | `MQTTClient` | D6/D7 | Paho 客户端 |
| `oc_info` | `struct bp_oc_info` | D6 | 华为云设备信息 |
| `onenet_info` | `struct rt_onenet_info` | D7 | OneNET 设备信息 |
| `g_app_cb` | 各示例自定义 | D1/D6/D8–D13 | 连接状态/LED/蜂鸣器/队列 |
| `E53_IA1_Data` | `E53_IA1_Data_TypeDef` | C2/D7 | 温湿度/光照 |
| `E53_SC2_Data` | `E53_SC2_Data_TypeDef` | C4/D10 | 温度/加速度 |
| `Flower_Data` | `Flower_Data_TypeDef` | C6 | 土壤/光照/温湿度 |
| `gpsmsg` / `gps_uart` | `gps_msg` / `unsigned char[1000]` | D13 | GPS 解析结果/接收缓冲 |
| `Infrared_Status` | `int` | D11 | 人体感应状态 |
| `Cover_Status` | `int` | D10 | 井盖倾斜状态 |
| `X/Y/Z` | `int` | C4/D10 | 加速度基准 |
| `R0` | `float` | C1 | MQ2 洁净空气阻值 |

### 7.3 中断/回调清单

| 回调 | 注册位置 | 触发条件 | 上下文/注意 |
|---|---|---|---|
| `F1_Pressed` | `button_example.c:50` | GPIO11 下降沿 | GPIO 中断；直接点灯+`printf`，工程上建议只置事件 |
| `F2_Pressed` | `button_example.c:57` | GPIO12 下降沿 | 同上 |
| `Beep_Alarm` | `E53_IS1.c:67` / D11 | GPIO7 上升沿 | 只 `osEventFlagsSet`，线程处理蜂鸣 |
| `Timer1_Callback` | `Timer_example.c:92` | 定时器 1 到点 | 软件定时器上下文；`printf` 仅教学 |
| `Timer2_Callback` | `Timer_example.c:105` | 定时器 2 到点 | 同上 |
| `OnHotspotStaJoinHandler` | D1 `wifi_ap.c:88` | STA 连入 AP | Wi-Fi 事件回调；创建线程处理列表 |
| `OnHotspotStaLeaveHandler` | D1 `wifi_ap.c:89` | STA 离开 AP | 打印 MAC/原因，计数减一 |
| `OnHotspotStateChangedHandler` | D1 `wifi_ap.c:90` | AP 状态变化 | 打印状态 |
| `OnWifiScanStateChangedHandler` | D2/wifi_connect | 扫描完成 | 置 `g_staScanSuccess`，记录 AP 数 |
| `OnWifiConnectionChangedHandler` | D2/wifi_connect | STA 连接状态变化 | 置/清 `g_ConnectSuccess` |
| `mqtt_callback` | D6 `oc_mqtt.c:72` | 收到 MQTT 消息 | 调 `cmd_rsp_cb`，组 `$crsp/...` 响应 |
| `oc_cmd_rsp_cb` | D6 `iot_cloud_oc_sample.c:124` | 云端命令下发 | 入队；`request_id` 未赋值是缺陷 |
| `msg_rcv_callback` | D8/D9/D12/D13 | 云端命令下发 | 拷贝 request_id/payload 入队；D10/D11 的 `rcvfunc=NULL`，不收命令 |
| `Beep_Alarm` | D11 | GPIO7 上升沿 | 同 C5 |
| MPU6050 运动/自由落体中断 | `E53_SC2.c:243-257` | 配置了寄存器，但**没有注册 GPIO 中断处理** | 仅配置，未使用 |

### 7.4 线程/队列/定时器资源

| 资源 | 数量/参数 | 说明 |
|---|---|---|
| CMSIS 线程 | 每个示例 1–4 个 | 栈 512 B–10 KB，优先级 15–27 |
| 软件定时器 | A2 两个 | 100 tick/300 tick |
| 事件标志组 | A3 两个；C5/D11 一个 | 32 位位图 |
| 互斥锁 | A4 一个 | 带优先级继承 |
| 信号量 | A5 一个 | 最大 1、初始 1 |
| 消息队列 | A6 16 条；D6 16 条×10 字节 | D6 条目大小有风险 |
| iot_link queue | D8–D13 10 条 | `queue_create(...,10,1)`，存指针 |

---

## 8. 已发现的问题与二次开发风险

> 以下按“会影响功能/稳定性”的程度排序。教学示例中的 `printf`、硬编码密码等不全是 bug，但在产品化时要处理。

### 8.1 高优先级

1. **D12 电机命令永远失败**  
   `Agriculture_Control_Motor` 分支取的是 `"Paras"`（大写 P），而 IoTDA 下发的是 `"paras"`；同一文件的灯光命令用的是小写。结果 `obj_paras == NULL`，直接跳到错误出口，`ret_code=1`。  
   位置：[D12 iot_cloud_oc_sample.c:228-236](applications/BearPi/BearPi-HM_Nano/sample/D12_iot_cloud_oc_agriculture/iot_cloud_oc_sample.c#L228-L236)。D6 也有同样问题（`:194`）。

2. **D8 烟感值缓冲区溢出**  
   `char smokevalue[5]`，但 `sprintf("%.3f")` 最坏会写 7 个字符+NUL（如 `123.456`），越界写堆。  
   位置：[D8 iot_cloud_oc_sample.c:65](applications/BearPi/BearPi-HM_Nano/sample/D8_iot_cloud_oc_smoke/iot_cloud_oc_sample.c#L65)、[`:296`](applications/BearPi/BearPi-HM_Nano/sample/D8_iot_cloud_oc_smoke/iot_cloud_oc_sample.c#L296)。建议 `char smokevalue[16]` + `snprintf`。

3. **D13 GPS 缓冲区/字符串风险**  
   - `gps_uart[1000]` 读满后没有 NUL 结尾就 `strstr`，可能越界读；  
   - `Latitude[9]`/`Longitude[10]` 刚好只够 `"%.5f"`，解析异常时会溢出；  
   - 用位与 `&` 代替逻辑与 `&&`，条件不会短路；  
   - 无定位时 `app_msg` 泄漏。  
   位置：[D13 iot_cloud_oc_sample.c:65-66](applications/BearPi/BearPi-HM_Nano/sample/D13_iot_cloud_oc_gps/iot_cloud_oc_sample.c#L65-L66)、[`:298-307`](applications/BearPi/BearPi-HM_Nano/sample/D13_iot_cloud_oc_gps/iot_cloud_oc_sample.c#L298-L307)、[E53_ST1.c:212-215](applications/BearPi/BearPi-HM_Nano/sample/D13_iot_cloud_oc_gps/src/E53_ST1.c#L212-L215)。建议缓冲区留余量、读后 `buf[read_len]='\0'`、校验 NMEA 和 `A/V` 状态。

4. **C4/D10 MPU6050 ID 失败会死循环**  
   `E53_SC2_Read_Data()` 里 `if (MPU6050ReadID() == 0) { while(1); }`，传感器未接/地址错时整机卡死，看门狗可能复位。  
   位置：[C4 E53_SC2.c:332-335](applications/BearPi/BearPi-HM_Nano/sample/C4_e53_sc2_axis/src/E53_SC2.c#L332-L335)、[D10 同文件](applications/BearPi/BearPi-HM_Nano/sample/D10_iot_cloud_oc_manhole_cover/src/E53_SC2.c#L332-L335)。建议返回错误码，由上层重试/上报。

5. **D6 CMSIS 消息队列条目大小不匹配**  
   `osMessageQueueNew(MSGQUEUE_OBJECTS, 10, NULL)` 创建 10 字节条目，但 `osMessageQueuePut/Get` 传的是 `app_msg_t *`（4 字节指针）。Put 会从指针变量地址拷贝 10 字节，Get 会往指针变量写 10 字节，越界踩栈。  
   位置：[D6 iot_cloud_oc_sample.c:295](applications/BearPi/BearPi-HM_Nano/sample/D6_iot_cloud_oc/iot_cloud_oc_sample.c#L295)、[`:134`](applications/BearPi/BearPi-HM_Nano/sample/D6_iot_cloud_oc/iot_cloud_oc_sample.c#L134)、[`:247`](applications/BearPi/BearPi-HM_Nano/sample/D6_iot_cloud_oc/iot_cloud_oc_sample.c#L247)。应改为 `sizeof(app_msg_t *)`，或直接传结构体。

6. **D6 命令响应 `request_id` 未初始化**  
   `oc_cmd_rsp_cb` 只设置了 `msg.cmd.payload`，没有设置 `request_id`；`deal_cmd_msg` 却把它传给 `cmdresp.request_id`，响应 Topic 会拼到随机值。  
   位置：[D6 iot_cloud_oc_sample.c:124-141](applications/BearPi/BearPi-HM_Nano/sample/D6_iot_cloud_oc/iot_cloud_oc_sample.c#L124-L141)、[`:226-230`](applications/BearPi/BearPi-HM_Nano/sample/D6_iot_cloud_oc/iot_cloud_oc_sample.c#L226-L230)。应从 `recv_data` 对应的 Topic/回调参数取 request_id，或改用 D8–D13 的 `msg_rcv_callback` 模式。

7. **D13 占用 UART0_RXD（GPIO4）**  
   `Init_E53_ST1()` 把 GPIO4 设为普通输出并拉低，而 GPIO4 是调试串口 UART0 的 RX。结果：日志能打印（TX 正常），但串口助手发的命令收不到，且可能影响烧录/AT。  
   位置：[E53_ST1.c:79-81](applications/BearPi/BearPi-HM_Nano/sample/D13_iot_cloud_oc_gps/src/E53_ST1.c#L79-L81)。如果硬件确实需要这根脚，建议改板或改引脚。

### 8.2 中优先级

8. **A2 定时器 1 重启周期用错变量**  
   `timerDelay` 先设为 100（timer1），再设为 300（timer2）；后面 `osTimerStart(id1, timerDelay)` 复用了 300，导致 timer1 重启后变 3 s。  
   位置：[Timer_example.c:95-127](applications/BearPi/BearPi-HM_Nano/sample/A2_kernel_timer/Timer_example.c#L95-L127)。重启时应重新赋值 100。

9. **D6/D7 的 `init_ok` 永远为 0**  
   初始化成功后代码写的是 `init_ok = 0`，而不是 1；重复调用 `oc_mqtt_init()`/`onenet_mqtt_init()` 会重复建链/泄漏。  
   位置：[D6 oc_mqtt.c:180-184](applications/BearPi/BearPi-HM_Nano/sample/D6_iot_cloud_oc/src/oc_mqtt.c#L180-L184)、[D7 onenet_mqtt.c:238-243](applications/BearPi/BearPi-HM_Nano/sample/D7_iot_cloud_onenet/src/onenet_mqtt.c#L238-L243)。

10. **D7 `device_info_init` 可能写只读字符串**  
    `strncpy(api_key, master_api_key, ...)` 的 `api_key` 是入参指针；如果传入的是字符串字面量（宏 `ONENET_INFO_APIKEY`），短密钥时会写只读段。  
    位置：[D7 onenet_mqtt.c:189-202](applications/BearPi/BearPi-HM_Nano/sample/D7_iot_cloud_onenet/src/onenet_mqtt.c#L189-L202)。应改用本地数组/`snprintf`。

11. **Wi-Fi 连接函数的内存泄漏与死等**  
    `WifiConnect` 里 `malloc(sizeof(WifiScanInfo)*WIFI_SCAN_HOTSPOT_LIMIT)` 没释放；找不到 SSID 时 `while(1) osDelay(100)`，不会返回。  
    位置：[wifi_connect.c:80-83](applications/BearPi/BearPi-HM_Nano/sample/D3_iot_udp_client/src/wifi_connect.c#L80-L83)、[`:135-139`](applications/BearPi/BearPi-HM_Nano/sample/D3_iot_udp_client/src/wifi_connect.c#L135-L139)。产品代码应加超时、重试、释放。

12. **D4 TCP 接收缓冲区未保证 NUL 结尾**  
    `recv(new_fd, recvbuf, sizeof(recvbuf), 0)` 后直接 `printf("%s", recvbuf)`；如果收到的数据没有 NUL，会越界读。  
    位置：[tcp_server_demo.c:101-105](applications/BearPi/BearPi-HM_Nano/sample/D4_iot_tcp_server/tcp_server_demo.c#L101-L105)。应按返回值补 `recvbuf[ret]='\0'`。

13. **D7/D12 传感器与上报线程无同步**  
    D7 的 `Sensor_Read_Task` 写全局 `E53_IA1_Data`，`MQTT_Report_Task` 同时读，没有互斥/队列；D12 的传感器线程与主线程也共享 `E53_IA1_Data` 类似。  
    位置：[D7 iot_cloud_onenet_sample.c:47-82](applications/BearPi/BearPi-HM_Nano/sample/D7_iot_cloud_onenet/iot_cloud_onenet_sample.c#L47-L82)。建议用消息队列传递快照，或加互斥锁。

14. **D10/D11/D12/D13 没有断线重连**  
    `oc_mqtt_profile_connect` 失败只打印，不重试；Wi-Fi 掉线后不会重连。产品化需要状态机 + 重连 + 心跳。

15. **D8–D13 都是明文 1883**  
    `EN_DTLS_AL_SECURITY_TYPE_NONE`，没有 TLS；公网部署必须启用 DTLS/TLS，并处理证书/时间。

### 8.3 低优先级/代码整洁

16. **大量重复驱动副本**：`wifi_connect.c` 在 D3/D4/D5/D6/D7/D8–D13 各一份；`E53_IA1.c`、`E53_SC1.c`、`E53_SC2.c`、`E53_IS1.c`、`E53_SF1.c` 在 C 系列和 D 系列各一份，且签名已分叉（C2 的 `E53_IA1_Read_Data(void)` vs D6/D12 的指针参数）。改一个 bug 要改多处。

17. **注释与代码不一致**：C1 注释写 GPIO_3/PWM5，实际 GPIO8/PWM1；C2 注释写 GPIO_2，实际 GPIO8/14；C3 注释写 GPIO_2，实际 GPIO7；B5 README 把 SCL/SDA 写反；C5 头文件 guard 写成 `__E53_IS2_H__`。

18. **`Zx_Developer` 模板不可编译**：没有 `#include`，`ZX_Demo` 未定义，`APP_FEATURE_INIT` 里 `while(1);`。仅作目录结构参考，不要直接启用。

19. **C6 没有出现在 `sample/BUILD.gn`**：需要手动加 `C6_e53_flower_ia1:e53_flower_ia1_example`，否则无法编译。

20. **B1 线程栈 512 B 偏小**：`printf` 在部分 libc 实现下吃栈；B3 已从 512 改成 4096 并注释说明，其他示例若加日志建议 ≥2 KB。

21. **`sample/BUILD.gn` 当前是 D1，`out/` 是 B2**：最容易被误判为“代码没生效”的原因；每次改完选择器必须重新 `python build.py` 并确认 `build.log` 里出现目标示例的 `.o`。

---

## 9. 预留接口与可扩展点位

### 9.1 硬件可扩展点位

| 资源 | 可用性 | 建议 |
|---|---|---|
| GPIO13 | 芯片侧未占用 | 优先做新按键/中断/片选；是否引出看原理图 |
| GPIO5/6（UART1） | B6/D13/Z1 用；C6 占 GPIO5 | 做 GPS/串口模块时用；不要与 C6 水泵同时用 |
| GPIO9/10（I2C0） | C6 用；其他示例未用 | 可挂第二路 I2C 传感器（注意地址冲突） |
| GPIO0/1（I2C1） | NFC/E53 共用 | 可挂多个不同地址的 I2C 从机；不要与 NFC 写时序冲突 |
| GPIO7/8/14 | E53 执行器/传感器占用 | 做 E53 扩展时优先复用；做板载功能时避开 |
| ADC2 | 未使用 | 可接第二路模拟传感器（需确认 E53 引出） |
| ADC0/1/3/4/7 | 软件未使用 | 需查原理图确认引脚 |
| PWM0/3/4/5 | 未使用 | 可做 RGB/电机/蜂鸣器；需 `IoSetFunc` 映射 |
| SPI0/1 | 未使用 | 可接 SPI 屏/Flash/传感器；注意与 I2C0/1 引脚复用 |
| I2S | 未使用 | 可接音频 codec |
| SDIO | 未使用 | 可接 SD 卡/Wi-Fi 模块 |
| USER_RESERVE 分区 | 20 KB | 存配置/校准值；比 Z2 的 BOOT_BACK 安全 |
| E53 3.3 V/5 V | 有 | 注意 5 V 器件电平和电流 |

### 9.2 软件扩展点

1. **新增示例**  
   复制一个最接近的目录，改 `BUILD.gn` 的 `static_library` 名和 `sources`，在 `sample/BUILD.gn` 中只保留新目标。模板：

   ```c
   #include <stdio.h>
   #include <unistd.h>
   #include "ohos_init.h"
   #include "cmsis_os2.h"
   #include "wifiiot_gpio.h"
   #include "wifiiot_gpio_ex.h"

   static void MyTask(void *arg) {
       (void)arg;
       GpioInit();
       IoSetFunc(WIFI_IOT_IO_NAME_GPIO_13, WIFI_IOT_IO_FUNC_GPIO_13_GPIO);
       GpioSetDir(WIFI_IOT_GPIO_IDX_13, WIFI_IOT_GPIO_DIR_OUT);
       while (1) {
           GpioSetOutputVal(WIFI_IOT_GPIO_IDX_13, 1);
           usleep(500000);
           GpioSetOutputVal(WIFI_IOT_GPIO_IDX_13, 0);
           usleep(500000);
       }
   }

   static void MyEntry(void) {
       osThreadAttr_t attr = {0};
       attr.name = "MyTask";
       attr.stack_size = 4096;
       attr.priority = 25;
       osThreadNew((osThreadFunc_t)MyTask, NULL, &attr);
   }
   APP_FEATURE_INIT(MyEntry);
   ```

2. **复用 Wi-Fi 连接**  
   把 `wifi_connect.c/h` 抽到公共目录，D 系列统一引用；增加超时/重试/事件回调。

3. **复用 E53 驱动**  
   把 `E53_*` 抽到 `components/e53`，统一 `Init/Read/Control` 接口，避免 C/D 两份分叉。

4. **中断到线程的标准模式**  
   ISR 只 `osEventFlagsSet`/`osMessageQueuePut`，线程里处理业务；参考 C5/D11。

5. **云平台扩展**  
   - 新增属性：往 `oc_mqtt_profile_kv_t` 链表加节点，填 `key/type/value/nxt`；  
   - 新增命令：在 `deal_cmd_msg` 里加 `command_name` 分支，返回 `cmdresp.ret_code`；  
   - 新增服务：改 `service_id` 和属性表；  
   - 断线重连：在 `task_main_entry` 外层加状态机，`oc_mqtt_profile_disconnect` 后重连。

6. **持久化**  
   用 `utils/native/lite/kv_store` 或 `file` 接口，不要直接写裸 Flash；如果必须写，使用 `USER_RESERVE` 并加 CRC/双备份。

7. **启动顺序**  
   多个 feature 需要顺序时用 `APP_FEATURE_INIT_PRI(func, 0..4)`；`SYS_RUN` 更早，但此时系统服务可能未就绪，适合纯打印/最早初始化。

### 9.3 建议的二次开发目录

```text
applications/BearPi/BearPi-HM_Nano/sample/
├── X1_my_product/
│   ├── BUILD.gn
│   ├── include/
│   │   └── my_product.h
│   └── src/
│       ├── my_product.c
│       ├── wifi_connect.c      # 或引用公共组件
│       └── e53_xxx.c           # 或引用公共组件
└── BUILD.gn                    # 只启用 X1_my_product
```

---

## 10. 快速排障清单

| 现象 | 优先检查 |
|---|---|
| 串口无任何输出 | USB 线/CH340 驱动/COM 口；UART0 115200；是否按了 RESET；是否烧录成功 |
| 烧录失败 | HiBurn 波特率 921600；是否按 RESET；COM 口是否被串口助手占用；是否选对 `allinone.bin` |
| 代码改了没效果 | `sample/BUILD.gn` 是否启用目标；是否重新编译；`out/build.log` 是否出现目标 `.o`；`out/` 是否旧产物 |
| Wi-Fi 连不上 | 2.4 GHz SSID/密码；`WifiConnect` 的 `ssid` 是否完全匹配；路由器是否开 MAC 过滤；串口是否打印扫描列表 |
| 云平台连不上 | 设备 ID/密钥；服务器 IP/端口；产品/服务/属性是否与代码一致；是否明文 1883 被网络限制 |
| 传感器读数 0/不变 | 3.3 V/5 V 供电；I2C 上拉；地址；`IoSetFunc` 是否配对；是否被其他示例占用 |
| 蜂鸣器不响 | GPIO8 是否复用 PWM1；`PwmInit` 是否调用；`duty/freq` 是否合法；蜂鸣器是否 3.3 V 驱动 |
| 按键无反应 | GPIO11/12 上拉；下降沿；中断回调是否注册；是否有其他示例占用 |
| 程序跑飞/重启 | 栈溢出（尤其 printf/大数组）；看门狗；`while(1)` 死等；中断里阻塞；堆溢出 |
| I2C 读写失败 | 地址 7 位/8 位；`(addr<<1)`；总线速率；上拉电阻；是否同时初始化 I2C0/I2C1 |
| GPS 无数据 | UART1 9600；TX/RX 交叉；天线/室外；NMEA 是否输出；GPIO4 是否被 D13 占用 |
| NFC 手机读不到 | NFC 天线是否靠近；NT3H 写入是否成功；NDEF 记录位置；手机 NFC 开关 |

---

## 附录 A：关键源码索引

| 主题 | 文件 |
|---|---|
| 示例选择器 | [sample/BUILD.gn](applications/BearPi/BearPi-HM_Nano/sample/BUILD.gn) |
| 启动段宏 | [ohos_init.h](utils/native/lite/include/ohos_init.h) |
| 启动阶段 | [system_init.c](base/startup/services/bootstrap_lite/source/system_init.c) |
| APP_FEATURE 调用 | [bootstrap_service.c](base/startup/services/bootstrap_lite/source/bootstrap_service.c) |
| Hi3861 启动 | [app_main.c](vendor/hisi/hi3861/hi3861/app/wifiiot_app/src/app_main.c) |
| 默认引脚复用 | [app_io_init.c](vendor/hisi/hi3861/hi3861/app/wifiiot_app/init/app_io_init.c) |
| Flash 分区 | [flash_partition_table.c](vendor/hisi/hi3861/hi3861/platform/system/partition_table/flash_partition_table.c) |
| 链接脚本 | [link.ld.S](vendor/hisi/hi3861/hi3861/build/link/link.ld.S) |
| GPIO 复用枚举 | [wifiiot_gpio_ex.h](base/iot_hardware/interfaces/kits/wifiiot_lite/wifiiot_gpio_ex.h) |
| GPIO API | [wifiiot_gpio.h](base/iot_hardware/interfaces/kits/wifiiot_lite/wifiiot_gpio.h) |
| ADC API | [wifiiot_adc.h](base/iot_hardware/interfaces/kits/wifiiot_lite/wifiiot_adc.h) |
| PWM API | [wifiiot_pwm.h](base/iot_hardware/interfaces/kits/wifiiot_lite/wifiiot_pwm.h) |
| I2C API | [wifiiot_i2c.h](base/iot_hardware/interfaces/kits/wifiiot_lite/wifiiot_i2c.h) |
| UART API | [wifiiot_uart.h](base/iot_hardware/interfaces/kits/wifiiot_lite/wifiiot_uart.h) |
| Flash API | [wifiiot_flash.h](base/iot_hardware/interfaces/kits/wifiiot_lite/wifiiot_flash.h) |
| Wi-Fi STA | [wifi_device.h](foundation/communication/interfaces/kits/wifi_lite/wifiservice/wifi_device.h) |
| Wi-Fi AP | [wifi_hotspot.h](foundation/communication/interfaces/kits/wifi_lite/wifiservice/wifi_hotspot.h) |
| 华为云 profile | [oc_mqtt_profile.h](third_party/iot_link/oc_mqtt/oc_mqtt_profile_v5/oc_mqtt_profile.h) |
| OneNET 头文件 | [onenet.h](applications/BearPi/BearPi-HM_Nano/sample/D7_iot_cloud_onenet/include/onenet.h) |
| 构建配置 | [BearPi-HM_Nano.json](build/lite/product/BearPi-HM_Nano.json) |

## 附录 B：15 分钟接手路线

1. **读构建**：`sample/BUILD.gn` → 确认当前 D1；`build/lite/product/BearPi-HM_Nano.json` → 确认 board/kernel。
2. **读启动**：`app_main.c` → `HOS_SystemInit` → `bootstrap_service.c` → `APP_FEATURE_INIT`。
3. **读一个最简单例子**：B1 看懂“入口创建线程 + 线程死循环 + `usleep`”。
4. **读一个中断例子**：B2/C5 看懂“`GpioRegisterIsrFunc` + 回调置事件”。
5. **读一个 I2C 例子**：C3 看懂“`IoSetFunc` + `I2cInit` + `I2cRead`”。
6. **读一个网络例子**：D3/D4 看懂“`WifiConnect` + Socket”。
7. **读一个云例子**：D6（Paho 自定义）或 D12（iot_link profile）。
8. **改一个引脚**：从 B1 开始，把 GPIO2 改成 GPIO13，确认编译/烧录/现象。
9. **加一个线程**：复制 B1，改成每 200 ms 翻转，验证 `osThreadNew`/`usleep`。
10. **接一个传感器**：复制 C3，改 I2C 地址/寄存器，先用 `printf` 验证原始值，再做换算。

---

*文档基于当前工作区源码静态阅读整理；未执行交叉编译/烧录验证。涉及硬件时序、电平极性、引脚引出以原理图和实测为准。*
