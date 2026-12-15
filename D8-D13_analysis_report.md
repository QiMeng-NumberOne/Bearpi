# BearPi-HM_Nano D8–D13 OC sample analysis (read-only)

Scope: every `.c`, `.h`, `BUILD.gn` in `D8_iot_cloud_oc_smoke`, `D9_iot_cloud_oc_light`,
`D10_iot_cloud_oc_manhole_cover`, `D11_iot_cloud_oc_infrared`, `D12_iot_cloud_oc_agriculture`,
`D13_iot_cloud_oc_gps` (incl. local E53 driver copies and `wifi_connect.c`), contrasted with
`D6_iot_cloud_oc` and the C-series drivers. No file was modified.

## 0. Cross-cutting facts

**Cloud stack (all six):** Huawei IoTDA/OC via `third_party/iot_link` — `oc_mqtt_al.h`,
`oc_mqtt_profile.h`, `dtls_al.h`, `mqtt_al.h` (e.g. `D8_iot_cloud_oc_smoke/iot_cloud_oc_sample.c:25-29`).
None uses the D6-local `src/oc_mqtt.c`, none uses OneNET.
Connect sequence in every project: `WifiConnect()` → `dtls_al_init()` → `mqtt_al_init()` →
`oc_mqtt_init()` → `queue_create("queue_rcvmsg",10,1)` → `oc_mqtt_profile_connect()`
(`D8.../iot_cloud_oc_sample.c:227-248`). Security is `EN_DTLS_AL_SECURITY_TYPE_NONE` (plain MQTT 1883).

**Server / credentials (identical values in all six):**
`CONFIG_APP_SERVERIP "117.78.5.125"`, `CONFIG_APP_SERVERPORT "1883"`, basic-edition
`"121.36.42.100"` present but commented out, `CONFIG_APP_LIFETIME 60`,
`CONFIG_APP_DEVICEID "<deviceid>"`, `CONFIG_APP_DEVICEPWD "123456789"`.
There are **no** `CLIENT_ID` / `USERNAME` / `PASSWORD` macros here — those exist only in
`D6_iot_cloud_oc/iot_cloud_oc_sample.c:40-42` (used by `device_info_init(CLIENT_ID, USERNAME, PASSWORD)`, line 240).

**Entry / threads:** every project registers a single `APP_FEATURE_INIT(OC_Demo)` initializer;
`OC_Demo()` creates the threads (see each section). Stack sizes are bytes, priorities are CMSIS
numeric (lower = higher priority). `task_main_entry` = 10240 B / prio 24 in all six.

**`wifi_connect.c` / `wifi_connect.h`:** a 278-line copy of the same file in all six dirs;
D8 and D9 were read in full and are textually identical; D10–D13 have the same 278-line length and
the same landmark lines (e.g. line 45 `g_staScanSuccess`, line 100 `while(g_staScanSuccess != 1)`,
line 138 `while(1) osDelay(100)`), so they are the same copy. Key facts: `int WifiConnect(const char *ssid,const char *psk)`
(`wifi_connect.h:19`), `DEF_TIMEOUT 15` (`wifi_connect.c:31`), blocking scan retry, blocking DHCP wait
`for(;;){...osDelay(100);}` (150-163), and an infinite `while(1) osDelay(100)` when the SSID is not found
(135-139). The return value is ignored by every project.

**Message queue:** iot_link ring queue, not CMSIS `osMessageQueue`. `queue_create(name, 10, 1)`
(10 slots, `syncmode=1` → `osSemaphore`-backed, `third_party/iot_link/queue/queue.c:47-100`).
`queue_push(..., CONFIG_QUEUE_TIMEOUT)` = `(5*1000)` CMSIS ticks in the sensor threads;
`queue_pop(..., 0xFFFFFFFF)` blocks forever in the main thread.

---

## 1. D8_iot_cloud_oc_smoke

Files: `iot_cloud_oc_sample.c`, `src/E53_SF1.c`, `include/E53_SF1.h`, `include/E53_IA1.h` (orphan),
`src/wifi_connect.c`, `include/wifi_connect.h`, `BUILD.gn`.

