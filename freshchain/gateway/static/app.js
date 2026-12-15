const state = {
  visualEvents: [],
  run: null,
  map: null,
  mapRunId: null,
  mapLoading: false,
  ai: null,
  aiLoading: false,
  runs: [],
  allRuns: [],
  qualityRunId: null,
  qualityManual: false,
  qualityCompletedKey: "",
  boardVehicleId: null,
  focusVehicleId: "real",
  focusMap: null,
  focusMapOverlay: null,
  focusRealMarker: null,
  focusPoints: [],
  focusRawPoints: [],
  focusDistances: [],
  focusProgress: 0,
  focusStartedAt: 0,
  focusIndex: 0,
  focusMarker: null,
  focusRouteToken: 0,
  focusTimer: null,
  focusItem: null,
  muted: false,
  selectedRunId: null,
  replayTimer: null,
  currentSt1: null,
  liveMapAt: 0,
  timelineRunId: null,
  timelineAt: 0,
  timelineLoading: false,
  transport: null,
  transportRun: null,
  transportTaskId: null,
  transportIndex: 0,
  transportTimer: null,
  transportStatic: null,
  gardenArrivalCue: false,
  regionMapMode: "canvas",
  regionAmap: null,
  regionHeat: null,
  regionOverlay: null,
  transportMapMode: "canvas",
  transportAmap: null,
  transportOverlay: null,
  mode: "single",
  modeTouched: false,
  singleLoading: false,
  singleSeries: null,
};

async function request(path, options = {}) {
  const response = await fetch(path, { headers: { "Content-Type": "application/json" }, ...options });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "请求失败");
  return data;
}

function text(id, value) { document.getElementById(id).textContent = value ?? "--"; }

function number(value, digits = 1) {
  return value === undefined || value === null || Number.isNaN(Number(value)) ? "--" : Number(value).toFixed(digits);
}

function setPill(id, label, kind = "") {
  const element = document.getElementById(id);
  element.textContent = label;
  element.className = `status-pill ${kind}`;
}

function setActive(role, active) {
  const element = document.querySelector(`[data-role="${role}"]`);
  if (!element) return;
  element.classList.toggle("active", Boolean(active));
  element.setAttribute("aria-pressed", active ? "true" : "false");
}

function setNodeVisibility(ia1Online, st1Online) {
  const ia1Control = document.getElementById("ia1ControlPanel");
  const st1Control = document.getElementById("st1ControlPanel");
  const ia1Hero = document.getElementById("ia1Hero");
  const st1Hero = document.getElementById("st1Hero");
  for (const [element, online] of [
    [ia1Hero, ia1Online],
    [ia1Control, ia1Online],
    [st1Hero, st1Online],
    [st1Control, st1Online],
  ]) {
    if (element) element.classList.toggle("is-offline", !online);
  }
  for (const [panel, online] of [[ia1Control, ia1Online]]) {
    if (panel) panel.querySelectorAll("button").forEach(button => { button.disabled = !online; });
  }
}

function clearOfflineNode(ia1Online, st1Online) {
  if (!ia1Online) {
    for (const id of ["temperature", "humidity", "lux", "ia1Mode", "fanState", "lightState", "shipmentState"]) {
      text(id, "--");
    }
    setPill("ia1State", "未连接", "warn");
    for (const role of ["auto", "fan-on", "fan-off", "light-on", "light-off"]) setActive(role, false);
    const hint = document.getElementById("ia1ModeHint");
    if (hint) hint.textContent = "未检测到 IA1，等待开发板上报。";
  }
  if (!st1Online) {
    for (const id of ["latitude", "longitude", "speed", "zoneState", "buzzerState", "transportState"]) {
      text(id, "--");
    }
    text("gpsStatus", "未连接");
    setPill("st1State", "未连接", "warn");
  }
}

function render(data) {
  const ia1 = data.latest.ia1 || {};
  const st1 = data.latest.st1 || {};
  state.currentSt1 = st1;
  const nodes = data.nodes || {};
  const ia1Online = nodes.ia1 ? Boolean(nodes.ia1.online) : Boolean(ia1.received_at);
  const st1Online = nodes.st1 ? Boolean(nodes.st1.online) : Boolean(st1.received_at);
  state.st1Online = st1Online;
  setNodeVisibility(ia1Online, st1Online);
  text("temperature", number(ia1.temperature, 1));
  text("humidity", number(ia1.humidity, 1));
  text("lux", number(ia1.lux, 1));
  text("ia1Time", ia1.received_at || (nodes.ia1 && nodes.ia1.last_seen) || "--");
  text("ia1Mode", ia1.mode === "manual" ? "手动" : ia1.mode === "auto" ? "自动" : "--");
  text("fanState", ia1.fan ? "运行中" : "关闭");
  text("lightState", ia1.light ? "开启" : "关闭");
  text("shipmentState", ia1.environment_status === "normal" ? "允许出货" : ia1.environment_status ? "需关注" : "--");
  const manual = ia1.mode === "manual";
  setActive("auto", ia1.mode === "auto");
  setActive("fan-on", manual && Number(ia1.fan) === 1);
  setActive("fan-off", manual && Number(ia1.fan) === 0);
  setActive("light-on", manual && Number(ia1.light) === 1);
  setActive("light-off", manual && Number(ia1.light) === 0);
  const hint = document.getElementById("ia1ModeHint");
  if (hint) {
    hint.textContent = manual
      ? "当前是手动模式：风扇/补光只按按钮执行，不会根据温湿度/光照自动调节。"
      : ia1.mode === "auto"
        ? "当前是自动模式：光照低于阈值会自动开补光，温湿度超限会自动开风扇。"
        : "";
  }
  setPill("ia1State", ia1.environment_status === "normal" ? "环境正常" : ia1.environment_status ? `环境${ia1.environment_status}` : "等待数据", ia1.environment_status === "normal" ? "good" : ia1.environment_status ? "warn" : "");

  text("gpsStatus", st1.gps_valid ? "GPS已定位" : "搜星中");
  text("latitude", number(st1.latitude, 6));
  text("longitude", number(st1.longitude, 6));
  text("speed", number(st1.speed, 1));
  text("st1Time", st1.received_at || (nodes.st1 && nodes.st1.last_seen) || "--");
  const zoneText = {
    out_of_zone: "已越界",
    in_zone: "区域内",
    in_transit: "运输中",
    gps_searching: "搜星中",
    delivered: "已送达",
  }[st1.zone_status] || "--";
  text("zoneState", zoneText);
  text("buzzerState", state.muted ? "已消音" : st1.buzzer ? "报警" : "关闭");
  text("transportState", st1.transport_status === "in_transit" ? "运输中" : st1.transport_status === "ready" ? "待命" : "--");
  setPill("st1State", st1.alarm ? "运输报警" : st1.gps_valid ? "定位正常" : "搜星中", st1.alarm ? "bad" : st1.gps_valid ? "good" : "warn");

  const mode = document.getElementById("modeBadge");
  mode.textContent = data.demo ? "演示模拟模式" : data.broker_connected ? "MQTT已连接" : "等待MQTT";
  mode.className = `badge ${data.demo || data.broker_connected ? "" : "muted"}`;
  text("lastRefresh", new Date().toLocaleTimeString());
  const latestRun = data.run || null;
  const chosenRun = state.selectedRunId
    ? (state.runs.find(run => Number(run.id) === Number(state.selectedRunId)) || latestRun)
    : latestRun;
  renderRun(chosenRun, Boolean(st1Online && st1.gps_valid));
  renderEvents(data.events || []);
  clearOfflineNode(ia1Online, st1Online);
  renderFocusState();
}

function setRunPill(label, kind = "") {
  const element = document.getElementById("runState");
  if (!element) return;
  element.textContent = label;
  element.className = `status-pill ${kind}`;
}

async function loadRuns() {
  try {
    const data = await request("/api/runs?limit=50");
    state.allRuns = data.items || [];
    state.runs = state.allRuns.filter(run => String(run.label || "").startsWith("共青团花园采集"));
    if (!state.runs.length) state.runs = state.allRuns.filter(run => String(run.label || "").startsWith("预录演示"));
    if (!state.runs.length) state.runs = state.allRuns.filter(run => !String(run.label || "").startsWith("运输任务"));
    state.transportRun = state.allRuns.find(run => String(run.label || "").startsWith("运输任务")) || null;
    const qualitySelect = document.getElementById("qualityRunSelect");
    if (qualitySelect) {
      const transportRuns = state.allRuns.filter(run =>
        String(run.label || "").startsWith("运输任务") && String(run.label || "").includes("已完成"));
      qualitySelect.innerHTML = (transportRuns.length ? transportRuns : state.allRuns).map(run =>
        `<option value="${run.id}">${escapeHtml(run.label || `第 ${run.id} 圈`)}</option>`
      ).join("");
    }
    const select = document.getElementById("runSelect");
    if (select) {
      const current = state.selectedRunId || (state.runs[0] && state.runs[0].id);
      select.innerHTML = state.runs.map(run =>
        `<option value="${run.id}">${escapeHtml(run.label || `第 ${run.id} 圈`)} · ${run.valid_points || 0} 点</option>`
      ).join("");
      if (current) {
        state.selectedRunId = Number(current);
        select.value = String(current);
      }
    }
  } catch (error) {
    console.warn("loadRuns", error);
  }
}

function selectRun(runId) {
  const id = Number(runId);
  const run = state.runs.find(item => Number(item.id) === id);
  if (!run) return;
  state.selectedRunId = id;
  state.map = null;
  state.mapRunId = null;
  state.timelineAt = 0;
  const select = document.getElementById("runSelect");
  if (select) select.value = String(id);
  renderRun(run, false);
}

function replayAllRuns() {
  if (state.replayTimer) {
    clearInterval(state.replayTimer);
    state.replayTimer = null;
    return;
  }
  const runs = [...state.runs].filter(run => run.status === "completed").reverse();
  if (!runs.length) return;
  let index = 0;
  const step = () => {
    if (index >= runs.length) {
      clearInterval(state.replayTimer);
      state.replayTimer = null;
      return;
    }
    selectRun(runs[index].id);
    index += 1;
  };
  step();
  state.replayTimer = setInterval(step, 1800);
}

async function loadTimeline(runId) {
  const container = document.getElementById("stopTimeline");
  const summary = document.getElementById("timelineSummary");
  if (!container) return;
  if (state.timelineLoading) return;
  state.timelineLoading = true;
  try {
    const data = await request(`/api/timeline?run_id=${encodeURIComponent(runId)}`);
    state.timelineRunId = Number(runId);
    state.timelineAt = Date.now();
    const stops = data.stops || [];
    if (summary) {
      summary.textContent = stops.length
        ? `${stops.length} 次停靠 · 共 ${Math.round(stops.reduce((sum, item) => sum + Number(item.duration_sec || 0), 0))} 秒`
        : "本圈没有明显停靠";
    }
    if (!stops.length) {
      container.innerHTML = '<div class="hint">本圈没有检测到超过 10 秒的低速停留。</div>';
      return;
    }
    const fmt = value => value ? new Date(value).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" }) : "--";
    container.innerHTML = stops.map(stop => `
      <div class="timeline-item ${Number(stop.duration_sec) < 20 ? "short" : ""}">
        <div class="timeline-time">${fmt(stop.start_time)}<br>${fmt(stop.end_time)}</div>
        <div class="timeline-body">
          <strong>${escapeHtml(stop.label || "停靠")} · ${Math.round(Number(stop.duration_sec) || 0)} 秒</strong>
          <span>${Number(stop.latitude).toFixed(5)}, ${Number(stop.longitude).toFixed(5)}
            ${stop.temperature_avg !== null && stop.temperature_avg !== undefined ? ` · ${number(stop.temperature_avg, 1)} °C` : ""}
            ${stop.humidity_avg !== null && stop.humidity_avg !== undefined ? ` · ${number(stop.humidity_avg, 1)} %` : ""}
          </span>
        </div>
      </div>`).join("");
  } catch (error) {
    if (summary) summary.textContent = `停靠事件加载失败：${error.message}`;
  } finally {
    state.timelineLoading = false;
  }
}

