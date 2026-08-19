import { buildTeamsScene, shouldUseTeamsScene } from "./display-scenes.js";
import { buildHubScene } from "./hub-scenes.js";
import {
  DEFAULT_MODULES,
  MODULE_DEFINITIONS,
  buildAmbientCards,
  cycleCard,
  mergeModuleConfig,
  remainingPomodoroSeconds,
} from "./hub-model.js";
import {
  DEFAULT_DEVICE_URL,
  clearDeviceScene,
  drawDeviceScene,
  ensureAlarmSound,
  normalizeDeviceUrl,
  permissionOriginForDevice,
  playAlarmSound,
  probeDevice,
  stopDeviceAudio,
} from "./device-client.js";
import { BusyInputStream } from "./device-input-stream.js";

const TAB_STALE_MS = 18_000;
const MESSAGE_FRESH_MS = 12_000;
const ALERT_FRESH_MS = 14_000;
const MANUAL_BROWSE_MS = 20_000;
const REDRAW_MS = 4_000;
const INPUT_DEBOUNCE_MS = 110;
const CALENDAR_ALERT_MS = 10 * 60_000;
const PROVIDER_SCRIPT_FILE = "web-adapter.js";
const DAILY_ALARM_NAME = "busy-hub-daily-alarm";
const SNOOZE_ALARM_NAME = "busy-hub-snooze";
const SNOOZE_MINUTES = 9;
const ALARM_REPLAY_MS = 1_700;
const APPLICATION_NAME = "browser_buddy";
const LEGACY_APPLICATION_NAMES = ["busy_browser_buddy", "busy_browser_hub", "teams_bridge"];

const tabStates = new Map();
const providerStates = {};
const downloadItems = new Map();

let moduleConfig = { ...DEFAULT_MODULES };
let alarmClock = defaultAlarmClock();
let pomodoro = defaultPomodoro();
let navigation = { cardId: null, browseUntil: 0, controlMode: false };
let previewCard = null;
let teamsPreview = null;
let activeCard = null;
let activeScene = null;
let deviceReleased = false;
let lastSceneFingerprint = null;
let lastSceneKind = null;
let lastRenderAt = 0;
let lastInputAt = 0;
let lastAlarmSoundAt = 0;
let alarmSoundReady = false;
let initialized = false;
let initializationPromise = null;
let renderPromise = null;
let renderRequested = false;

const deviceInputStream = new BusyInputStream({
  onInput: (event) => void handleDeviceInput(event),
  onStatus: (status) => void chrome.storage.local.set({
    buttonStatus: { ...status, updatedAt: Date.now() },
  }),
});

chrome.runtime.onInstalled.addListener(() => void initialize(true));
chrome.runtime.onStartup.addListener(() => void initialize(true));
chrome.tabs.onRemoved.addListener(handleTabRemoved);
chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === "hub-heartbeat") void tick();
  if (alarm.name === DAILY_ALARM_NAME || alarm.name === SNOOZE_ALARM_NAME) void triggerAlarm(alarm.name);
});

if (chrome.downloads) {
  chrome.downloads.onCreated.addListener((item) => void ingestDownload(item));
  chrome.downloads.onChanged.addListener((delta) => void updateDownload(delta));
  chrome.downloads.onErased.addListener((id) => {
    downloadItems.delete(id);
    void persistDownloads().then(() => requestRender());
  });
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type === "teams-state") {
    respond(ingestTeamsState(message.state, sender), sendResponse);
    return true;
  }
  if (message?.type === "hub-provider-state") {
    respond(ingestProviderState(message.provider, message.state, sender), sendResponse);
    return true;
  }
  if (message?.type === "get-status") {
    respond(getStatus(), sendResponse);
    return true;
  }
  if (message?.type === "configure-device") {
    respond(configureDevice(message.deviceUrl), sendResponse);
    return true;
  }
  if (message?.type === "test-device") {
    respond(testDevice(), sendResponse);
    return true;
  }
  if (message?.type === "set-module") {
    respond(setModule(message.moduleId, message.enabled), sendResponse);
    return true;
  }
  if (message?.type === "preview-card") {
    previewCard = message.card || null;
    teamsPreview = null;
    respond(requestRender(true), sendResponse);
    return true;
  }
  if (message?.type === "pomodoro-action") {
    respond(applyPomodoroAction(message.action, message.value), sendResponse);
    return true;
  }
  if (message?.type === "alarm-action") {
    respond(applyAlarmAction(message.action, message.value), sendResponse);
    return true;
  }
  if (message?.type === "navigate") {
    respond(handleNavigation(message.action, message.delta), sendResponse);
    return true;
  }
  if (message?.type === "test-state") {
    teamsPreview = message.release ? null : normalizeTeamsState(message.state);
    previewCard = null;
    respond(requestRender(true), sendResponse);
    return true;
  }
  return false;
});

void initialize();
setInterval(() => void tick(), 1_000);