**1. Entry / threads** — `OC_Demo()` `iot_cloud_oc_sample.c:306-329`, `APP_FEATURE_INIT` line 331.
- `"task_main_entry"` `osThreadNew` at 318, stack 10240 B (315), prio 24 (316).
- `"task_sensor_entry"` osThreadNew at 325, stack 4096 B (322), prio 25 (323).
- Main loop (257-276): blocking `queue_pop(g_app_cb.app_msg, &app_msg, 0xFFFFFFFF)`; dispatch
  `en_msg_cmd → deal_cmd_msg`, `en_msg_report → deal_report_msg`, then `free(app_msg)`. No period.
- Sensor loop (288-302): `Get_MQ2_PPM()` → push report → `sleep(3)` (line 301) ⇒ **3 s cadence**.
  Reports are discarded while disconnected (`if(g_app_cb.connected != 1) return;` 93-95).

**2. Sensor / pins** — E53_SF1 = MQ-2 gas sensor + PWM beeper.
- `Init_E53_SF1()` `src/E53_SF1.c:38-44`: `IoSetFunc(WIFI_IOT_IO_NAME_GPIO_8, WIFI_IOT_IO_FUNC_GPIO_8_PWM1_OUT)`,
  `GpioSetDir(WIFI_IOT_IO_NAME_GPIO_8, WIFI_IOT_GPIO_DIR_OUT)`, `PwmInit(WIFI_IOT_PWM_PORT_PWM1)`.
- ADC: `AdcRead(WIFI_IOT_ADC_CHANNEL_6, &data, WIFI_IOT_ADC_EQU_MODEL_8, WIFI_IOT_ADC_CUR_BAIS_DEFAULT, 0xff)` (58);
  `voltage = data * 1.8 * 4 / 4096.0` (63).
- `RS = (5 - voltage)/voltage * RL` (78); `ppm = 613.9f * pow(RS/R0, -2.074f)` (79);
  `CAL_PPM 20`, `RL 1` (27-28); calibration `R0 = RS / pow(CAL_PPM/613.9f, 1/-2.074f)` (94).
- Beeper: `PwmStart(WIFI_IOT_PWM_PORT_PWM1, 20000, 40000)` / `PwmStop` (105-111).
- App: `usleep(1000000)` then `MQ2_PPM_Calibration()` at boot (286-287). **No threshold logic** —
  the beep is only set from the cloud command; `g_app_cb.beep` is state only.

**3. IoTDA / OC** — `deal_report_msg()` 87-114.
- `service.service_id = "Smoke"` (98).
- `smoke_value.key = "Smoke_Value"`, `EN_OC_MQTT_PROFILE_VALUE_STRING`, value = `&report->smokevalue`
  (`char smokevalue[5]`, 65; filled with `sprintf(...,"%.3f",ppm)` at 296).
- `beep.key = "BeepStatus"`, string `"ON"`/`"OFF"` (107-109).
- `oc_mqtt_profile_propertyreport(NULL, &service)` (112). Cadence 3 s.
- Command `"Smoke_Control_Beep"` (178), param object `"paras"` (180), parameter `"Beep"` (185),
  values `"ON"`/`"OFF"` → `Beep_StatusSet(ON/OFF)`; `cmdret = 0` only on success (203).
  Reply via `oc_mqtt_profile_cmdresp(NULL, &cmdresp)` (217).

**4. n/a (GPS only in D13).**

**5. Bugs / differences**
- `char smokevalue[5]` is too small for `"%.3f"` (e.g. `"613.900"` = 7 chars + NUL) → heap overflow in
  `app_msg_t` (65, 296). `&report->smokevalue` is also a `char(*)[5]` passed as `void*` (104).
- `include/E53_IA1.h` is an **orphan**: not `#include`d, no `E53_IA1.c` in the dir, not in `BUILD.gn`
  (grep shows references only inside the header itself) — leftover from D6/D12.
- `cJSON.h` is included mid-file at 157 (after function bodies) — legal but unusual.
- Unknown command names fall through and still return `ret_code = 1`; `goto EXIT_*` labels have no
  cleanup of partially parsed state (harmless).
- `queue_create` failure is only printed (232-235), then `queue_push(NULL,...)` returns -1 safely.
- `MSGQUEUE_OBJECTS 16` (49) is dead.
- E53_SF1 driver is textually identical to `C1_e53_sf1_mq2/src/E53_SF1.c`, including the same wrong
  comments: line 41 says “GPIO_3” while using `GPIO_8`, line 43 says “PWM5” while using `PWM1`.
  (The SDK enum `WIFI_IOT_IO_FUNC_GPIO_8_PWM1_OUT` is valid, `base/iot_hardware/.../wifiiot_gpio_ex.h:234`.)