function renderRun(run, gpsReady = false) {
  state.run = run;
  if (!run) {
    const container = document.getElementById("stopTimeline");
    if (container) container.innerHTML = '<div class="hint">完成路线后自动识别停靠点</div>';
    const summary = document.getElementById("timelineSummary");
    if (summary) summary.textContent = "--";
  }
  const start = document.getElementById("startRun");
  const stop = document.getElementById("stopRun");
  if (!start || !stop) return;
  if (!run) {
    start.disabled = !gpsReady;
    stop.disabled = true;
    setRunPill("未开始");
    text("runPoints", "0 点");
    text("runHint", gpsReady
      ? "GPS 已定位，可以开始路线；开始路线会同时开始运输。"
      : "先等 GPS 定位，再开始路线；开始路线会同时开始运输。");
    if (!state.map) drawMapPlaceholder("完成一圈后生成温度地图");
    return;
  }
  const active = run.status === "active";
  start.disabled = active || !gpsReady;
  stop.disabled = !active;
  setRunPill(active ? "采集中" : run.status === "completed" ? "已完成" : "已中止", active ? "warn" : run.status === "completed" ? "good" : "");
  text("runPoints", `${run.points || 0} 点 / 有效 ${run.valid_points || 0}`);
  text("runHint", active
    ? `第 ${run.id} 圈采集中：小车沿路线移动，结束后生成温度地图。`
    : run.status === "completed"
      ? `第 ${run.id} 圈已完成，地图基于 ${run.valid_points || 0} 个有效点。`
      : `第 ${run.id} 圈已中止。`);
  if (active) {
    if (!state.map) {
      drawMapPlaceholder("采集中，实时绘制路线和温度热力图");
    }
    const now = Date.now();
    if (!state.mapLoading && now - state.liveMapAt >= 1000) {
      state.liveMapAt = now;
      loadMap(run.id, true);
    }
  }
  if (run.status === "aborted") {
    state.map = null;
    state.mapRunId = run.id;
    drawMapPlaceholder("本圈已中止，没有温度地图");
  }
  if (run.status === "completed" && state.mapRunId !== run.id && !state.mapLoading) {
    loadMap(run.id);
  }
}

function wgs84ToGcj02(lng, lat) {
  const a = 6378245.0;
  const ee = 0.00669342162296594323;
  if (lng < 72.004 || lng > 137.8347 || lat < 0.8293 || lat > 55.8271) return [lng, lat];
  const transformLat = (x, y) => {
    let ret = -100.0 + 2.0 * x + 3.0 * y + 0.2 * y * y + 0.1 * x * y + 0.2 * Math.sqrt(Math.abs(x));
    ret += (20.0 * Math.sin(6.0 * x * Math.PI) + 20.0 * Math.sin(2.0 * x * Math.PI)) * 2.0 / 3.0;
    ret += (20.0 * Math.sin(y * Math.PI) + 40.0 * Math.sin(y / 3.0 * Math.PI)) * 2.0 / 3.0;
    ret += (160.0 * Math.sin(y / 12.0 * Math.PI) + 320 * Math.sin(y * Math.PI / 30.0)) * 2.0 / 3.0;
    return ret;
  };
  const transformLon = (x, y) => {
    let ret = 300.0 + x + 2.0 * y + 0.1 * x * x + 0.1 * x * y + 0.1 * Math.sqrt(Math.abs(x));
    ret += (20.0 * Math.sin(6.0 * x * Math.PI) + 20.0 * Math.sin(2.0 * x * Math.PI)) * 2.0 / 3.0;
    ret += (20.0 * Math.sin(x * Math.PI) + 40.0 * Math.sin(x / 3.0 * Math.PI)) * 2.0 / 3.0;
    ret += (150.0 * Math.sin(x / 12.0 * Math.PI) + 300.0 * Math.sin(x / 30.0 * Math.PI)) * 2.0 / 3.0;
    return ret;
  };
  let dLat = transformLat(lng - 105.0, lat - 35.0);
  let dLon = transformLon(lng - 105.0, lat - 35.0);
  const radLat = lat / 180.0 * Math.PI;
  let magic = Math.sin(radLat);
  magic = 1 - ee * magic * magic;
  const sqrtMagic = Math.sqrt(magic);
  dLat = (dLat * 180.0) / ((a * (1 - ee)) / (magic * sqrtMagic) * Math.PI);
  dLon = (dLon * 180.0) / (a / sqrtMagic * Math.cos(radLat) * Math.PI);
  return [lng + dLon, lat + dLat];
}

function ensureRegionAmap() {
  if (!window.AMap) return null;
  if (!state.regionAmap) {
    state.regionAmap = new AMap.Map("amapRegion", {
      zoom: 20,
      zooms: [3, 20],
      resizeEnable: true,
      viewMode: "2D",
    });
  }
  return state.regionAmap;
}

function drawRegionAmap(data) {
  const container = document.getElementById("amapRegion");
  const canvas = document.getElementById("mapCanvas");
  const empty = document.getElementById("mapEmpty");
  if (!window.AMap) {
    if (empty) { empty.style.display = "block"; empty.textContent = "高德地图未加载，请检查网络或 Key"; }
    return;
  }
  if (!data || !data.points || !data.points.length) {
    if (empty) { empty.style.display = "block"; empty.textContent = "本圈没有可用的地图点"; }
    return;
  }
  updateLegend(data);
  const map = ensureRegionAmap();
  if (!map) return;
  if (state.regionOverlay) {
    map.remove(state.regionOverlay);
    state.regionOverlay = null;
  }
  if (container) container.classList.remove("hidden-view");
  if (canvas) canvas.classList.add("hidden-view");
  if (empty) empty.style.display = "none";

  const converted = data.points.map(point => {
    const [lng, lat] = wgs84ToGcj02(Number(point.lon), Number(point.lat));
    return { ...point, gcjLng: lng, gcjLat: lat };
  });
  const route = converted.map(point => [point.gcjLng, point.gcjLat]);
  const overlays = [];
  if (route.length > 1) {
    overlays.push(new AMap.Polyline({
      path: route, strokeColor: "#1d6f92", strokeWeight: 4, strokeOpacity: 0.9,
    }));
  }
  const start = converted[0];
  const end = converted[converted.length - 1];
  overlays.push(new AMap.Marker({ position: [start.gcjLng, start.gcjLat], title: "起点" }));
  overlays.push(new AMap.Marker({ position: [end.gcjLng, end.gcjLat], title: "终点" }));
  if (state.run && state.run.status === "active" && state.currentSt1 &&
      Number(state.currentSt1.gps_valid) === 1) {
    const [liveLng, liveLat] = wgs84ToGcj02(Number(state.currentSt1.longitude), Number(state.currentSt1.latitude));
    overlays.push(new AMap.Marker({
      position: [liveLng, liveLat],
      title: "当前位置",
      zIndex: 200,
    }));
  }

  // Colored sample circles are a reliable visual fallback on AMap.
  const minValue = Number(data.min) || 0;
  const maxValue = Number(data.max) || minValue + 1;
  overlays.push(...converted.map(point => {
    const t = Math.max(0, Math.min(1, (Number(point.value) - minValue) / Math.max(1e-6, maxValue - minValue)));
    const red = Math.round(40 + 200 * t);
    const green = Math.round(70 + 80 * (1 - Math.abs(t - 0.5) * 2));
    const blue = Math.round(220 - 200 * t);
    return new AMap.Circle({
      center: [point.gcjLng, point.gcjLat],
      radius: 6,
      strokeOpacity: 0,
      fillColor: `rgba(${red},${green},${blue},0.42)`,
      fillOpacity: 0.42,
      zIndex: 40,
    });
  }));

  if (window.AMap.HeatMap) {
    if (state.regionHeat) state.regionHeat.setMap(null);
    state.regionHeat = new AMap.HeatMap(map, {
      radius: 20,
      opacity: [0, 0.85],
      gradient: { 0.3: "blue", 0.55: "lime", 0.8: "yellow", 1: "red" },
    });
    state.regionHeat.setDataSet({
      data: converted.map(point => ({ lng: point.gcjLng, lat: point.gcjLat, count: Number(point.value) })),
      max: Number(data.max),
    });
  }
  state.regionOverlay = overlays;
  map.add(overlays);
  map.setFitView(overlays);
  map.setZoom(20);
  if (typeof map.resize === "function") map.resize();
}

function setRegionMapMode(mode) {
  state.regionMapMode = mode === "amap" ? "amap" : "canvas";
  const canvas = document.getElementById("mapCanvas");
  const amap = document.getElementById("amapRegion");
  const empty = document.getElementById("mapEmpty");
  if (canvas) canvas.classList.toggle("hidden-view", state.regionMapMode === "amap");
  if (amap) amap.classList.toggle("hidden-view", state.regionMapMode !== "amap");
  if (empty) empty.style.display = "none";
  if (state.regionMapMode === "amap") {
    drawRegionAmap(state.map);
  } else if (state.map) {
    drawMap(state.map, null);
  }
}

async function loadMap(runId, live = false) {
  if (state.mapLoading) return;
  state.mapLoading = true;
  try {
    const data = await request(`/api/map?run_id=${encodeURIComponent(runId)}&metric=temperature&cols=60&rows=60`);
    state.map = data;
    state.mapRunId = runId;
    if (state.regionMapMode === "amap") {
      drawRegionAmap(data);
    } else {
      drawMap(data, live ? state.currentSt1 : null);
    }
    if (live) state.liveMapAt = Date.now();
  } catch (error) {
    state.mapRunId = runId;
    state.visualEvents.unshift({ node: "map", level: "alarm", message: error.message, time: new Date().toLocaleTimeString() });
    renderEvents([]);
    drawMapPlaceholder("地图生成失败，刷新页面重试");
  } finally {
    state.mapLoading = false;
  }
}

function drawMapPlaceholder(label) {
  const canvas = document.getElementById("mapCanvas");
  const empty = document.getElementById("mapEmpty");
  if (!canvas) return;
  updateLegend(null);
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = "#e1ebe5";
  ctx.lineWidth = 1;
  for (let i = 0; i <= 4; i++) {
    const x = 32 + (canvas.width - 64) * i / 4;
    const y = 32 + (canvas.height - 64) * i / 4;
    ctx.beginPath(); ctx.moveTo(x, 32); ctx.lineTo(x, canvas.height - 32); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(32, y); ctx.lineTo(canvas.width - 32, y); ctx.stroke();
  }
  ctx.fillStyle = "#64736b";
  ctx.font = "14px Segoe UI";
  ctx.fillText("温度地图", 32, 24);
  if (empty) {
    empty.style.display = "block";
    empty.textContent = label;
  }
  const stats = document.getElementById("mapStats");
  if (stats) stats.innerHTML = "";
}

function updateLegend(data) {
  const title = document.getElementById("legendTitle");
  const unit = document.getElementById("legendUnit");
  const min = document.getElementById("legendMin");
  const mid = document.getElementById("legendMid");
  const max = document.getElementById("legendMax");
  if (!data || !data.enough || data.min === undefined || data.max === undefined) {
    if (title) title.textContent = "温度";
    if (unit) unit.textContent = "°C";
    if (min) min.textContent = "--";
    if (mid) mid.textContent = "--";
    if (max) max.textContent = "--";
    return;
  }
  const labels = { temperature: "温度", humidity: "湿度", lux: "光照" };
  if (title) title.textContent = labels[data.metric] || data.metric;
  if (unit) unit.textContent = data.unit || "";
  const lo = Number(data.min);
  const hi = Number(data.max);
  if (min) min.textContent = `${number(lo, 1)}${data.unit || ""}`;
  if (mid) mid.textContent = `${number((lo + hi) / 2, 1)}${data.unit || ""}`;
  if (max) max.textContent = `${number(hi, 1)}${data.unit || ""}`;
}

