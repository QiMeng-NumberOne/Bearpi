# FreshChain 本地运行说明（已放置好）

> **专属环境**：`D:\CodeTools\conda_envs\freshchain`  
> Python 3.11.18 + paho-mqtt 2.1.0 + scikit-learn 1.9.1 + pandas 3.1.0 + statsmodels 0.15.0 + joblib 1.6.0  
> 激活：`conda activate D:\CodeTools\conda_envs\freshchain`  
> 或直接使用：`D:\CodeTools\conda_envs\freshchain\python.exe`

本目录是电脑端网关与参考固件。OpenHarmony 固件样例已经放到：

```text
applications/BearPi/BearPi-HM_Nano/sample/freshchain_ia1/
applications/BearPi/BearPi-HM_Nano/sample/freshchain_st1/
```

当前 `sample/BUILD.gn` **只启用了 IA1**。烧完 IA1 后，改成 ST1 再编译一次，分别烧到两块板。

> IA1 采样周期已改为 **1 秒**；ST1 仍保持 **5 秒**（GPS 一次读取约 1 秒，先不动）。

## AI 预测与预警

网关已接入 `gateway/ai_service.py`，不额外启动服务，随 `server.py` 一起运行：

```text
GET  /api/ai           # 预测 + 当前预警 + 阈值
GET  /api/forecast     # 只取预测
GET  /api/alerts       # 历史预警
POST /api/alerts/{id}/ack
```

预测使用 **SARIMAX**（statsmodels）：把路线点或最近 IA1 实时遥测按 10 秒重采样后拟合 `SARIMAX(1,1,1)`，并加入一天中的小时（两个谐波）和星期几的傅里叶外生变量，用来表达日周期/周周期。返回温度/湿度未来 10 分钟的预测值、80% 预测区间和置信度；样本不足或拟合失败时自动回退到最小二乘线性趋势，并明确返回“数据不足”，不会伪造高置信度。

网页支持两种模式，可手动切换：

- **单点模式**：小车不动，读取最近 30 分钟 IA1 遥测，画温度/湿度/光照折线图，并用虚线显示未来 10 分钟温湿度预测；
- **区域地图模式**：点击“开始路线”让小车移动采集，结束后生成区域温度热力图。

节点在线状态按最近一次 MQTT 遥测判断，超过 **15 秒**没有新数据就视为离线：离线节点的卡片和控制面板仍然保留，但数值全部清空为 `--`、状态显示“未连接”、控制按钮禁用，不再显示旧数据；接回对应节点后自动恢复数值。

单点历史数据接口：

```text
GET /api/series?node=ia1&minutes=30&limit=1200
```

单点预测：

```text
GET /api/ai?scope=single&horizon=10
```

预警按温度/湿度/光照分为 `watch / warning / critical`，同一指标同级别 60 秒冷却；默认只在网页给建议动作。需要 AI 预警直接控制风扇/补光时，启动网关加：

```powershell
D:\CodeTools\conda_envs\freshchain\python.exe server.py --mqtt-host 127.0.0.1 --mqtt-port 1884 --ai-auto-control
```

---

## 一、电脑端：只看网页演示（不需要板子）

要求 Python 3.10+（`server.py` 使用了 `int | None` 类型写法）。

```powershell
cd D:\MyProject\bearpi\bearpi-hm_nano\freshchain\gateway
D:\CodeTools\conda_envs\freshchain\python.exe server.py --demo --reset-db
```

也可以直接双击 `启动看板.bat`，它已经默认使用这个专属环境。

> 双击后会弹出一个标题为 **FreshChain Gateway** 的窗口，这个窗口要一直开着；启动脚本本身的窗口一闪而过是正常的。  
> 如果 **FreshChain Gateway** 窗口显示错误并停住，按窗口里的提示排查，不要直接关掉。

浏览器打开：

```text
http://127.0.0.1:8080
```

演示操作：

1. 等 2–3 秒，IA1 温湿度/光照开始变化。
2. 点“开风扇”“开补光”“自动模式”。
3. 点“开始运输”，约 16 秒后越界报警。
4. 点“消音报警”。
5. 点“结束运输”。

> 手动模式下补光灯不会根据光照自动亮；按钮会高亮显示当前状态。  
> 要恢复自动控制，点“自动模式”。

停止：`Ctrl+C`。

---

## 二、电脑端：接真实 MQTT

1. 安装依赖：

```powershell
cd D:\MyProject\bearpi\bearpi-hm_nano\freshchain\gateway
D:\CodeTools\conda_envs\freshchain\python.exe -m pip install -r ..\requirements.txt
```

2. 启动 Mosquitto（局域网访问时）。项目里已经放好配置和启动脚本：

```text
freshchain\broker\mosquitto.conf
freshchain\broker\start_broker.bat
```

配置内容：

```conf
listener 1884 0.0.0.0
allow_anonymous true
```

安装 Mosquitto 后双击 `start_broker.bat`，或手动执行：

```powershell
cd D:\MyProject\bearpi\bearpi-hm_nano\freshchain\broker
mosquitto -c mosquitto.conf -v
```

Windows 防火墙需要允许 1884 入站。

> Windows 安装包通常会把 Mosquitto 注册成系统服务，默认只监听 `127.0.0.1:1883`，开发板连不上。  
> 本项目特意使用 **1884**，通过 `start_broker.bat` 启动项目自己的 Broker；不要用系统服务的 1883 端口。

3. 启动网关：