function initialize(force = false) {
  if (initialized && !force) return Promise.resolve();
  if (initializationPromise) return initializationPromise;
  initializationPromise = initializeInternal().finally(() => {
    initializationPromise = null;
  });
  return initializationPromise;
}

async function initializeInternal() {
  await ensureDefaults();
  const stored = await chrome.storage.local.get([
    "moduleConfig",
    "alarmClockState",
    "pomodoroState",
    "providerSnapshot",
    "downloadSnapshot",
  ]);
  moduleConfig = mergeModuleConfig(stored.moduleConfig);
  alarmClock = normalizeAlarmClock(stored.alarmClockState);
  pomodoro = normalizePomodoro(stored.pomodoroState);
  Object.assign(providerStates, stored.providerSnapshot || {});
  for (const item of stored.downloadSnapshot || []) downloadItems.set(item.id, item);
  await syncProviderScripts();
  await syncDownloads();
  await syncDeviceInputStream();
  await scheduleDailyAlarm();
  await chrome.alarms.create("hub-heartbeat", { periodInMinutes: 0.5 });
  initialized = true;
  await tick();
}

async function ensureDefaults() {
  const stored = await chrome.storage.local.get(["deviceConfig", "moduleConfig", "alarmClockState", "pomodoroState"]);
  const updates = {};
  if (!stored.deviceConfig) {
    updates.deviceConfig = { url: DEFAULT_DEVICE_URL, configured: false };
    updates.deviceStatus = { connected: false, updatedAt: null, error: null };
  }
  if (!stored.moduleConfig) updates.moduleConfig = { ...DEFAULT_MODULES };
  if (!stored.alarmClockState) updates.alarmClockState = defaultAlarmClock();
  if (!stored.pomodoroState) updates.pomodoroState = defaultPomodoro();
  if (Object.keys(updates).length) await chrome.storage.local.set(updates);
}

async function getStatus() {
  await initialize();
  const stored = await chrome.storage.local.get([
    "deviceConfig",
    "deviceStatus",
    "buttonStatus",
    "lastButtonAction",
  ]);
  const now = Date.now();
  return {
    ...stored,
    moduleConfig,
    alarmClock,
    pomodoro: statusPomodoro(now),
    providers: providerStates,
    downloads: [...downloadItems.values()],
    teamsConnected: Boolean(bestTeamsState(now)),
    cards: cards(now),
    navigation,
    activeCard,
    activeScene,
    previewActive: Boolean(previewCard || teamsPreview),
  };
}

async function configureDevice(value) {
  let deviceUrl;
  try {
    deviceUrl = normalizeDeviceUrl(value);
    const origin = permissionOriginForDevice(deviceUrl);
    const allowed = await chrome.permissions.contains({ origins: [origin] });
    if (!allowed) throw new Error("Access to this BUSY Bar was not granted");
    const deviceConfig = { url: deviceUrl, configured: true };
    await chrome.storage.local.set({ deviceConfig });
    const system = await probeDevice(deviceUrl);
    await safeClear(deviceUrl, APPLICATION_NAME);
    for (const legacyName of LEGACY_APPLICATION_NAMES) await safeClear(deviceUrl, legacyName);
    try {
      await ensureAlarmSound(deviceUrl);
      alarmSoundReady = true;
    } catch {
      alarmSoundReady = false;
    }
    resetRenderState();
    const deviceStatus = {
      connected: true,
      updatedAt: Date.now(),
      error: null,
      firmware: system.api_semver || system.version || null,
    };
    await chrome.storage.local.set({ deviceStatus });
    deviceInputStream.start(deviceUrl);
    await requestRender(true);
    return { ok: true, deviceConfig, deviceStatus };
  } catch (error) {
    const deviceStatus = { connected: false, updatedAt: Date.now(), error: errorText(error) };
    const updates = { deviceStatus };
    if (deviceUrl) updates.deviceConfig = { url: deviceUrl, configured: true };
    await chrome.storage.local.set(updates);
    return { ok: false, deviceStatus };
  }
}

async function testDevice() {
  const { deviceConfig } = await chrome.storage.local.get("deviceConfig");
  if (!deviceConfig?.configured) return { ok: false, error: "Connect a BUSY Bar first" };
  return configureDevice(deviceConfig.url);
}

async function syncDeviceInputStream() {
  const { deviceConfig } = await chrome.storage.local.get("deviceConfig");
  if (deviceConfig?.configured) deviceInputStream.start(deviceConfig.url);
  else deviceInputStream.stop();
}

