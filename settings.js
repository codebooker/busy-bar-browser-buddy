import { DEFAULT_DEVICE_URL, normalizeDeviceUrl, permissionOriginForDevice } from "./device-client.js";
import { MODULE_DEFINITIONS } from "./hub-model.js";
import { setModuleEnabled } from "./module-controller.js";

const moduleMeta = {
  teams: ["T", "Teams", "Calls, mute and message alerts"],
  alarm: ["A", "Alarm", "Daily alarm and button snooze"],
  pomodoro: ["F", "Focus", "Timer and rotary controls"],
  downloads: ["↓", "Downloads", "Progress and completion"],
  outlook: ["O", "Outlook", "Next meeting countdown"],
  slack: ["S", "Slack", "Visible web notifications"],
  discord: ["D", "Discord", "Visible web notifications"],
  spotify: ["●", "Spotify", "Track and playback"],
  youtubeMusic: ["▶", "YouTube Music", "Track and playback"],
  tidal: ["≋", "TIDAL", "Track and playback"],
};

const previews = [
  ["alarm", "Alarm ringing", "alarm", null],
  ["teams-incoming", "Teams incoming", "teams", { callState: "incoming", callerName: "Sarah Chen", presence: "busy" }],
  ["teams-live", "Teams live", "teams", { callState: "active", callerName: "Sarah Chen", isMuted: false, durationSeconds: 754, presence: "busy" }],
  ["teams-muted", "Teams muted", "teams", { callState: "active", callerName: "Sarah Chen", isMuted: true, durationSeconds: 754, presence: "busy" }],
  ["teams-sharing", "Teams sharing", "teams", { callState: "active", callerName: "Sarah Chen", isSharing: true, durationSeconds: 754, presence: "dnd" }],
  ["teams-message", "Teams message", "teams", { callState: "idle", unreadCount: 3, messageSender: "Sarah Chen", messagePreview: "Can you join the 3pm sync?", messageReceivedAt: 1 }],
  ["focus", "Focus running", "card", { kind: "pomodoro", title: "FOCUS", subtitle: "RUNNING", phase: "focus", remainingSeconds: 1476, progress: 0.016, session: 1, running: true }],
  ["break", "Break running", "card", { kind: "pomodoro", title: "BREAK", subtitle: "RUNNING", phase: "break", remainingSeconds: 276, progress: 0.08, session: 1, running: true }],
  ["calendar", "Outlook event", "card", { kind: "calendar", title: "PRODUCT DESIGN SYNC", event: { startAt: Date.now() + 8 * 60_000, location: "TEAMS", joinable: true }, connected: true }],
  ["download", "Download", "card", { kind: "download", title: "browser-buddy.zip", subtitle: "DOWNLOADING", item: { state: "in_progress", bytesReceived: 7_340_032, totalBytes: 12_582_912 } }],
  ["slack", "Slack message", "card", { kind: "message", provider: "slack", title: "SARAH CHEN", subtitle: "Can you join the 3pm sync?", unreadCount: 3, messageReceivedAt: 1 }],
  ["discord", "Discord message", "card", { kind: "message", provider: "discord", title: "ALEX", subtitle: "The build is ready", unreadCount: 2, messageReceivedAt: 1 }],
  ["spotify", "Spotify", "card", { kind: "media", provider: "spotify", title: "MIDNIGHT CITY", subtitle: "M83", playing: true, currentSeconds: 104, durationSeconds: 244, volume: 0.72 }],
  ["youtube", "YouTube Music", "card", { kind: "media", provider: "youtubeMusic", title: "NIGHTCALL", subtitle: "KAVINSKY", playing: true, currentSeconds: 52, durationSeconds: 258, volume: 0.72 }],
  ["tidal", "TIDAL", "card", { kind: "media", provider: "tidal", title: "INNERBLOOM", subtitle: "RUFUS DU SOL", playing: true, currentSeconds: 201, durationSeconds: 549, volume: 0.72 }],
];

const deviceUrl = document.querySelector("#device-url");
const connectButton = document.querySelector("#connect");
const resultLabel = document.querySelector("#device-result");
const modulesRoots = [document.querySelector("#core-modules"), document.querySelector("#connected-modules")];
const pendingModules = new Set();
let status = null;

