import test from "node:test";
import assert from "node:assert/strict";
import {
  buildAlarmSound,
  clearDeviceScene,
  drawDeviceScene,
  ensureAlarmSound,
  normalizeDeviceUrl,
  permissionOriginForDevice,
  playAlarmSound,
  probeDevice,
  stopDeviceAudio,
} from "../device-client.js";

test("normalizes USB and Wi-Fi BUSY Bar addresses", () => {
  assert.equal(normalizeDeviceUrl("10.0.4.20"), "http://10.0.4.20/api");
  assert.equal(normalizeDeviceUrl("http://192.168.1.25/api/"), "http://192.168.1.25/api");
  assert.equal(permissionOriginForDevice("10.0.4.20"), "http://10.0.4.20/*");
  assert.throws(() => normalizeDeviceUrl("ftp://10.0.4.20"), /HTTP or HTTPS/);
  assert.throws(() => normalizeDeviceUrl("http://user:password@10.0.4.20/api"), /credentials/);
});

test("builds, uploads, plays, and stops the local alarm sound", async () => {
  const sound = buildAlarmSound();
  assert.equal(new DataView(sound.buffer).getUint32(0, false), 0x2e736e64);
  assert.equal(new DataView(sound.buffer).getUint32(16, false), 16_000);

  const requests = [];
  const fetchImpl = async (url, init = {}) => {
    requests.push({ url, method: init.method || "GET", body: init.body, contentType: init.headers?.["Content-Type"] });
    return new Response(JSON.stringify({ result: "OK" }), { status: 200, headers: { "Content-Type": "application/json" } });
  };
  const base = "http://10.0.4.20/api";
  await ensureAlarmSound(base, fetchImpl);
  await playAlarmSound(base, fetchImpl);
  await stopDeviceAudio(base, fetchImpl);

  assert.deepEqual(requests.map(({ url, method }) => ({ url, method })), [
    { url: "http://10.0.4.20/api/assets/upload?application_name=browser_buddy&file=alarm.snd", method: "POST" },
    { url: "http://10.0.4.20/api/audio/play", method: "POST" },
    { url: "http://10.0.4.20/api/audio/play", method: "DELETE" },
  ]);
  assert.equal(requests[0].contentType, "application/octet-stream");
});

test("probes, draws, and releases the extension overlay", async () => {
  const requests = [];
  const fetchImpl = async (url, init = {}) => {
    requests.push({ url, method: init.method || "GET", body: init.body || null });
    return new Response(JSON.stringify({ result: "OK", api_semver: "25.0.0" }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  };

  const base = "http://10.0.4.20/api";
  const system = await probeDevice(base, fetchImpl);
  assert.equal(system.api_semver, "25.0.0");
  await drawDeviceScene(base, { application_name: "browser_buddy", priority: 96, elements: [] }, fetchImpl);
  await clearDeviceScene(base, fetchImpl);

  assert.deepEqual(requests.map(({ url, method }) => ({ url, method })), [
    { url: "http://10.0.4.20/api/status/system", method: "GET" },
    { url: "http://10.0.4.20/api/display/draw", method: "POST" },
    { url: "http://10.0.4.20/api/display/draw?application_name=browser_buddy", method: "DELETE" },
  ]);
  assert.match(requests[1].body, /"application_name":"browser_buddy"/);
});