async function setModule(moduleId, enabled) {
  if (!(moduleId in MODULE_DEFINITIONS)) return { ok: false, error: "Unknown module" };
  const requestedState = Boolean(enabled);
  const previousConfig = moduleConfig;
  if (previousConfig[moduleId] === requestedState) return { ok: true, moduleConfig };
  moduleConfig = { ...moduleConfig, [moduleId]: requestedState };
  try {
    await chrome.storage.local.set({ moduleConfig });
    await syncProviderScripts();
    if (moduleId === "downloads" && requestedState) await syncDownloads();
    if (!requestedState && navigation.cardId === moduleId) navigation = { cardId: null, browseUntil: 0, controlMode: false };
    if (moduleId === "alarm") {
      if (!requestedState) {
        alarmClock.active = false;
        alarmClock.snoozeUntil = null;
        await chrome.alarms.clear(SNOOZE_ALARM_NAME);
        await silenceAlarm();
      }
      await scheduleDailyAlarm();
      await persistAlarmClock();
    }
    if (moduleId === "pomodoro" && !requestedState && pomodoro.running) {
      pomodoro = {
        ...pomodoro,
        running: false,
        paused: true,
        remainingSeconds: remainingPomodoroSeconds(pomodoro),
        endsAt: null,
      };
      await persistPomodoro();
    }
    await requestRender(true);
    return { ok: true, moduleConfig };
  } catch (error) {
    moduleConfig = previousConfig;
    await chrome.storage.local.set({ moduleConfig });
    try {
      await syncProviderScripts();
    } catch {
      // Preserve the original error while restoring as much prior state as possible.
    }
    return { ok: false, error: errorText(error), moduleConfig };
  }
}

async function syncProviderScripts() {
  if (!chrome.scripting?.getRegisteredContentScripts) return;
  const existing = await chrome.scripting.getRegisteredContentScripts();
  const wanted = [];
  for (const [id, definition] of Object.entries(MODULE_DEFINITIONS)) {
    if (!definition.origins || !moduleConfig[id]) continue;
    if (!await chrome.permissions.contains({ origins: definition.origins })) continue;
    wanted.push({
      id: `hub-provider-${id}`,
      matches: definition.origins,
      js: [PROVIDER_SCRIPT_FILE],
      runAt: "document_idle",
      persistAcrossSessions: true,
    });
  }
  const wantedIds = new Set(wanted.map((script) => script.id));
  const remove = existing.filter((script) => script.id.startsWith("hub-provider-") && !wantedIds.has(script.id)).map((script) => script.id);
  if (remove.length) await chrome.scripting.unregisterContentScripts({ ids: remove });
  const existingIds = new Set(existing.map((script) => script.id));
  const add = wanted.filter((script) => !existingIds.has(script.id));
  if (add.length) await chrome.scripting.registerContentScripts(add);
  for (const script of wanted) {
    const tabs = await chrome.tabs.query({ url: script.matches });
    for (const tab of tabs) {
      if (!Number.isInteger(tab.id)) continue;
      try {
        await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: [PROVIDER_SCRIPT_FILE] });
      } catch {
        // Restricted or still-loading tabs receive the registered script on navigation.
      }
    }
  }
}

async function ingestTeamsState(value, sender) {
  await initialize();
  const tabId = sender.tab?.id ?? value?.tabId ?? null;
  const frameId = sender.frameId ?? 0;
  const key = `${tabId ?? "unknown"}:${frameId}`;
  if (value?.type === "disconnected" || value?.connected === false) {
    tabStates.delete(key);
  } else {
    const previous = tabStates.get(key);
    tabStates.set(key, {
      ...normalizeTeamsState(value, previous),
      connected: true,
      tabId,
      frameId,
      windowId: sender.tab?.windowId ?? null,
      updatedAt: Date.now(),
    });
  }
  await requestRender();
  return { ok: true };
}

async function ingestProviderState(provider, value, sender) {
  await initialize();
  if (!MODULE_DEFINITIONS[provider]?.origins) return { ok: false, error: "Unknown provider" };
  providerStates[provider] = normalizeProviderState(provider, value, {
    tabId: sender.tab?.id ?? null,
    frameId: sender.frameId ?? 0,
    windowId: sender.tab?.windowId ?? null,
  });
  await chrome.storage.local.set({ providerSnapshot: providerStates });
  await requestRender();
  return { ok: true };
}

function normalizeProviderState(provider, value = {}, source = {}) {
  const common = {
    connected: value.connected !== false,
    tabId: source.tabId,
    frameId: source.frameId,
    windowId: source.windowId,
    updatedAt: Date.now(),
  };
  if (provider === "outlook") {
    const event = value.event ? {
      title: cleanText(value.event.title, 80) || "Calendar event",
      startAt: positiveNumber(value.event.startAt),
      endAt: positiveNumber(value.event.endAt),
      location: cleanText(value.event.location, 60),
      joinable: Boolean(value.event.joinable),
    } : null;
    return { ...common, event };
  }
  if (provider === "slack" || provider === "discord") {
    return {
      ...common,
      sender: cleanText(value.sender, 48),
      preview: cleanText(value.preview, 120),
      unreadCount: nonNegativeNumber(value.unreadCount) || 0,
      messageReceivedAt: positiveNumber(value.messageReceivedAt),
    };
  }
  return {
    ...common,
    title: cleanText(value.title, 100),
    artist: cleanText(value.artist, 80),
    playing: Boolean(value.playing),
    currentSeconds: nonNegativeNumber(value.currentSeconds) || 0,
    durationSeconds: nonNegativeNumber(value.durationSeconds) || 0,
    volume: clamp(Number(value.volume) || 0, 0, 1),
  };
}

