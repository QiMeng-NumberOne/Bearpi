# 鲜运智联：移动环境地图与 AI 预警系统

## 需求分析与设计文档

| 项目 | 内容 |
|---|---|
| 文档版本 | v1.0 |
| 日期 | 2026-11-02 |
| 状态 | 设计基线，可据此开发 |
| 适用读者 | 课程设计学生、嵌入式开发者、后端/前端开发者、答辩教师 |
| 关联工程 | `D:\MyProject\bearpi\bearpi-hm_nano` |
| 关联模块 | `freshchain/gateway`、`applications/BearPi/BearPi-HM_Nano/sample/freshchain_ia1`、`.../freshchain_st1` |

> **实现状态（2026-11-05）**：`runs`/`route_points` 表、开始/结束路线 API、GPS 与 IA1 时间配对、温度地图 Canvas 已落地。  
> 新增 `gateway/ai_service.py`：温度/湿度 10 分钟趋势预测（含区间/置信度）、`watch/warning/critical` 分级预警、60 秒冷却、网页 AI 预测/预警面板。  
> 湿度/光照地图仍是后续迭代；AI 模型当前为轻量线性趋势基线，数据量增加后可替换为随机森林/梯度提升。

---

## 目录

- [0. 先看结论](#0-先看结论这个项目到底做什么)
- [1. 项目背景与目标](#1-项目背景与目标)
- [2. 范围、假设与约束](#2-范围假设与约束)
- [3. 现状与差距](#3-现状与差距)
- [4. 用户角色与使用场景](#4-用户角色与使用场景)
- [5. 功能需求](#5-功能需求)
- [6. 非功能需求](#6-非功能需求)
- [7. 总体架构](#7-总体架构)
- [8. 硬件设计](#8-硬件设计)
- [9. 数据设计](#9-数据设计)
- [10. 路线与圈次流程](#10-路线与圈次流程)
- [11. 地图设计](#11-地图设计)
- [12. AI 预测与预警设计](#12-ai-预测与预警设计)
- [13. API 设计](#13-api-设计)
- [14. 网页 UI 设计](#14-网页-ui-设计)
- [15. 固件设计](#15-固件设计)
- [16. 网关设计](#16-网关设计)
- [17. 开发环境与部署](#17-开发环境与部署)
- [18. 小白开发步骤](#18-小白开发步骤)
- [19. 测试计划](#19-测试计划)
- [20. 风险与限制](#20-风险与限制)
- [21. 迭代计划](#21-迭代计划)
- [22. 附录](#22-附录)
- [23. 开发完成定义](#23-开发完成定义definition-of-done)
- [24. 关键实现伪代码](#24-关键实现伪代码)

---

# 0. 先看结论：这个项目到底做什么

小车沿着一条固定路线移动，车上搭载两块 BearPi-HM Nano：

- **节点 A（IA1）**：采集温度、湿度、光照；
- **节点 B（ST1）**：采集 GPS 经纬度，并提供蜂鸣器报警。

两块板通过 Wi‑Fi 把数据发到电脑上的 MQTT Broker，电脑上的网关把“同一时刻的 GPS 坐标”和“环境数据”配对，形成路线上的采样点。

每走完一圈路线，系统做三件事：

1. 生成三张地图：
   - 温度分布图；
   - 湿度分布图；
   - 光照分布图。
2. 根据历史圈次，预测未来一段时间的温度和湿度。
3. 根据当前值和预测值产生分级预警，并按规则控制 IA1 的风扇、补光灯。

一句话：

> **小车负责“带着传感器走”，网关负责“把位置和环境拼起来”，网页负责“画三张地图并预警”，AI 负责“预测未来温湿度”。**

---

# 1. 项目背景与目标

## 1.1 背景

传统的产地环境监测通常是固定点位：

- 一个温湿度传感器只能代表一个位置；
- 大棚、仓库、运输车厢内部不同位置的环境可能差异很大；
- 固定点位很难发现“局部高温、局部潮湿、局部缺光”。

把传感器放到小车上，沿着固定路线巡航，可以得到**带位置标签的环境数据**，进而绘制空间分布图。

同时，运输过程需要关注：

- 当前环境是否适合运输；
- 未来一段时间温度/湿度是否会超过安全范围；
- 越界、断电、断网时能否及时发现。

## 1.2 项目目标

### 业务目标

- 用一辆小车、两块开发板，完成“移动环境采集 + 三张地图 + AI 预测预警”的完整闭环；
- 让非专业用户通过网页看懂当前环境、历史路线和风险；
- 让开发者可以按本文档独立完成硬件、固件、网关、网页和 AI 的开发。

### 技术目标

- IA1 环境采样周期 1 秒；
- ST1 GPS 采样周期 5 秒；
- 每完成一圈路线，地图在 3 秒内更新；
- 温度和湿度预测未来 10 分钟；
- 预警分为正常、关注、警告、严重四级；
- 预警可以触发风扇/补光灯，也可以只提示、不自动执行；
- 全流程本地运行，不依赖云平台。

## 1.3 成功标准

| 编号 | 成功标准 | 验证方法 |
|---|---|---|
| SC-01 | 网页能看到 IA1 温度、湿度、光照 | 真实板子运行，页面 1 秒更新 |
| SC-02 | 网页能看到 ST1 经纬度和 GPS 状态 | 室外定位，页面显示坐标 |
| SC-03 | 小车走完一圈后生成三张地图 | 点击“结束路线”，三张图出现 |
| SC-04 | 地图上的点与真实路线一致 | 在操场/停车场走一圈对比 |
| SC-05 | 完成至少 3 圈后能给出温湿度预测 | 预测面板显示数值和置信区间 |
| SC-06 | 超过阈值时能产生预警 | 加热/哈气/遮光测试 |
| SC-07 | 预警能按配置控制风扇/补光灯 | 点击/自动触发，状态变化 |
| SC-08 | 断网、无 GPS、无数据时有明确提示 | 拔电/遮挡/断网测试 |

---

# 2. 范围、假设与约束

## 2.1 本期范围（In Scope）

- 两块 BearPi-HM Nano；
- E53_IA1 环境扩展板；
- E53_ST1 GPS/蜂鸣器扩展板；
- 小车作为移动载体；
- 本地 MQTT Broker；
- 本地 Python 网关；
- 浏览器看板；
- 三张环境地图；
- 温湿度预测；
- 分级预警；
- 风扇/补光灯控制；
- 历史路线回看；
- CSV/JSON 导出。

## 2.2 本期不做（Out of Scope）

- 小车自动驾驶、SLAM、摄像头视觉；
- 小车电机闭环控制（小车可用自带遥控器/人工推行）；
- 云端多用户、账号体系、公网部署；
- 4G 模组、GPS 差分、RTK；
- 工业级防水、防尘、防振认证；
- 多车协同；
- 深度学习大模型；
- 生产级 MQTT 认证和 TLS。

> 如果后续要做“网页遥控小车”，属于独立迭代，不应混入本期验收。

## 2.3 关键假设

1. **IA1 和 ST1 都放在小车上**。  
   如果 IA1 固定在产地，只有一个位置，无法生成“移动环境地图”；此时只能做单点环境监测。
2. 小车沿一条**固定、闭合或往返**的路线行驶。
3. 小车行驶速度不超过 1.5 m/s；否则 5 秒 GPS 采样会导致点间距过大。
4. 电脑和两块板连接同一个 2.4 GHz Wi‑Fi/热点。
5. 电脑运行 Mosquitto，端口 **1884**。
6. 网关和浏览器在同一台电脑上，浏览器访问 `http://127.0.0.1:8080`。
7. 板子没有 RTC，统一使用**网关收到消息的时间**作为时间基准。
8. IA1 的风扇/补光灯装在车上，只用于课程演示；真实仓储控制应把 IA1 固定在产地。

## 2.4 关键约束

| 约束 | 影响 |
|---|---|
| Hi3861 只有 352 KB SRAM、2 MB Flash | 不做边缘大模型，AI 放电脑 |
| 没有摄像头接口 | 不做视觉 |
| GPS 室内无效 | 地图必须在室外采集 |
| Wi‑Fi 覆盖有限 | 80 米路线可能需要路由器/4G |
| 板子无 RTC | 用网关时间对齐 |
| ST1 `UartRead` 可能阻塞约 1 秒 | 不能把电机控制塞进同一循环 |
| IA1/ST1 都使用 GPIO8 | 两块板分开，不能把两个 E53 叠在同一块板上 |

---

# 3. 现状与差距

## 3.1 已有能力

| 模块 | 现状 |
|---|---|
| IA1 固件 | 1 秒采样温湿度/光照，MQTT 上报，风扇/补光灯控制 |
| ST1 固件 | 5 秒 GPS，电子围栏，蜂鸣器，MQTT 上报 |
| 网关 | Python 标准库 HTTP + SQLite + 可选 paho-mqtt |
| 网页 | 实时卡片、路线温度地图 Canvas、控制按钮、事件列表 |
| 演示模式 | `--demo` 模拟器，不接板子也能看页面 |
| GPS 修复 | 清空 UART 缓冲、支持 `$GPRMC/$GNRMC`、检查 `A/V`、无有效定位置 0 |
| 距离算法 | 不依赖 Hi3861 缺失的 `rem_pio2/atan2`，使用小范围等距近似 |

## 3.2 需要新增的能力

| 能力 | 现状 | 目标 |
|---|---|---|
| 路线圈次管理 | **已实现 MVP**：`runs` 表、开始/结束 API | 多路线模板、自动检测回到起点 |
| GPS 与环境配对 | **已实现 MVP**：±2.5 秒窗口、`route_points` | 更精细的时钟同步 |
| 三张地图 | **温度地图已实现**；湿度/光照后端接口已支持，页面待加 | 温度/湿度/光照三个页签 |
| AI 预测 | 无 | 温湿度未来 10 分钟预测 |
| 分级预警 | 只有简单 abnormal | 正常/关注/警告/严重 |
| 自动处理 | 手动按钮/阈值 | 预测触发风扇/补光，带冷却和手动优先 |
| 历史回看 | 只显示最近完成圈次 | 选择圈次、地图、预测、导出 |
| 数据质量 | **`quality` 字段已实现** | 过期数据、GPS 缺失、环境缺失提示 |

## 3.3 现有文件

```text
freshchain/
├── gateway/
│   ├── server.py              # HTTP + SQLite + MQTT + 演示模拟器
│   ├── static/
│   │   ├── index.html
│   │   ├── app.js
│   │   └── style.css
│   └── freshchain.db
├── docs/
│   └── protocol.md
├── firmware/
│   ├── common/
│   ├── ia1_node/
│   └── st1_node/
└── README_运行说明.md

applications/BearPi/BearPi-HM_Nano/sample/
├── freshchain_ia1/
└── freshchain_st1/
```

---

# 4. 用户角色与使用场景

## 4.1 角色

| 角色 | 职责 |
|---|---|
| 操作员 | 上电、放车、开始路线、结束路线、处理预警 |
| 开发者 | 编译固件、配置 Wi‑Fi/IP、维护网关和 AI |
| 观众/答辩教师 | 查看地图、预测、预警和控制效果 |

## 4.2 核心用例

### UC-01 准备设备

操作员：

1. 给 IA1、ST1 上电；
2. 确认两块板连上同一 Wi‑Fi；
3. 确认网页显示“MQTT已连接”；
4. 确认 ST1 显示“GPS已定位”。

### UC-02 开始一圈路线

操作员点击“开始路线”：

- 网关创建 `run`；
- 记录开始时间；
- 可选：向 ST1 发送 `start_transport`；
- 可选：向 IA1 发送 `set_mode auto`；
- 页面进入“采集中”。

### UC-03 小车沿路线移动

- ST1 每 5 秒上报经纬度；
- IA1 每 1 秒上报温湿度/光照；
- 网关把 GPS 点与环境数据配对；
- 页面实时显示当前值和已采集点数；
- 如果 GPS 无效，不生成路线点，显示“GPS搜星中”。

### UC-04 结束路线并生成地图

操作员点击“结束路线”：

- 网关结束 `run`；
- 可选：向 ST1 发送 `end_transport`；
- 生成三张地图；
- 生成统计值（最小/最大/平均）；
- 触发 AI 分析；
- 页面显示“地图已更新”。

### UC-05 查看历史

操作员选择历史 `run`：

- 查看该圈的三张地图；
- 查看路线；
- 查看预测和预警；
- 导出 CSV/JSON。

### UC-06 AI 预测与预警

系统在每圈结束后：

- 用历史圈次预测未来 10 分钟温度/湿度；
- 如果预测超过阈值，产生预警；
- 按配置执行风扇/补光，或只提示。

### UC-07 手动优先

操作员点击“开风扇/关风扇/开补光/关补光”：

- 系统进入手动模式；
- AI 自动控制暂停；
- 手动操作优先；
- 可点击“自动模式”恢复。

### UC-08 异常处理

| 异常 | 系统行为 |
|---|---|
| Wi‑Fi 断开 | 页面显示节点离线；数据不再更新 |
| MQTT 断开 | 页面显示“等待MQTT” |
| GPS 无效 | 显示“搜星中”；不生成路线点 |
| IA1 无数据 | 路线点标记 `missing_env` |
| 数据过期 | 页面显示“数据已过期”，不把旧值当当前值 |
| 地图点太少 | 显示“数据不足”，不画误导性热力图 |

---

# 5. 功能需求

需求编号规则：

- `FR-xx`：功能需求；
- `NFR-xx`：非功能需求；
- `AC-xx`：验收标准。

## 5.1 FR-01 环境数据采集

**描述**：IA1 每 1 秒采集温度、湿度、光照，并通过 MQTT 上报。

**输入**：SHT30、BH1750。

**输出 JSON**：

```json
{
  "node": "ia1",
  "temperature": 27.2,
  "humidity": 61.4,
  "lux": 4.2,
  "fan": 0,
  "light": 0,
  "mode": "auto",
  "environment_status": "abnormal"
}
```

**要求**：

- 采样周期 1 秒，允许 ±0.3 秒；
- 温度单位 °C，保留 1 位小数；
- 湿度单位 %，保留 1 位小数；
- 光照单位 lx，保留 1 位小数；
- 上报失败时保留本地控制，不阻塞传感器读取；
- 断网恢复后继续上报，不要求补传。

**验收 AC-01**：

- `mosquitto_sub` 每秒左右收到一条 IA1 消息；
- 页面温度/湿度/光照每秒左右更新；
- 用手捂传感器，湿度上升；遮光，Lux 下降。

## 5.2 FR-02 GPS 数据采集

**描述**：ST1 每 5 秒读取 GPS，上报经纬度、定位状态、围栏状态。

**输出 JSON**：

```json
{
  "node": "st1",
  "gps_valid": 1,
  "latitude": 31.231360,
  "longitude": 121.474300,
  "speed": 0.0,
  "zone_status": "in_transit",
  "alarm": 0,
  "buzzer": 0,
  "transport_status": "in_transit"
}
```

**要求**：

- 解析 `$GPRMC` 或 `$GNRMC`；
- 只接受状态字段为 `A` 的语句；
- 无有效定位时经纬度为 0，`gps_valid=0`；
- 每次读取前清空 UART 缓冲，不能复用上一次语句；
- GPS 丢失时不生成路线点；
- 5 秒周期允许 ±1 秒。

**验收 AC-02**：

- 室外 30–60 秒内 `gps_valid=1`；
- 移动 10 米以上，经纬度变化；
- 室内/拔天线时显示“搜星中”，不显示旧坐标。

## 5.3 FR-03 路线圈次管理

**描述**：系统以“圈次（run）”为单位组织一次完整路线采集。

**字段**：

```text
run_id, label, route_name, started_ms, ended_ms, status, notes
```

**状态机**：

```text
idle
  │ POST /api/run/start
  ▼
active
  │ POST /api/run/stop        │ 异常/断电
  ▼                           ▼
completed                    aborted
```

**要求**：

- 同一时间只允许一个 `active` run；
- 开始路线时记录 `started_ms`；
- 结束路线时记录 `ended_ms`；
- 开始前如果 GPS 未定位，提示“请先等待 GPS 定位”；
- 结束后不允许继续写入该 run 的路线点；
- 支持“放弃本圈”（aborted），不生成正式地图；
- 历史 run 可删除，但需二次确认。

**验收 AC-03**：

- 点击开始后状态为“采集中”；
- 点击结束后状态为“已完成”；
- 第二圈不会覆盖第一圈数据；
- 同一时间不能开两个 run。

## 5.4 FR-04 GPS 与环境数据配对

**描述**：把 ST1 的 GPS 点与 IA1 的环境数据按时间配对，形成路线点。

**配对规则**：

1. 以 ST1 消息到达网关的时间 `gps_ms` 为基准；
2. 在 `gps_ms ± 2500 ms` 内寻找最近的 IA1 样本；
3. 如果找到，取该样本的温度/湿度/光照；
4. 如果找不到，路线点仍保留，环境字段为 `null`，质量标记 `missing_env`；
5. 如果 GPS 无效，不生成路线点；
6. 时间差 `abs(ia1_ms - gps_ms)` 存入 `ia1_delta_ms`，用于质量分析。

**为什么是 ±2.5 秒**：

- ST1 每 5 秒一个点；
- IA1 每 1 秒一个点；
- ±2.5 秒覆盖两个 GPS 点之间的一半间隔；
- 保证每个 GPS 点有较大概率找到环境数据。

**实现注意（很重要）**：

ST1 消息到达时，未来的 IA1 数据还没来，不能立刻做对称窗口查找。实现时二选一：

1. **推荐**：ST1 点先进入 `pending` 队列，等待 2.5 秒，再从最近的 IA1 缓存中选时间差最小的样本；
2. **简化**：只用过去 2.5 秒内最近的 IA1 样本，不等待。

两种方案都要记录 `ia1_delta_ms`；差值超过 2500ms 时标记 `stale_env`，不要当成正常值。

**验收 AC-04**：

- 每个有效 GPS 点对应一个 `route_points` 行；
- 环境数据的时间差不超过 2500 ms；
- 找不到环境数据时质量标记正确；
- 地图上不会把 `missing_env` 点画成 0。

## 5.5 FR-05 三张环境地图

**描述**：每圈结束后生成温度、湿度、光照三张地图。

**地图内容**：

| 地图 | 字段 | 单位 | 建议色阶 |
|---|---|---|---|
| 温度地图 | `temperature` | °C | 蓝→绿→黄→红 |
| 湿度地图 | `humidity` | % | 黄→绿→蓝 |
| 光照地图 | `lux` | lx | 黑→黄→白 |

**每张地图必须包含**：

- 路线折线；
- 采样点；
- 插值热力图；
- 图例；
- 最小/最大/平均值；
- 本圈编号和时间；
- “数据不足”提示（点数 < 3 时）。

**更新时机**：

- 默认：`run` 结束后生成；
- 可选：采集中每 5 个点刷新一次预览；
- 历史圈次切换时，读取缓存或重新计算。

**验收 AC-05**：

- 三张图可以使用不同色阶；
- 鼠标悬停能看到经纬度和数值；
- 数据点不足时不画热力图；
- 同一圈的三张图路线完全一致。

## 5.6 FR-06 温湿度预测

**描述**：使用历史圈次预测未来 10 分钟的温度和湿度。

**预测对象**：

- 路线上每个采样点/网格单元的温度；
- 路线上每个采样点/网格单元的湿度。

**预测时域**：

- 默认 10 分钟；
- 可配置为 5/10/15 分钟；
- 数据足够时，输出预测值和置信区间；
- 数据不足时，输出“基线预测”并明确标注。

**最低数据要求**：

| 数据量 | 行为 |
|---|---|
| 0 圈 | 不预测，显示“暂无数据” |
| 1 圈 | 只做趋势外推，标注“基线预测” |
| 2–9 圈 | 趋势/线性回归，标注“数据较少” |
| ≥10 圈 | 可训练随机森林/梯度提升，标注模型版本 |

**验收 AC-06**：

- 预测面板显示温度/湿度未来值；
- 显示预测时间范围和模型状态；
- 数据不足时不伪造“AI 高置信度”；
- 预测结果随时间/圈次变化。

## 5.7 FR-07 分级预警

**描述**：根据当前值和预测值产生四级预警。

| 级别 | 含义 | 颜色 | 示例 |
|---|---|---|---|
| normal | 正常 | 绿 | 温度 25°C，湿度 60% |
| watch | 关注 | 黄 | 预测温度 28–30°C |
| warning | 警告 | 橙 | 当前/预测温度 >30°C |
| critical | 严重 | 红 | 温度 >32°C 或湿度 >85% 或快速上升 |

**触发条件**（默认值，可配置）：

```text
温度：
  watch:   预测值 > 28°C
  warning: 当前值或预测值 > 30°C
  critical: 当前值 > 32°C 或 10 分钟内上升 > 3°C

湿度：
  watch:   预测值 > 70%
  warning: 当前值或预测值 > 75%
  critical: 当前值 > 85% 或 10 分钟内上升 > 10%

光照：
  watch:   Lux < 20
  warning: Lux < 10
  critical: 不是安全指标，最高 warning
```

**要求**：

- 预警写入 `alerts` 表；
- 同一指标/同一级别在冷却时间内不重复刷屏；
- 预警可以在页面确认/忽略；
- 预警必须说明“当前值/预测值/阈值/建议动作”；
- 颜色之外还要有文字和图标，不能只靠颜色。

**验收 AC-07**：

- 加热/哈气/遮光能触发对应预警；
- 预警有级别、时间、指标、当前值、阈值；
- 冷却时间内不重复产生相同预警；
- 手动确认后状态可见。

## 5.8 FR-08 预警处理与执行器控制

**描述**：预警可以触发 IA1 风扇/补光灯，也可以只提示。

**处理策略**：

| 预警 | 自动动作 |
|---|---|
| 温度 warning/critical | 开风扇 |
| 湿度 warning/critical | 开风扇 |
| 光照 watch/warning | 开补光灯 |
| 温度恢复正常 | 按回差关风扇 |
| 光照充足 | 按回差关补光灯 |

**要求**：

- 自动动作只在 IA1 `mode=auto` 时执行；
- 手动模式下只提示，不自动改执行器；
- 每次动作有冷却时间（默认 60 秒），避免频繁开关；
- 动作写入 `commands` 表；
- 执行器状态以 IA1 下一次上报为准；
- 连续 3 次命令后状态仍未变化，产生“执行器无响应”事件；
- 支持“仅建议”模式：只显示建议，不发送命令。

**验收 AC-08**：

- 预测温度超阈值，风扇自动打开；
- 手动模式时不自动打开；
- 60 秒内不重复发同一条命令；
- 执行器状态变化能在页面看到。

## 5.9 FR-09 历史与导出

**描述**：可以查看历史圈次并导出数据。

**要求**：

- 历史列表按时间倒序；
- 支持按日期/标签筛选；
- 支持查看某一圈的三张地图；
- 支持导出 CSV/JSON；
- CSV 字段：

```text
run_id,seq,gps_time,latitude,longitude,temperature,humidity,lux,ia1_delta_ms,quality
```

**验收 AC-09**：

- 导出的 CSV 能在 Excel 打开；
- 行数与路线点数一致；
- 缺失环境数据为空，不是 0。

## 5.10 FR-10 配置管理

**描述**：关键参数可配置，不需要改代码。

**配置项**：

```text
温度 watch/warning/critical 阈值
湿度 watch/warning/critical 阈值
光照 watch/warning 阈值
预测时域
地图网格大小
地图最大插值距离
预警冷却时间
自动控制开关
手动优先时长
```

**要求**：

- 配置文件或数据库 `settings` 表；
- 页面可查看当前配置；
- 修改后不需要重启网关（或明确提示重启）；
- 非法值拒绝并提示。

## 5.11 FR-11 运行状态与故障提示

**描述**：页面必须明确告诉用户“数据是不是新的”。

**状态**：

```text
演示模拟模式
MQTT已连接 / 等待MQTT
IA1 在线 / 离线 / 数据过期
ST1 在线 / 离线 / 搜星中
GPS已定位 / GPS信号弱
采集中 / 已完成 / 已中止
AI分析中 / 数据不足 / 预测完成
```

**要求**：

- 数据超过 3 个采样周期未更新，标记“数据过期”；
- 不能用旧数据冒充当前数据；
- 断网时保留最后一次状态，但显示灰色/过期；
- 错误提示给出可操作建议。

## 5.12 FR-12 演示模式

**描述**：没有硬件时也能演示完整流程。

**要求**：

- `--demo` 模拟 IA1/ST1；
- 模拟小车沿固定路线移动；
- 可以模拟温度上升、湿度上升、光照下降；
- 可以模拟预警和 AI 结果；
- 页面明确显示“演示模拟模式”；
- 演示数据不得混入真实数据（建议使用独立 DB）。

---

# 6. 非功能需求

## 6.1 性能

| 编号 | 要求 |
|---|---|
| NFR-P01 | IA1 采样周期 1 秒 ±0.3 秒 |
| NFR-P02 | ST1 采样周期 5 秒 ±1 秒 |
| NFR-P03 | 页面刷新间隔 ≤2 秒 |
| NFR-P04 | 单圈 10 分钟、600 个 IA1 点、120 个 GPS 点，地图生成 ≤3 秒 |
| NFR-P05 | 预测计算 ≤10 秒（后台执行，不阻塞页面） |
| NFR-P06 | 网关内存占用 ≤200 MB |
| NFR-P07 | SQLite 单圈数据 ≤5 MB |

## 6.2 可靠性

- 网关异常退出后重启，历史数据不丢；
- MQTT 断线自动重连；
- 板子断网后本地控制继续；
- 同一时间只允许一个 active run；
- 写数据库使用锁，避免多线程损坏；
- AI 失败不能影响地图和实时页面。

## 6.3 易用性

- 小白按文档可以完成部署；
- 页面关键按钮不超过 6 个/屏；
- 颜色之外有文字；
- 错误提示说明“发生了什么、怎么处理”；
- 移动端可读。

## 6.4 安全性

- MQTT 只监听可信局域网；
- 不使用公网匿名 Broker；
- 不把 1884 暴露到互联网；
- 配置文件不提交真实 Wi‑Fi 密码；
- 控制命令只能来自本地页面/局域网。

## 6.5 可维护性

- 模块分层：采集、配对、地图、AI、预警、UI；
- 关键算法有单元测试；
- 数据表有索引；
- 配置与代码分离；
- 日志包含时间、节点、错误原因。

## 6.6 数据质量

- 缺失值用 `null`，不用 0 代替；
- GPS 无效点不进入地图；
- 环境缺失点标记 `missing_env`；
- 地图插值有最大距离限制；
- 预测明确标注数据量和模型类型。

---

# 7. 总体架构

## 7.1 架构图

```text
┌────────────────────────────── 小车 ──────────────────────────────┐
│                                                                  │
│  E53_IA1 ── I2C1 ── BearPi IA1 ── Wi-Fi ──┐                      │
│  (温湿度/光照/风扇/灯)                     │                      │
│                                           │                      │
│  E53_ST1 ── UART1 ── BearPi ST1 ── Wi-Fi ─┤                      │
│  (GPS/蜂鸣器)                              │                      │
└───────────────────────────────────────────┼──────────────────────┘
                                            │ 2.4 GHz
                                            ▼
                                   ┌─────────────────┐
                                   │ Mosquitto 1884  │
                                   └────────┬────────┘
                                            │ MQTT
                                            ▼
┌──────────────────────────── 电脑网关 ────────────────────────────┐
│                                                                  │
│  MQTT 订阅 ──► 配对/圈次管理 ──► SQLite                         │
│       │              │              │                            │
│       │              ▼              ▼                            │
│       │          地图服务        AI 预测/预警                    │
│       │              │              │                            │
│       └──────────────┴──────────────┘                            │
│                          │ HTTP 8080                              │
└──────────────────────────┼───────────────────────────────────────┘
                           ▼
                    ┌─────────────┐
                    │ 浏览器看板  │
                    │ 三张地图    │
                    │ 预测/预警   │
                    └─────────────┘
```

## 7.2 组件职责

| 组件 | 职责 |
|---|---|
| IA1 固件 | 1 秒采样、自动/手动控制、MQTT 上报 |
| ST1 固件 | 5 秒 GPS、电子围栏、蜂鸣器、MQTT 上报 |
| Mosquitto | 消息中转，端口 1884 |
| 网关 HTTP | 提供页面、API、静态文件 |
| 圈次管理 | 开始/结束/取消路线 |
| 配对器 | GPS 与环境按时间配对 |
| 地图服务 | 投影、IDW 插值、色阶、缓存 |
| AI 服务 | 特征工程、预测、异常检测 |
| 预警服务 | 阈值判断、分级、冷却、动作 |
| SQLite | 遥测、路线点、预测、预警、命令 |
| 浏览器 | 展示和交互 |

## 7.3 数据流

1. IA1 每 1 秒发布 `freshchain/ia1/telemetry`；
2. ST1 每 5 秒发布 `freshchain/st1/telemetry`；
3. 网关收到消息，写入 `telemetry`；
4. 如果是 ST1 且 `run` 处于 active，生成 `route_points`；
5. 配对器找最近的 IA1 样本，填入温度/湿度/光照；
6. 页面轮询 `/api/state`，显示实时值；
7. 结束 run 后，地图服务生成三张图；
8. AI 服务读取历史 run，训练/预测；
9. 预警服务产生 `alerts`；
10. 控制服务按需发送 MQTT 命令。

---

# 8. 硬件设计

## 8.1 物料清单

| 物料 | 数量 | 说明 |
|---|---|---|
| BearPi-HM Nano | 2 | IA1 节点、ST1 节点 |
| E53_IA1 | 1 | SHT30、BH1750、风扇、补光灯 |
| E53_ST1 | 1 | GPS、蜂鸣器 |
| 小车底盘 | 1 | 能载两块板 + 电源 |
| 5V/2A 充电宝 | 2 | 两块板独立供电更稳 |
| USB 数据线 | 2 | 供电 + 烧录 |
| GPS 天线 | 1 | 必须接，放车顶 |
| 2.4 GHz 路由器/手机热点 | 1 | 覆盖路线 |
| 塑料盒/泡棉/扎带 | 若干 | 固定、减震 |
| 可选：USB-TTL | 1 | 调试 GPS 原始 NMEA |

## 8.2 节点 A：IA1

```text
BearPi-HM Nano
  E53 接口 ── E53_IA1
  USB 5V   ── 充电宝/UBEC
  Wi-Fi    ── 2.4GHz 热点
```

- SHT30：I2C1，地址 0x44；
- BH1750：I2C1，地址 0x23；
- 风扇：GPIO8；
- 补光灯：GPIO14；
- 采样：1 秒。

## 8.3 节点 B：ST1

```text
BearPi-HM Nano
  E53 接口 ── E53_ST1
  GPS UART1：GPIO5/6，9600
  蜂鸣器 PWM1：GPIO8
  USB 5V
```

- GPS 天线放车顶；
- 蜂鸣器用于越界报警；
- 采样：5 秒。

## 8.4 小车安装

```text
        GPS 天线（车顶，朝上）
              │
     ┌────────┴────────┐
     │  ST1 板   IA1 板 │
     │   （塑料盒）      │
     └────────┬────────┘
              │
        独立 5V 电源
              │
           小车底盘
```

要求：

- 两块板都放在塑料盒内；
- GPS 天线远离电机、电调、电池、金属；
- 天线陶瓷面朝上；
- USB 线做应力固定；
- 电机电源与板子电源分开，共地；
- 不要用金属盒盖住天线。

## 8.5 供电

推荐：

```text
充电宝 5V/2A ── USB ── BearPi
```

如果从小车电池取电：

```text
小车电池 ── 5V UBEC ── BearPi
          └─ 电机驱动
```

注意：

- 电机启动瞬间电流大，可能把 5V 拉低；
- 加 470–1000 µF 电容；
- 电机地线和板子地线共地，但大电流不要走板子地；
- 不要用 BearPi 的 3.3V 给电机供电。

## 8.6 网络

```text
SSID：2.4 GHz 热点/路由器
密码：WPA2
电脑 IP：ipconfig 的 WLAN IPv4
板子 MQTT Host：电脑 IP
端口：1884
```

- 手机热点覆盖通常 20–50 米；
- 80 米路线建议路由器放高处或使用 4G 路由器；
- 电脑防火墙放行 1884；
- 板子和电脑必须在同一网段。

## 8.7 引脚与冲突

| 功能 | 引脚 | 备注 |
|---|---|---|
| IA1 I2C1 | GPIO0/1 | SHT30/BH1750 |
| ST1 UART1 | GPIO5/6 | GPS 9600 |
| 调试 UART0 | GPIO3/4 | 115200 |
| E53 扩展 | GPIO7/8/14 | 不同 E53 板复用 |
| IA1 风扇 | GPIO8 | 与 ST1 蜂鸣器同脚，但不同板 |
| IA1 补光 | GPIO14 | |
| ST1 蜂鸣器 | GPIO8/PWM1 | |
| I2C0 | GPIO9/10 | 可扩展 |
| ADC | GPIO11/12 | ADC5/6 |
| 空闲 | GPIO13 | 可扩展 |

规则：

- 不要把 E53_IA1 和 E53_ST1 叠在同一块 BearPi 上；
- 两块板各自使用自己的 E53；
- 如果增加电机/传感器，先画引脚表；
- 避免占用 GPIO3/4（调试串口）和 GPIO5/6（GPS）。

## 8.8 GPS 天线

- 必须接天线；
- 陶瓷面朝天空；
- 不要被手、金属、电池遮挡；
- 冷启动 30–60 秒，室内无效；
- 天线线不要和电机线捆在一起。

---

# 9. 数据设计

## 9.1 时间模型

板子没有 RTC，因此：

- 所有时间以**网关收到消息的 `received_ms`** 为准；
- 页面显示本地时区时间；
- 配对使用同一台电脑的时钟；
- 不依赖板子上报的时间；
- 如果以后加 RTC/NTP，可增加 `device_ms`，但本期不用。

## 9.2 MQTT 主题

| 主题 | 方向 | 用途 |
|---|---|---|
| `freshchain/ia1/telemetry` | IA1 → 网关 | 温湿度/光照/执行器 |
| `freshchain/st1/telemetry` | ST1 → 网关 | GPS/围栏/蜂鸣器 |
| `freshchain/ia1/command` | 网关 → IA1 | 模式/风扇/补光 |
| `freshchain/st1/command` | 网关 → ST1 | 运输/围栏/消音 |
| `freshchain/event` | 节点 → 网关 | 报警/业务事件 |

## 9.3 IA1 遥测

```json
{
  "node": "ia1",
  "temperature": 27.2,
  "humidity": 61.4,
  "lux": 4.2,
  "fan": 0,
  "light": 0,
  "mode": "auto",
  "environment_status": "abnormal"
}
```

字段说明：

| 字段 | 类型 | 单位 | 必填 |
|---|---|---|---|
| temperature | number | °C | 是 |
| humidity | number | % | 是 |
| lux | number | lx | 是 |
| fan | 0/1 | - | 是 |
| light | 0/1 | - | 是 |
| mode | auto/manual | - | 是 |
| environment_status | normal/warning/abnormal | - | 是 |

## 9.4 ST1 遥测

```json
{
  "node": "st1",
  "gps_valid": 1,
  "latitude": 31.231360,
  "longitude": 121.474300,
  "speed": 0.0,
  "zone_status": "in_transit",
  "alarm": 0,
  "buzzer": 0,
  "transport_status": "in_transit"
}
```

字段说明：

| 字段 | 类型 | 单位 | 必填 |
|---|---|---|---|
| gps_valid | 0/1 | - | 是 |
| latitude | number | 度 | 是（无效时 0） |
| longitude | number | 度 | 是（无效时 0） |
| speed | number | m/s | 当前固定 0，可后续解析 |
| zone_status | in_zone/in_transit/out_of_zone/delivered/gps_searching | - | 是 |
| alarm | 0/1 | - | 是 |
| buzzer | 0/1 | - | 是 |
| transport_status | ready/in_transit/out_of_zone/delivered | - | 是 |

## 9.5 命令

IA1：

```json
{"action":"set_mode","mode":"auto"}
{"action":"fan","value":1}
{"action":"fan","value":0}
{"action":"light","value":1}
{"action":"light","value":0}
```

ST1：

```json
{"action":"start_transport"}
{"action":"end_transport"}
{"action":"silence"}
{"action":"set_geofence","latitude":31.2304,"longitude":121.4737,"radius_m":80}
```

要求：

- 网关发送**紧凑 JSON**；
- 固件同时兼容紧凑和带空格 JSON；
- 命令必须带 `node` 字段（HTTP 层）；
- 固件不认识的命令忽略；
- 命令发送失败要记录。

## 9.6 SQLite 表

### 9.6.1 现有表

```sql
telemetry(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  received_ms INTEGER NOT NULL,
  node TEXT NOT NULL,
  payload TEXT NOT NULL
);

events(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  received_ms INTEGER NOT NULL,
  node TEXT,
  level TEXT NOT NULL,
  message TEXT NOT NULL,
  payload TEXT
);

commands(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  sent_ms INTEGER NOT NULL,
  node TEXT NOT NULL,
  payload TEXT NOT NULL
);
```

### 9.6.2 新增：圈次

```sql
CREATE TABLE IF NOT EXISTS runs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    label TEXT,
    route_name TEXT,
    started_ms INTEGER NOT NULL,
    ended_ms INTEGER,
    status TEXT NOT NULL CHECK(status IN ('active','completed','aborted')),
    notes TEXT
);
CREATE INDEX IF NOT EXISTS idx_runs_time ON runs(started_ms DESC);
```

### 9.6.3 新增：路线点

```sql
CREATE TABLE IF NOT EXISTS route_points (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    run_id INTEGER NOT NULL,
    seq INTEGER NOT NULL,
    gps_ms INTEGER NOT NULL,
    latitude REAL NOT NULL,
    longitude REAL NOT NULL,
    ia1_ms INTEGER,
    temperature REAL,
    humidity REAL,
    lux REAL,
    ia1_delta_ms INTEGER,
    quality TEXT NOT NULL DEFAULT 'ok',
    FOREIGN KEY(run_id) REFERENCES runs(id)
);
CREATE INDEX IF NOT EXISTS idx_route_run_seq ON route_points(run_id, seq);
CREATE INDEX IF NOT EXISTS idx_route_run_time ON route_points(run_id, gps_ms);
```

`quality` 取值：

```text
ok              GPS 和环境都正常
missing_env     有 GPS，没有环境数据
stale_env       环境数据时间差过大
gps_invalid     不应写入；仅用于错误统计
```

### 9.6.4 新增：预测

```sql
CREATE TABLE IF NOT EXISTS forecasts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    run_id INTEGER NOT NULL,
    created_ms INTEGER NOT NULL,
    target_ms INTEGER NOT NULL,
    horizon_min INTEGER NOT NULL,
    latitude REAL,
    longitude REAL,
    metric TEXT NOT NULL CHECK(metric IN ('temperature','humidity')),
    value REAL NOT NULL,
    lower REAL,
    upper REAL,
    model TEXT NOT NULL,
    confidence REAL,
    FOREIGN KEY(run_id) REFERENCES runs(id)
);
CREATE INDEX IF NOT EXISTS idx_forecast_run_metric ON forecasts(run_id, metric);
```

### 9.6.5 新增：预警

```sql
CREATE TABLE IF NOT EXISTS alerts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    run_id INTEGER,
    ts_ms INTEGER NOT NULL,
    level TEXT NOT NULL CHECK(level IN ('normal','watch','warning','critical')),
    metric TEXT NOT NULL,
    value REAL,
    threshold REAL,
    message TEXT NOT NULL,
    action TEXT,
    acknowledged_ms INTEGER,
    payload TEXT
);
CREATE INDEX IF NOT EXISTS idx_alerts_time ON alerts(ts_ms DESC);
```

### 9.6.6 新增：设置

```sql
CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_ms INTEGER NOT NULL
);
```

默认配置：

```json
{
  "temp_watch": 28,
  "temp_warning": 30,
  "temp_critical": 32,
  "humidity_watch": 70,
  "humidity_warning": 75,
  "humidity_critical": 85,
  "lux_watch": 20,
  "lux_warning": 10,
  "forecast_horizon_min": 10,
  "grid_cols": 60,
  "grid_rows": 60,
  "max_idw_distance_m": 80,
  "alert_cooldown_sec": 60,
  "auto_control": true,
  "manual_override_sec": 300
}
```

### 9.6.7 数据保留

- 遥测原始数据保留 30 天；
- `route_points` 保留 90 天；
- `forecasts`/`alerts` 保留 90 天；
- 提供手动清理接口；
- 清理前备份。

## 9.7 数据质量规则

| 情况 | 处理 |
|---|---|
| IA1 温度/湿度为 NaN/Inf | 丢弃该字段 |
| 温度不在 -40–80°C | 标记异常，不参与地图 |
| 湿度不在 0–100% | 标记异常 |
| Lux < 0 | 标记异常 |
| GPS 经纬度为 0 | 视为无效 |
| GPS 超出中国范围（可选） | 标记异常 |
| 环境时间差 > 2500ms | `stale_env` |
| 单圈有效点 < 3 | 不生成热力图 |

---

# 10. 路线与圈次流程

## 10.1 路线定义

本期不要求自动识别路线，路线由操作员实际行驶决定。

可配置：

```text
route_name: "A区一圈"
label: "2026-11-02 第1圈"
```

后续可增加：

- 路线模板；
- 起点/终点；
- 自动检测回到起点；
- 多路线管理。

## 10.2 开始路线前置条件

- MQTT 已连接；
- ST1 在线；
- `gps_valid=1`；
- IA1 在线；
- 没有 active run。

如果 GPS 无效：

```text
提示：请将小车放到室外，等待 GPS 定位后再开始。
```

## 10.3 开始路线

```http
POST /api/run/start
Content-Type: application/json

{"label":"第1圈","route_name":"A区一圈","start_transport":true}
```

返回：

```json
{"ok":true,"run_id":1,"started_ms":1790000000000}
```

服务端动作：

1. 创建 `runs`；
2. 设置 `status=active`；
3. 可选发布 ST1 `start_transport`；
4. 可选发布 IA1 `set_mode auto`；
5. 清空当前 run 的配对缓存；
6. 页面进入“采集中”。

## 10.4 采集中

每个 ST1 有效 GPS 点：

```text
run active?
  ├─ 否：忽略
  └─ 是：
       gps_valid?
         ├─ 否：记录 gps_gap，不生成点
         └─ 是：
              找 IA1 最近样本
              ├─ 找到：写入 route_points
              └─ 找不到：写入 route_points，quality=missing_env
```

每个 IA1 点：

- 更新 `latest.ia1`；
- 写入环形缓存（最近 10 秒）；
- 不直接生成路线点；
- 等待 ST1 触发配对。

## 10.5 结束路线

```http
POST /api/run/stop
Content-Type: application/json

{"run_id":1,"status":"completed","end_transport":true}
```

服务端动作：

1. 校验 run 是 active；
2. 写入 `ended_ms`；
3. 状态改为 `completed`；
4. 可选发送 ST1 `end_transport`；
5. 触发地图生成；
6. 触发 AI 分析；
7. 返回统计。

## 10.6 中止路线

- 点击“放弃本圈”；
- 状态 `aborted`；
- 不生成正式地图；
- 数据保留用于调试，但默认不在历史列表显示。

## 10.7 断电/断网恢复

- 网关重启后，active run 如果超过 30 分钟没有新点，自动标记 `aborted`；
- 板子重启后继续上报，但不会自动加入旧 run；
- 需要操作员重新开始一圈；
- 历史数据不丢。

---

# 11. 地图设计

## 11.1 三张地图

| 地图 | 数据 | 用途 |
|---|---|---|
| 温度地图 | temperature | 找局部高温/低温 |
| 湿度地图 | humidity | 找局部潮湿/干燥 |
| 光照地图 | lux | 找局部缺光/强光 |

三张图共用：

- 路线；
- 采样点；
- 坐标范围；
- 当前圈次；
- 图例；
- 统计值。

## 11.2 为什么默认用 Canvas，不用在线地图

- 课堂/实验室网络可能无法访问地图瓦片；
- 不能依赖 CDN；
- Canvas 可以离线运行；
- 对课程演示足够。

如果网络稳定，可增加 Leaflet + OpenStreetMap：

- 需要瓦片服务；
- 需要处理坐标系；
- 需要缓存；
- 不是本期必需。

## 11.3 坐标投影

使用局部等距圆柱：

```text
lat0 = 所有点的平均纬度
lon0 = 所有点的平均经度

x = (lon - lon0) * cos(lat0)
y = (lat - lat0)
```

然后缩放到 Canvas：

```text
px = padding + (x - minX) / (maxX - minX) * (width - 2*padding)
py = height - padding - (y - minY) / (maxY - minY) * (height - 2*padding)
```

要求：

- 保持等比例，不要拉伸；
- 自动留边距；
- 单点/两点时使用最小范围，避免除以 0；
- 路线和热力图使用同一投影。

## 11.4 IDW 插值

反距离加权：

```text
w_i = 1 / (d_i^2 + 1e-6)
value(x,y) = Σ(w_i * v_i) / Σ(w_i)
```

实现要求：

- 网格默认 60×60；
- 只使用有效点；
- 如果最近点距离 > `max_idw_distance_m`（默认 80 米），该网格透明；
- 计算距离用等距近似，不用 Haversine；
- 复杂度 O(grid × points)，600 点/60×60 可接受；
- 缓存结果，切换指标不重算全部。

## 11.5 色阶

### 温度

```text
< 10°C    深蓝
10–20     蓝
20–28     绿
28–30     黄
30–32     橙
> 32      红
```

### 湿度

```text
< 30%     黄
30–60     浅绿
60–75     绿
75–85     蓝
> 85      深蓝
```

### 光照

```text
< 10 lx   黑
10–50     深灰
50–200    暗黄
200–500   黄
500–1000  亮黄
> 1000    白
```

要求：

- 图例显示数值；
- 不要只用颜色；
- 点悬停显示具体值；
- 颜色对色盲友好（可加纹理/数值）。

## 11.6 地图元素

| 元素 | 要求 |
|---|---|
| 路线 | 灰色/蓝色折线，带方向箭头 |
| 采样点 | 小圆点，点击显示数值 |
| 热力图 | 半透明覆盖 |
| 图例 | 右上/右下，带单位 |
| 统计 | 最小/最大/平均 |
| 标题 | 指标 + 圈次 + 时间 |
| 空状态 | “完成一圈后生成” |
| 加载态 | “正在生成地图…” |
| 错误态 | “地图生成失败，查看日志” |

## 11.7 更新时机

默认：

```text
run completed → 生成三张地图 → 返回 run summary
```

可选：

```text
采集中每 5 个点 → 生成低分辨率预览
```

要求：

- 正式地图只在 run 结束后生成；
- 预览不能覆盖正式结果；
- 地图生成失败不能影响原始数据；
- 页面显示“本圈地图基于 N 个点”。

## 11.8 数据不足

| 有效点数 | 行为 |
|---|---|
| 0 | 不生成，显示“无有效数据” |
| 1–2 | 只画点/路线，不画热力图 |
| 3–10 | 低分辨率热力图，提示“点较少” |
| >10 | 正常热力图 |

---

# 12. AI 预测与预警设计

## 12.1 AI 目标

- 预测未来 10 分钟温度；
- 预测未来 10 分钟湿度；
- 识别异常升高/降低；
- 产生可解释的预警；
- 触发风扇/补光灯；
- 不控制小车。

## 12.2 为什么 AI 放电脑

- Hi3861 RAM/Flash 太小；
- scikit-learn 已在电脑环境；
- 训练/推理不影响板子实时性；
- 模型可替换、可解释；
- 后续可换云。

## 12.3 数据来源

```text
route_points:
  run_id, seq, gps_ms, latitude, longitude,
  temperature, humidity, lux, ia1_delta_ms, quality
```

一条 route point 是一个“空间点 + 时间点”。

## 12.4 预测口径

本期定义：

> 对每个路线采样点/网格单元，预测**未来 10 分钟**的温度和湿度。

如果用户想要“下一圈”的预测：

- 用 `horizon_min = 圈时长`；
- 或在 UI 选择“下一圈”。

## 12.5 最低数据量

| 圈数 | 模型 |
|---|---|
| 0 | 无预测 |
| 1 | 线性趋势基线 |
| 2–9 | 线性回归/随机森林小模型，标记“数据较少” |
| ≥10 | 随机森林/梯度提升，按圈划分训练/验证 |

## 12.6 基线预测

### 持久化

```text
pred(t+h) = value(t)
```

### 线性趋势

对同一网格单元最近 3 圈的值做线性拟合：

```text
pred(t+h) = a + b * (t+h)
```

要求：

- 至少 3 个历史点；
- 斜率限制在合理范围；
- 超出物理范围截断（温度 -40–80，湿度 0–100）。

## 12.7 机器学习模型

推荐：

```text
temperature: RandomForestRegressor / HistGradientBoostingRegressor
humidity:    RandomForestRegressor / HistGradientBoostingRegressor
```

特征：

```text
当前值
前 1/2/3 圈同位置值
最近 3 圈均值/标准差
时间（小时 sin/cos）
纬度/经度
风扇/补光状态
圈次序号
```

标签：

```text
下一圈同位置温度/湿度
或 10 分钟后同位置值
```

训练/验证：

- 按圈划分，不能随机打乱；
- 前 70% 圈训练，后 30% 验证；
- 输出 MAE/RMSE；
- 模型文件 `joblib`；
- 指标写入 JSON。

## 12.8 异常检测

方法：

- 同位置历史 z-score；
- IsolationForest（多维：温度、湿度、光照、变化率）；
- 规则：10 分钟内温度上升 >3°C，湿度上升 >10%。

输出：

```json
{
  "metric": "temperature",
  "level": "warning",
  "current": 31.2,
  "predicted": 33.0,
  "threshold": 30.0,
  "reason": "预测 10 分钟后超过阈值",
  "confidence": 0.78
}
```

## 12.9 预警分级

默认规则：

```text
温度：
  watch:   预测 > 28
  warning: 当前或预测 > 30
  critical: 当前 > 32 或 10 分钟上升 > 3

湿度：
  watch:   预测 > 70
  warning: 当前或预测 > 75
  critical: 当前 > 85 或 10 分钟上升 > 10

光照：
  watch:   < 20
  warning: < 10
```

要求：

- 当前值和预测值都参与；
- 预测触发要显示“预测预警”；
- 同一指标同级别 60 秒冷却；
- 预警可确认；
- 预警不能重复刷屏。

## 12.10 预警处理

### 自动模式

```text
温度/湿度 warning/critical → 开风扇
光照 watch/warning → 开补光灯
恢复正常 → 按回差关闭
```

### 手动模式

- 只提示；
- 不自动改执行器；
- 页面显示“手动模式，建议开风扇”。

### 冷却

- 同一动作 60 秒内不重复；
- 状态未变化不重复发；
- 连续 3 次命令无状态变化 → 执行器异常事件。

### 安全

- AI 只做建议/规则触发；
- 最终执行受规则和手动优先约束；
- 不能控制小车；
- 断网不执行远程动作。

## 12.11 评估

| 指标 | 目标 |
|---|---|
| 温度 MAE | ≤1.0°C（≥10 圈） |
| 湿度 MAE | ≤5%（≥10 圈） |
| 预警召回率 | ≥80%（构造测试） |
| 误报率 | ≤20% |
| 预测耗时 | ≤10 秒 |

数据不足时：

- 不报告 MAE；
- 显示“基线预测”；
- 不声称“AI 高精度”。

## 12.12 冷启动与失败

| 情况 | 行为 |
|---|---|
| 无历史 | 不预测，显示“需要至少 1 圈” |
| 1 圈 | 趋势外推，标记“基线” |
| 模型训练失败 | 回退基线，记录错误 |
| 预测 NaN | 丢弃，显示“预测失败” |
| 特征缺失 | 用中位数/上一圈值 |
| 新路线 | 不套用旧路线模型，重新积累 |

---

# 13. API 设计

## 13.1 现有 API

| 方法 | 路径 | 用途 |
|---|---|---|
| GET | `/api/state` | 当前状态、最新值、事件、轨迹 |
| POST | `/api/command` | 发送 IA1/ST1 命令 |
| GET | `/api/history` | 历史遥测 |
| GET | `/api/health` | 健康检查（可选） |

## 13.2 新增 API

### 开始路线

```http
POST /api/run/start
Content-Type: application/json

{
  "label": "2026-11-02 第1圈",
  "route_name": "A区一圈",
  "start_transport": true
}
```

响应：

```json
{
  "ok": true,
  "run_id": 1,
  "started_ms": 1790000000000
}
```

### 结束路线

```http
POST /api/run/stop

{"run_id":1,"status":"completed","end_transport":true}
```

响应：

```json
{
  "ok": true,
  "run_id": 1,
  "points": 118,
  "valid_env_points": 110,
  "map_ready": true,
  "forecast_ready": false
}
```

### 历史圈次

```http
GET /api/runs?limit=20
```

```json
[
  {
    "id": 1,
    "label": "第1圈",
    "route_name": "A区一圈",
    "started_ms": 1790000000000,
    "ended_ms": 1790000600000,
    "status": "completed",
    "points": 118,
    "valid_env_points": 110
  }
]
```

### 单圈详情

```http
GET /api/runs/1
```

返回 run + 统计 + 预警 + 预测摘要。

### 地图

```http
GET /api/map?run_id=1&metric=temperature&cols=60&rows=60
```

响应：

```json
{
  "run_id": 1,
  "metric": "temperature",
  "unit": "°C",
  "bounds": {
    "min_lat": 31.2300,
    "max_lat": 31.2320,
    "min_lon": 121.4730,
    "max_lon": 121.4760
  },
  "grid": {"cols": 60, "rows": 60},
  "values": [[null, 27.2, 27.4]],
  "min": 24.1,
  "max": 33.2,
  "avg": 27.8,
  "points": [
    {"lat": 31.2304, "lon": 121.4737, "value": 27.2, "quality": "ok"}
  ],
  "route": [[31.2304, 121.4737]]
}
```

`values` 为二维数组，`null` 表示无数据/超出插值距离。

### 预测

```http
GET /api/forecast?run_id=1&metric=temperature&horizon=10
```

```json
{
  "run_id": 1,
  "metric": "temperature",
  "horizon_min": 10,
  "model": "random_forest_v1",
  "data_runs": 12,
  "created_ms": 1790000600000,
  "items": [
    {
      "lat": 31.2304,
      "lon": 121.4737,
      "value": 31.2,
      "lower": 29.8,
      "upper": 32.6,
      "confidence": 0.78
    }
  ]
}
```

### 预警

```http
GET /api/alerts?run_id=1
```

### 确认预警

```http
POST /api/alerts/1/ack
```

### 导出

```http
GET /api/export?run_id=1&format=csv
```

## 13.3 错误格式

```json
{
  "ok": false,
  "error": "run_not_active",
  "message": "当前没有正在采集的路线"
}
```

要求：

- HTTP 400/404/409/500 明确；
- 不返回堆栈给浏览器；
- 日志记录详细错误。

---

# 14. 网页 UI 设计

## 14.1 页面结构

```text
┌──────────────────────────────────────────────┐
│ 鲜运智联        MQTT状态 / 时间 / 模式       │
├──────────────────────────────────────────────┤
│ 节点A 环境卡片        节点B 定位卡片          │
├──────────────────────────────────────────────┤
│ 控制面板              运输/路线控制            │
├──────────────────────────────────────────────┤
│ 三张地图 Tabs：温度 / 湿度 / 光照              │
│ ┌──────────────────────────────┬─────────────┐│
│ │ Canvas 热力图 + 路线          │ 图例/统计   ││
│ └──────────────────────────────┴─────────────┘│
├──────────────────────────────────────────────┤
│ AI 预测面板：温度/湿度预测 + 置信区间          │
│ 预警列表：级别/指标/当前值/建议/确认           │
├──────────────────────────────────────────────┤
│ 历史圈次列表 + 导出                            │
└──────────────────────────────────────────────┘
```

## 14.2 关键交互

### 开始路线

- 按钮禁用条件：MQTT 未连接、ST1 离线、GPS 无效、已有 active run；
- 点击后弹确认：“确认开始第 N 圈？”；
- 成功后显示“采集中”，按钮变为“结束路线”。

### 结束路线

- 二次确认；
- 结束后显示“地图生成中…”；
- 完成后自动切到温度地图；
- 失败显示重试。

### 地图切换

- Tabs：温度/湿度/光照；
- 切换不重新请求原始数据，使用缓存；
- 图例随指标变化；
- 当前圈次不变。

### 预警

- 列表按时间倒序；
- 级别颜色 + 图标 + 文字；
- 点击“确认”；
- 点击“执行建议”发送命令；
- 手动模式提示。

### 手动控制

- 自动模式按钮高亮；
- 手动按钮高亮当前状态；
- 发送中禁用按钮；
- 失败提示。

## 14.3 状态与空态

| 状态 | 页面 |
|---|---|
| 无数据 | “等待节点数据” |
| demo | 顶部“演示模拟模式” |
| MQTT 未连接 | “等待MQTT”，禁用控制 |
| GPS 搜星中 | “GPS搜星中”，禁用开始路线 |
| 采集中 | 显示点数、耗时、当前坐标 |
| 地图生成中 | 骨架屏/进度 |
| 数据不足 | “至少 3 个点才能生成热力图” |
| AI 数据不足 | “需要至少 1 圈；10 圈后启用模型” |
| 节点离线 | 灰色卡片 + 最后时间 |

## 14.4 可访问性

- 字号不小于 12px；
- 关键数值 40px+；
- 颜色对比度足够；
- 预警同时有图标/文字；
- 键盘可操作按钮；
- 手机宽度 375px 可用。

---

# 15. 固件设计

## 15.1 IA1 任务

```text
初始化 E53_IA1
连接 Wi-Fi
循环：
  MQTTYield(20ms)
  处理命令
  每 1 秒：
    E53_IA1_Read_Data()
    ia1_control_step()
    apply_outputs()
    publish()
  osDelay(20ms)
```

要求：

- 采样周期用 tick 计时，不用 `osDelay` 累加；
- 命令到达后立即重新采样；
- MQTT 断线重连；
- 发布失败不阻塞控制；
- 命令 JSON 兼容空格。

## 15.2 ST1 任务

```text
初始化 E53_ST1
连接 Wi-Fi
循环：
  MQTTYield(20ms)
  处理命令
  每 5 秒：
    E53_ST1_Read_Data()
    gps_valid = data.Valid
    st1_tracker_step()
    Beep_StatusSet()
    publish()
  osDelay(20ms)
```

要求：

- GPS 读取前清空 UART 缓冲；
- 只接受 `$GPRMC/$GNRMC` 且状态 `A`；
- 无有效定位时经纬度为 0；
- 蜂鸣器条件：`alarmLatched && buzzerEnabled`；
- 越界报警锁存；
- 消音只关蜂鸣器，不清报警；
- 结束运输清报警；
- GPS 丢失不生成新点。

## 15.3 引脚

| 功能 | 引脚 |
|---|---|
| IA1 I2C1 | GPIO0/1 |
| IA1 风扇 | GPIO8 |
| IA1 补光 | GPIO14 |
| ST1 GPS UART1 | GPIO5/6 |
| ST1 蜂鸣器 PWM1 | GPIO8 |
| 调试 UART0 | GPIO3/4 |

注意：

- 两块板分开，GPIO8 不冲突；
- 不要把两个 E53 叠在同一块板上；
- 增加外设前先查 `wifiiot_gpio_ex.h`。

## 15.4 当前固件限制

- ST1 `UartRead(...,1000)` 可能阻塞约 1 秒；
- `Init_E53_ST1()` 会把 GPIO4 设为输出，而 GPIO4 是 UART0 的 RX；因此调试串口通常只能看板子输出，不能向板子发命令；
- 无 Flash 离线缓存；
- `speed` 固定 0；
- 无 RTC；
- 没有电机控制；
- 没有地图/AI（都在网关）。

---

# 16. 网关设计

## 16.1 模块划分

建议新增：

```text
gateway/
├── server.py              # HTTP 路由、启动
├── store.py               # SQLite/状态（可从 server.py 拆出）
├── mqtt_bridge.py         # MQTT 订阅/发布
├── run_manager.py         # 圈次状态机
├── aligner.py             # GPS/环境配对
├── map_service.py         # 投影/IDW/色阶
├── ai/
│   ├── features.py
│   ├── forecast.py
│   ├── anomaly.py
│   └── models/
├── alert_service.py       # 预警/动作
└── static/
```

小白可以先在 `server.py` 中实现，稳定后再拆模块；但接口要按本文档保留。

## 16.2 线程模型

- HTTP 主线程；
- MQTT 回调线程；
- 地图/AI 后台线程；
- SQLite 使用 `RLock`；
- 地图/AI 不阻塞 HTTP；
- 任务队列（单 worker）避免并发训练。

## 16.3 关键算法接口

```python
class Aligner:
    def on_ia1(self, payload: dict, received_ms: int) -> None: ...
    def on_st1(self, payload: dict, received_ms: int) -> RoutePoint | None: ...

class MapService:
    def build(self, run_id: int, metric: str, cols: int, rows: int) -> MapResult: ...

class ForecastService:
    def forecast(self, run_id: int, metric: str, horizon_min: int) -> list[Forecast]: ...

class AlertService:
    def evaluate(self, run_id: int, current: dict, forecast: list[Forecast]) -> list[Alert]: ...
```

## 16.4 缓存

- 地图按 `(run_id, metric, cols, rows)` 缓存；
- 预测按 `(run_id, metric, horizon, model_version)` 缓存；
- 新 run 完成后失效；
- 内存缓存 + 可选磁盘 JSON。

## 16.5 日志

```text
时间 级别 模块 消息
INFO  mqtt   connected
INFO  run    started run_id=1
WARN  gps    no fix for 15s
ERROR map    failed run_id=1
```

要求：

- 日志文件按天轮转；
- 不打印 Wi‑Fi 密码；
- 错误包含可操作建议。

---

# 17. 开发环境与部署

## 17.1 Windows 侧

- Python 环境：

```text
D:\CodeTools\conda_envs\freshchain\python.exe
```

- 依赖：

```powershell
D:\CodeTools\conda_envs\freshchain\python.exe -m pip install -r freshchain\requirements.txt
```

- 可选 AI：

```powershell
D:\CodeTools\conda_envs\freshchain\python.exe -m pip install -r freshchain\requirements-ai.txt
```

## 17.2 Mosquitto

- 项目 Broker 使用 **1884**；
- 系统服务 1883 只监听 `127.0.0.1`，板子连不上；
- 启动：

```text
freshchain\broker\start_broker.bat
```

配置：

```conf
listener 1884 0.0.0.0
allow_anonymous true
```

防火墙放行 1884。

## 17.3 Ubuntu 编译

```bash
cd /home/bearpi/project/bearpi-hm_nano
python build.py BearPi-HM_Nano
```

产物：

```text
out/BearPi-HM_Nano/Hi3861_wifiiot_app_allinone.bin
```

注意：

- Windows 和 Ubuntu 是两份代码，改完要同步；
- 只烧录最新 allinone；
- 先 IA1，再 ST1。

## 17.4 固件配置

IA1：

```c
#define FRESHCHAIN_WIFI_SSID "热点名"
#define FRESHCHAIN_WIFI_PASSWORD "密码"
#define FRESHCHAIN_MQTT_HOST "电脑IP"
#define FRESHCHAIN_MQTT_PORT 1884
#define FRESHCHAIN_SAMPLE_SECONDS 1
```

ST1：

```c
#define FRESHCHAIN_WIFI_SSID "热点名"
#define FRESHCHAIN_WIFI_PASSWORD "密码"
#define FRESHCHAIN_MQTT_HOST "电脑IP"
#define FRESHCHAIN_MQTT_PORT 1884
```

## 17.5 运行

```bat
cd /d D:\MyProject\bearpi\bearpi-hm_nano\freshchain\gateway
D:\CodeTools\conda_envs\freshchain\python.exe server.py --mqtt-host 127.0.0.1 --mqtt-port 1884 --reset-db
```

浏览器：

```text
http://127.0.0.1:8080
```

---

# 18. 小白开发步骤

> 按顺序做，每步都有“检查点”。不要跳步。

## 第 1 步：准备硬件

- 两块 BearPi；
- E53_IA1、E53_ST1；
- 5V 电源；
- GPS 天线；
- 2.4GHz 热点；
- 小车。

检查点：两块板能通过 USB 上电，串口有日志。

## 第 2 步：装 Mosquitto

- 安装 Mosquitto；
- 用 `freshchain/broker/start_broker.bat` 启动 1884；
- `netstat -ano | findstr :1884` 看到 LISTENING。

检查点：

```bat
"C:\Program Files\mosquitto\mosquitto_sub.exe" -h 127.0.0.1 -p 1884 -t "#" -v
```

能订阅。

## 第 3 步：装 Python 环境

```powershell
D:\CodeTools\conda_envs\freshchain\python.exe -m pip install -r freshchain\requirements.txt
```

检查点：`paho-mqtt` 可导入。

## 第 4 步：启动演示

```bat
D:\CodeTools\conda_envs\freshchain\python.exe server.py --demo --reset-db
```

检查点：页面显示“演示模拟模式”，有温湿度/轨迹。

## 第 5 步：编译 IA1

- 配置 Wi‑Fi/IP；
- `sample/BUILD.gn` 只启用 IA1；
- Ubuntu 编译；
- 烧录。

检查点：串口有 Wi‑Fi 日志；页面 IA1 数据 1 秒更新。

## 第 6 步：编译 ST1

- 配置 Wi‑Fi/IP；
- `sample/BUILD.gn` 只启用 ST1；
- 编译；
- 烧录。

检查点：室外 GPS 定位；页面经纬度变化。

## 第 7 步：启动真实模式

```bat
D:\CodeTools\conda_envs\freshchain\python.exe server.py --mqtt-host 127.0.0.1 --mqtt-port 1884 --reset-db
```

检查点：

- MQTT已连接；
- IA1/ST1 数据更新；
- 不再显示旧 demo 数据。

## 第 8 步：实现圈次管理

- 建 `runs`/`route_points` 表；
- 实现 `/api/run/start`、`/api/run/stop`；
- 实现配对器；
- 页面加“开始/结束路线”。

检查点：

- 开始后 ST1 点写入；
- 结束后统计点数；
- 第二圈不覆盖第一圈。

## 第 9 步：实现三张地图

- 投影；
- IDW；
- 色阶；
- Tabs；
- 图例。

检查点：

- 三张图路线一致；
- 点少时不画热力图；
- 地图生成 ≤3 秒。

## 第 10 步：实现 AI 基线

- 无历史 → 不预测；
- 1 圈 → 趋势；
- 2–9 圈 → 线性回归；
- ≥10 圈 → 随机森林；
- 页面显示模型状态。

检查点：

- 预测数值合理；
- 数据不足有提示；
- 不伪造置信度。

## 第 11 步：实现预警

- 阈值配置；
- 分级；
- 冷却；
- 确认；
- 自动/手动。

检查点：

- 加热/哈气/遮光触发；
- 冷却生效；
- 手动模式只提示。

## 第 12 步：路线实测

- 操场/停车场；
- 走 3 圈；
- 对比地图；
- 导出 CSV；
- 检查 AI。

检查点：满足 AC-01–AC-09。

---

# 19. 测试计划

## 19.1 单元测试

| 测试 | 内容 |
|---|---|
| T-01 | 同一个经纬度距离为 0 |
| T-02 | 80 米距离误差 <0.5 米 |
| T-03 | GPS/环境配对选最近点 |
| T-04 | 超过 2500ms 标记 stale |
| T-05 | IDW 单点等于该点值 |
| T-06 | 点少时不生成热力图 |
| T-07 | 预警等级/冷却 |
| T-08 | 预测数据不足回退 |
| T-09 | run 状态机非法转换 |
| T-10 | 数据校验拒绝 NaN/越界 |

## 19.2 集成测试

- 用 Python 发布模拟 IA1/ST1；
- 开始/结束 run；
- 查询地图/预测/预警；
- 验证 SQLite 行数；
- 验证 MQTT 命令格式。

## 19.3 现场测试

- 室外 GPS 冷启动；
- 3 圈路线；
- 每圈 10 分钟；
- 记录每圈点数；
- 对比地图与真实位置；
- 测试断网/断电恢复；
- 测试 Wi‑Fi 最远距离。

## 19.4 AI 测试

- 构造温度上升/湿度上升序列；
- 检查预警；
- 用历史圈交叉验证；
- 统计 MAE；
- 检查误报；
- 数据不足时不报高置信度。

## 19.5 验收矩阵

| 需求 | 验收 |
|---|---|
| FR-01 | IA1 1 秒更新 |
| FR-02 | GPS 室外有效，室内 0 |
| FR-03 | 一圈一个 run |
| FR-04 | 路线点与环境配对 |
| FR-05 | 三张地图 |
| FR-06 | 预测/数据不足提示 |
| FR-07 | 四级预警 |
| FR-08 | 风扇/补光动作 |
| FR-09 | 历史/导出 |
| FR-10 | 配置 |
| FR-11 | 过期/离线提示 |
| FR-12 | demo 不混真实数据 |

---

# 20. 风险与限制

| 风险 | 影响 | 缓解 |
|---|---|---|
| Wi‑Fi 覆盖不足 | 80 米路线断网 | 路由器放高处/4G/缩短路线 |
| GPS 室内无效 | 无坐标 | 室外、天线、冷启动 |
| GPS 5 秒采样 | 快速移动点稀疏 | 降速/改 2 秒/连续解析 |
| IA1 在车上 | 风扇/灯影响读数 | 传感器远离执行器/固定 IA1 |
| 电源噪声 | 板子重启 | 独立电源/UBEC/电容 |
| 无 RTC | 时间不一致 | 网关时间 |
| UART 阻塞 | GPS 丢失卡住 | 后续改环形缓冲/超时 |
| 数据量不足 | AI 不可靠 | 基线/明确提示 |
| 地图插值过度 | 虚假热区 | 最大距离掩码/点数提示 |
| 颜色误导 | 看不清 | 图例/数值/纹理 |
| 公网暴露 | 安全风险 | 仅局域网/认证/TLS |

---

# 21. 迭代计划

## v1.0 MVP（建议 1–2 周）

- 圈次管理；
- GPS/环境配对；
- 三张地图（Canvas + IDW）；
- 历史列表；
- 数据不足提示。

## v1.1 AI 基线（1 周）

- 趋势/线性回归；
- 预警分级；
- 冷却/确认；
- 预测面板。

## v1.2 模型增强（1–2 周）

- 随机森林/梯度提升；
- 异常检测；
- 模型指标；
- 自动控制。

## v2.0 扩展

- Leaflet 地图；
- 4G/云端；
- 小车遥控；
- 多路线/多车；
- 离线缓存。

---

# 22. 附录

## 22.1 命令速查

```bat
:: Broker
D:\MyProject\bearpi\bearpi-hm_nano\freshchain\broker\start_broker.bat

:: 网关
cd /d D:\MyProject\bearpi\bearpi-hm_nano\freshchain\gateway
D:\CodeTools\conda_envs\freshchain\python.exe server.py --mqtt-host 127.0.0.1 --mqtt-port 1884 --reset-db

:: 订阅
"C:\Program Files\mosquitto\mosquitto_sub.exe" -h 127.0.0.1 -p 1884 -t "#" -v
```

## 22.2 常见问题

### 页面有旧数据

- 加 `--reset-db`；
- 确认不是 `--demo`；
- 看 `ia1Time/st1Time` 是否更新。

### GPS 一直 0

- 室外；
- 天线；
- 冷启动；
- 看原始 NMEA；
- 确认是 `$GPRMC/$GNRMC` 且状态 `A`。

### 地图不生成

- 有效点 <3；
- run 未结束；
- 查看网关日志；
- 检查 `route_points`。

### AI 不预测

- 历史圈数不足；
- 预测任务失败；
- 查看 `forecasts`/日志；
- 数据不足是正常状态。

### 编译链接 `rem_pio2/atan2`

- Hi3861 libm 不完整；
- 不要用 Haversine 的 `sin/cos/atan2`；
- 当前 ST1 已改为小范围等距近似。

### 板子 IP 变了

- 手机热点重连后 IP 会变；
- 改固件 `FRESHCHAIN_MQTT_HOST`；
- 重新编译烧录。

## 22.3 文件清单

```text
freshchain/
├── broker/
│   ├── mosquitto.conf
│   └── start_broker.bat
├── gateway/
│   ├── server.py
│   ├── static/
│   └── test_server.py
├── docs/
│   ├── protocol.md
│   └── 移动环境地图与AI预警_需求分析与设计.md
└── README_运行说明.md
```

## 22.4 术语表

| 术语 | 含义 |
|---|---|
| run | 一圈路线采集 |
| route point | 一个 GPS 点 + 环境数据 |
| IDW | 反距离加权插值 |
| MAE | 平均绝对误差 |
| MQTT | 轻量消息协议 |
| Broker | MQTT 消息服务器 |
| GPS fix | 有效定位 |
| NMEA | GPS 文本协议 |
| RMC | 推荐最小定位信息语句 |
| 回差 | 防止阈值附近频繁开关 |
| 锁存报警 | 触发后保持，直到确认/结束 |

## 22.5 最小验收清单

- [ ] IA1 1 秒数据；
- [ ] ST1 5 秒 GPS；
- [ ] 开始/结束路线；
- [ ] 三张地图；
- [ ] 历史圈次；
- [ ] 预测面板；
- [ ] 四级预警；
- [ ] 风扇/补光动作；
- [ ] 断网/无 GPS/数据不足提示；
- [ ] 导出 CSV；
- [ ] 文档中的命令可复现。

---

# 23. 开发完成定义（Definition of Done）

一个功能只有同时满足以下条件才算完成：

1. 代码已实现；
2. 有单元测试或手工验证步骤；
3. 页面有正常/空/错误状态；
4. 数据写入数据库；
5. 日志可定位问题；
6. 文档更新；
7. 不影响已有 IA1/ST1 功能；
8. 按本文档的验收标准通过。

---

# 24. 关键实现伪代码

> 这一章是给“知道需求但不知道怎么落代码”的开发者看的。  
> 伪代码不是最终代码，但接口、判断顺序和数据流可以照抄。

## 24.1 圈次管理

```python
class RunManager:
    def start(self, label: str, route_name: str) -> int:
        with self.lock:
            active = self.db.one(
                "SELECT id FROM runs WHERE status='active'"
            )
            if active:
                raise Conflict("已有正在采集的路线")
            run_id = self.db.insert(
                "INSERT INTO runs(label, route_name, started_ms, status) "
                "VALUES(?,?,?,'active')",
                (label, route_name, now_ms()),
            )
            self.active_run_id = run_id
            self.aligner.clear()
            return run_id

    def stop(self, run_id: int, status: str = "completed") -> dict:
        with self.lock:
            run = self.db.one("SELECT * FROM runs WHERE id=?", (run_id,))
            if not run or run["status"] != "active":
                raise Conflict("该圈次不是采集中")
            ended = now_ms()
            self.db.execute(
                "UPDATE runs SET ended_ms=?, status=? WHERE id=?",
                (ended, status, run_id),
            )
            self.active_run_id = None
            points = self.db.all(
                "SELECT * FROM route_points WHERE run_id=? ORDER BY seq",
                (run_id,),
            )
            return {"run_id": run_id, "points": points, "ended_ms": ended}
```

## 24.2 GPS 与环境配对

```python
class Aligner:
    def __init__(self):
        self.ia1_buffer = []       # [(received_ms, payload)]
        self.pending_st1 = []      # [(received_ms, payload)]
        self.lock = RLock()

    def on_ia1(self, payload: dict, received_ms: int):
        with self.lock:
            self.ia1_buffer.append((received_ms, payload))
            # 只保留最近 10 秒
            cutoff = received_ms - 10_000
            self.ia1_buffer = [
                item for item in self.ia1_buffer if item[0] >= cutoff
            ]

    def on_st1(self, payload: dict, received_ms: int):
        if not payload.get("gps_valid"):
            return None
        with self.lock:
            self.pending_st1.append((received_ms, payload))
        return None

    def flush(self, now: int, run_id: int, db) -> list[dict]:
        """每 200ms 调一次：把等待超过 2.5s 的 ST1 点配对。"""
        ready = []
        with self.lock:
            keep = []
            for gps_ms, gps in self.pending_st1:
                if now - gps_ms < 2500:
                    keep.append((gps_ms, gps))
                    continue
                env, delta = self._nearest(gps_ms)
                ready.append({
                    "run_id": run_id,
                    "gps_ms": gps_ms,
                    "lat": gps["latitude"],
                    "lon": gps["longitude"],
                    "temperature": env.get("temperature") if env else None,
                    "humidity": env.get("humidity") if env else None,
                    "lux": env.get("lux") if env else None,
                    "ia1_ms": None if env is None else env["_received_ms"],
                    "ia1_delta_ms": delta,
                    "quality": "ok" if env else "missing_env",
                })
            self.pending_st1 = keep
        return ready

    def _nearest(self, gps_ms: int):
        best = None
        best_delta = None
        for ia1_ms, payload in self.ia1_buffer:
            delta = abs(ia1_ms - gps_ms)
            if best_delta is None or delta < best_delta:
                best = dict(payload, _received_ms=ia1_ms)
                best_delta = delta
        if best is None or best_delta > 2500:
            return None, best_delta
        return best, best_delta
```

写入时 `seq`：

```python
seq = db.scalar(
    "SELECT COALESCE(MAX(seq),0)+1 FROM route_points WHERE run_id=?",
    (run_id,),
)
db.execute(
    "INSERT INTO route_points(run_id,seq,gps_ms,latitude,longitude,"
    "ia1_ms,temperature,humidity,lux,ia1_delta_ms,quality) "
    "VALUES(?,?,?,?,?,?,?,?,?,?,?)",
    (...),
)
```

## 24.3 IDW 地图

```python
def build_map(points, metric, cols=60, rows=60, max_dist=80.0):
    valid = [
        p for p in points
        if p[metric] is not None and p["quality"] == "ok"
    ]
    if len(valid) < 3:
        return {"enough": False, "points": valid}

    lat0 = sum(p["lat"] for p in valid) / len(valid)
    lon0 = sum(p["lon"] for p in valid) / len(valid)
    cos_lat0 = approx_cos(radians(lat0))

    # 局部平面坐标，单位：米
    xy = []
    for p in valid:
        x = radians(p["lon"] - lon0) * cos_lat0 * 6371000.0
        y = radians(p["lat"] - lat0) * 6371000.0
        xy.append((x, y, p[metric]))

    min_x = min(p[0] for p in xy)
    max_x = max(p[0] for p in xy)
    min_y = min(p[1] for p in xy)
    max_y = max(p[1] for p in xy)
    # 避免范围为 0
    if max_x - min_x < 1: max_x = min_x + 1
    if max_y - min_y < 1: max_y = min_y + 1

    grid = []
    for row in range(rows):
        line = []
        for col in range(cols):
            x = min_x + (max_x - min_x) * col / (cols - 1)
            y = min_y + (max_y - min_y) * row / (rows - 1)
            num = 0.0
            den = 0.0
            nearest = 1e30
            for px, py, value in xy:
                d2 = (x - px) ** 2 + (y - py) ** 2
                nearest = min(nearest, d2)
                w = 1.0 / (d2 + 1e-6)
                num += w * value
                den += w
            if nearest > max_dist ** 2 or den == 0:
                line.append(None)
            else:
                line.append(num / den)
        grid.append(line)

    return {
        "enough": True,
        "grid": grid,
        "min": min(p[2] for p in xy),
        "max": max(p[2] for p in xy),
        "avg": sum(p[2] for p in xy) / len(xy),
        "bounds": {"lat0": lat0, "lon0": lon0,
                   "min_x": min_x, "max_x": max_x,
                   "min_y": min_y, "max_y": max_y},
    }
```

## 24.4 预测基线

```python
def forecast_baseline(series, horizon_min):
    # series: [(t_ms, value)]，同一位置/网格的历史值
    if len(series) == 0:
        return None
    if len(series) < 3:
        # 持久化
        value = series[-1][1]
        return {"value": value, "lower": value, "upper": value,
                "model": "persistence"}

    # 最小二乘直线
    xs = [t for t, _ in series]
    ys = [v for _, v in series]
    x_mean = sum(xs) / len(xs)
    y_mean = sum(ys) / len(ys)
    den = sum((x - x_mean) ** 2 for x in xs)
    slope = 0.0 if den == 0 else sum(
        (x - x_mean) * (y - y_mean) for x, y in zip(xs, ys)
    ) / den
    intercept = y_mean - slope * x_mean

    target = xs[-1] + horizon_min * 60_000
    value = intercept + slope * target
    # 物理范围截断
    value = max(-40.0, min(80.0, value))  # 湿度用 0..100

    # 用残差估一个粗略区间
    residuals = [abs(y - (intercept + slope * x)) for x, y in zip(xs, ys)]
    margin = max(residuals) if residuals else 0.0
    return {"value": value, "lower": value - margin,
            "upper": value + margin, "model": "linear_trend"}
```

## 24.5 预警与动作

```python
def evaluate_alerts(current, forecast, config, mode):
    alerts = []
    t = current.get("temperature")
    tp = forecast.get("temperature")
    h = current.get("humidity")
    hp = forecast.get("humidity")
    lux = current.get("lux")

    if t is not None and t > config.temp_critical:
        alerts.append(alert("critical", "temperature", t,
                            config.temp_critical, "当前温度严重超限"))
    elif (t is not None and t > config.temp_warning) or \
         (tp is not None and tp > config.temp_warning):
        alerts.append(alert("warning", "temperature", t or tp,
                            config.temp_warning, "温度超过警告阈值"))
    elif tp is not None and tp > config.temp_watch:
        alerts.append(alert("watch", "temperature", tp,
                            config.temp_watch, "预测温度将升高"))

    # 湿度同理...

    actions = []
    if mode == "auto":
        if any(a.metric in ("temperature", "humidity")
               and a.level in ("warning", "critical") for a in alerts):
            actions.append(("ia1", {"action": "fan", "value": 1}))
        if lux is not None and lux < config.lux_watch:
            actions.append(("ia1", {"action": "light", "value": 1}))
    return alerts, actions
```

要求：

- 动作前检查冷却时间；
- 手动模式只返回建议，不返回动作；
- 执行后写 `commands`；
- 3 次无状态变化写事件。

## 24.6 前端地图 Tabs

```javascript
const mapState = {
  runId: null,
  metric: "temperature",
  cache: new Map(), // key: `${runId}:${metric}`
};

async function showMap(metric) {
  mapState.metric = metric;
  const key = `${mapState.runId}:${metric}`;
  let data = mapState.cache.get(key);
  if (!data) {
    data = await request(
      `/api/map?run_id=${mapState.runId}&metric=${metric}`
    );
    mapState.cache.set(key, data);
  }
  drawMap(data);
  drawLegend(data);
  drawStats(data);
}

document.querySelectorAll("[data-map-tab]").forEach((button) => {
  button.addEventListener("click", () => {
    showMap(button.dataset.mapTab);
  });
});
```

## 24.7 推荐开发顺序

```text
1. run 表 + 开始/结束 API
2. 配对器 + route_points
3. 地图投影 + 单指标热力图
4. 三指标 Tabs + 图例
5. 历史列表 + 导出
6. 预测基线 + 预测面板
7. 预警分级 + 冷却 + 确认
8. 自动动作 + 手动优先
9. 机器学习模型
10. 现场路线测试
```

---

**文档结束。**