document.querySelector("#back").addEventListener("click", () => {
  window.location.href = chrome.runtime.getURL("popup.html");
});
document.querySelector(".settings-tabs").addEventListener("click", handleTabClick);
document.querySelector(".settings-main").addEventListener("click", handleModuleShortcut);
connectButton.addEventListener("click", connectDevice);
document.querySelector(".focus-actions").addEventListener("click", handleFocusAction);
document.querySelector("#focus-minutes").addEventListener("change", () => saveDuration("set-focus", "#focus-minutes"));
document.querySelector("#break-minutes").addEventListener("change", () => saveDuration("set-break", "#break-minutes"));
document.querySelector("#alarm-time").addEventListener("change", saveAlarm);
document.querySelector("#alarm-enabled").addEventListener("change", saveAlarm);
document.querySelector("#test-alarm").addEventListener("click", previewAlarm);
document.querySelector("#previews").addEventListener("click", showPreview);
document.querySelector("#end-preview").addEventListener("click", endPreview);

renderModuleRows();
renderPreviewRows();
selectTab(location.hash.slice(1) || "device");
document.querySelector("#extension-version").textContent = `v${chrome.runtime.getManifest?.().version || "dev"}`;
await refresh();

async function refresh() {
  try {
    const nextStatus = await chrome.runtime.sendMessage({ type: "get-status" });
    if (!nextStatus || nextStatus.ok === false) throw new Error(nextStatus?.error || "Extension service is unavailable");
    status = nextStatus;
    renderDeviceStatus();
    renderFeatureControls();
    renderModuleStatus();
    showSettingsError(null);
  } catch (error) {
    showSettingsError(error.message || String(error));
  }
}

function renderDeviceStatus() {
  const connected = Boolean(status?.deviceStatus?.connected);
  if (document.activeElement !== deviceUrl) deviceUrl.value = status?.deviceConfig?.url || DEFAULT_DEVICE_URL;
  document.querySelector("#device-dot").classList.toggle("on", connected);
  document.querySelector("#device-chip-text").textContent = connected ? "ONLINE" : status?.deviceConfig?.configured ? "OFFLINE" : "SETUP";
  document.querySelector("#device-summary").textContent = connected ? "Connected · hardware controls ready" : "Direct local connection";
  showDeviceResult(connected ? `Online · firmware ${status.deviceStatus.firmware || "ready"}` : status?.deviceStatus?.error || "USB default · 10.0.4.20", Boolean(status?.deviceConfig?.configured && !connected));
}

function renderFeatureControls() {
  const alarmModuleOn = Boolean(status?.moduleConfig?.alarm);
  const focusModuleOn = Boolean(status?.moduleConfig?.pomodoro);
  if (document.activeElement !== document.querySelector("#focus-minutes")) document.querySelector("#focus-minutes").value = status?.pomodoro?.focusMinutes || 25;
  if (document.activeElement !== document.querySelector("#break-minutes")) document.querySelector("#break-minutes").value = status?.pomodoro?.breakMinutes || 5;
  if (document.activeElement !== document.querySelector("#alarm-time")) document.querySelector("#alarm-time").value = status?.alarmClock?.time || "07:00";
  document.querySelector("#alarm-enabled").checked = Boolean(status?.alarmClock?.enabled);
  setFeatureAvailability("alarm-card", alarmModuleOn, ["#alarm-enabled", "#alarm-time", "#test-alarm"]);
  setFeatureAvailability("focus-card", focusModuleOn, ["#focus-minutes", "#break-minutes", ".focus-actions button"]);
  const focusState = status?.pomodoro?.running ? "RUNNING" : status?.pomodoro?.paused ? "PAUSED" : "READY";
  document.querySelector("#focus-state").textContent = focusModuleOn ? focusState : "OFF";
  document.querySelector("#alarm-note").textContent = alarmModuleOn
    ? "Start/Stop snoozes 9 minutes · Back dismisses"
    : "Alarm module is off";
}

function setFeatureAvailability(cardId, enabled, selectors) {
  const card = document.querySelector(`#${cardId}`);
  card.classList.toggle("disabled", !enabled);
  for (const selector of selectors) {
    for (const control of card.querySelectorAll(selector)) control.disabled = !enabled;
  }
  card.querySelector(".feature-disabled").hidden = enabled;
}