**6. BUILD.gn** — `static_library("cloud_oc_smoke")` (14); sources `iot_cloud_oc_sample.c`,
`src/wifi_connect.c`, `src/E53_SF1.c` (15-20); `cflags = ["-Wno-unused-variable"]`,
`["-Wno-unused-but-set-variable"]` (22-23); include_dirs (25-37): `//utils/native/lite/include`,
`//kernel/liteos_m/components/cmsis/2.0`, `//base/iot_hardware/interfaces/kits/wifiiot_lite`,
`//foundation/communication/interfaces/kits/wifi_lite/wifiservice`,
`//vendor/hisi/hi3861/hi3861/third_party/lwip_sack/include/`, `//third_party/cJSON`,
`//third_party/iot_link/oc_mqtt/oc_mqtt_al`, `//third_party/iot_link/oc_mqtt/oc_mqtt_profile_v5`,
`//third_party/iot_link/inc`, `//third_party/iot_link/queue`, `include`; deps `//third_party/iot_link:iot_link` (39-41).

---

## 2. D9_iot_cloud_oc_light

**1. Entry / threads** — `OC_Demo()` `iot_cloud_oc_sample.c:304-327`, init at 329.
- `"task_main_entry"` at 316, 10240 B (313), prio 24 (314).
- `"task_sensor_entry"` at 323, 4096 B (320), prio 25 (321).
- Main loop 257-276: `queue_pop(..., 0xFFFFFFFF)`, cmd/report dispatch, `free` (274).
- Sensor loop 285-300: `E53_SC1_Read_Data()` → push → `sleep(3)` (299) ⇒ 3 s.

**2. Sensor / pins** — E53_SC1 = BH1750 lux + LED.
- `E53_SC1_IO_Init()` `src/E53_SC1.c:35-46`: LED `GPIO_7` (`WIFI_IOT_IO_FUNC_GPIO_7_GPIO`, dir OUT);
  I2C1 `GPIO_0`=`..._GPIO_0_I2C1_SDA`, `GPIO_1`=`..._GPIO_1_I2C1_SCL`,
  `I2cInit(WIFI_IOT_I2C_IDX_1, 400000)` + `I2cSetBaudrate(...,400000)`.
- `BH1750_Addr 0x23` (`include/E53_SC1.h:19`); `Init_BH1750` writes `0x01` (power on), `Start_BH1750`
  writes `0x10` (continuous H-res), `usleep(180000)`, 2-byte read, `result = (recv[0]<<8)+recv[1]`,
  returns `(float)(result/1.2)` (93-105).
- `Light_StatusSet()` drives `GPIO_7` high/low (114-120).
- **No threshold / local automation**; LED only via cloud command. `lum` reported as `(int)Lux` (294).

**3. IoTDA / OC** — 87-114.
- `service.service_id = "Light"` (98).
- `"Luminance"`, `EN_OC_MQTT_PROFILE_VALUE_INT`, `&report->lum` (102-104).
- `"LightStatus"`, string `"ON"`/`"OFF"` (107-109); report at 112.
- Command `"Light_Control_Led"` (178), `"paras"` (180), `"Led"` (185) → `Light_StatusSet` (194/200).

**4. n/a.**

**5. Bugs / differences**
- `E53_SC1.c` is textually identical to `C3_e53_sc1_pls/src/E53_SC1.c`, with the same wrong pin comments:
  lines 38-39 and 117-119 say “GPIO_2” while the code uses `GPIO_7`.
- `return (float)(result/1.2)` truncates nothing meaningful (`1.2` is double) but the lux value is then
  immediately truncated to `int` for the cloud (`report.lum = (int)Lux`, 294), so sub-lux precision is lost.
- `#include <math.h>` (19) unused.
- Same "unknown command still replies ret_code=1", no queue-failure handling.

**6. BUILD.gn** — `static_library("cloud_oc_light")` (14); sources
`iot_cloud_oc_sample.c`, `src/wifi_connect.c`, `src/E53_SC1.c` (15-20); same cflags, same 11
include_dirs and `//third_party/iot_link:iot_link` dep as D8 (22-41).

---

## 3. D10_iot_cloud_oc_manhole_cover