async function syncDownloads() {
  if (!moduleConfig.downloads || !chrome.downloads) return;
  if (!await chrome.permissions.contains({ permissions: ["downloads"] })) return;
  const recent = await chrome.downloads.search({ limit: 8, orderBy: ["-startTime"] });
  downloadItems.clear();
  for (const item of recent) downloadItems.set(item.id, normalizeDownload(item));
  await persistDownloads();
}

async function ingestDownload(item) {
  if (!moduleConfig.downloads) return;
  downloadItems.set(item.id, normalizeDownload(item));
  await persistDownloads();
  await requestRender(true);
}

async function updateDownload(delta) {
  if (!moduleConfig.downloads) return;
  const previous = downloadItems.get(delta.id) || { id: delta.id };
  const next = { ...previous, updatedAt: Date.now() };
  for (const key of ["filename", "state", "paused", "error", "bytesReceived", "totalBytes", "endTime"]) {
    if (delta[key]?.current !== undefined) next[key] = delta[key].current;
  }
  if (delta.state?.current === "complete") next.completedAt = Date.now();
  downloadItems.set(delta.id, next);
  await persistDownloads();
  await requestRender(true);
}

function normalizeDownload(item) {
  return {
    id: item.id,
    filename: item.filename,
    state: item.state,
    paused: Boolean(item.paused),
    error: item.error || null,
    bytesReceived: Number(item.bytesReceived) || 0,
    totalBytes: Number(item.totalBytes) || 0,
    startTime: item.startTime || null,
    endTime: item.endTime || null,
    completedAt: item.state === "complete" ? Date.parse(item.endTime) || Date.now() : null,
    updatedAt: Date.now(),
  };
}

async function persistDownloads() {
  const snapshot = [...downloadItems.values()]
    .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))
    .slice(0, 12);
  await chrome.storage.local.set({ downloadSnapshot: snapshot });
}

async function handleDeviceInput(event) {
  const now = Date.now();
  if (now - lastInputAt < INPUT_DEBOUNCE_MS) return;
  lastInputAt = now;
  if (event.type === "encoder" && event.delta) {
    await rotate(event.delta);
    return;
  }
  if (event.type !== "button" || event.action !== "PRESS") return;
  if (event.button === "BACK") await goBack();
  if (event.button === "OK") await pressEncoder();
  if (event.button === "START") await primaryAction();
}

async function handleNavigation(action, delta = 1) {
  if (action === "previous") await rotate(-1);
  else if (action === "next") await rotate(1);
  else if (action === "back") await goBack();
  else if (action === "control") await pressEncoder();
  else if (action === "primary") await primaryAction();
  else return { ok: false, error: "Unknown action" };
  return { ok: true, navigation, activeCard };
}

async function rotate(delta) {
  const available = cards();
  if (!available.length) return;
  const selected = available.find((card) => card.id === navigation.cardId) || activeCard;
  if (navigation.controlMode && selected?.kind === "media") {
    const volume = clamp((selected.volume || 0) + (delta > 0 ? 0.05 : -0.05), 0, 1);
    await providerAction(selected, "volume", volume);
    return;
  }
  if (navigation.controlMode && selected?.kind === "pomodoro" && !selected.running) {
    pomodoro.durationMinutes = clamp(pomodoro.durationMinutes + (delta > 0 ? 5 : -5), 5, 120);
    pomodoro.remainingSeconds = pomodoro.durationMinutes * 60;
    await persistPomodoro();
    await requestRender(true);
    return;
  }
  const next = cycleCard(available, selected?.id, delta);
  navigation = { cardId: next?.id || null, browseUntil: Date.now() + MANUAL_BROWSE_MS, controlMode: false };
  previewCard = null;
  teamsPreview = null;
  await requestRender(true);
}

async function pressEncoder() {
  if (!navigation.cardId) {
    const first = cards()[0];
    if (!first) return;
    navigation = { cardId: first.id, browseUntil: Date.now() + MANUAL_BROWSE_MS, controlMode: false };
  } else {
    navigation = { ...navigation, browseUntil: Date.now() + MANUAL_BROWSE_MS, controlMode: !navigation.controlMode };
  }
  previewCard = null;
  teamsPreview = null;
  await requestRender(true);
}

async function goBack() {
  if (alarmClock.active) {
    await applyAlarmAction("dismiss");
    return;
  }
  previewCard = null;
  teamsPreview = null;
  navigation = { cardId: null, browseUntil: 0, controlMode: false };
  await requestRender(true);
}