function renderModuleRows() {
  for (const [id, definition] of Object.entries(MODULE_DEFINITIONS)) {
    const [glyph, title, detail] = moduleMeta[id];
    const label = document.createElement("label");
    label.className = "module-row";
    label.dataset.moduleRow = id;
    label.innerHTML = `<span class="module-glyph" data-module="${id}">${glyph}</span><span class="module-copy"><b>${title}</b><small>${detail}</small></span><span class="module-state">OFF</span><span class="switch"><input type="checkbox" role="switch" data-module="${id}" aria-label="Enable ${title}"><i></i></span>`;
    label.querySelector("input").addEventListener("change", (event) => toggleModule(id, event.currentTarget));
    (definition.core ? modulesRoots[0] : modulesRoots[1]).append(label);
  }
}

function renderModuleStatus() {
  const config = status?.moduleConfig || {};
  for (const input of document.querySelectorAll('.modules input[type="checkbox"]')) {
    const id = input.dataset.module;
    const enabled = Boolean(config[id]);
    if (!pendingModules.has(id)) input.checked = enabled;
    input.disabled = pendingModules.has(id);
    const row = input.closest(".module-row");
    row.classList.toggle("enabled", enabled);
    row.classList.toggle("pending", pendingModules.has(id));
    row.querySelector(".module-state").textContent = pendingModules.has(id) ? "WAIT" : describeModuleState(id, enabled);
  }
  const count = Object.values(config).filter(Boolean).length;
  document.querySelector("#enabled-count").textContent = `${count} ON`;
  document.querySelector("#tab-enabled-count").textContent = count;
}

function describeModuleState(id, enabled) {
  if (!enabled) return "OFF";
  if (id === "teams") return status?.teamsConnected ? "LIVE" : "ON";
  if (id === "alarm") return status?.alarmClock?.active ? "RING" : status?.alarmClock?.enabled ? "ARMED" : "READY";
  if (id === "pomodoro") return status?.pomodoro?.running ? "LIVE" : "READY";
  if (id === "downloads") return "READY";
  const provider = status?.providers?.[id];
  if (!provider?.connected) return "OPEN APP";
  if (["spotify", "youtubeMusic", "tidal"].includes(id)) return provider.playing ? "PLAYING" : "LIVE";
  return "LIVE";
}

async function toggleModule(id, input) {
  const requestedState = input.checked;
  pendingModules.add(id);
  renderModuleStatus();
  try {
    const result = await setModuleEnabled({
      id,
      enabled: requestedState,
      definition: MODULE_DEFINITIONS[id],
      permissions: chrome.permissions,
      runtime: chrome.runtime,
    });
    if (!result.ok) throw new Error(result.error || "Could not update module");
    if (status) status.moduleConfig = result.moduleConfig;
    flashSaved(requestedState ? "ENABLED" : "DISABLED");
  } catch (error) {
    input.checked = !requestedState;
    flashSaved("NOT CHANGED", true);
    showSettingsError(error.message || String(error));
  } finally {
    pendingModules.delete(id);
    await refresh();
  }
}

function renderPreviewRows() {
  const root = document.querySelector("#previews");
  for (const [id, label] of previews) {
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.preview = id;
    button.textContent = label;
    button.setAttribute("aria-label", `Preview ${label}`);
    root.append(button);
  }
}

function handleTabClick(event) {
  const button = event.target.closest("button[data-tab]");
  if (button) selectTab(button.dataset.tab);
}

function selectTab(name) {
  const tab = ["device", "modules", "studio"].includes(name) ? name : "device";
  for (const button of document.querySelectorAll("[data-tab]")) button.classList.toggle("active", button.dataset.tab === tab);
  for (const panel of document.querySelectorAll("[data-panel]")) {
    const active = panel.dataset.panel === tab;
    panel.classList.toggle("active", active);
    panel.hidden = !active;
  }
  history.replaceState(null, "", `#${tab}`);
}

function handleModuleShortcut(event) {
  const button = event.target.closest("[data-open-module]");
  if (!button) return;
  selectTab("modules");
  const row = document.querySelector(`[data-module-row="${button.dataset.openModule}"]`);
  row?.classList.add("attention");
  row?.scrollIntoView({ block: "center" });
  setTimeout(() => row?.classList.remove("attention"), 900);
}

