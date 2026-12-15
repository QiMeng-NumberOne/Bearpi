# BearPi-HM Nano 固件接入说明

这里的 `ia1_control.c` 和 `st1_tracker.c` 是与硬件驱动无关的业务逻辑，可以直接复制到 BearPi-HM Nano 官方 OpenHarmony工程的 sample 目录中。这样先把阈值回差、电子围栏和状态机验证好，再连接实际的 E53 驱动，降低调试风险。

本目录还包含了接近可直接移植的官方SDK任务：

- `openharmony/freshchain_ia1_example.c`：使用官方D12的IA1驱动接口和官方D5的Paho MQTT接口。
- `openharmony/freshchain_st1_example.c`：使用官方D13的ST1驱动接口和官方D5的Paho MQTT接口。
- `openharmony/BUILD.gn.template`：两个节点的构建模板。

烧录前只需要修改两个C文件顶部的Wi‑Fi名称、Wi‑Fi密码和电脑局域网IP，然后将对应节点目录放入官方工程。两个BearPi不能使用相同的MQTT client ID。

## 官方工程基线

优先使用 BearPi-HM Nano 官方工程中的以下例程：

- `C2_e53_ia1_temp_humi_pls`：IA1传感器、补光灯和风扇。
- `D2_iot_wifi_sta_connect`：Wi‑Fi连接。
- `D5_iot_mqtt`：MQTT通信。
- `D12_iot_cloud_oc_agriculture`：农业业务例程参考。
- `D13_iot_cloud_oc_gps`：GPS物流例程参考。

官方工程的目录与例程列表见：
<https://gitee.com/bearpi/bearpi-hm_nano/blob/master/README.md>

## IA1节点接入流程

`openharmony/freshchain_ia1_example.c`已经把以下步骤串起来；如果你的官方工程版本API略有差异，以本地D12例程为准：

1. 启动时调用 `E53_IA1_Init()`。
2. 每1秒调用 `E53_IA1_Read_Data()`。
3. 将 `E53_IA1_Data.Temperature`、`Humidity`、`Lux` 传给 `ia1_control_step()`。
4. 根据 `control.fanOn` 调用 `Motor_StatusSet(ON/OFF)`。
5. 根据 `control.lightOn` 调用 `Light_StatusSet(ON/OFF)`。
6. 通过MQTT发布 `freshchain/ia1/telemetry`。
7. 在MQTT接收任务中解析 `freshchain/ia1/command`，再调用 `ia1_control_apply_command()`。

推荐配置：

```c
Ia1Config config = {
    .luxLow = 20.0f,
    .luxHigh = 40.0f,
    .temperatureLow = 24.0f,
    .temperatureHigh = 30.0f,
    .humidityLow = 65.0f,
    .humidityHigh = 75.0f,
};
```

控制逻辑必须在本地任务中执行，不能等待MQTT命令或电脑端响应。

## ST1节点接入流程

`openharmony/freshchain_st1_example.c`已经把以下步骤串起来；如果你的官方工程版本API略有差异，以本地D13例程为准：

1. 启动时调用 `E53ST1Init()`。
2. 周期调用 `E53ST1ReadData(&data)`。
3. 将GPS有效性、经纬度传给 `st1_tracker_step()`。
4. 运输开始时调用 `st1_tracker_apply_command(...START_TRANSPORT)`。
5. 当 `tracker.alarmLatched` 为1时打开蜂鸣器；消音后关闭蜂鸣器输出，但保留报警状态。
6. 通过MQTT发布 `freshchain/st1/telemetry`。

GPS数据无效时必须上报 `gps_valid=0`，不能把无效经纬度当成0°坐标参与电子围栏判断。

## MQTT JSON最小字段

IA1：

```json
{
  "node":"ia1",
  "temperature":26.5,
  "humidity":58.2,
  "lux":35.4,
  "fan":0,
  "light":1,
  "mode":"auto",
  "environment_status":"normal"
}
```

ST1：

```json
{
  "node":"st1",
  "gps_valid":1,
  "latitude":31.2304,
  "longitude":121.4737,
  "speed":0.0,
  "zone_status":"in_zone",
  "alarm":0,
  "buzzer":0,
  "transport_status":"ready"
}
```

JSON的具体组包方式取决于当前官方工程使用的MQTT封装。不要为了适配看板改动底层E53驱动，只需要在应用任务中把驱动输出转换成上述字段。

## 本地逻辑测试

在本目录的 `host_tests` 下执行：

```powershell
cd .\host_tests
gcc -std=c11 -Wall -Wextra -I..\ia1_node -I..\st1_node test_logic.c ..\ia1_node\ia1_control.c ..\st1_node\st1_tracker.c -lm -o freshchain_logic_tests.exe
.\freshchain_logic_tests.exe
```

预期输出：

```text
freshchain firmware logic tests: PASS
```