function mapColor(value, min, max) {
  if (value === null || value === undefined) return "rgba(0,0,0,0)";
  const t = max === min ? 0.5 : Math.max(0, Math.min(1, (value - min) / (max - min)));
  const hue = 220 - 220 * t;
  return `hsla(${hue}, 72%, 48%, .58)`;
}

function drawMap(data, current = null) {
  const canvas = document.getElementById("mapCanvas");
  const empty = document.getElementById("mapEmpty");
  if (!canvas) return;
  updateLegend(data);
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const route = data.route || [];
  const points = data.points || [];
  if (!data.enough) {
    ctx.strokeStyle = "#e1ebe5";
    ctx.lineWidth = 1;
    for (let i = 0; i <= 4; i++) {
      const x = 32 + (canvas.width - 64) * i / 4;
      const y = 32 + (canvas.height - 64) * i / 4;
      ctx.beginPath(); ctx.moveTo(x, 32); ctx.lineTo(x, canvas.height - 32); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(32, y); ctx.lineTo(canvas.width - 32, y); ctx.stroke();
    }
  }
  const bounds = data.bounds;
  if (!bounds) {
    if (empty) { empty.style.display = "block"; empty.textContent = "本圈没有有效温度点"; }
    return;
  }
  const pad = 32;
  const width = canvas.width - pad * 2;
  const height = canvas.height - pad * 2;
  const minLat = bounds.min_lat, maxLat = bounds.max_lat;
  const minLon = bounds.min_lon, maxLon = bounds.max_lon;
  const spanLat = maxLat - minLat || 1e-6;
  const spanLon = maxLon - minLon || 1e-6;
  const cosLat = Math.cos((minLat + maxLat) / 2 * Math.PI / 180);
  const spanX = spanLon * cosLat;
  const scale = Math.min(width / Math.max(spanX, 1e-9), height / Math.max(spanLat, 1e-9));
  const originX = pad + (width - spanX * scale) / 2;
  const originY = canvas.height - pad - (height - spanLat * scale) / 2;
  const toXY = (lat, lon) => [
    originX + (lon - minLon) * cosLat * scale,
    originY - (lat - minLat) * scale,
  ];

  if (data.enough && data.values && data.values.length) {
    const rows = data.values.length;
    const cols = data.values[0].length;
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        const value = data.values[row][col];
        if (value === null || value === undefined) continue;
        const lon0 = minLon + spanLon * col / cols;
        const lon1 = minLon + spanLon * (col + 1) / cols;
        const lat0 = minLat + spanLat * row / rows;
        const lat1 = minLat + spanLat * (row + 1) / rows;
        const [x0, y0] = toXY(lat0, lon0);
        const [x1, y1] = toXY(lat1, lon1);
        ctx.fillStyle = mapColor(value, data.min, data.max);
        ctx.fillRect(Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0) + 0.5, Math.abs(y1 - y0) + 0.5);
      }
    }
  }

  if (route.length) {
    ctx.strokeStyle = "#1d6f92";
    ctx.lineWidth = 3;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    route.forEach(([lat, lon], index) => {
      const [x, y] = toXY(lat, lon);
      if (index === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.stroke();

    const [sx, sy] = toXY(route[0][0], route[0][1]);
    ctx.beginPath();
    ctx.arc(sx, sy, 6, 0, Math.PI * 2);
    ctx.fillStyle = "#178451";
    ctx.fill();
    ctx.fillStyle = "#145c3d";
    ctx.font = "bold 12px Segoe UI";
    ctx.fillText("起点", sx + 9, sy - 7);

    const [ex, ey] = toXY(route[route.length - 1][0], route[route.length - 1][1]);
    ctx.beginPath();
    ctx.arc(ex, ey, 6, 0, Math.PI * 2);
    ctx.fillStyle = "#1d6f92";
    ctx.fill();
    ctx.fillStyle = "#1d5d78";
    ctx.fillText("终点", ex + 9, ey - 7);
  }

  // North arrow and local coordinate orientation.
  ctx.strokeStyle = "#64736b";
  ctx.fillStyle = "#64736b";
  ctx.lineWidth = 2;
  const nx = canvas.width - 42;
  const ny = 28;
  ctx.beginPath();
  ctx.moveTo(nx, ny + 14);
  ctx.lineTo(nx, ny);
  ctx.moveTo(nx - 4, ny + 5);
  ctx.lineTo(nx, ny);
  ctx.lineTo(nx + 4, ny + 5);
  ctx.stroke();
  ctx.font = "bold 12px Segoe UI";
  ctx.fillText("N", nx - 4, ny - 4);

  points.forEach(point => {
    const [x, y] = toXY(point.lat, point.lon);
    ctx.fillStyle = point.quality === "ok" ? "#145c3d" : "#b43e3e";
    ctx.beginPath();
    ctx.arc(x, y, 3.5, 0, Math.PI * 2);
    ctx.fill();
  });

  // Live position marker, driven by /api/state's latest ST1 payload.
  if (current && Number(current.gps_valid) === 1 &&
      Number.isFinite(Number(current.latitude)) && Number.isFinite(Number(current.longitude))) {
    const [x, y] = toXY(Number(current.latitude), Number(current.longitude));
    ctx.beginPath();
    ctx.arc(x, y, 9, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(29,111,146,.25)";
    ctx.fill();
    ctx.beginPath();
    ctx.arc(x, y, 5, 0, Math.PI * 2);
    ctx.fillStyle = "#b43e3e";
    ctx.fill();
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = "#7a2424";
    ctx.font = "bold 12px Segoe UI";
    ctx.fillText("当前位置", x + 10, y - 8);
  }

  if (empty) empty.style.display = "none";
  const stats = document.getElementById("mapStats");
  if (stats) {
    stats.innerHTML = `
      <span>有效点 <strong>${points.length}</strong></span>
      <span>最低 <strong>${number(data.min, 1)} ${data.unit}</strong></span>
      <span>最高 <strong>${number(data.max, 1)} ${data.unit}</strong></span>
      <span>平均 <strong>${number(data.avg, 1)} ${data.unit}</strong></span>
      <span>路线点 <strong>${route.length}</strong></span>
      <span>坐标范围 <strong>${Number(bounds.min_lat).toFixed(5)}~${Number(bounds.max_lat).toFixed(5)}, ${Number(bounds.min_lon).toFixed(5)}~${Number(bounds.max_lon).toFixed(5)}</strong></span>
    `;
  }
}

function renderEvents(events) {
  const container = document.getElementById("events");
  const visible = state.visualEvents.length ? state.visualEvents : events;
  if (!visible.length) { container.innerHTML = '<div class="empty-overlay" style="position:static;padding-top:80px">暂无报警和事件</div>'; return; }
  container.innerHTML = visible.map(event => `<div class="event ${event.level || ""}"><div class="event-head"><span>${event.node || "system"}</span><span>${event.time || "--"}</span></div><div class="event-message">${escapeHtml(event.message || "事件")}</div></div>`).join("");
}

function escapeHtml(value) { return String(value).replace(/[&<>'"]/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;" }[char])); }

function aiNumber(value, digits = 1) {
  return value === undefined || value === null || Number.isNaN(Number(value)) ? "--" : Number(value).toFixed(digits);
}

function setForecastCard(metric, item, forecast) {
  const temp = metric === "temperature";
  const prefix = temp ? "aiTemp" : "aiHumidity";
  text(`${prefix}Predicted`, aiNumber(item?.predicted));
  text(`${prefix}Current`, aiNumber(item?.current));
  text(`${prefix}Range`, item?.lower !== null && item?.lower !== undefined
    ? `${aiNumber(item.lower)} – ${aiNumber(item.upper)}`
    : "--");
  const confidence = Number(item?.confidence || 0);
  text(`${prefix}Confidence`, item?.available ? `置信度 ${Math.round(confidence * 100)}%` : "置信度 --");
  const card = document.querySelector(`.forecast-card.${temp ? "temp" : "humidity"}`);
  if (card) {
    const label = card.querySelector(".forecast-label");
    if (label) label.innerHTML = `${temp ? "温度" : "湿度"} · 未来 <span class="horizon">${forecast?.horizon_min || 10}</span> 分钟`;
    const bar = card.querySelector(".confidence i");
    if (bar) bar.style.width = `${Math.round(confidence * 100)}%`;
  }
}

function renderAI(data) {
  const forecast = data?.forecast || {};
  const temp = forecast.temperature || {};
  const humidity = forecast.humidity || {};
  const available = Boolean(forecast.available);
  const model = forecast.model || {};
  const badge = document.getElementById("aiModel");
  if (badge) {
    badge.textContent = available
      ? `${forecast.source === "route_points" ? "历史路线" : "实时基线"} · ${forecast.samples || 0} 样本`
      : "数据不足";
    badge.className = `badge ${available ? "" : "muted"}`;
  }
  const summary = document.getElementById("aiSummary");
  if (summary) {
    if (available) {
      summary.textContent = `基于 ${forecast.source === "route_points" ? `${forecast.runs || 1} 圈路线点` : "最近 IA1 实时数据"} 的趋势预测，模型 ${model.name || "SARIMAX"}；数值越低置信度越有限。`;
    } else {
      summary.textContent = forecast.message || "完成路线或等待 IA1 实时数据后开始分析。";
    }
  }
  setForecastCard("temperature", temp, forecast);
  setForecastCard("humidity", humidity, forecast);
  text("aiMessage", forecast.message || "");
  const updated = document.getElementById("aiUpdated");
  if (updated) updated.textContent = forecast.generated_at ? `更新 ${new Date(forecast.generated_at).toLocaleTimeString()}` : "--";

  const alerts = data?.alerts || [];
  const container = document.getElementById("aiAlerts");
  const count = document.getElementById("aiAlertCount");
  if (count) count.textContent = `${alerts.length} 条`;
  if (!container) return;
  if (!alerts.length) {
    container.innerHTML = '<div class="empty-overlay" style="position:static;padding-top:80px">暂无预警，环境正常</div>';
    return;
  }
  const labels = { watch: "关注", warning: "警告", critical: "严重" };
  const metricLabels = { temperature: "温度", humidity: "湿度", lux: "光照" };
  container.innerHTML = alerts.map(alert => {
    const level = alert.level || "watch";
    const handling = alert.payload && alert.payload.handling;
    const ack = handling
      ? `<span class="hint">已处置：${escapeHtml(handling.result || "已处理")}</span>`
      : `<button data-ack="${alert.id}">确认</button><button data-handle="${alert.id}">处置</button>`;
    return `<div class="alert-item ${level}">
      <div class="alert-head">
        <span class="alert-title"><span class="alert-level ${level}">${labels[level] || level}</span> ${metricLabels[alert.metric] || alert.metric}</span>
        <span class="alert-time">${alert.time ? new Date(alert.time).toLocaleTimeString() : "--"}</span>
      </div>
      <div class="alert-message">${escapeHtml(alert.message || "")}</div>
      <div class="alert-foot"><span>${escapeHtml(alert.action || "建议人工检查")}${alert.source === "prediction" ? " · 预测触发" : ""}</span>${ack}</div>
    </div>`;
  }).join("");
}

async function loadAI() {
  if (state.aiLoading) return state.ai;
  state.aiLoading = true;
  try {
    const scope = state.mode === "region" ? "" : "?scope=single";
    const data = await request(`/api/ai${scope}`);
    state.ai = data;
    renderAI(data);
    return data;
  } catch (error) {
    const summary = document.getElementById("aiSummary");
    if (summary) summary.textContent = `AI 服务暂不可用：${error.message}`;
    return null;
  } finally {
    state.aiLoading = false;
  }
}

async function acknowledgeAlert(id) {
  try {
    await request(`/api/alerts/${id}/ack`, { method: "POST", body: "{}" });
    await loadAI();
  } catch (error) {
    state.visualEvents.unshift({ node: "ai", level: "alarm", message: error.message, time: new Date().toLocaleTimeString() });
    renderEvents([]);
  }
}

async function handleAlert(id) {
  try {
    await request(`/api/alerts/${id}/handle`, {
      method: "POST",
      body: JSON.stringify({ action: "现场处置", result: "已处理并记录", operator: "值班员" }),
    });
    await loadAI();
  } catch (error) {
    state.visualEvents.unshift({ node: "ai", level: "alarm", message: error.message, time: new Date().toLocaleTimeString() });
    renderEvents([]);
  }
}

function transportTaskState(run) {
  const label = String(run && run.label || "");
  if (label.includes("待发车")) return { text: "待发车", kind: "" };
  if (label.includes("运输中")) return { text: "运输中", kind: "transit" };
  return { text: "已完成", kind: "done" };
}

function renderTransportTaskList(tasks, selectedId) {
  const container = document.getElementById("transportTaskList");
  if (!container) return;
  container.innerHTML = tasks.map(run => {
    const status = transportTaskState(run);
    return `<button class="task-button ${Number(run.id) === Number(selectedId) ? "active" : ""}" data-task-id="${run.id}">
      <span>${escapeHtml(run.label || `任务 ${run.id}`)}</span>
      <span class="task-status ${status.kind}">${status.text}</span>
    </button>`;
  }).join("");
  container.querySelectorAll("[data-task-id]").forEach(button => {
    button.addEventListener("click", () => loadTransport(button.dataset.taskId));
  });
}

function renderTransportPending(run) {
  const status = transportTaskState(run);
  for (const id of ["transportTemp", "transportHumidity", "transportLux", "transportSpeed", "transportTime"]) {
    text(id, "--");
  }
  text("transportStatus", status.text);
  text("transportProgress", "0 / 0");
  const canvas = document.getElementById("transportCanvas");
  if (canvas) {
    const ctx = canvas.getContext("2d");
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "#64736b";
    ctx.font = "16px Segoe UI";
    ctx.fillText("待发车：车辆尚未开始运输", 38, canvas.height / 2);
  }
  const timeline = document.getElementById("stopTimeline");
  if (timeline) timeline.innerHTML = '<div class="hint">待发车，暂无运输停靠记录。</div>';
  const summary = document.getElementById("timelineSummary");
  if (summary) summary.textContent = "待发车";
}

async function loadTransport(runId = null) {
  try {
    const runs = await request("/api/runs?limit=50");
    const tasks = (runs.items || []).filter(item => String(item.label || "").startsWith("运输任务"));
    const requested = tasks.find(item => Number(item.id) === Number(runId))
      || tasks.find(item => Number(item.id) === Number(state.transportTaskId))
      || tasks.find(item => String(item.label || "").includes("运输中"))
      || tasks[0];
    if (!requested) {
      const summary = document.getElementById("timelineSummary");
      if (summary) summary.textContent = "暂无运输任务";
      return;
    }
    state.transportTaskId = Number(requested.id);
    renderTransportTaskList(tasks, requested.id);
    if (String(requested.label || "").includes("待发车")) {
      state.transport = { run: requested, map: null, stops: [] };
      renderTransportPending(requested);
      return;
    }
    const [map, timeline] = await Promise.all([
      request(`/api/map?run_id=${encodeURIComponent(requested.id)}&metric=temperature&cols=50&rows=50`),
      request(`/api/timeline?run_id=${encodeURIComponent(requested.id)}`),
    ]);
    state.transport = { run: requested, map, stops: timeline.stops || [] };
    const inTransit = String(requested.label || "").includes("运输中");
    state.transportIndex = inTransit
      ? Math.floor((map.points || []).length * 0.45)
      : 0;
    state.transportFit = false;
    renderTransport();
    if (inTransit) {
      const container = document.getElementById("stopTimeline");
      if (container) container.innerHTML = '<div class="hint">车辆运输中，暂无当前停靠事件。</div>';
      const summary = document.getElementById("timelineSummary");
      if (summary) summary.textContent = "运输中";
    } else {
      renderTransportTimeline(timeline.stops || []);
    }
  } catch (error) {
    const summary = document.getElementById("timelineSummary");
    if (summary) summary.textContent = `运输任务加载失败：${error.message}`;
  }
}

function renderTransportTimeline(stops) {
  const container = document.getElementById("stopTimeline");
  const summary = document.getElementById("timelineSummary");
  if (!container) return;
  const total = stops.reduce((sum, item) => sum + Number(item.duration_sec || 0), 0);
  if (summary) summary.textContent = stops.length ? `${stops.length} 次停靠 · 共 ${Math.round(total)} 秒` : "本段运输没有明显停靠";
  if (!stops.length) {
    container.innerHTML = '<div class="hint">未检测到超过 10 秒的停靠。</div>';
    return;
  }
  const fmt = value => value ? new Date(value).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" }) : "--";
  container.innerHTML = stops.map(stop => `
    <div class="timeline-item ${Number(stop.duration_sec) < 20 ? "short" : ""}">
      <div class="timeline-time">${fmt(stop.start_time)}<br>${fmt(stop.end_time)}</div>
      <div class="timeline-body">
        <strong>${escapeHtml(stop.label || "停靠")} · ${Math.round(Number(stop.duration_sec) || 0)} 秒</strong>
        <span>${Number(stop.latitude).toFixed(5)}, ${Number(stop.longitude).toFixed(5)}
          ${stop.temperature_avg != null ? ` · ${number(stop.temperature_avg, 1)} °C` : ""}
          ${stop.humidity_avg != null ? ` · ${number(stop.humidity_avg, 1)} %` : ""}
        </span>
      </div>
    </div>`).join("");
}

function transportSpeedAt(points, index) {
  if (index <= 0 || index >= points.length) return 0;
  const a = points[index - 1];
  const b = points[index];
  const dt = (Number(b.ts_ms) - Number(a.ts_ms)) / 1000;
  if (!(dt > 0)) return 0;
  const lat1 = Number(a.lat) * Math.PI / 180;
  const lat2 = Number(b.lat) * Math.PI / 180;
  const dLat = lat2 - lat1;
  const dLon = (Number(b.lon) - Number(a.lon)) * Math.PI / 180;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  const distance = 2 * 6371000 * Math.asin(Math.min(1, Math.sqrt(h)));
  return distance / dt;
}

function renderTransport() {
  if (!state.transport || !state.transport.map) return;
  const points = state.transport.map.points || [];
  if (!points.length) return;
  const index = Math.max(0, Math.min(state.transportIndex, points.length - 1));
  const point = points[index];
  const speed = transportSpeedAt(points, index);
  text("transportTemp", `${number(point.temperature ?? point.value, 1)} °C`);
  text("transportHumidity", point.humidity !== null && point.humidity !== undefined ? `${number(point.humidity, 1)} %` : "-- %");
  text("transportLux", point.lux !== null && point.lux !== undefined ? `${number(point.lux, 1)} lx` : "-- lx");
  text("transportSpeed", `${number(speed, 1)} m/s（${number(speed * 3.6, 1)} km/h）`);
  text("transportTime", point.ts_ms ? new Date(point.ts_ms).toLocaleTimeString() : "--");
  const activeStop = (state.transport.stops || []).find(stop =>
    point.ts_ms >= stop.start_ms && point.ts_ms <= stop.end_ms);
  const statusText = index >= points.length - 1
    ? "已到达"
    : state.transportTimer
      ? (activeStop ? `停靠：${activeStop.label}` : "移动中")
      : (index === 0 ? "待播放" : "已暂停");
  text("transportStatus", statusText);
  text("transportProgress", `${index + 1} / ${points.length}`);
  drawTransport(index);
}

function ensureTransportAmap() {
  if (!window.AMap) return null;
  if (!state.transportAmap) {
    state.transportAmap = new AMap.Map("transportAmap", {
      zoom: 16,
      zooms: [3, 20],
      resizeEnable: true,
      viewMode: "2D",
      mapStyle: "amap://styles/whitesmoke",
    });
    state.transportFit = false;
    const map = state.transportAmap;
    setTimeout(() => {
      const element = document.getElementById("transportAmap");
      if (!element || state.transportAmap !== map) return;
      if (typeof map.setSize === "function" && window.AMap.Size) {
        map.setSize(new AMap.Size(element.clientWidth, element.clientHeight));
      }
      if (state.transportOverlay) {
        map.setFitView(state.transportOverlay);
        map.setZoom(17);
      }
    }, 400);
  }
  return state.transportAmap;
}

function drawTransportAmap(index) {
  if (!state.transport) return;
  const canvas = document.getElementById("transportCanvas");
  const container = document.getElementById("transportAmap");
  if (!window.AMap) {
    if (canvas) canvas.classList.remove("hidden-view");
    if (container) container.classList.add("hidden-view");
    return;
  }
  const map = ensureTransportAmap();
  if (!map) return;
  if (container) container.classList.remove("hidden-view");
  if (canvas) canvas.classList.add("hidden-view");
  if (state.transportOverlay) {
    map.remove(state.transportOverlay);
    state.transportOverlay = null;
  }
  const points = state.transport.map.points || [];
  const converted = points.map(point => {
    const [lng, lat] = wgs84ToGcj02(Number(point.lon), Number(point.lat));
    return { ...point, gcjLng: lng, gcjLat: lat };
  });
  if (!converted.length) return;
  const fullPath = converted.map(point => [point.gcjLng, point.gcjLat]);
  const traveled = fullPath.slice(0, Math.max(1, index + 1));
  const overlays = [
    new AMap.Polyline({ path: fullPath, strokeColor: "#b8c9c0", strokeWeight: 4, strokeOpacity: 0.8 }),
    new AMap.Polyline({ path: traveled, strokeColor: "#178451", strokeWeight: 5, strokeOpacity: 0.95 }),
  ];
  const start = converted[0];
  const end = converted[converted.length - 1];
  overlays.push(new AMap.Marker({
    position: [start.gcjLng, start.gcjLat],
    title: "起点",
    content: '<div class="route-end-label start">起点</div>',
    zIndex: 150,
  }));
  overlays.push(new AMap.Marker({
    position: [end.gcjLng, end.gcjLat],
    title: "终点",
    content: '<div class="route-end-label end">终点</div>',
    zIndex: 150,
  }));
  const current = converted[Math.min(index, converted.length - 1)];
  overlays.push(new AMap.Marker({
    position: [current.gcjLng, current.gcjLat],
    title: "当前位置",
    zIndex: 200,
  }));
  state.transportOverlay = overlays;
  map.add(overlays);
  if (!state.transportFit) {
    const mid = converted[Math.floor(converted.length / 2)];
    map.setCenter([mid.gcjLng, mid.gcjLat]);
    map.setZoom(17);
    state.transportFit = true;
  }
  if (typeof map.resize === "function") map.resize();
}

function setTransportMapMode(mode) {
  state.transportMapMode = mode === "amap" ? "amap" : "canvas";
  const canvas = document.getElementById("transportCanvas");
  const amap = document.getElementById("transportAmap");
  const useAmap = state.transportMapMode === "amap" && Boolean(window.AMap);
  if (canvas) canvas.classList.toggle("hidden-view", useAmap);
  if (amap) amap.classList.toggle("hidden-view", !useAmap);
  if (useAmap) drawTransportAmap(state.transportIndex);
  else drawTransport(state.transportIndex);
}

function gardenStaticPosition(lng, lat) {
  const staticMap = state.transportStatic;
  const world = 256 * Math.pow(2, staticMap.zoom);
  const x = (lng + 180) / 360 * world;
  const rad = lat * Math.PI / 180;
  const y = (1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2 * world;
  const centerX = (staticMap.center[0] + 180) / 360 * world;
  const centerRad = staticMap.center[1] * Math.PI / 180;
  const centerY = (1 - Math.log(Math.tan(centerRad) + 1 / Math.cos(centerRad)) / Math.PI) / 2 * world;
  return [
    staticMap.width / 2 + (x - centerX),
    staticMap.height / 2 + (y - centerY),
  ];
}

function drawGardenTransport(index) {
  const canvas = document.getElementById("transportCanvas");
  if (!canvas || !state.transport || !state.transportStatic) return;
  const ctx = canvas.getContext("2d");
  const points = state.transport.map.points || [];
  if (!points.length) return;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const path = points.map(point => {
    const [lng, lat] = wgs84ToGcj02(Number(point.lon), Number(point.lat));
    return gardenStaticPosition(lng, lat);
  });
  ctx.strokeStyle = "#178451";
  ctx.lineWidth = 5;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  path.forEach(([x, y], i) => i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y));
  ctx.stroke();
  const [sx, sy] = path[0];
  const [ex, ey] = path[path.length - 1];
  ctx.fillStyle = "#178451"; ctx.beginPath(); ctx.arc(sx, sy, 7, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#145c3d"; ctx.font = "bold 13px Segoe UI"; ctx.fillText("起点", sx + 10, sy - 8);
  ctx.fillStyle = "#1d6f92"; ctx.beginPath(); ctx.arc(ex, ey, 7, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#1d5d78"; ctx.fillText("终点", ex + 10, ey - 8);
  const current = path[Math.min(index, path.length - 1)];
  ctx.beginPath(); ctx.arc(current[0], current[1], 10, 0, Math.PI * 2); ctx.fillStyle = "rgba(180,62,62,.25)"; ctx.fill();
  ctx.beginPath(); ctx.arc(current[0], current[1], 6, 0, Math.PI * 2); ctx.fillStyle = "#b43e3e"; ctx.fill();
  ctx.strokeStyle = "#fff"; ctx.lineWidth = 2; ctx.stroke();
  ctx.fillStyle = "#7a2424"; ctx.fillText("当前位置", current[0] + 11, current[1] - 9);
}

function drawTransport(index) {
  if (state.transportStatic) {
    drawGardenTransport(index);
    return;
  }
  if (state.transportMapMode === "amap" && window.AMap) {
    drawTransportAmap(index);
    return;
  }
  const canvas = document.getElementById("transportCanvas");
  if (!canvas || !state.transport) return;
  const ctx = canvas.getContext("2d");
  const width = canvas.width;
  const height = canvas.height;
  const points = state.transport.map.points || [];
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = "#fbfdfb";
  ctx.fillRect(0, 0, width, height);
  if (points.length < 2) return;
  const lats = points.map(p => Number(p.lat));
  const lons = points.map(p => Number(p.lon));
  const minLat = Math.min(...lats), maxLat = Math.max(...lats);
  const minLon = Math.min(...lons), maxLon = Math.max(...lons);
  const pad = 38;
  const spanLat = Math.max(maxLat - minLat, 1e-6);
  const spanLon = Math.max(maxLon - minLon, 1e-6);
  const cosLat = Math.cos((minLat + maxLat) / 2 * Math.PI / 180);
  const spanX = spanLon * cosLat;
  const scale = Math.min((width - pad * 2) / spanX, (height - pad * 2) / spanLat);
  const originX = pad + ((width - pad * 2) - spanX * scale) / 2;
  const originY = height - pad - ((height - pad * 2) - spanLat * scale) / 2;
  const toXY = (lat, lon) => [originX + (lon - minLon) * cosLat * scale, originY - (lat - minLat) * scale];

  ctx.strokeStyle = "#b8c9c0";
  ctx.lineWidth = 4;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  points.forEach((p, i) => {
    const [x, y] = toXY(Number(p.lat), Number(p.lon));
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  });
  ctx.stroke();

  ctx.strokeStyle = "#178451";
  ctx.lineWidth = 4;
  ctx.beginPath();
  points.slice(0, index + 1).forEach((p, i) => {
    const [x, y] = toXY(Number(p.lat), Number(p.lon));
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  });
  ctx.stroke();

  const [sx, sy] = toXY(Number(points[0].lat), Number(points[0].lon));
  ctx.fillStyle = "#178451";
  ctx.beginPath(); ctx.arc(sx, sy, 7, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#145c3d"; ctx.font = "bold 12px Segoe UI"; ctx.fillText("起点", sx + 10, sy - 8);

  const last = points[points.length - 1];
  const [ex, ey] = toXY(Number(last.lat), Number(last.lon));
  ctx.fillStyle = "#1d6f92";
  ctx.beginPath(); ctx.arc(ex, ey, 7, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#1d5d78"; ctx.fillText("终点", ex + 10, ey - 8);

  const current = points[Math.min(index, points.length - 1)];
  const [cx, cy] = toXY(Number(current.lat), Number(current.lon));
  ctx.beginPath(); ctx.arc(cx, cy, 10, 0, Math.PI * 2); ctx.fillStyle = "rgba(180,62,62,.25)"; ctx.fill();
  ctx.beginPath(); ctx.arc(cx, cy, 6, 0, Math.PI * 2); ctx.fillStyle = "#b43e3e"; ctx.fill();
  ctx.strokeStyle = "#fff"; ctx.lineWidth = 2; ctx.stroke();
  ctx.fillStyle = "#7a2424"; ctx.fillText("当前位置", cx + 11, cy - 9);
}

function triggerGardenArrivalCue() {
  if (state.mode !== "garden" || state.gardenArrivalCue) return;
  if (!String(state.transport?.run?.label || "").startsWith("共青团花园短途运输演示")) return;
  state.gardenArrivalCue = true;
  sendCommand({ node: "st1", payload: { action: "arrival_beep" } });
}

function toggleTransportPlay() {
  const button = document.getElementById("transportPlay");
  if (state.transportTimer) {
    clearInterval(state.transportTimer);
    state.transportTimer = null;
    if (button) button.textContent = "播放";
    renderTransport();
    return;
  }
  if (!state.transport || !state.transport.map || !(state.transport.map.points || []).length) return;
  const points = state.transport.map.points || [];
  if (state.transportIndex >= points.length - 1) state.transportIndex = 0;
  const startIndex = state.transportIndex;
  if (startIndex === 0) state.gardenArrivalCue = false;
  const startTs = Number(points[startIndex].ts_ms);
  const startedAt = Date.now();
  if (button) button.textContent = "暂停";
  renderTransport();
  if (!Number.isFinite(startTs)) {
    state.transportTimer = setInterval(() => {
      if (state.transportIndex >= points.length - 1) {
        clearInterval(state.transportTimer);
        state.transportTimer = null;
        if (button) button.textContent = "播放";
        triggerGardenArrivalCue();
        return;
      }
      state.transportIndex += 1;
      renderTransport();
    }, 250);
    return;
  }
  // Replay according to the recorded GPS timestamps, not at a fixed 4 fps.
  // A 22-second garden walk therefore takes 22 seconds on screen.
  state.transportTimer = setInterval(() => {
    const targetTs = startTs + (Date.now() - startedAt);
    let nextIndex = startIndex;
    while (nextIndex < points.length - 1 && Number(points[nextIndex + 1].ts_ms) <= targetTs) {
      nextIndex += 1;
    }
    if (nextIndex !== state.transportIndex) {
      state.transportIndex = nextIndex;
      renderTransport();
    }
    if (state.transportIndex >= points.length - 1) {
      clearInterval(state.transportTimer);
      state.transportTimer = null;
      if (button) button.textContent = "播放";
      triggerGardenArrivalCue();
    }
  }, 100);
}

function renderPreflight(data) {
  const container = document.getElementById("preflightChecks");
  const message = document.getElementById("preflightMessage");
  const badge = document.getElementById("qualityStatus");
  if (!container) return;
  container.innerHTML = (data.checks || []).map(check => `
    <div class="check-item ${check.ok ? "" : "fail"}">
      <span>${escapeHtml(check.label)}</span>
      <strong>${check.ok ? "通过" : "未通过"} · ${escapeHtml(check.detail || "")}</strong>
    </div>`).join("");
  if (message) message.textContent = data.message || "--";
  void badge;
}

async function loadQualityReport(runId) {
  const status = document.getElementById("qualityStatus");
  try {
    const data = await request(`/api/quality?run_id=${encodeURIComponent(runId)}`);
    state.qualityRunId = Number(runId);
    const select = document.getElementById("qualityRunSelect");
    if (select) select.value = String(runId);
    text("qualityScore", `${number(data.freshness, 1)} / 100`);
    text("qualityShelf", `${number(data.shelf_life_days, 1)} 天`);
    text("qualityRisk", data.risk_level || "--");
    const metrics = data.metrics || {};
    const metricsBox = document.getElementById("qualityMetrics");
    if (metricsBox) {
      metricsBox.innerHTML = `
        <span>路线点 <strong>${metrics.point_count || 0}</strong></span>
        <span>距离 <strong>${number(metrics.distance_m, 0)} m</strong></span>
        <span>时长 <strong>${number((metrics.duration_s || 0) / 60, 1)} 分钟</strong></span>
        <span>平均速度 <strong>${number(metrics.avg_speed_mps, 2)} m/s</strong></span>
        <span>平均温度 <strong>${number(metrics.avg_temperature, 1)} ℃</strong></span>
        <span>最高温度 <strong>${number(metrics.max_temperature, 1)} ℃</strong></span>
        <span>平均湿度 <strong>${number(metrics.avg_humidity, 1)} %</strong></span>
        <span>停靠 <strong>${metrics.stop_count || 0} 次</strong></span>
        <span>缺失数据 <strong>${metrics.missing_env || 0}</strong></span>`;
    }
    const recBox = document.getElementById("qualityRecommendations");
    if (recBox) {
      recBox.innerHTML = (data.recommendations || []).map(item => `<span>• ${escapeHtml(item)}</span>`).join("");
    }
    const acceptance = document.getElementById("qualityAcceptance");
    if (acceptance) {
      acceptance.textContent = `到货验收：${data.acceptance || "--"}`;
      acceptance.className = `quality-acceptance ${data.acceptance_level || ""}`;
    }
    if (status) {
      status.textContent = `鲜度 ${number(data.freshness, 1)} / ${data.risk_level || "--"}`;
      status.className = `badge ${data.acceptance_level === "bad" ? "muted" : ""}`;
    }
  } catch (error) {
    if (status) status.textContent = `报告生成失败：${error.message}`;
  }
}

async function loadFocusVehicles() {
  const select = document.getElementById("focusVehicleSelect");
  if (!select) return;
  try {
    const data = await request("/api/waybills");
    const items = data.items || [];
    const current = state.focusVehicleId || "real";
    select.innerHTML = '<option value="real">真实 ST1 终端 · 当前开发板 GPS</option>' + items.map(item =>
      `<option value="${item.run_id}">${escapeHtml(item.waybill_no || "")} · ${escapeHtml(item.run_label || "")} · ${escapeHtml(item.display_status || "")}</option>`
    ).join("");
    if (current) {
      state.focusVehicleId = current === "real" ? "real" : Number(current);
      select.value = String(current);
      updateFocusLabels(items);
    }
  } catch (error) {
    console.warn("loadFocusVehicles", error);
  }
}

function ensureFocusMap() {
  if (!window.AMap) return null;
  if (!state.focusMap) {
    state.focusMap = new AMap.Map("focusVehicleMap", {
      zoom: 17,
      zooms: [3, 20],
      center: [106.419, 29.818],
      resizeEnable: true,
      viewMode: "2D",
    });
  }
  return state.focusMap;
}

async function loadFocusRoute(item) {
  const label = document.getElementById("focusMapLabel");
  const status = document.getElementById("focusMapStatus");
  if (!item) return;
  if (state.focusTimer) {
    clearInterval(state.focusTimer);
    state.focusTimer = null;
  }
  const routeToken = ++state.focusRouteToken;
  state.focusItem = item;
  state.focusPoints = [];
  state.focusMarker = null;
  state.focusIndex = 0;
  if (status) status.textContent = item.display_status || "--";
  if (label) label.textContent = `运单 ${item.waybill_no} · ${item.run_label} · ${item.origin} → ${item.destination}`;
  const map = ensureFocusMap();
  if (!map) {
    if (label) label.textContent += "（高德地图未加载）";
    return;
  }
  if (state.focusRealMarker) {
    map.remove(state.focusRealMarker);
    state.focusRealMarker = null;
  }
  if (state.focusMapOverlay) {
    map.remove(state.focusMapOverlay);
    state.focusMapOverlay = null;
  }
  try {
    const data = await request(`/api/map?run_id=${encodeURIComponent(item.run_id)}&metric=temperature&cols=30&rows=30`);
    if (routeToken !== state.focusRouteToken) return;
    const points = data.points || [];
    state.focusRawPoints = points;
    if (!points.length) {
      state.focusPoints = [];
      state.focusIndex = 0;
      if (label) label.textContent += " · 待发车，暂无轨迹";
      renderFocusState();
      return;
    }
    const path = points.map(point => {
      const [lng, lat] = wgs84ToGcj02(Number(point.lon), Number(point.lat));
      return [lng, lat];
    });
    state.focusDistances = [0];
    for (let index = 1; index < path.length; index++) {
      const a = path[index - 1], b = path[index];
      const lat1 = a[1] * Math.PI / 180, lat2 = b[1] * Math.PI / 180;
      const dLat = lat2 - lat1, dLon = (b[0] - a[0]) * Math.PI / 180;
      const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
      state.focusDistances.push(state.focusDistances[index - 1] + 2 * 6371000 * Math.asin(Math.min(1, Math.sqrt(h))));
    }
    state.focusProgress = 0;
    state.focusStartedAt = 0;
    const overlays = [new AMap.Polyline({
      path, strokeColor: "#178451", strokeWeight: 5, strokeOpacity: 0.9,
    })];
    const start = path[0], end = path[path.length - 1];
    overlays.push(new AMap.Marker({ position: start, title: "起点" }));
    overlays.push(new AMap.Marker({ position: end, title: "终点" }));
    state.focusPoints = path;
    state.focusIndex = 0;
    state.focusMarker = new AMap.Marker({
      position: path[0],
      content: '<div class="focus-vehicle-marker">车</div>',
      zIndex: 250,
    });
    overlays.push(state.focusMarker);
    state.focusMapOverlay = overlays;
    map.add(overlays);
    map.setFitView(overlays);
    if (typeof map.resize === "function") map.resize();
    renderFocusState();
  } catch (error) {
    if (routeToken === state.focusRouteToken && label) label.textContent += ` · 路线加载失败：${error.message}`;
  }
}

function focusPointLngLat(point) {
  if (Array.isArray(point)) return [Number(point[0]), Number(point[1])];
  if (!point) return null;
  if (Number.isFinite(Number(point.lng)) && Number.isFinite(Number(point.lat))) {
    return [Number(point.lng), Number(point.lat)];
  }
  // AMap may mutate path arrays into LngLat objects with R/Q fields.
  if (Number.isFinite(Number(point.R)) && Number.isFinite(Number(point.Q))) {
    return [Number(point.R), Number(point.Q)];
  }
  return null;
}

function focusPositionAt(distance) {
  const points = state.focusPoints;
  const distances = state.focusDistances;
  if (!points.length) return null;
  if (!distances.length || distance <= 0) return focusPointLngLat(points[0]);
  if (distance >= distances[distances.length - 1]) return focusPointLngLat(points[points.length - 1]);
  let low = 0, high = distances.length - 1;
  while (low + 1 < high) {
    const middle = Math.floor((low + high) / 2);
    if (distances[middle] <= distance) low = middle; else high = middle;
  }
  const total = distances[high] - distances[low] || 1;
  const ratio = (distance - distances[low]) / total;
  const start = focusPointLngLat(points[low]);
  const end = focusPointLngLat(points[high]);
  if (!start || !end) return focusPointLngLat(points[low]);
  return [
    start[0] + (end[0] - start[0]) * ratio,
    start[1] + (end[1] - start[1]) * ratio,
  ];
}

function focusIndexAt(distance) {
  const distances = state.focusDistances;
  let index = 0;
  while (index + 1 < distances.length && distances[index + 1] <= distance) index += 1;
  return index;
}

function renderRealFocusMap() {
  if (state.focusVehicleId !== "real") return;
  const label = document.getElementById("focusMapLabel");
  const status = document.getElementById("focusMapStatus");
  const map = ensureFocusMap();
  if (state.focusMapOverlay) {
    if (map) map.remove(state.focusMapOverlay);
    state.focusMapOverlay = null;
  }
  if (state.focusRealMarker) {
    if (map) map.remove(state.focusRealMarker);
    state.focusRealMarker = null;
  }
  if (!state.st1Online) {
    if (label) label.textContent = "真实 ST1 终端：当前开发板未连接";
    if (status) { status.textContent = "未连接"; status.className = "badge muted"; }
    return;
  }
  const st1 = state.currentSt1 || {};
  if (!st1.gps_valid || !Number.isFinite(Number(st1.latitude)) || !Number.isFinite(Number(st1.longitude))) {
    if (label) label.textContent = "真实 ST1 终端：当前开发板 GPS 搜星中";
    if (status) { status.textContent = "搜星中"; status.className = "badge muted"; }
    return;
  }
  if (label) label.textContent = "真实 ST1 终端：当前开发板实时 GPS 位置";
  if (status) { status.textContent = "GPS已定位"; status.className = "badge"; }
  if (!map) return;
  const [lng, lat] = wgs84ToGcj02(Number(st1.longitude), Number(st1.latitude));
  const marker = new AMap.Marker({
    position: [lng, lat],
    title: "真实 ST1 终端",
    label: { content: "真实 ST1", direction: "top" },
  });
  map.add(marker);
  state.focusRealMarker = marker;
  map.setCenter([lng, lat]);
  map.setZoom(17);
}

function renderFocusState() {
  if (state.focusVehicleId === "real") {
    renderRealFocusMap();
    return;
  }
  const item = state.focusItem;
  if (!item) return;
  const status = item.display_status || "待发车";
  const raw = state.focusRawPoints || [];
  const current = raw.length ? raw[Math.min(state.focusIndex, raw.length - 1)] : null;
  text("gpsStatus", status);
  text("latitude", current ? number(current.lat, 6) : "--");
  text("longitude", current ? number(current.lon, 6) : "--");
  text("speed", state.focusTimer ? "2.5" : "0.0");
  text("zoneState", status);
  text("buzzerState", state.muted ? "已消音" : "关闭");
  text("transportState", status);
  setPill("st1State", status, status === "待发车" ? "warn" : status === "已完成" ? "good" : "");
}

function updateFocusLabels(items) {
  const label = document.getElementById("focusVehicleLabel");
  const control = document.getElementById("controlVehicle");
  if (state.focusVehicleId === "real") {
    if (state.focusTimer) {
      clearInterval(state.focusTimer);
      state.focusTimer = null;
    }
    state.focusRouteToken += 1;
    state.focusItem = null;
    state.focusRawPoints = [];
    state.focusPoints = [];
    state.focusDistances = [];
    state.focusIndex = 0;
    if (label) label.textContent = "当前监控：真实 ST1 终端 · 当前开发板";
    if (control) control.textContent = "目标任务：真实 ST1 终端 · 当前开发板 GPS";
    renderRealFocusMap();
    return;
  }
  const item = (items || []).find(entry => Number(entry.run_id) === Number(state.focusVehicleId));
  if (!item) return;
  const textValue = `${item.waybill_no} · ${item.run_label} · ${item.display_status}`;
  if (label) label.textContent = `当前监控：${textValue}`;
  if (control) control.textContent = `目标任务：${textValue} → ${item.destination || "--"}`;
  loadFocusRoute(item);
}

function syncFocusStatusLabels(item) {
  if (!item || state.focusVehicleId === "real") return;
  const status = item.display_status || "待发车";
  const textValue = `${item.waybill_no} · ${item.run_label} · ${status}`;
  const label = document.getElementById("focusVehicleLabel");
  const control = document.getElementById("controlVehicle");
  const badge = document.getElementById("focusMapStatus");
  const select = document.getElementById("focusVehicleSelect");
  if (label) label.textContent = `当前监控：${textValue}`;
  if (control) control.textContent = `目标任务：${textValue} → ${item.destination || "--"}`;
  if (badge) badge.textContent = status;
  if (select) {
    const option = select.querySelector(`option[value="${item.run_id}"]`);
    if (option) option.textContent = `${item.waybill_no || ""} · ${item.run_label || ""} · ${status}`;
    select.value = String(item.run_id);
  }
}

async function loadWaybills() {
  const container = document.getElementById("waybillList");
  if (!container) return;
  try {
    const data = await request("/api/waybills");
    const items = data.items || [];
    text("waybillCount", `${items.length} 单`);
    container.innerHTML = items.map(item => {
      const transit = String(item.display_status || "").includes("运输中");
      return `<article class="waybill-card">
        <div class="waybill-card-head">
          <h3>${escapeHtml(item.waybill_no || "--")}</h3>
          <span class="waybill-status ${transit ? "transit" : ""}">${escapeHtml(item.display_status || "--")}</span>
        </div>
        <p>${escapeHtml(item.run_label || "")}<br>
          ${escapeHtml(item.produce || "农产品")} · ${number(item.weight_kg, 0)} kg<br>
          产地：${escapeHtml(item.origin || "--")} → 目的地：${escapeHtml(item.destination || "--")}<br>
          司机：${escapeHtml(item.driver || "--")} · 计划到达：${escapeHtml(item.eta_text || "--")}</p>
        <a href="/trace?run_id=${encodeURIComponent(item.run_id)}" target="_blank" rel="noopener">查看到货验收单 / 溯源二维码 →</a>
      </article>`;
    }).join("") || '<div class="hint">暂无运单</div>';
  } catch (error) {
    container.innerHTML = `<div class="hint">运单加载失败：${error.message}</div>`;
  }
}

async function loadPrerecordedPreflight() {
  await loadRuns();
  const select = document.getElementById("qualityRunSelect");
  const runId = (select && select.value) || (state.transportRun && state.transportRun.id);
  if (!runId) return;
  try {
    const data = await request(`/api/preflight?run_id=${encodeURIComponent(runId)}&source=prerecorded`);
    renderPreflight(data);
    const message = document.getElementById("preflightMessage");
    if (message) message.textContent = `${data.message}（预录数据）`;
  } catch (error) {
    const message = document.getElementById("preflightMessage");
    if (message) message.textContent = `预录准入失败：${error.message}`;
  }
}

function renderDepartureBoard(items) {
  const container = document.getElementById("departureBoard");
  const summary = document.getElementById("boardSummary");
  if (!container) return;
  if (!items.length) {
    container.innerHTML = '<div class="hint">暂无待发车或运输中车辆</div>';
    if (summary) summary.textContent = "所有车辆均已完成运输";
    return;
  }
  container.innerHTML = items.map(item => {
    const pending = String(item.display_status || "").includes("待发车");
    return `<div class="departure-row ${pending ? "pending" : "transit"} ${Number(item.run_id) === Number(state.boardVehicleId) ? "active" : ""}" data-board-id="${item.run_id}">
      <div class="departure-main">
        <strong>${escapeHtml(item.waybill_no || "--")} · ${escapeHtml(item.run_label || "--")}</strong>
        <span>${escapeHtml(item.origin || "--")} → ${escapeHtml(item.destination || "--")} · 司机 ${escapeHtml(item.driver || "--")}</span>
      </div>
      <div class="departure-time">
        <span class="badge ${pending ? "pending" : "transit"}">${escapeHtml(item.display_status || "--")}</span>
      </div>
    </div>`;
  }).join("");
  const pending = items.filter(item => String(item.display_status || "").includes("待发车")).length;
  if (summary) summary.textContent = `待发车 ${pending} · 运输中 ${items.length - pending}`;
  container.querySelectorAll("[data-board-id]").forEach(row => {
    row.addEventListener("click", () => selectBoardVehicle(row.dataset.boardId));
  });
}

async function selectBoardVehicle(runId) {
  state.boardVehicleId = Number(runId);
  const active = document.querySelectorAll("#departureBoard [data-board-id]");
  active.forEach(row => row.classList.toggle("active", Number(row.dataset.boardId) === Number(runId)));
  const vehicle = document.getElementById("admissionVehicle");
  if (vehicle) vehicle.textContent = `运单 ${runId}`;
  try {
    const data = await request(`/api/preflight?run_id=${encodeURIComponent(runId)}&source=prerecorded`);
    renderPreflight(data);
    const message = document.getElementById("preflightMessage");
    if (message) message.textContent = `${data.message}（预录起点检查）`;
  } catch (error) {
    try {
      const data = await request("/api/preflight");
      renderPreflight(data);
      const message = document.getElementById("preflightMessage");
      if (message) message.textContent = data.message;
    } catch (fallbackError) {
      const message = document.getElementById("preflightMessage");
      if (message) message.textContent = `准入检查失败：${fallbackError.message}`;
    }
  }
}

async function loadQuality() {
  try {
    const data = await request("/api/waybills");
    const items = data.items || [];
    const active = items.filter(item => !String(item.display_status || "").includes("已完成"));
    const completed = items.filter(item => String(item.display_status || "").includes("已完成"));
    const selectedBoard = active.find(item => Number(item.run_id) === Number(state.boardVehicleId))
      || active.find(item => String(item.display_status || "").includes("待发车"))
      || active[0];
    if (selectedBoard) {
      state.boardVehicleId = Number(selectedBoard.run_id);
      renderDepartureBoard(active);
      await selectBoardVehicle(selectedBoard.run_id);
    } else {
      renderDepartureBoard(active);
    }
    const select = document.getElementById("qualityRunSelect");
    if (select) {
      select.innerHTML = completed.map(item =>
        `<option value="${item.run_id}">${escapeHtml(item.waybill_no || "")} · ${escapeHtml(item.run_label || "")} · ${escapeHtml(item.destination || "")}</option>`
      ).join("");
      const completedKey = completed.map(item => item.run_id).join(",");
      if (completedKey !== state.qualityCompletedKey) {
        state.qualityCompletedKey = completedKey;
        state.qualityManual = false;
      }
      const selected = (state.qualityManual
        ? completed.find(item => Number(item.run_id) === Number(state.qualityRunId))
        : null) || completed[0];
      if (selected) {
        state.qualityRunId = Number(selected.run_id);
        select.value = String(selected.run_id);
        await loadQualityReport(selected.run_id);
      } else {
        const message = document.getElementById("qualityStatus");
        if (message) message.textContent = "暂无已完成报告";
      }
    }
  } catch (error) {
    const message = document.getElementById("preflightMessage");
    if (message) message.textContent = `质量看板加载失败：${error.message}`;
  }
}

async function loadGardenDemo() {
  try {
    const runs = await request("/api/runs?limit=60");
    const run = (runs.items || []).find(item => String(item.label || "").startsWith("共青团花园短途运输演示"));
    if (!run) {
      const hint = document.getElementById("transportHint");
      if (hint) hint.textContent = "暂无共青团花园短途运输演示数据";
      return;
    }
    const [map, timelineData] = await Promise.all([
      request(`/api/map?run_id=${encodeURIComponent(run.id)}&metric=temperature&cols=40&rows=40`),
      request(`/api/timeline?run_id=${encodeURIComponent(run.id)}`),
    ]);
    state.transport = { run, map, stops: timelineData.stops || [] };
    state.transportIndex = 0;
    state.transportFit = false;
    state.gardenArrivalCue = false;
    const points = map.points || [];
    const centerWgs = [
      points.reduce((sum, point) => sum + Number(point.lon), 0) / points.length,
      points.reduce((sum, point) => sum + Number(point.lat), 0) / points.length,
    ];
    const centerGcj = wgs84ToGcj02(centerWgs[0], centerWgs[1]);
    const staticZoom = 18;
    state.transportStatic = {
      center: centerGcj,
      zoom: staticZoom,
      width: 900,
      height: 360,
    };
    const staticUrl = "https://restapi.amap.com/v3/staticmap?location=" +
      `${centerGcj[0].toFixed(6)},${centerGcj[1].toFixed(6)}` +
      `&zoom=${staticZoom}&size=900*360&scale=1&key=16d33007688d67267f7369c97e1fb556`;
    const canvas = document.getElementById("transportCanvas");
    const amap = document.getElementById("transportAmap");
    if (canvas) {
      canvas.style.backgroundImage = `url("${staticUrl}")`;
      canvas.style.backgroundSize = "100% 100%";
      canvas.style.backgroundColor = "transparent";
      canvas.classList.remove("hidden-view");
    }
    if (amap) amap.classList.add("hidden-view");
    state.transportMapMode = "canvas";
    const taskList = document.getElementById("transportTaskList");
    if (taskList) taskList.classList.add("hidden-view");
    const title = document.getElementById("transportTitle");
    if (title) title.textContent = "共青团花园短途运输演示";
    const badge = document.getElementById("transportState");
    if (badge) badge.textContent = "共青团花园短途演示";
    const hint = document.getElementById("transportHint");
    if (hint) hint.textContent = "共青团花园内部短途路径：从花园起点出发，沿短途道路行驶到终点；展示轨迹、位置、车厢温湿度和移动速度。";
    ["transportRealMode", "transportCanvasMode"].forEach(id => {
      const button = document.getElementById(id);
      if (button) button.style.display = "none";
    });
    renderTransport();
    const timeline = document.getElementById("stopTimeline");
    if (timeline) timeline.innerHTML = '<div class="hint">短途演示路径，不设停靠事件。</div>';
    const summary = document.getElementById("timelineSummary");
    if (summary) summary.textContent = "共青团花园短途演示";
  } catch (error) {
    const hint = document.getElementById("transportHint");
    if (hint) hint.textContent = `共青团花园运输演示加载失败：${error.message}`;
  }
}

function setMode(mode) {
  state.mode = ["single", "region", "garden", "transport", "quality", "waybill"].includes(mode) ? mode : "single";
  document.querySelectorAll(".mode-button").forEach(button => {
    button.classList.toggle("active", button.dataset.mode === state.mode);
  });
  const single = state.mode === "single";
  const region = state.mode === "region";
  const garden = state.mode === "garden";
  const transport = state.mode === "transport";
  const quality = state.mode === "quality";
  const waybill = state.mode === "waybill";
  document.getElementById("singleView").classList.toggle("hidden-view", !single);
  document.getElementById("regionView").classList.toggle("hidden-view", !region);
  document.getElementById("transportView").classList.toggle("hidden-view", !(garden || transport));
  document.getElementById("qualityView").classList.toggle("hidden-view", !quality);
  document.getElementById("waybillView").classList.toggle("hidden-view", !waybill);
  const hint = document.getElementById("modeHint");
  if (hint) {
    hint.textContent = single
      ? "单点模式：观察同一位置的温湿度/光照变化和 AI 预测。"
      : region
        ? "区域地图模式：在西南大学共青团花园固定区域绕行采集，查看区域热力图变化。"
        : garden
          ? "共青团花园短途运输：园区内部一小段路径演示，展示真实位置、轨迹、车厢温湿度和速度。"
          : transport
            ? "运输过程演示：回放预录数据，查看产地到配送点的轨迹、车厢环境和停靠时间线。"
            : quality
              ? "质量闭环：动态发车看板、运输质量评分和到货验收。"
              : "运单中心：一车一单，一单一码，查看到货验收单和溯源信息。";
  }
  if (single) {
    loadSingle();
  } else if (region) {
    loadAI();
    if (state.run && state.run.status === "completed" && state.mapRunId !== state.run.id) {
      loadMap(state.run.id);
    }
  } else if (garden) {
    loadGardenDemo();
  } else if (transport) {
    loadTransport();
  } else if (waybill) {
    loadWaybills();
  } else {
    loadQuality();
  }
}

function seriesValue(points, key) {
  const values = points.map(point => Number(point[key])).filter(value => Number.isFinite(value));
  return values.length ? values[values.length - 1] : null;
}

function drawSeriesChart(canvasId, metric, series, ai) {
  const canvas = document.getElementById(canvasId);
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  const width = canvas.width;
  const height = canvas.height;
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = "#fbfdfb";
  ctx.fillRect(0, 0, width, height);

  const points = (series?.points || []).filter(point => Number.isFinite(Number(point[metric])));
  const forecast = ai?.forecast || {};
  const path = forecast[metric]?.path || [];
  const forecastPath = path.filter(point => Number.isFinite(Number(point.value)));
  if (!points.length && !forecastPath.length) {
    ctx.fillStyle = "#6b7871";
    ctx.font = "14px 'Segoe UI'";
    ctx.fillText("暂无数据，等待 IA1 上报", 24, height / 2);
    return;
  }

  const pad = { left: 48, right: 18, top: 16, bottom: 28 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;
  const allValues = [
    ...points.map(point => Number(point[metric])),
    ...forecastPath.map(point => Number(point.value)),
  ];
  let minValue = Math.min(...allValues);
  let maxValue = Math.max(...allValues);
  if (minValue === maxValue) {
    minValue -= 1;
    maxValue += 1;
  }
  const padding = (maxValue - minValue) * 0.15;
  minValue -= padding;
  maxValue += padding;
  const allTimes = [
    ...points.map(point => Number(point.ts_ms)),
    ...forecastPath.map(point => Number(point.ts_ms)),
  ];
  const minTime = Math.min(...allTimes);
  const maxTime = Math.max(...allTimes);
  const xOf = ts => pad.left + (Number(ts) - minTime) / Math.max(1, maxTime - minTime) * plotW;
  const yOf = value => pad.top + (maxValue - Number(value)) / (maxValue - minValue) * plotH;

  ctx.strokeStyle = "#e1ebe5";
  ctx.fillStyle = "#7b8881";
  ctx.font = "11px 'Segoe UI'";
  ctx.lineWidth = 1;
  for (let index = 0; index <= 4; index++) {
    const value = minValue + (maxValue - minValue) * index / 4;
    const y = yOf(value);
    ctx.beginPath();
    ctx.moveTo(pad.left, y);
    ctx.lineTo(width - pad.right, y);
    ctx.stroke();
    ctx.fillText(value.toFixed(metric === "lux" ? 0 : 1), 4, y + 4);
  }
  const fmtTime = ts => new Date(ts).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  ctx.fillText(fmtTime(minTime), pad.left, height - 8);
  const endText = fmtTime(maxTime);
  ctx.fillText(endText, width - pad.right - ctx.measureText(endText).width, height - 8);

  // 预测置信带
  if (forecastPath.length > 1) {
    ctx.beginPath();
    forecastPath.forEach((point, index) => {
      const x = xOf(point.ts_ms);
      const y = yOf(point.upper);
      if (index === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    [...forecastPath].reverse().forEach(point => {
      ctx.lineTo(xOf(point.ts_ms), yOf(point.lower));
    });
    ctx.closePath();
    ctx.fillStyle = "rgba(29,111,146,.10)";
    ctx.fill();
  }

  if (points.length > 1) {
    ctx.beginPath();
    points.forEach((point, index) => {
      const x = xOf(point.ts_ms);
      const y = yOf(point[metric]);
      if (index === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.strokeStyle = metric === "temperature" ? "#b96b22" : metric === "humidity" ? "#1d6f92" : "#178451";
    ctx.lineWidth = 2.2;
    ctx.stroke();
  }

  if (forecastPath.length > 1) {
    ctx.beginPath();
    forecastPath.forEach((point, index) => {
      const x = xOf(point.ts_ms);
      const y = yOf(point.value);
      if (index === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.setLineDash([6, 5]);
    ctx.strokeStyle = metric === "temperature" ? "#d18a45" : metric === "humidity" ? "#4c93b2" : "#42a06f";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.setLineDash([]);
  }
}

function renderSingle(series, ai) {
  const points = series?.points || [];
  const latest = points[points.length - 1] || {};
  const forecast = ai?.forecast || {};
  text("singleTempNow", latest.temperature !== undefined ? `${number(latest.temperature, 1)} °C` : "-- °C");
  text("singleHumidityNow", latest.humidity !== undefined ? `${number(latest.humidity, 1)} %` : "-- %");
  text("singleLuxNow", latest.lux !== undefined ? `${number(latest.lux, 0)} lx` : "-- lx");
  const badge = document.getElementById("singleStatus");
  if (badge) {
    badge.textContent = points.length ? "单点采集中" : "等待 IA1 数据";
    badge.className = `badge ${points.length ? "" : "muted"}`;
  }
  const updated = document.getElementById("singleUpdated");
  if (updated) updated.textContent = `更新 ${new Date().toLocaleTimeString()}`;
  const hint = document.getElementById("singleHint");
  if (hint) {
    hint.textContent = points.length
      ? `最近 ${series.minutes || 30} 分钟共 ${points.length} 个采样点；${forecast.message || "AI 预测准备中"}`
      : "请确认 IA1 已上电并连接 MQTT，等待数据写入。";
  }
  drawSeriesChart("tempChart", "temperature", series, ai);
  drawSeriesChart("humidityChart", "humidity", series, ai);
  drawSeriesChart("luxChart", "lux", series, ai);
}

async function loadSingle() {
  if (state.singleLoading) return;
  state.singleLoading = true;
  try {
    const [series, ai] = await Promise.all([
      request("/api/series?node=ia1&minutes=30&limit=1200"),
      loadAI(),
    ]);
    state.singleSeries = series;
    renderSingle(series, ai || state.ai);
  } catch (error) {
    const hint = document.getElementById("singleHint");
    if (hint) hint.textContent = `单点数据加载失败：${error.message}`;
  } finally {
    state.singleLoading = false;
  }
}

function setIa1Mode(mode) {
  text("ia1Mode", mode === "auto" ? "自动" : mode === "manual" ? "手动" : "--");
  const hint = document.getElementById("ia1ModeHint");
  if (hint) {
    hint.textContent = mode === "manual"
      ? "当前是手动模式：风扇/补光只按按钮执行，不会根据温湿度/光照自动调节。"
      : mode === "auto"
        ? "当前是自动模式：光照低于阈值会自动开补光，温湿度超限会自动开风扇。"
        : "";
  }
}

function reflectCommand(command) {
  if (command.node !== "ia1") return;
  const payload = command.payload || {};
  if (payload.action === "set_mode") {
    setIa1Mode(payload.mode);
    setActive("auto", payload.mode === "auto");
    if (payload.mode === "auto") {
      setActive("fan-on", false);
      setActive("fan-off", false);
      setActive("light-on", false);
      setActive("light-off", false);
    }
  } else if (payload.action === "fan") {
    setIa1Mode("manual");
    setActive("auto", false);
    setActive("fan-on", Number(payload.value) === 1);
    setActive("fan-off", Number(payload.value) === 0);
  } else if (payload.action === "light") {
    setIa1Mode("manual");
    setActive("auto", false);
    setActive("light-on", Number(payload.value) === 1);
    setActive("light-off", Number(payload.value) === 0);
  }
}

async function startFocusTransport() {
  const item = state.focusItem;
  if (!item) return;
  if (String(item.display_status || "").includes("已完成")) {
    const label = document.getElementById("focusMapLabel");
    if (label) label.textContent += " · 已完成任务不能重新发车";
    return;
  }
  if (!state.focusPoints.length || !state.focusMarker) {
    await loadFocusRoute(item);
  }
  if (!state.focusPoints.length || !state.focusMarker) {
    const label = document.getElementById("focusMapLabel");
    if (label) label.textContent += " · 待发车，暂无路线";
    return;
  }
  try {
    await request(`/api/waybills/${encodeURIComponent(item.run_id)}/status`, {
      method: "POST",
      body: JSON.stringify({ status: "运输中" }),
    });
    item.display_status = "运输中";
    syncFocusStatusLabels(item);
    renderFocusState();
  } catch (error) {
    console.warn("start transport", error);
  }
  if (state.focusTimer) clearInterval(state.focusTimer);
  state.focusStartedAt = Date.now();
  state.focusProgress = 0;
  state.focusIndex = 0;
  if (state.focusMarker) {
    const startPosition = focusPointLngLat(state.focusPoints[0]);
    if (startPosition) state.focusMarker.setPosition(startPosition);
  }
  state.focusTimer = setInterval(() => {
    const elapsed = (Date.now() - state.focusStartedAt) / 1000;
    const total = state.focusDistances.length ? state.focusDistances[state.focusDistances.length - 1] : 0;
    const distance = Math.min(total, elapsed * 2.5);
    state.focusProgress = distance;
    state.focusIndex = focusIndexAt(distance);
    const position = focusPositionAt(distance);
    if (state.focusMarker && position) state.focusMarker.setPosition(position);
    renderFocusState();
    if (total > 0 && distance >= total) {
      clearInterval(state.focusTimer);
      state.focusTimer = null;
      renderFocusState();
      const label = document.getElementById("focusMapLabel");
      if (label) label.textContent += " · 已到达终点，等待结束运输";
    }
  }, 100);
}

async function stopFocusTransport() {
  if (state.focusTimer) {
    clearInterval(state.focusTimer);
    state.focusTimer = null;
  }
  const item = state.focusItem;
  if (!item || !state.focusPoints.length) return;
  try {
    await request(`/api/waybills/${encodeURIComponent(item.run_id)}/arrive`, {
      method: "POST",
      body: "{}",
    });
    await loadFocusVehicles();
  } catch (error) {
    console.warn("stop transport", error);
  }
}

async function setArrivalFence() {
  if (!state.focusRawPoints.length) {
    state.visualEvents.unshift({ node: "st1", level: "warning", message: "当前车辆没有终点坐标", time: new Date().toLocaleTimeString() });
    renderEvents([]);
    return;
  }
  const end = state.focusRawPoints[state.focusRawPoints.length - 1];
  await sendCommand({
    node: "st1",
    payload: {
      action: "set_geofence",
      latitude: Number(end.lat),
      longitude: Number(end.lon),
      radius_m: 80,
    },
  });
}

async function sendCommand(command) {
  const action = command?.payload?.action;
  if (command?.node === "st1" && action === "start_transport") await startFocusTransport();
  if (command?.node === "st1" && action === "end_transport") await stopFocusTransport();
  if (command?.node === "st1" && action === "silence") {
    state.muted = true;
    text("buzzerState", "已消音");
  }
  try {
    const result = await request("/api/command", { method: "POST", body: JSON.stringify(command) });
    if (!result.published && !result.demo_applied) throw new Error("命令未发送：MQTT 未连接");
    reflectCommand(command);
  } catch (error) {
    state.visualEvents.unshift({ node: "web", level: "alarm", message: error.message, time: new Date().toLocaleTimeString() });
    renderEvents([]);
  }
}

async function startRoute() {
  if (state.run && state.run.status === "active") return;
  try {
    const now = new Date();
    const result = await request("/api/run/start", {
      method: "POST",
      body: JSON.stringify({
        label: `${now.toLocaleDateString()} ${now.toLocaleTimeString()}`,
        route_name: "默认路线",
        start_transport: true,
      }),
    });
    state.run = result.run;
    state.selectedRunId = null;
    state.map = null;
    state.mapRunId = null;
    drawMapPlaceholder("采集中，结束后生成温度地图");
    await refresh();
    await loadRuns();
  } catch (error) {
    state.visualEvents.unshift({ node: "route", level: "alarm", message: error.message, time: new Date().toLocaleTimeString() });
    renderEvents([]);
  }
}

async function stopRoute() {
  if (!state.run || state.run.status !== "active") return;
  try {
    await request("/api/run/stop", {
      method: "POST",
      body: JSON.stringify({ run_id: state.run.id, status: "completed", end_transport: true }),
    });
    state.map = null;
    state.mapRunId = null;
    await refresh();
    await loadRuns();
  } catch (error) {
    state.visualEvents.unshift({ node: "route", level: "alarm", message: error.message, time: new Date().toLocaleTimeString() });
    renderEvents([]);
  }
}

async function refresh() {
  try { render(await request("/api/state")); } catch (error) { document.getElementById("modeBadge").textContent = "服务未连接"; }
}

document.querySelectorAll("[data-command]").forEach(button => button.addEventListener("click", () => sendCommand(JSON.parse(button.dataset.command))));
document.getElementById("startRun").addEventListener("click", startRoute);
document.getElementById("stopRun").addEventListener("click", stopRoute);
document.getElementById("clearVisualEvents").addEventListener("click", () => { state.visualEvents = []; renderEvents([]); });
document.querySelectorAll(".mode-button").forEach(button => {
  button.addEventListener("click", () => {
    state.modeTouched = true;
    setMode(button.dataset.mode);
  });
});
document.getElementById("refreshSingle").addEventListener("click", loadSingle);
document.getElementById("runSelect").addEventListener("change", event => selectRun(event.target.value));
document.getElementById("replayRuns").addEventListener("click", replayAllRuns);
document.getElementById("setArrivalFence").addEventListener("click", setArrivalFence);
document.getElementById("preflightRefresh").addEventListener("click", loadQuality);
document.getElementById("focusVehicleSelect").addEventListener("change", async event => {
  state.focusVehicleId = event.target.value === "real" ? "real" : Number(event.target.value);
  try {
    const data = await request("/api/waybills");
    updateFocusLabels(data.items || []);
  } catch (error) {
    console.warn("focus vehicle", error);
  }
});
document.getElementById("qualityRefresh").addEventListener("click", () => {
  const select = document.getElementById("qualityRunSelect");
  if (select && select.value) {
    state.qualityManual = true;
    loadQualityReport(select.value);
  }
});
document.getElementById("qualityRunSelect").addEventListener("change", event => {
  state.qualityManual = true;
  loadQualityReport(event.target.value);
});
document.getElementById("mapRealMode").addEventListener("click", () => setRegionMapMode("amap"));
document.getElementById("mapCanvasMode").addEventListener("click", () => setRegionMapMode("canvas"));
document.getElementById("transportRealMode").addEventListener("click", () => setTransportMapMode("amap"));
document.getElementById("transportCanvasMode").addEventListener("click", () => setTransportMapMode("canvas"));
document.getElementById("transportPlay").addEventListener("click", toggleTransportPlay);
document.getElementById("transportReset").addEventListener("click", () => {
  if (state.transportTimer) {
    clearInterval(state.transportTimer);
    state.transportTimer = null;
    const button = document.getElementById("transportPlay");
    if (button) button.textContent = "播放";
  }
  state.transportIndex = 0;
  state.gardenArrivalCue = false;
  renderTransport();
});
document.getElementById("refreshAI").addEventListener("click", () => {
  if (state.mode === "single") loadSingle(); else loadAI();
});
document.getElementById("aiAlerts").addEventListener("click", event => {
  const ack = event.target.closest("[data-ack]");
  if (ack) {
    acknowledgeAlert(ack.dataset.ack);
    return;
  }
  const handle = event.target.closest("[data-handle]");
  if (handle) handleAlert(handle.dataset.handle);
});
refresh();
loadRuns();
loadFocusVehicles();
{
  const params = new URLSearchParams(window.location.search);
  const requestedMode = params.get("mode");
  const initialMode = ["single", "region", "garden", "transport", "quality", "waybill"].includes(requestedMode) ? requestedMode : "single";
  setMode(initialMode);
  if (params.get("map") === "amap") {
    if (initialMode === "transport") setTransportMapMode("amap");
    else if (initialMode === "region") setRegionMapMode("amap");
  }
  if (initialMode === "transport" && params.get("play") === "1") {
    setTimeout(toggleTransportPlay, 900);
  }
}
setInterval(refresh, 500);
setInterval(() => {
  if (state.mode === "quality") loadQuality();
  else if (state.mode === "single") loadSingle();
  else loadAI();
}, 2000);