async function connectDevice() {
  connectButton.disabled = true;
  connectButton.textContent = "Connecting";
  try {
    const normalized = normalizeDeviceUrl(deviceUrl.value);
    const granted = await chrome.permissions.request({ origins: [permissionOriginForDevice(normalized)] });
    if (!granted) throw new Error("Device access was not granted");
    const result = await chrome.runtime.sendMessage({ type: "configure-device", deviceUrl: normalized });
    if (!result?.ok) throw new Error(result?.deviceStatus?.error || "Connection failed");
    flashSaved("CONNECTED");
    await refresh();
  } catch (error) {
    showDeviceResult(error.message || String(error), true);
  } finally {
    connectButton.disabled = false;
    connectButton.textContent = "Connect";
  }
}

async function handleFocusAction(event) {
  const button = event.target.closest("button[data-focus]");
  if (!button || button.disabled) return;
  await runCommand(() => chrome.runtime.sendMessage({ type: "pomodoro-action", action: button.dataset.focus }), button.dataset.focus.toUpperCase());
}

async function saveDuration(action, selector) {
  await runCommand(() => chrome.runtime.sendMessage({ type: "pomodoro-action", action, value: Number(document.querySelector(selector).value) }), "SAVED");
}

async function saveAlarm() {
  await runCommand(() => chrome.runtime.sendMessage({
    type: "alarm-action",
    action: "configure",
    value: {
      time: document.querySelector("#alarm-time").value,
      enabled: document.querySelector("#alarm-enabled").checked,
    },
  }), document.querySelector("#alarm-enabled").checked ? "ARMED" : "OFF");
}

async function previewAlarm() {
  await runCommand(() => chrome.runtime.sendMessage({ type: "alarm-action", action: "preview" }), "RINGING", false);
}

async function runCommand(command, successText, shouldRefresh = true) {
  try {
    const result = await command();
    if (!result?.ok) throw new Error(result?.error || "Action failed");
    flashSaved(successText);
    showSettingsError(null);
    if (shouldRefresh) await refresh();
    return result;
  } catch (error) {
    flashSaved("FAILED", true);
    showSettingsError(error.message || String(error));
    return null;
  }
}

async function showPreview(event) {
  const button = event.target.closest("button[data-preview]");
  if (!button) return;
  const preview = previews.find(([id]) => id === button.dataset.preview);
  if (!preview) return;
  const [, label, type, value] = preview;
  let result;
  if (type === "alarm") {
    result = await runCommand(() => chrome.runtime.sendMessage({ type: "alarm-action", action: "preview" }), "RINGING", false);
  } else {
    const payload = structuredClone(value);
    if (type === "teams") {
      if (button.dataset.preview === "teams-message") payload.messageReceivedAt = Date.now();
      result = await runCommand(() => chrome.runtime.sendMessage({ type: "test-state", state: payload }), "SHOWING", false);
    } else {
      if (payload.kind === "calendar") payload.event.startAt = Date.now() + 8 * 60_000;
      if (payload.kind === "message") payload.messageReceivedAt = Date.now();
      result = await runCommand(() => chrome.runtime.sendMessage({ type: "preview-card", card: payload }), "SHOWING", false);
    }
  }
  if (!result) return;
  for (const item of document.querySelectorAll("[data-preview]")) item.classList.toggle("active", item === button);
  button.textContent = "Showing";
  setTimeout(() => { button.textContent = label; }, 800);
}

async function endPreview() {
  const results = await Promise.all([
    chrome.runtime.sendMessage({ type: "alarm-action", action: "dismiss" }),
    chrome.runtime.sendMessage({ type: "preview-card", card: null }),
    chrome.runtime.sendMessage({ type: "test-state", release: true }),
  ]).catch((error) => [{ ok: false, error: error.message }]);
  if (results.some((result) => !result?.ok)) {
    flashSaved("FAILED", true);
    showSettingsError(results.find((result) => !result?.ok)?.error || "Could not end preview");
    return;
  }
  for (const item of document.querySelectorAll("[data-preview]")) item.classList.remove("active");
  flashSaved("CLOCK");
}

function showDeviceResult(text, error = false) {
  resultLabel.textContent = text;
  resultLabel.classList.toggle("error", error);
}

function showSettingsError(message) {
  const element = document.querySelector("#settings-error");
  element.hidden = !message;
  element.textContent = message || "";
}

function flashSaved(text, error = false) {
  const element = document.querySelector("#save-state");
  element.textContent = text;
  element.classList.toggle("error", error);
  clearTimeout(flashSaved.timer);
  flashSaved.timer = setTimeout(() => {
    element.textContent = "READY";
    element.classList.remove("error");
  }, 1_400);
}
