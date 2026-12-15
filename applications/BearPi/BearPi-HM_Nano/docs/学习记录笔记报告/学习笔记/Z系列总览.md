# Z 系列学习笔记总览

Z 系列目前只有两个案例，属于**开发者贡献的底层外设进阶示例**，不是新的传感器/云平台系列。

| 案例 | 笔记 | 做什么 | 核心知识 |
|---|---|---|---|
| Z1 | [Z1.md](Z1.md) | UART 串口收发，带超时断帧 | `hi_uart_*`、20ms 空闲断帧、回显 |
| Z2 | [Z2.md](Z2.md) | Hi3861 内部 Flash 读写 | `FlashRead/FlashWrite`、Flash 偏移、擦除 |

## Z1 和 B6 的区别

| 项目 | B6 基础 UART | Z1 UART 超时收发 |
|---|---|---|
| 波特率 | 9600 | 115200（可改） |
| 接收方式 | 固定长度 `UartRead` | `hi_uart_read_timeout` + 20ms 断帧 |
| 用途 | 自发自收验证 | 接 GPS/串口模块/自定义协议 |
| 代码位置 | `B6_basic_uart` | `Z1_hi3861_uart_ylc` |

## Z2 和普通存储的区别

Z2 直接操作内部 Flash：

- 没有文件系统；
- 没有分区管理；
- 没有磨损均衡；
- 没有掉电保护。

适合学习 Flash 读写原理和保存少量配置；产品项目应使用 KV/分区/文件系统接口。

## 编译目标

```gn
"Z1_hi3861_uart_ylc:uart_hi3861",
"Z2_hi3861_flash_ylc:flash_example",
```

## 阅读顺序

```text
B6 基础 UART
  → Z1 超时断帧 UART
  → D13 GPS（如果要做 GPS 串口解析）

Z2 内部 Flash
  → 用于保存配置/校准参数
```