**1. Entry / threads** — `OC_Demo()` `iot_cloud_oc_sample.c:251-274`, init at 276.
- `"task_main_entry"` at 263, 10240 B (260), prio 24 (261).
- `"task_sensor_entry"` at 270, 4096 B (267), prio 25 (268).
- Main loop 177-193: `queue_pop(..., 0xFFFFFFFF)`; **only** `en_msg_report` is handled (185-187),
  no `en_msg_cmd` case (there is no `cmd` member in the union, 72-79).
- Sensor loop 203-247: `E53_SC2_Read_Data()` → 4 printfs → threshold evaluation → push → `sleep(3)` (246).

**2. Sensor / pins** — E53_SC2 = MPU-6050 (I2C) + LED D1/D2.
- `E53_SC2_IO_Init()` `src/E53_SC2.c:35-49`: `GPIO_7` = LED D1 (`..._GPIO_7_GPIO`, OUT),
  `GPIO_8` = LED D2, `GPIO_0`=`..._I2C1_SDA`, `GPIO_1`=`..._I2C1_SCL`,
  `I2cInit(WIFI_IOT_I2C_IDX_1, 400000)`.
- `MPU6050_SLAVE_ADDRESS 0x68`, `MPU6050_ACC_OUT 0x3B`, `MPU6050_RA_TEMP_OUT_H 0x41`,
  `MPU6050_RA_WHO_AM_I 0x75` (`include/E53_SC2.h:36-54`).
- `MPU6050_Init()` 265-288: reset `0x80`, wake, `ACCEL_CONFIG 0x1C` (±16 g), motion interrupt
  `MOT_THR 0x03`, `MOT_DUR 0x14`, `INT_ENABLE 0x40`; `osDelay(100)` in `E53_SC2_Init()` (320).
- `MPU6050_ReturnTemp()` 227-235: `*Temperature = (((double)(temp3 + 13200)) / 280) - 13` (integer
  `temp3` passed through double, result truncated on store to `short`).
- Tilt logic (app, 210-230): on first sample `X/Y/Z = Accel[0..2]` as baseline; afterwards any axis
  differing by **more than ±100 raw counts** (`X+100 < a || X-100 > a ...`, 218) ⇒ `Cover_Status = 1`,
  `LED_D1 OFF`, `LED_D2 ON`; otherwise `Cover_Status = 0`, `LED_D1 ON`, `LED_D2 OFF` (220-229).
- `E53_SC2_Data` global is defined in the **app** file (`iot_cloud_oc_sample.c:90`), the driver only
  `extern`s it (`E53_SC2.h:33`), and the driver assigns `Temperature`/`Accel[]` (338-341).

**3. IoTDA / OC** — 93-138.
- `service.service_id = "Manhole_Cover"` (107).
- Properties, all chained: `"Temperature"` INT (111-113), `"Accel_x"` INT (116), `"Accel_y"` INT (121),
  `"Accel_z"` INT (126), `"Cover_Status"` STRING with values `"Tilt"` / `"Level"` (131-133).
- `oc_mqtt_profile_propertyreport(NULL,&service)` (136); cadence 3 s.
- **No commands**: `connect_para.rcvfunc = NULL` (164); no command service/parameter names exist.

**4. n/a.**

**5. Bugs / differences**
- `E53_SC2_Read_Data()` contains a **blocking `while(1);`** if `MPU6050ReadID()` fails
  (`src/E53_SC2.c:332-335`) — a busy spin that permanently hangs the sensor thread (no `osDelay`).
  Identical to `C4_e53_sc2_axis/src/E53_SC2.c:332-334`, so inherited from the C-series driver.
- The baseline `X/Y/Z` is captured once and **never re-zeroed**; the first iteration also skips the
  LED updates, so D1/D2 stay in their power-on state until the second sample.
- Temperature formula `(((raw+13200)/280)-13)` is not the MPU-6050 datasheet conversion
  (`raw/340 + 36.53`) and integer division truncates; the app casts it to `int` (237).
- `float Lux;` declared and unused (201); `report_t` has 4 ints but the union has no `cmd` arm (72-79);
  the receive queue is created (150) although nothing can ever be pushed into it (`rcvfunc=NULL`).
- Comments “初始化PWM5端口” do not apply here; E53_SC2 has no PWM.
- `MPU6050_ReturnTemp` writes a `double` expression into `short`, truncating decimals.

**6. BUILD.gn** — `static_library("cloud_oc_manhole_cover")` (14); sources
`iot_cloud_oc_sample.c`, `src/wifi_connect.c`, `src/E53_SC2.c` (15-20); same cflags/include dirs
(22-37) and iot_link dep (39-41) as D8.