async function primaryAction() {
  if (alarmClock.active) {
    await applyAlarmAction("snooze");
    return;
  }
  const teams = moduleConfig.teams ? bestTeamsState() : null;
  if (teams?.callState === "active") {
    await toggleTeamsMute(teams);
    return;
  }
  const card = activeCard || cards().find((item) => item.id === navigation.cardId);
  if (!card) return;
  if (card.kind === "pomodoro") await applyPomodoroAction(card.running ? "pause" : "start");
  else if (card.kind === "download" && card.item?.state === "complete") await openDownload(card.item.id);
  else if (card.kind === "media") await providerAction(card, "primary");
  else if (card.kind === "message" || card.kind === "calendar") await providerAction(card, "primary");
}

async function toggleTeamsMute(teams) {
  try {
    const result = await chrome.tabs.sendMessage(teams.tabId, { type: "toggle-teams-mute" }, { frameId: teams.frameId });
    await rememberButtonAction(result);
  } catch (error) {
    await rememberButtonAction({ ok: false, error: errorText(error) });
  }
}

async function providerAction(card, action, value) {
  if (!Number.isInteger(card.tabId)) return;
  try {
    const result = await chrome.tabs.sendMessage(card.tabId, { type: "hub-action", action, value }, { frameId: card.frameId || 0 });
    if (action === "primary") {
      if (Number.isInteger(card.windowId)) await chrome.windows.update(card.windowId, { focused: true });
      await chrome.tabs.update(card.tabId, { active: true });
    }
    await rememberButtonAction(result || { ok: true, action });
  } catch (error) {
    await rememberButtonAction({ ok: false, error: errorText(error) });
  }
}

async function openDownload(id) {
  try {
    await chrome.downloads.open(id);
    await rememberButtonAction({ ok: true, action: "open-download" });
  } catch (error) {
    await rememberButtonAction({ ok: false, error: errorText(error) });
  }
}

async function rememberButtonAction(result) {
  await chrome.storage.local.set({
    lastButtonAction: {
      ok: Boolean(result?.ok),
      action: result?.action || null,
      error: result?.error || null,
      updatedAt: Date.now(),
    },
  });
}

async function applyAlarmAction(action, value) {
  const now = Date.now();
  if (action === "configure") {
    alarmClock.time = normalizeAlarmTime(value?.time);
    alarmClock.enabled = Boolean(value?.enabled);
    if (!alarmClock.enabled) {
      alarmClock.active = false;
      alarmClock.snoozeUntil = null;
      await chrome.alarms.clear(SNOOZE_ALARM_NAME);
      await silenceAlarm();
    }
  } else if (action === "set-time") {
    alarmClock.time = normalizeAlarmTime(value);
  } else if (action === "enable") {
    alarmClock.enabled = Boolean(value);
    if (!alarmClock.enabled) {
      alarmClock.active = false;
      alarmClock.snoozeUntil = null;
      await chrome.alarms.clear(SNOOZE_ALARM_NAME);
      await silenceAlarm();
    }
  } else if (action === "snooze") {
    if (!alarmClock.active) return { ok: false, error: "Alarm is not ringing" };
    alarmClock.active = false;
    alarmClock.snoozeUntil = now + SNOOZE_MINUTES * 60_000;
    await chrome.alarms.create(SNOOZE_ALARM_NAME, { when: alarmClock.snoozeUntil });
    await silenceAlarm();
    await rememberButtonAction({ ok: true, action: "snooze" });
  } else if (action === "dismiss") {
    alarmClock.active = false;
    alarmClock.snoozeUntil = null;
    await chrome.alarms.clear(SNOOZE_ALARM_NAME);
    await silenceAlarm();
    await rememberButtonAction({ ok: true, action: "dismiss-alarm" });
  } else if (action === "preview") {
    alarmClock.active = true;
    alarmClock.triggeredAt = now;
  } else {
    return { ok: false, error: "Unknown alarm action" };
  }
  await scheduleDailyAlarm();
  await persistAlarmClock();
  await requestRender(true);
  return { ok: true, alarmClock };
}

async function triggerAlarm(name) {
  if (!moduleConfig.alarm || !alarmClock.enabled) return;
  alarmClock.active = true;
  alarmClock.triggeredAt = Date.now();
  if (name === SNOOZE_ALARM_NAME) alarmClock.snoozeUntil = null;
  await scheduleDailyAlarm();
  await persistAlarmClock();
  await requestRender(true);
}

async function scheduleDailyAlarm() {
  await chrome.alarms.clear(DAILY_ALARM_NAME);
  if (!moduleConfig.alarm || !alarmClock.enabled) {
    alarmClock.nextAt = null;
    return;
  }
  alarmClock.nextAt = nextAlarmAt(alarmClock.time);
  await chrome.alarms.create(DAILY_ALARM_NAME, { when: alarmClock.nextAt });
}

async function persistAlarmClock() {
  await chrome.storage.local.set({ alarmClockState: alarmClock });
}

