export const MODULE_DEFINITIONS = Object.freeze({
  teams: { label: "Teams", category: "core", core: true },
  alarm: { label: "Alarm clock", category: "core", core: true },
  pomodoro: { label: "Focus timer", category: "core", core: true },
  downloads: { label: "Downloads", category: "core", core: true, permission: "downloads" },
  outlook: {
    label: "Outlook Calendar",
    category: "calendar",
    origins: ["https://outlook.office.com/*", "https://outlook.office365.com/*"],
  },
  slack: { label: "Slack", category: "messages", origins: ["https://app.slack.com/*"] },
  discord: { label: "Discord", category: "messages", origins: ["https://discord.com/*"] },
  spotify: { label: "Spotify", category: "media", origins: ["https://open.spotify.com/*"] },
  youtubeMusic: { label: "YouTube Music", category: "media", origins: ["https://music.youtube.com/*"] },
  tidal: { label: "TIDAL", category: "media", origins: ["https://listen.tidal.com/*"] },
});

export const DEFAULT_MODULES = Object.freeze({
  teams: true,
  alarm: true,
  pomodoro: true,
  downloads: false,
  outlook: false,
  slack: false,
  discord: false,
  spotify: false,
  youtubeMusic: false,
  tidal: false,
});

export function mergeModuleConfig(value) {
  const result = { ...DEFAULT_MODULES };
  for (const id of Object.keys(result)) {
    if (typeof value?.[id] === "boolean") result[id] = value[id];
  }
  return result;
}

export function buildAmbientCards({ modules, alarm, pomodoro, downloads = [], providers = {}, now = Date.now() }) {
  const enabled = mergeModuleConfig(modules);
  const cards = [];
  if (enabled.alarm) cards.push(alarmCard(alarm, now));
  if (enabled.pomodoro) cards.push(pomodoroCard(pomodoro, now));
  if (enabled.outlook) cards.push(calendarCard(providers.outlook));
  if (enabled.downloads) cards.push(downloadCard(downloads));
  for (const id of ["slack", "discord"]) {
    if (enabled[id]) cards.push(messageCard(id, providers[id]));
  }
  for (const id of ["spotify", "youtubeMusic", "tidal"]) {
    if (enabled[id]) cards.push(mediaCard(id, providers[id]));
  }
  return cards;
}

function alarmCard(value = {}, now) {
  return {
    id: "alarm",
    kind: "alarm",
    title: value.active ? "WAKE UP" : "ALARM",
    subtitle: value.active ? "START TO SNOOZE" : value.enabled && value.nextAt > now ? `NEXT ${formatClock(value.nextAt)}` : "OFF",
    label: value.label || "GOOD MORNING",
    active: Boolean(value.active),
    enabled: Boolean(value.enabled),
    nextAt: Number(value.nextAt) || null,
    snoozeUntil: Number(value.snoozeUntil) || null,
    time: value.time || "07:00",
  };
}

export function cycleCard(cards, currentId, delta) {
  if (!cards.length) return null;
  const current = Math.max(0, cards.findIndex((card) => card.id === currentId));
  const direction = delta < 0 ? -1 : 1;
  return cards[(current + direction + cards.length) % cards.length];
}

export function remainingPomodoroSeconds(pomodoro, now = Date.now()) {
  if (!pomodoro?.running || !pomodoro.endsAt) return Math.max(0, Number(pomodoro?.remainingSeconds) || Number(pomodoro?.durationMinutes || 25) * 60);
  return Math.max(0, Math.ceil((pomodoro.endsAt - now) / 1_000));
}

function pomodoroCard(value = {}, now) {
  const durationMinutes = clamp(Number(value.durationMinutes) || 25, 5, 120);
  const remainingSeconds = remainingPomodoroSeconds({ ...value, durationMinutes }, now);
  return {
    id: "pomodoro",
    kind: "pomodoro",
    title: value.phase === "break" ? "BREAK" : "FOCUS",
    subtitle: value.running ? "RUNNING" : value.paused ? "PAUSED" : "READY",
    running: Boolean(value.running),
    paused: Boolean(value.paused),
    phase: value.phase === "break" ? "break" : "focus",
    durationMinutes,
    remainingSeconds,
    progress: clamp(1 - remainingSeconds / (durationMinutes * 60), 0, 1),
    session: Math.max(1, Number(value.session) || 1),
  };
}

function calendarCard(value = {}) {
  const event = value.event || null;
  return {
    id: "outlook",
    kind: "calendar",
    title: event?.title || "OUTLOOK",
    subtitle: event ? "NEXT MEETING" : "NO EVENTS",
    event,
    connected: Boolean(value.connected),
    tabId: value.tabId,
    frameId: value.frameId,
    windowId: value.windowId,
  };
}

function downloadCard(items) {
  const item = [...items].sort((a, b) => downloadRank(b) - downloadRank(a) || (b.updatedAt || 0) - (a.updatedAt || 0))[0] || null;
  return {
    id: "downloads",
    kind: "download",
    title: item?.filename || "DOWNLOADS",
    subtitle: item ? downloadStatus(item) : "ALL CLEAR",
    item,
  };
}

function messageCard(id, value = {}) {
  return {
    id,
    kind: "message",
    provider: id,
    title: value.sender || MODULE_DEFINITIONS[id].label,
    subtitle: value.preview || (value.connected ? "NO NEW MESSAGES" : "WEB APP CLOSED"),
    unreadCount: Math.max(0, Number(value.unreadCount) || 0),
    messageReceivedAt: Number(value.messageReceivedAt) || null,
    connected: Boolean(value.connected),
    tabId: value.tabId,
    frameId: value.frameId,
    windowId: value.windowId,
  };
}

function mediaCard(id, value = {}) {
  return {
    id,
    kind: "media",
    provider: id,
    title: value.title || MODULE_DEFINITIONS[id].label,
    subtitle: value.artist || (value.connected ? "NOT PLAYING" : "WEB PLAYER CLOSED"),
    playing: Boolean(value.playing),
    currentSeconds: Math.max(0, Number(value.currentSeconds) || 0),
    durationSeconds: Math.max(0, Number(value.durationSeconds) || 0),
    volume: clamp(Number(value.volume) || 0, 0, 1),
    connected: Boolean(value.connected),
    tabId: value.tabId,
    frameId: value.frameId,
    windowId: value.windowId,
  };
}

function downloadRank(item) {
  if (item.state === "in_progress") return 3;
  if (item.state === "complete") return 2;
  return 1;
}

function downloadStatus(item) {
  if (item.error) return "FAILED";
  if (item.state === "complete") return "COMPLETE";
  if (item.paused) return "PAUSED";
  return "DOWNLOADING";
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function formatClock(timestamp) {
  return new Date(timestamp).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }).toUpperCase();
}