---

## 4. D11_iot_cloud_oc_infrared

**1. Entry / threads** — `OC_Demo()` `iot_cloud_oc_sample.c:157-178`, init at 180.
- **Only one thread**: `"task_main_entry"` at 174, 10240 B (171), prio 24 (172). There is no
  `task_sensor_entry`; sampling is interrupt-driven in the main thread.
- `evt_id = osEventFlagsNew(NULL)` (159); flag bit `FLAGS_MSK1 0x00000001U` (94).
- Order inside the thread: `WifiConnect` → `dtls_al_init` → `mqtt_al_init` → `oc_mqtt_init` →
  queue → connect (107-136) → `E53_IS1_Init()` (137) → `E53_IS1_Read_Data(Beep_Alarm)` (138) →
  one initial `deal_report_msg()` (139).
- Loop 140-152: `osEventFlagsWait(evt_id, FLAGS_MSK1, osFlagsWaitAny, osWaitForever)` (142) →
  `Beep_StatusSet(ON)`, `Infrared_Status = 1`, report → `osDelay(500)` (147) →
  `Beep_StatusSet(OFF)`, `Infrared_Status = 0`, report. Period = event-driven, with a fixed
  **500 ms** beep pulse; no periodic heartbeat.

**2. Sensor / pins** — E53_IS1 = infrared human sensor (digital out) + PWM beeper.
- `E53_IS1_IO_Init()` `src/E53_IS1.c:35-46`: beeper `GPIO_8` =
  `WIFI_IOT_IO_FUNC_GPIO_8_PWM1_OUT`, dir OUT, `PwmInit(WIFI_IOT_PWM_PORT_PWM1)`;
  sensor input `GPIO_7` = `..._GPIO_7_GPIO`, dir IN, `IoSetPull(..., WIFI_IOT_IO_PULL_UP)`.
- ISR registration `E53_IS1_Read_Data()` 65-68:
  `GpioRegisterIsrFunc(WIFI_IOT_IO_NAME_GPIO_7, WIFI_IOT_INT_TYPE_EDGE, WIFI_IOT_GPIO_EDGE_RISE_LEVEL_HIGH, func, NULL)`.
- Beeper `PwmStart(WIFI_IOT_PWM_PORT_PWM1, 20000, 40000)` / `PwmStop` (77-83).
- Control logic: any edge event ⇒ intruder ⇒ beep 500 ms ⇒ back to Safe; no thresholds, no debounce.

**3. IoTDA / OC** — `deal_report_msg(void)` 72-92.
- `service.service_id = "Infrared"` (81).
- `"Infrared_Status"`, `EN_OC_MQTT_PROFILE_VALUE_STRING`, `"Intrude"` / `"Safe"` (85-87);
  report at 90.
- **No commands**: `connect_para.rcvfunc = NULL` (126); queue created (112) but never pushed/popped.

**4. n/a.**

**5. Bugs / differences**
- Comment at `src/E53_IS1.c:41` says “设置为下降沿触发中断” (falling edge) but the code registers
  `WIFI_IOT_GPIO_EDGE_RISE_LEVEL_HIGH` (67) — comment contradicts code (same in C5 copy).
- Wrong labels throughout the driver: function headers say `E53_SC2_*` (30-34), line 40 says
  “初始化PWM5端口” while using `PWM1`.
- Header guard is `__E53_IS2_H__` in `include/E53_IS1.h:16-17` (typo, duplicates possible with a real IS2 header).
- Reports only ever occur on an interrupt or at boot; if the platform misses the boot report while
  `connected==0`, no state is published until the next intrusion.
- The queue (`g_app_cb.app_msg`) and `en_msg_type_t` command machinery are unused dead code.
- `while(1)` never exits; `osEventFlagsWait` errors are unchecked.

**6. BUILD.gn** — `static_library("cloud_oc_infrared")` (14); sources
`iot_cloud_oc_sample.c`, `src/wifi_connect.c`, `src/E53_IS1.c` (15-20); same cflags/include dirs
(22-37) and iot_link dep (39-41).

---

## 5. D12_iot_cloud_oc_agriculture

**1. Entry / threads** — `OC_Demo()` `iot_cloud_oc_sample.c:353-377`, init at 379.
- `"task_main_entry"` at 366, 10240 B (363), prio 24 (364).
- `"task_sensor_entry"` at 373, **2048 B** (370), prio 25 (371) — smaller than D8/D9/D10/D13 (4096);
  same as D6.