async function soundAlarm(now = Date.now()) {
  if (now - lastAlarmSoundAt < ALARM_REPLAY_MS) return;
  const { deviceConfig } = await chrome.storage.local.get("deviceConfig");
  if (!deviceConfig?.configured) return;
  try {
    if (!alarmSoundReady) {
      await ensureAlarmSound(deviceConfig.url);
      alarmSoundReady = true;
    }
    await playAlarmSound(deviceConfig.url);
    lastAlarmSoundAt = now;
  } catch {
    alarmSoundReady = false;
  }
}

async function silenceAlarm() {
  lastAlarmSoundAt = 0;
  const { deviceConfig } = await chrome.storage.local.get("deviceConfig");
  if (!deviceConfig?.configured) return;
  try {
    await stopDeviceAudio(deviceConfig.url);
  } catch {
    // Stopping an already-finished sound is harmless.
  }
}

async function applyPomodoroAction(action, value) {
  const now = Date.now();
  if (action === "start") {
    const remaining = remainingPomodoroSeconds(pomodoro, now) || pomodoro.durationMinutes * 60;
    pomodoro = { ...pomodoro, running: true, paused: false, remainingSeconds: remaining, endsAt: now + remaining * 1_000, completedAt: null };
  } else if (action === "pause") {
    pomodoro = { ...pomodoro, running: false, paused: true, remainingSeconds: remainingPomodoroSeconds(pomodoro, now), endsAt: null };
  } else if (action === "reset") {
    pomodoro = { ...pomodoro, running: false, paused: false, remainingSeconds: pomodoro.durationMinutes * 60, endsAt: null, completedAt: null };
  } else if (action === "skip") {
    switchPomodoroPhase(now);
  } else if (action === "set-focus") {
    pomodoro.focusMinutes = clamp(Number(value) || 25, 5, 120);
    if (pomodoro.phase === "focus" && !pomodoro.running) pomodoro.durationMinutes = pomodoro.focusMinutes;
  } else if (action === "set-break") {
    pomodoro.breakMinutes = clamp(Number(value) || 5, 1, 60);
    if (pomodoro.phase === "break" && !pomodoro.running) pomodoro.durationMinutes = pomodoro.breakMinutes;
  } else {
    return { ok: false, error: "Unknown Pomodoro action" };
  }
  await persistPomodoro();
  await requestRender(true);
  return { ok: true, pomodoro: statusPomodoro() };
}

function switchPomodoroPhase(now, completedPhase = null) {
  const previous = completedPhase || pomodoro.phase;
  const phase = previous === "focus" ? "break" : "focus";
  const durationMinutes = phase === "break" ? pomodoro.breakMinutes : pomodoro.focusMinutes;
  pomodoro = {
    ...pomodoro,
    phase,
    durationMinutes,
    remainingSeconds: durationMinutes * 60,
    running: false,
    paused: false,
    endsAt: null,
    completedAt: completedPhase ? now : null,
    lastCompletedPhase: completedPhase,
    session: completedPhase === "break" ? pomodoro.session + 1 : pomodoro.session,
  };
}

async function persistPomodoro() {
  await chrome.storage.local.set({ pomodoroState: pomodoro });
}

async function tick() {
  if (!initialized) return;
  const now = Date.now();
  pruneStale(now);
  if (pomodoro.running && remainingPomodoroSeconds(pomodoro, now) <= 0) {
    const completedPhase = pomodoro.phase;
    switchPomodoroPhase(now, completedPhase);
    await persistPomodoro();
  }
  if (navigation.browseUntil && now >= navigation.browseUntil) navigation = { cardId: null, browseUntil: 0, controlMode: false };
  await requestRender();
}

function pruneStale(now) {
  for (const [key, state] of tabStates) {
    if (now - state.updatedAt > TAB_STALE_MS) tabStates.delete(key);
  }
  for (const [id, state] of Object.entries(providerStates)) {
    if (now - (state.updatedAt || 0) > TAB_STALE_MS) providerStates[id] = { ...state, connected: false };
  }
}

function requestRender(force = false) {
  renderRequested = renderRequested || force;
  if (renderPromise) return renderPromise;
  renderPromise = renderLoop().finally(() => {
    renderPromise = null;
  });
  return renderPromise;
}

async function renderLoop() {
  do {
    const force = renderRequested;
    renderRequested = false;
    await render(force);
  } while (renderRequested);
  return { ok: true, activeCard, activeScene };
}

