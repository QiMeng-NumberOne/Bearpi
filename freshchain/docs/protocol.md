# FreshChain 通信协议

## MQTT主题

| 主题 | 方向 | 用途 |
|---|---|---|
| `freshchain/ia1/telemetry` | IA1 → 网关 | 环境和执行器状态 |
| `freshchain/st1/telemetry` | ST1 → 网关 | GPS、电子围栏和报警状态 |
| `freshchain/ia1/command` | 网关 → IA1 | 自动/手动、风扇和补光灯控制 |
| `freshchain/st1/command` | 网关 → ST1 | 运输、电子围栏和消音控制 |
| `freshchain/event` | 节点 → 网关 | 报警和业务事件 |

## IA1命令

```json
{"action":"set_mode","mode":"auto"}
{"action":"fan","value":1}
{"action":"fan","value":0}
{"action":"light","value":1}
{"action":"light","value":0}
```

## ST1命令

```json
{"action":"start_transport"}
{"action":"end_transport"}
{"action":"set_geofence","latitude":31.2304,"longitude":121.4737,"radius_m":80}
{"action":"silence"}
```

## 断网策略

- IA1：继续采样和本地阈值控制；网络恢复后继续上报。
- ST1：继续GPS解析和本地电子围栏判断；网络恢复后继续上报。
- 网关：保存最近状态、历史遥测、命令和报警事件到SQLite。