- Main loop 307-324: `queue_pop(..., 0xFFFFFFFF)`, cmd/report dispatch, `free` (322).
- Sensor loop 333-349: `E53_IA1_Read_Data(&data)` → push → `sleep(3)` (348).

**2. Sensors / pins** — E53_IA1 = BH1750 lux + SHT30 temp/humidity + LED + motor.
- `E53_IA1_IO_Init()` `src/E53_IA1.c:34-59`: `GPIO_8` = motor (`..._GPIO_8_GPIO`, OUT),
  `GPIO_14` = LED (`..._GPIO_14_GPIO`, OUT), `GPIO_0`=`..._I2C1_SDA`, `GPIO_1`=`..._I2C1_SCL`,
  `I2cInit(WIFI_IOT_I2C_IDX_1, 400000)` + `I2cSetBaudrate`.
- Addresses: `BH1750_Addr 0x23`, `SHT30_Addr 0x44` (`include/E53_IA1.h:39-41`).
- Read 209-258: BH1750 `0x10`, `usleep(180000)`, `Lux = ((recv[0]<<8)+recv[1])/1.2` (223);
  SHT30 `0xE0 0x00` burst read of 6 bytes (229-235); CRC-8 polynomial `0x131` (129-153);
  `T = 175*raw/65535 - 45` (168), `RH = 100*raw/65535` (186). On CRC failure the previous value is kept
  (241-257) — no error flag.
- Actuators: `Light_StatusSet` → `GPIO_14` (268-278), `Motor_StatusSet` → `GPIO_8` (288-299).
- **No thresholds / no autonomous control**; both actuators are cloud-command only.

**3. IoTDA / OC** — 92-137.
- `service.service_id = "Agriculture"` (106).
- Properties chained: `"Temperature"` INT (110-113), `"Humidity"` INT (115-118),
  `"Luminance"` INT (120-123), `"LightStatus"` STRING `"ON"/"OFF"` (125-128),
  `"MotorStatus"` STRING `"ON"/"OFF"` (130-133); report at 135.
- Commands: `"Agriculture_Control_light"` (201) with `"paras"` (203) → `"Light"` (208) → `Light_StatusSet`;
  `"Agriculture_Control_Motor"` (228) with **`"Paras"`** (230, capital P) → `"Motor"` (235) → `Motor_StatusSet`.
- Reply `oc_mqtt_profile_cmdresp(NULL,&cmdresp)` (266). Cadence 3 s.

**4. n/a.**

**5. Bugs / differences**
- **`"Paras"` vs `"paras"`**: the motor branch looks up `cJSON_GetObjectItem(obj_root, "Paras")`
  (230). IoTDA downlink uses lowercase `paras` (as the light branch does at 203), so the motor
  command always jumps to `EXIT_OBJPARAS` and replies `ret_code = 1` — the motor can never be
  switched from the cloud. Copied verbatim from `D6_iot_cloud_oc/iot_cloud_oc_sample.c:194`.
- Driver signature differs from the C-series: C2 has `void E53_IA1_Read_Data(void)` writing a global
  `E53_IA1_Data` (`C2.../src/E53_IA1.c:202, 211, 234`), while D12 uses
  `void E53_IA1_Read_Data(E53_IA1_Data_TypeDef *ReadData)` (`src/E53_IA1.c:210`, header 45) with a
  caller-local struct — the only real API change among the local driver copies.
- Wrong GPIO comments: `src/E53_IA1.c:38-48` and 272/276/292/297 say “GPIO_2” while using `GPIO_8` /
  `GPIO_14` (also present in C2).
- Unused leftovers: `osMessageQueueId_t mid_MsgQueue` (51, never created/used),
  `en_msg_conn` / `en_msg_disconn` (56-57, never produced), `MSGQUEUE_OBJECTS` (49).
- Sensor-thread stack is 2048 B while it holds a float struct + printf + queue push (370).
- Same “unknown command still replies” pattern; no `connected` retry.

**6. BUILD.gn** — `static_library("cloud_oc_agriculture")` (14); sources
`iot_cloud_oc_sample.c`, `src/wifi_connect.c`, `src/E53_IA1.c` (15-20); same cflags/include dirs
(22-37) and iot_link dep (39-41). Identical layout to D8/D9/D10/D11.

---