async function render(force = false) {
  const now = Date.now();
  const { deviceConfig } = await chrome.storage.local.get("deviceConfig");
  const selection = selectScene(now);
  activeCard = selection.card || null;
  activeScene = selection.scene ? { kind: selection.scene.kind, accent: selection.scene.accent } : null;
  await chrome.storage.local.set({ lastHubStatus: { activeCard, activeScene, updatedAt: now } });
  if (!deviceConfig?.configured) return;
  try {
    if (!selection.scene) {
      if (!deviceReleased) await safeClear(deviceConfig.url, APPLICATION_NAME);
      resetRenderState(true);
    } else {
      if (lastSceneKind && selection.scene.kind !== lastSceneKind) {
        await safeClear(deviceConfig.url, APPLICATION_NAME);
        lastSceneFingerprint = null;
      }
      const fingerprint = JSON.stringify(selection.scene.request);
      if (force || fingerprint !== lastSceneFingerprint || now - lastRenderAt >= REDRAW_MS) {
        await drawDeviceScene(deviceConfig.url, selection.scene.request);
        lastSceneFingerprint = fingerprint;
        lastRenderAt = now;
      }
      lastSceneKind = selection.scene.kind;
      deviceReleased = false;
      if (activeCard?.kind === "alarm" && activeCard.active) await soundAlarm(now);
    }
    await chrome.storage.local.set({ deviceStatus: { connected: true, updatedAt: Date.now(), error: null } });
  } catch (error) {
    deviceReleased = false;
    await chrome.storage.local.set({ deviceStatus: { connected: false, updatedAt: Date.now(), error: errorText(error) } });
  }
}

function selectScene(now) {
  const alarmCard = cards(now).find((card) => card.kind === "alarm");
  if (alarmCard?.active) return hubSelection(alarmCard, now);
  const teams = teamsPreview || (moduleConfig.teams ? bestTeamsState(now) : null);
  if (teams) {
    const wrapped = { teams: { ...teams, isFresh: true, hasFreshMessage: fresh(teams.messageReceivedAt, now, MESSAGE_FRESH_MS) } };
    if (shouldUseTeamsScene(wrapped)) return { card: { id: "teams", kind: "teams", title: "Teams", state: wrapped.teams }, scene: buildTeamsScene(wrapped, now) };
  }
  if (previewCard) return { card: previewCard, scene: buildHubScene(previewCard, now, { controlMode: navigation.controlMode }) };
  const available = cards(now);
  const calendar = available.find((card) => card.kind === "calendar" && card.event?.startAt && card.event.startAt - now <= CALENDAR_ALERT_MS && card.event.startAt - now > -60_000);
  if (calendar) return hubSelection(calendar, now);
  const message = available.find((card) => card.kind === "message" && fresh(card.messageReceivedAt, now, MESSAGE_FRESH_MS));
  if (message) return hubSelection(message, now);
  const download = available.find((card) => card.kind === "download" && card.item && (card.item.state === "in_progress" || fresh(card.item.completedAt, now, ALERT_FRESH_MS)));
  if (download) return hubSelection(download, now);
  if (pomodoro.completedAt && fresh(pomodoro.completedAt, now, ALERT_FRESH_MS)) {
    const card = available.find((item) => item.kind === "pomodoro");
    if (card) return hubSelection({ ...card, title: `${String(pomodoro.lastCompletedPhase || "focus").toUpperCase()} DONE`, subtitle: card.phase === "break" ? "START BREAK" : "START FOCUS" }, now);
  }
  if (navigation.cardId && navigation.browseUntil > now) {
    const card = available.find((item) => item.id === navigation.cardId);
    if (card) return hubSelection(card, now);
  }
  const focus = available.find((card) => card.kind === "pomodoro" && card.running);
  if (focus) return hubSelection(focus, now);
  const media = available.find((card) => card.kind === "media" && card.playing);
  if (media) return hubSelection(media, now);
  return { card: null, scene: null };
}

function hubSelection(card, now) {
  return { card, scene: buildHubScene(card, now, { controlMode: navigation.controlMode }) };
}

function cards(now = Date.now()) {
  return buildAmbientCards({
    modules: moduleConfig,
    alarm: alarmClock,
    pomodoro,
    downloads: [...downloadItems.values()],
    providers: providerStates,
    now,
  });
}

function bestTeamsState(now = Date.now()) {
  return [...tabStates.values()]
    .filter((state) => state.connected && now - state.updatedAt <= TAB_STALE_MS)
    .sort((a, b) => teamsScore(b, now) - teamsScore(a, now) || b.updatedAt - a.updatedAt)[0] || null;
}

function teamsScore(state, now) {
  if (state.callState === "incoming") return 100;
  if (state.isSharing) return 90;
  if (state.callState === "active") return 80;
  if (fresh(state.messageReceivedAt, now, MESSAGE_FRESH_MS)) return 70;
  return 0;
}

