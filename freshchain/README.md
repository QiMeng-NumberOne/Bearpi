# 鲜运智联（FreshChain）

基于两个 BearPi-HM Nano、E53_IA1 和 E53_ST1 的农产品产地—运输双节点智能监管系统。

> 本机项目环境：`D:\CodeTools\conda_envs\freshchain\python.exe`（Python 3.11，已安装 paho-mqtt、scikit-learn、pandas、joblib）。  
> 运行步骤见 [README_运行说明.md](README_运行说明.md)。

本目录包含：

- `gateway/`：电脑端本地网关、SQLite历史记录和网页看板。
- `firmware/`：可移植到 BearPi-HM Nano 官方 OpenHarmony 工程的控制逻辑、GPS电子围栏逻辑和集成说明。
- `docs/`：通信协议和现场演示流程。

## 先运行电脑端演示

最简单的方法是双击 `启动看板.bat`，它会启动服务并打开浏览器。

在 PowerShell 中执行：

```powershell
cd .\gateway
python .\server.py --demo
```

浏览器打开 <http://127.0.0.1:8080>。`--demo` 会模拟 IA1 环境数据和 ST1 GPS轨迹，不需要实体板或 MQTT Broker，适合先验证网页和业务流程。

停止服务后，运行 `python .\server.py --demo --reset-db` 可以清空演示数据。

## 接入真实 BearPi

真实节点运行后，电脑端使用 MQTT 接收：

```powershell
python .\server.py --mqtt-host 127.0.0.1 --mqtt-port 1884 --reset-db
```

> 从 `--demo` 切到真实 MQTT 时，第一次要加 `--reset-db`，否则会加载之前模拟器写入 SQLite 的旧数据。

MQTT Broker 可以使用 Mosquitto。没有安装 MQTT 客户端库时，服务仍可启动网页和演示模式；真实 MQTT 模式需要安装：

```powershell
python -m pip install -r .\requirements.txt
```

详细的官方工程接入方式见 [`firmware/README.md`](firmware/README.md)，通信字段见 [`docs/protocol.md`](docs/protocol.md)。

## 目录结构

```text
freshchain/
├─ gateway/
│  ├─ server.py
│  ├─ static/index.html
│  ├─ static/app.js
│  ├─ static/style.css
│  └─ test_server.py
├─ firmware/
│  ├─ common/freshchain_protocol.h
│  ├─ ia1_node/ia1_control.c/.h
│  ├─ st1_node/st1_tracker.c/.h
│  ├─ host_tests/test_logic.c
│  └─ README.md
└─ docs/protocol.md
```