## 6. D13_iot_cloud_oc_gps

**1. Entry / threads** — `OC_Demo()` `iot_cloud_oc_sample.c:313-336`, init at 338.
- `"task_main_entry"` at 325, 10240 B (322), prio 24 (323).
- `"task_sensor_entry"` at 332, 4096 B (329), prio 25 (330).
- Main loop 263-282: `queue_pop(..., 0xFFFFFFFF)`, cmd/report dispatch, `free` (280).
- Sensor loop 293-309: `E53_ST1_Read_Data(&data)` → 2 printfs → conditional push → `sleep(3)` (308).
  Push only when `(app_msg != NULL) & (Longitude != 0) & (Latitude != 0)` (299).

**2. GPS / pins** — E53_ST1 = GPS module (UART) + PWM beeper.
- `Init_E53_ST1()` `src/E53_ST1.c:72-88`: beeper `GPIO_8` = `WIFI_IOT_IO_FUNC_GPIO_8_PWM1_OUT`,
  dir OUT, `PwmInit(WIFI_IOT_PWM_PORT_PWM1)`; `GPIO_4` = `..._GPIO_4_GPIO` OUT driven `0` (79-81);
  `GPIO_2` = `..._GPIO_2_GPIO` OUT driven `0` (83-85); then `GPS_Init()`.
- Beeper `PwmStart(WIFI_IOT_PWM_PORT_PWM1, 20000, 40000)` / `PwmStop` (226-231).

**3. IoTDA / OC** — 87-120.
- `service.service_id = "Track"` (99).
- `"Longitude"` STRING (103-105) and `"Latitude"` STRING (108-110), both from `char` arrays;
  `"BeepStatus"` STRING `"ON"/"OFF"` (113-115); report at 118.
- Command `"Track_Control_Beep"` (184), `"paras"` (186), `"Beep"` (191) → `Beep_StatusSet` (200/206);
  reply 223. Cadence 3 s (308).

**4. GPS details**
- **UART config** (45-57): `WifiIotUartAttribute uart_attr = { .baudRate = 9600, .dataBits = 8,
  .stopBits = 1, .parity = 0 }` and `UartInit(WIFI_IOT_UART_IDX_1, &uart_attr, NULL)` — i.e. UART1,
  9600 8N1, no flow control. The driver never calls `IoSetFunc` for the UART pins (UART1 RXD/TXD are
  `GPIO_5`/`GPIO_6` per `base/iot_hardware/.../wifiiot_gpio_ex.h:176,194`).
- **Read**: `UartRead(WIFI_IOT_UART_IDX_1, gps_uart, 1000)` (212) — up to 1000 B into
  `static unsigned char gps_uart[1000]` (31); return value ignored; buffer is **not NUL-terminated**
  before use.
- **NMEA parsing** `NMEA_BDS_GPRMC_Analysis()` (171-201): `strstr((char*)buf,"$GPRMC")` (177), then
  `NMEA_Comma_Pos()` for fields 3 (lat), 4 (N/S), 5 (lon), 6 (E/W) (179-198). Helpers:
  `NMEA_Comma_Pos` (98-108), `NMEA_Pow` (115-120), `NMEA_Str2num` (128-164, decimal digits capped at 5,
  line 155).
- **Conversion**: value is `ddmm.mmmm`; integer part `temp/10^(dx+2)` = degrees, remainder = minutes,
  then `deg*1e5 + (min*10^(5-dx))/60` stored as `uint32_t` (183-185 lat, 193-195 lon), i.e. degrees × 1e5.
  Read back as `(float)bd/100000` (214-215).
- **Reported fields**: only `Longitude` and `Latitude` (`%.5f` strings, 302-303) plus `BeepStatus`.
  `nshemi_bd` / `ewhemi_bd` are parsed (188, 198) but never used; no altitude, time, date, speed,
  course, satellite count, or fix-valid flag. No checksum (`*hh`) verification and field 2 (A/V) is
  not checked.

**5. Bugs / differences**
- No C-series counterpart exists (C1–C6 have no GPS); D13 is the only GPS sample.
- `report_t` buffers are sized **exactly** to the max `%.5f` width with zero margin:
  `char Latitude[9]` fits `"90.00000"`+NUL, `char Longitude[10]` fits `"180.00000"`+NUL (65-66);
  any bad parse (e.g. a mis-converted `ddmm` > 180) overflows the heap block.