function normalizeTeamsState(value = {}, previous = null) {
  const callState = oneOf(value.callState, ["idle", "incoming", "active"], "idle");
  let callerName = cleanText(value.callerName, 48);
  if (callState === "active" && !callerName) callerName = previous?.callerName || null;
  if (callState === "idle") callerName = null;
  return {
    type: "state",
    presence: oneOf(value.presence, ["unknown", "available", "away", "busy", "dnd", "offline"], "unknown"),
    callState,
    isMuted: Boolean(value.isMuted),
    isSharing: Boolean(value.isSharing),
    cameraOn: typeof value.cameraOn === "boolean" ? value.cameraOn : null,
    callerName,
    callStartedAt: positiveNumber(value.callStartedAt),
    durationSeconds: nonNegativeNumber(value.durationSeconds) || 0,
    unreadCount: nonNegativeNumber(value.unreadCount) || 0,
    messageReceivedAt: positiveNumber(value.messageReceivedAt),
    messageSender: cleanText(value.messageSender, 48),
    messagePreview: cleanText(value.messagePreview, 120),
    source: cleanText(value.source, 24) || "teams-web",
  };
}

function defaultPomodoro() {
  return {
    phase: "focus",
    focusMinutes: 25,
    breakMinutes: 5,
    durationMinutes: 25,
    remainingSeconds: 25 * 60,
    running: false,
    paused: false,
    endsAt: null,
    completedAt: null,
    lastCompletedPhase: null,
    session: 1,
  };
}

function defaultAlarmClock() {
  return {
    enabled: false,
    time: "07:00",
    label: "GOOD MORNING",
    active: false,
    triggeredAt: null,
    snoozeUntil: null,
    nextAt: null,
  };
}

function normalizeAlarmClock(value = {}) {
  return {
    ...defaultAlarmClock(),
    ...value,
    enabled: Boolean(value.enabled),
    active: Boolean(value.active),
    time: normalizeAlarmTime(value.time),
    triggeredAt: positiveNumber(value.triggeredAt),
    snoozeUntil: positiveNumber(value.snoozeUntil),
    nextAt: positiveNumber(value.nextAt),
  };
}

function normalizeAlarmTime(value) {
  const match = String(value || "").match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return "07:00";
  const hours = clamp(Number(match[1]), 0, 23);
  const minutes = clamp(Number(match[2]), 0, 59);
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
}

function nextAlarmAt(time, now = Date.now()) {
  const [hours, minutes] = normalizeAlarmTime(time).split(":").map(Number);
  const next = new Date(now);
  next.setHours(hours, minutes, 0, 0);
  if (next.getTime() <= now + 1_000) next.setDate(next.getDate() + 1);
  return next.getTime();
}

function normalizePomodoro(value = {}) {
  const base = defaultPomodoro();
  const phase = value.phase === "break" ? "break" : "focus";
  const focusMinutes = clamp(Number(value.focusMinutes) || base.focusMinutes, 5, 120);
  const breakMinutes = clamp(Number(value.breakMinutes) || base.breakMinutes, 1, 60);
  const durationMinutes = clamp(Number(value.durationMinutes) || (phase === "break" ? breakMinutes : focusMinutes), 1, 120);
  return {
    ...base,
    ...value,
    phase,
    focusMinutes,
    breakMinutes,
    durationMinutes,
    remainingSeconds: Math.max(0, Number(value.remainingSeconds) || durationMinutes * 60),
    running: Boolean(value.running),
    paused: Boolean(value.paused),
    endsAt: positiveNumber(value.endsAt),
    session: Math.max(1, Number(value.session) || 1),
  };
}

function statusPomodoro(now = Date.now()) {
  return { ...pomodoro, remainingSeconds: remainingPomodoroSeconds(pomodoro, now) };
}

function handleTabRemoved(tabId) {
  for (const key of tabStates.keys()) {
    if (key.startsWith(`${tabId}:`)) tabStates.delete(key);
  }
  for (const [id, state] of Object.entries(providerStates)) {
    if (state.tabId === tabId) providerStates[id] = { ...state, connected: false, updatedAt: Date.now() };
  }
  void requestRender(true);
}

async function safeClear(deviceUrl, applicationName) {
  try {
    await clearDeviceScene(deviceUrl, fetch, applicationName);
  } catch {
    // Clearing a scene that already expired is harmless.
  }
}

function resetRenderState(released = false) {
  deviceReleased = released;
  lastSceneFingerprint = null;
  lastSceneKind = null;
  lastRenderAt = 0;
}

function respond(promise, sendResponse) {
  Promise.resolve(promise).then(sendResponse).catch((error) => sendResponse({ ok: false, error: errorText(error) }));
}

function fresh(timestamp, now, duration) {
  return Boolean(timestamp && now - timestamp >= 0 && now - timestamp < duration);
}

function oneOf(value, values, fallback) {
  const normalized = String(value || "").toLowerCase();
  return values.includes(normalized) ? normalized : fallback;
}

function positiveNumber(value) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : null;
}

function nonNegativeNumber(value) {
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number : null;
}

function cleanText(value, maxLength) {
  if (value == null) return null;
  const text = String(value).replace(/[^\x20-\x7E]/g, "?").replace(/\s+/g, " ").trim();
  return text ? text.slice(0, maxLength) : null;
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function errorText(error) {
  return String(error?.message || error || "Unknown error").slice(0, 180);
}