```powershell
D:\CodeTools\conda_envs\freshchain\python.exe server.py --mqtt-host 127.0.0.1 --mqtt-port 1884 --reset-db
```

> 从 `--demo` 切换到真实 MQTT 时，第一次一定要加 `--reset-db`。  
> 否则 SQLite 会加载之前模拟器写入的旧温湿度和假轨迹，看起来像“没接板子也有数据”。

4. 浏览器打开 `http://127.0.0.1:8080`。

---

## 三、编译 IA1 固件

1. 修改 `applications/BearPi/BearPi-HM_Nano/sample/freshchain_ia1/freshchain_ia1_example.c` 顶部：

```c
#define FRESHCHAIN_WIFI_SSID "你的WiFi"
#define FRESHCHAIN_WIFI_PASSWORD "你的密码"
#define FRESHCHAIN_MQTT_HOST "电脑的局域网IP"   // 例如 192.168.1.100
```

2. 确认 `sample/BUILD.gn`：

```gn
"freshchain_ia1:freshchain_ia1",
#"freshchain_st1:freshchain_st1",
```

3. 在 Ubuntu 编译机执行：

```bash
cd ~/project/bearpi-hm_nano
python build.py BearPi-HM_Nano
```

4. 产物：

```text
out/BearPi-HM_Nano/Hi3861_wifiiot_app_allinone.bin
```

5. 复制一份留档：

```text
out/BearPi-HM_Nano/ia1_allinone.bin
```

6. HiBurn 921600 烧录，按 RESET。

---

## 四、编译 ST1 固件

1. 修改 `sample/freshchain_st1/freshchain_st1_example.c` 顶部同样的 Wi‑Fi/IP。
2. 修改 `sample/BUILD.gn`：

```gn
#"freshchain_ia1:freshchain_ia1",
"freshchain_st1:freshchain_st1",
```

3. 重新编译，复制：

```text
out/BearPi-HM_Nano/st1_allinone.bin
```

4. 烧录到第二块板。

> 两块板的 `FRESHCHAIN_CLIENT_ID` 必须不同，默认已经是 `freshchain-ia1` / `freshchain-st1`。

---

## 五、联调顺序

1. 电脑先启动 Mosquitto。
2. 电脑启动 `server.py --mqtt-host 127.0.0.1`。
3. IA1 上电，看串口日志和网页是否出现温湿度。
4. ST1 拿到室外，等 GPS 定位。
5. 网页点“开始运输”，走出 80 米，看蜂鸣器和报警。
6. 室内没有 GPS 时，ST1 显示“搜星中”，不要点“开始运输”。

---

## 六、路线采集与温度地图

1. ST1 放到室外，等到网页显示“GPS已定位”；
2. 把小车放到路线起点；
3. 网页点击“开始路线”；
   - 会创建一圈采集记录；
   - 同时向 ST1 发送“开始运输”；
4. 小车沿路线移动，页面显示“采集中”和路线点数；
5. 回到终点后点击“结束路线”；
6. 等待 1–3 秒，温度地图生成；
7. 地图上会显示：
   - 路线；
   - GPS 采样点；
   - 温度热力图；
   - 最低/最高/平均温度。

注意：

- “开始路线”按钮灰色时，说明 GPS 还没定位；
- 地图有效点少于 3 个时，不生成热力图；
- 当前版本只画温度地图；湿度/光照地图是下一阶段；
- 如果地图不生成，检查 IA1 是否在线、`route_points` 是否有数据。

---

## 七、注意

- 当前仓库的 `out/` 是旧的 B2 构建，必须重新编译。
- 网关命令已改成紧凑 JSON（无空格），否则固件匹配不到。
- ST1 的 `E53_ST1.c` 会把 GPIO4（UART0_RXD）设为输出，调试串口只能打印、不能收；这是官方 D13 的遗留问题。
- 固件目前没有 Flash 离线缓存；断网期间数据不会补传。
- GPS 必须室外，天线朝上。

---

## 八、双击后网页拒绝连接怎么办

先确认 **FreshChain Gateway** 窗口是否真的在运行。如果窗口一闪就没了，优先用下面的手动方式看完整报错：

```powershell
cd D:\MyProject\bearpi\bearpi-hm_nano\freshchain\gateway
D:\CodeTools\conda_envs\freshchain\python.exe server.py --demo --host 127.0.0.1 --port 8080
```

正常时会看到：

```text
FreshChain gateway listening at http://127.0.0.1:8080
```

常见原因：

1. **端口 8080 被占用**  
   换端口启动：

   ```powershell
   D:\CodeTools\conda_envs\freshchain\python.exe server.py --demo --host 127.0.0.1 --port 8081
   ```

   然后打开 `http://127.0.0.1:8081`。

2. **Python 路径不存在**  
   确认这个文件存在：

   ```text
   D:\CodeTools\conda_envs\freshchain\python.exe
   ```

3. **工作目录不对**  
   必须在 `freshchain\gateway` 下运行，`server.py` 会按当前目录找 `static/`。

4. **旧进程没有退出**  
   在 PowerShell 里执行：

   ```powershell
   Get-NetTCPConnection -LocalPort 8080 -State Listen
   ```

   如果有输出，结束对应 PID，或直接换 8081 端口。

5. **双击批处理的嵌套引号问题**  
   旧版 `启动看板.bat` 使用 `cmd /k` 嵌套引号，部分机器会解析失败。现在已改成：

   ```text
   启动看板.bat → run_server.bat → 专属 python server.py
   ```

   如果仍然闪退，直接用上面的手动命令，能稳定看到错误信息。
