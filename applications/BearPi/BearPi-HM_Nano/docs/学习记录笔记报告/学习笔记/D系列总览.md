# D 系列学习笔记总览

D 系列是物联网联网/云平台案例：

```text
D1～D2  Wi-Fi 组网
D3～D4  Socket
D5      MQTT
D6～D13 华为云/OneNET + E53 传感器
```

每个案例单独成篇，建议按顺序阅读。

## 一、D1～D13 索引

| 案例 | 笔记 | 内容 | 需要硬件 |
|---|---|---|---|
| D1 | [D1.md](D1.md) | Wi‑Fi AP 热点 | BearPi 主板 |
| D2 | [D2.md](D2.md) | Wi‑Fi STA 连接路由器 | BearPi 主板 |
| D3 | [D3.md](D3.md) | UDP 客户端 | BearPi 主板 |
| D4 | [D4.md](D4.md) | TCP 服务端 | BearPi 主板 |
| D5 | [D5.md](D5.md) | MQTT 客户端 | BearPi 主板 |
| D6 | [D6.md](D6.md) | 华为云智慧农业 | E53_IA1 |
| D7 | [D7.md](D7.md) | OneNET 云平台 | E53_IA1 |
| D8 | [D8.md](D8.md) | 华为云智慧烟感 | E53_SF1 |
| D9 | [D9.md](D9.md) | 华为云智慧路灯 | E53_SC1 |
| D10 | [D10.md](D10.md) | 华为云智慧井盖 | E53_SC2 |
| D11 | [D11.md](D11.md) | 华为云人体感应 | E53_IS1 |
| D12 | [D12.md](D12.md) | 华为云智慧农业 | E53_IA1 |
| D13 | [D13.md](D13.md) | 华为云智慧物流/GPS | E53_ST1 |

## 二、按目标选择案例

| 想学什么 | 先看 |
|---|---|
| Wi‑Fi 热点/配网 | D1 |
| 连接路由器、拿 IP | D2 |
| UDP 发送/接收 | D3 |
| TCP 服务端 | D4 |
| MQTT 发布/订阅 | D5 |
| 华为云属性上报/命令 | D6、D8～D13 |
| OneNET 上传 | D7 |
| 传感器 + 云平台完整链路 | D8～D13 |

## 三、D 系列通用调用顺序

### 1. 纯网络案例 D1～D5

```text
Wi-Fi 连接/热点
  → 拿 IP
  → socket / MQTT
  → 收发数据
```

### 2. 云平台案例 D6～D13

```text
Wi-Fi 连接
  → 初始化云 SDK
  → 设置设备信息/连接参数
  → 连接云平台
  → 传感器线程读数据
  → 组属性并上报
  → 接收云端命令
  → 执行器动作
  → 回复命令
```

## 四、D6～D13 的云平台差异

| 项目 | D6 | D7 | D8～D13 |
|---|---|---|---|
| 平台 | 华为云 | OneNET | 华为云 |
| SDK | 本地 `oc_mqtt.c` | OneNET SDK | iot_link |
| 设备信息 | `device_info_init` | `device_info_init` 5 参数 | `CONFIG_APP_*` 宏 |
| 上报 | `oc_mqtt_profile_propertyreport(USERNAME,...)` | `onenet_mqtt_upload_digit` | `oc_mqtt_profile_propertyreport(NULL,...)` |

## 五、工程入口

| 案例 | 入口函数 | 线程 |
|---|---|---|
| D1 | `Wifi_AP_Demo` | `WifiAPTask`，10KB，优先级 25 |
| D2 | `WifiClientSTA` | `WifiSTATask`，10KB，优先级 24 |
| D3 | `UDPClientDemo` | `UDPClientTask`，10KB |
| D4 | `TCPServerDemo` | `TCPServerTask`，10KB |
| D5 | `MQTT_Demo` | `MQTT_DemoTask`，10KB |
| D6 | `OC_Demo` | 主线程 10KB + 传感器线程 2KB |
| D7 | `MQTT_Demo` | 上报/传感器两个 10KB 线程 |
| D8～D13 | `OC_Demo` | 主线程 10KB + 传感器线程 4KB（D12 为 2KB） |

所有入口都用：

```c
APP_FEATURE_INIT(入口函数);
```

## 六、D 系列常见配置

| 配置 | 说明 |
|---|---|
| Wi‑Fi SSID/密码 | 2.4 GHz |
| 华为云设备 ID/密钥 | 产品/设备注册后生成 |
| 华为云服务器 | `117.78.5.125:1883`（示例） |
| OneNET 产品/设备/APIKey | D7 专用 |
| MQTT Broker | D5 默认 1883；FreshChain 用 1884 |
| UDP/TCP 端口 | 示例 8888 |

## 七、阅读建议

```text
D1 → D2 → D3 → D4 → D5
  → D6（华为云 + IA1）
  → D7（OneNET + IA1）
  → D8/D9/D10/D11（单传感器云案例）
  → D12（IA1 云控制）
  → D13（ST1 GPS 云案例）
```

> D1～D5 不需要 E53；D6～D13 必须插对应扩展板。  
> D13 是 ST1 的正统案例；D6/D12 需要 E53_IA1。
