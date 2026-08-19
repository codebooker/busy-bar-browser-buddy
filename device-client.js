export const DEFAULT_DEVICE_URL = "http://10.0.4.20/api";
export const APPLICATION_NAME = "browser_buddy";

export function normalizeDeviceUrl(value) {
  let input = String(value || "").trim();
  if (!input) input = DEFAULT_DEVICE_URL;
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(input) && !/^https?:\/\//i.test(input)) {
    throw new Error("Use an HTTP or HTTPS BUSY Bar address");
  }
  if (!/^https?:\/\//i.test(input)) input = `http://${input}`;
  const url = new URL(input);
  if (!/^https?:$/.test(url.protocol)) throw new Error("Use an HTTP or HTTPS BUSY Bar address");
  if (url.username || url.password) throw new Error("Do not put credentials in the device address");
  url.username = "";
  url.password = "";
  url.search = "";
  url.hash = "";
  const path = url.pathname.replace(/\/+$/, "");
  url.pathname = !path || path === "/" ? "/api" : path;
  return url.toString().replace(/\/$/, "");
}

export function permissionOriginForDevice(value) {
  const url = new URL(normalizeDeviceUrl(value));
  return `${url.origin}/*`;
}

export async function probeDevice(deviceUrl, fetchImpl = fetch) {
  return request(deviceUrl, "/status/system", {}, fetchImpl);
}

export async function drawDeviceScene(deviceUrl, sceneRequest, fetchImpl = fetch) {
  return request(deviceUrl, "/display/draw", {
    method: "POST",
    body: JSON.stringify(sceneRequest),
  }, fetchImpl);
}

export async function ensureAlarmSound(deviceUrl, fetchImpl = fetch) {
  return request(
    deviceUrl,
    `/assets/upload?application_name=${encodeURIComponent(APPLICATION_NAME)}&file=alarm.snd`,
    {
      method: "POST",
      headers: { "Content-Type": "application/octet-stream" },
      body: buildAlarmSound(),
    },
    fetchImpl,
  );
}

export async function playAlarmSound(deviceUrl, fetchImpl = fetch) {
  return request(deviceUrl, "/audio/play", {
    method: "POST",
    body: JSON.stringify({ application_name: APPLICATION_NAME, path: "alarm.snd" }),
  }, fetchImpl);
}

export async function stopDeviceAudio(deviceUrl, fetchImpl = fetch) {
  return request(deviceUrl, "/audio/play", { method: "DELETE" }, fetchImpl);
}

export function buildAlarmSound() {
  const sampleRate = 16_000;
  const sampleCount = Math.floor(sampleRate * 1.5);
  const bytes = new Uint8Array(24 + sampleCount * 2);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, 0x2e736e64, false);
  view.setUint32(4, 24, false);
  view.setUint32(8, sampleCount * 2, false);
  view.setUint32(12, 3, false);
  view.setUint32(16, sampleRate, false);
  view.setUint32(20, 1, false);
  for (let index = 0; index < sampleCount; index += 1) {
    const time = index / sampleRate;
    const cycle = time % 0.5;
    const sounding = cycle < 0.34;
    const frequency = Math.floor(time / 0.25) % 2 ? 660 : 880;
    const envelope = Math.max(0, Math.min(1, cycle / 0.018, (0.34 - cycle) / 0.018));
    const sample = sounding ? Math.sin(2 * Math.PI * frequency * time) * 0.38 * envelope : 0;
    view.setInt16(24 + index * 2, Math.round(sample * 32_767), false);
  }
  return bytes;
}

export async function clearDeviceScene(deviceUrl, fetchImpl = fetch, applicationName = APPLICATION_NAME) {
  return request(
    deviceUrl,
    `/display/draw?application_name=${encodeURIComponent(applicationName)}`,
    { method: "DELETE" },
    fetchImpl,
  );
}

async function request(deviceUrl, endpoint, init, fetchImpl) {
  const baseUrl = normalizeDeviceUrl(deviceUrl);
  const headers = { Accept: "application/json", ...init.headers };
  if (init.body && !headers["Content-Type"] && !headers["content-type"]) headers["Content-Type"] = "application/json";
  const response = await fetchImpl(`${baseUrl}${endpoint}`, { ...init, headers });
  const text = await response.text();
  if (!response.ok) throw new Error(`BUSY Bar ${response.status}: ${text.slice(0, 160)}`);
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch {
    return { body: text };
  }
}