- `sprintf(..., "%.5f\0", ...)` (302-303): the explicit `\0` inside the format is redundant, and
  `sprintf` is unbounded.
- Condition `(NULL != app_msg) & (data.Longitude != 0) & (data.Latitude != 0)` (299) uses bitwise `&`
  instead of `&&` (works, no short-circuit).
- **Memory leak**: `app_msg = malloc(...)` (298) is only freed on `queue_push` failure (305); when
  there is no GPS fix the block is allocated every 3 s and never freed.
- `gps_uart` is never terminated and `strstr` is applied to it (213) — with a full 1000-byte read it can
  scan past the received data; a stale `$GPRMC` from a previous read can be re-parsed, and `gpsmsg`
  retains the last good fix when no `$GPRMC` arrives (no validity check).
- `include/E53_ST1.h` uses `uint32_t`/`uint8_t` (35-38) without including `<stdint.h>`.
- `Init_E53_ST1` drives `GPIO_4` and `GPIO_2` low but the comments only mention GPIO_8/PWM; no
  power/enable sequencing for the GPS module is documented in code.
- `BUILD.gn` has the cflag `-Wno-unused-but-set-variable` **duplicated** (lines 23 and 24) — harmless.

**6. BUILD.gn** — `static_library("cloud_oc_gps")` (14); sources `iot_cloud_oc_sample.c`,
`src/wifi_connect.c`, `src/E53_ST1.c` (15-20); cflags at 22-24 (duplicate line 24); include_dirs 26-38
(same 11 entries as D8); deps `//third_party/iot_link:iot_link` (40-42).

---

## 7. Cross-project comparison summary

| | D8 smoke | D9 light | D10 manhole | D11 infrared | D12 agriculture | D13 gps |
|---|---|---|---|---|---|---|
| library | `cloud_oc_smoke` | `cloud_oc_light` | `cloud_oc_manhole_cover` | `cloud_oc_infrared` | `cloud_oc_agriculture` | `cloud_oc_gps` |
| threads (stack/prio) | main 10240/24 + sensor 4096/25 | same | same | main only 10240/24 | main 10240/24 + sensor **2048**/25 | main 10240/24 + sensor 4096/25 |
| service_id | `Smoke` | `Light` | `Manhole_Cover` | `Infrared` | `Agriculture` | `Track` |
| downlink commands | `Smoke_Control_Beep`/`Beep` | `Light_Control_Led`/`Led` | none (`rcvfunc=NULL`) | none (`rcvfunc=NULL`) | `Agriculture_Control_light`/`Light`, `Agriculture_Control_Motor`/**`Paras`** | `Track_Control_Beep`/`Beep` |
| cadence | 3 s | 3 s | 3 s | event + 500 ms pulse | 3 s | 3 s (only with fix) |
| bus/pins | ADC ch6, PWM1 GPIO_8 | I2C1 GPIO_0/1, GPIO_7 | I2C1 GPIO_0/1, GPIO_7/8 | GPIO_7 in + PWM1 GPIO_8 | I2C1 GPIO_0/1, GPIO_8/GPIO_14 | UART1 9600, PWM1 GPIO_8, GPIO_4/2 low |

**Inherited from D6:** the whole message/JSON structure, `en_msg_type_t`, the 3 s sensor period, the
`Agriculture` service/commands (including the `"Paras"` defect), and the 2048 B sensor stack in D12.
**Changed vs D6:** D6 uses its own `src/oc_mqtt.c` + `device_info_init(CLIENT_ID, USERNAME, PASSWORD)`
+ `oc_set_cmd_rsp_cb(oc_cmd_rsp_cb)` + CMSIS `osMessageQueueNew(16, 10, NULL)` and calls
`oc_mqtt_profile_propertyreport(USERNAME, &service)` (`D6.../iot_cloud_oc_sample.c:38-42, 120, 134,
240-247, 283, 295`). D8–D13 replace this with iot_link `oc_mqtt_profile_*` (connect with
`device_id`/`device_passwd`, `propertyreport(NULL,...)`, `cmdresp(NULL,...)`) and the iot_link
`queue_t` API.
**Driver copies:** D8/D9/D10/D11 drivers are textually identical to C1/C3/C4/C5 (same comment bugs,
same `while(1);` in `E53_SC2_Read_Data`), D12's `E53_IA1.c` is C2's with the read function signature
changed to a pointer parameter, D13's `E53_ST1.c` has no C-series equivalent.
