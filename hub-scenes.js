const TIMEOUT_SECONDS = 15;

const C = Object.freeze({
  black: "#000000FF",
  white: "#FFFFFFFF",
  ink: "#070A12FF",
  navy: "#0C1020FF",
  dim: "#5F687AFF",
  rail: "#252C3DFF",
  violet: "#8B5CFFFF",
  violetDark: "#3D237CFF",
  cyan: "#28D7F2FF",
  cyanDark: "#07576EFF",
  green: "#8DE04FFF",
  greenDark: "#315E1BFF",
  amber: "#FFB224FF",
  amberDark: "#7B4600FF",
  red: "#FF4564FF",
  redDark: "#7C1E35FF",
  discord: "#7689FFFF",
  slack: "#E65A9CFF",
  spotify: "#1ED760FF",
  youtube: "#FF3556FF",
  tidal: "#68E4FFFF",
});

export function buildHubScene(card, now = Date.now(), options = {}) {
  if (!card) return null;
  if (card.kind === "alarm") return alarmScene(card, options);
  if (card.kind === "pomodoro") return pomodoroScene(card, options);
  if (card.kind === "calendar") return calendarScene(card, now, options);
  if (card.kind === "download") return downloadScene(card, options);
  if (card.kind === "message") return messageScene(card, options);
  if (card.kind === "media") return mediaScene(card, options);
  return genericScene(card, options);
}

function alarmScene(card, options) {
  const accent = card.active ? C.amber : C.cyan;
  const dark = card.active ? C.amberDark : C.cyanDark;
  const clock = card.active ? "WAKE UP" : card.enabled && card.nextAt ? timeOf(card.nextAt) : "ALARM OFF";
  const elements = [
    ...frontShell(accent, dark),
    text("front-kicker", "front", card.active ? "ALARM RINGING" : card.label, 9, 1, card.active ? C.white : C.dim, "tiny", "top_left"),
    text("front-main", "front", clock, 9, 8, accent, clock.length > 9 ? "condensed" : "normal", "top_left"),
    ...backShell("ALARM", card.active ? "RINGING" : card.enabled ? "ARMED" : "OFF", accent),
    text("back-main", "back", clock, 80, 37, C.white, "extra_large", "center"),
    text("back-detail", "back", card.active ? "START  SNOOZE 9 MIN" : card.label, 80, 58, accent, "small", "center"),
    text("back-left", "back", card.active ? "BACK  DISMISS" : "TURN  BROWSE", 8, 76, C.dim, "tiny", "bottom_left"),
    text("back-right", "back", card.active ? "START  SNOOZE" : controlHint(options), 152, 76, C.dim, "tiny", "bottom_right"),
  ];
  return scene("hub-alarm", accent, card.active ? 99 : 29, elements, card.active ? C.red : null);
}

function pomodoroScene(card, options) {
  const accent = card.phase === "break" ? C.green : C.violet;
  const dark = card.phase === "break" ? C.greenDark : C.violetDark;
  const clock = duration(card.remainingSeconds);
  const action = card.running ? "START  PAUSE" : "START  BEGIN";
  return scene("hub-pomodoro", accent, 34, [
    ...frontShell(accent, dark),
    text("front-kicker", "front", `${card.title}  ${card.subtitle}`, 9, 1, accent, "tiny", "top_left"),
    text("front-main", "front", clock, 9, 7, C.white, "normal", "top_left"),
    ...progress("front-progress", "front", 9, 15, 61, card.progress, accent, 1),
    ...backShell("POMODORO", card.subtitle, accent),
    text("back-main", "back", clock, 80, 34, C.white, "extra_large", "center"),
    text("back-detail", "back", `${card.title} SESSION ${card.session}`, 80, 56, accent, "small", "center"),
    ...progress("back-progress", "back", 16, 65, 128, card.progress, accent),
    text("back-left", "back", action, 8, 76, C.dim, "tiny", "bottom_left"),
    text("back-right", "back", controlHint(options), 152, 76, C.dim, "tiny", "bottom_right"),
  ]);
}

function calendarScene(card, now, options) {
  const event = card.event;
  const deltaSeconds = event?.startAt ? Math.round((event.startAt - now) / 1_000) : null;
  const urgent = deltaSeconds !== null && deltaSeconds <= 5 * 60;
  const accent = urgent ? C.amber : C.violet;
  const dark = urgent ? C.amberDark : C.violetDark;
  const countdown = event ? relativeStart(deltaSeconds) : "NO EVENTS";
  return scene("hub-calendar", accent, urgent ? 72 : 30, [
    ...frontShell(accent, dark),
    scrollingText("front-title", "front", card.title, 9, 2, C.white, "tiny", "top_left", 61),
    text("front-main", "front", countdown, 9, 8, accent, countdown.length > 11 ? "condensed" : "normal", "top_left"),
    ...backShell("OUTLOOK", event ? timeOf(event.startAt) : "CALENDAR", accent),
    scrollingText("back-title", "back", card.title, 80, 31, C.white, "extra_large", "center", 144),
    text("back-countdown", "back", countdown, 80, 54, accent, "small", "center"),
    text("back-location", "back", event?.location || (card.connected ? "OUTLOOK WEB" : "OPEN OUTLOOK WEB"), 80, 65, C.dim, "tiny", "center"),
    text("back-left", "back", event?.joinable ? "START  JOIN" : "TURN  EVENTS", 8, 76, C.dim, "tiny", "bottom_left"),
    text("back-right", "back", controlHint(options), 152, 76, C.dim, "tiny", "bottom_right"),
  ], urgent ? accent : null);
}

function downloadScene(card, options) {
  const item = card.item;
  const failed = Boolean(item?.error);
  const complete = item?.state === "complete";
  const accent = failed ? C.red : complete ? C.green : C.cyan;
  const dark = failed ? C.redDark : complete ? C.greenDark : C.cyanDark;
  const fraction = downloadFraction(item);
  const percent = item ? `${Math.round(fraction * 100)}%` : "CLEAR";
  return scene("hub-download", accent, complete || failed ? 62 : 32, [
    ...frontShell(accent, dark),
    scrollingText("front-title", "front", basename(card.title), 9, 2, C.white, "tiny", "top_left", 61),
    text("front-main", "front", failed ? "FAILED" : complete ? "DONE" : percent, 9, 8, accent, "normal", "top_left"),
    ...progress("front-progress", "front", 9, 15, 61, fraction, accent, 1),
    ...backShell("DOWNLOADS", card.subtitle, accent),
    scrollingText("back-title", "back", basename(card.title), 80, 31, C.white, "extra_large", "center", 144),
    text("back-detail", "back", item ? `${formatBytes(item.bytesReceived)} / ${formatBytes(item.totalBytes)}` : "NO RECENT DOWNLOADS", 80, 55, accent, "small", "center"),
    ...progress("back-progress", "back", 16, 65, 128, fraction, accent),
    text("back-left", "back", complete ? "START  OPEN" : "TURN  BROWSE", 8, 76, C.dim, "tiny", "bottom_left"),
    text("back-right", "back", controlHint(options), 152, 76, C.dim, "tiny", "bottom_right"),
  ], complete || failed ? accent : null);
}

function messageScene(card, options) {
  const accent = card.provider === "slack" ? C.slack : C.discord;
  const dark = card.provider === "slack" ? "#692247FF" : "#303A88FF";
  const provider = card.provider === "slack" ? "SLACK" : "DISCORD";
  return scene(`hub-${card.provider}`, accent, card.messageReceivedAt ? 68 : 28, [
    ...frontShell(accent, dark),
    scrollingText("front-title", "front", card.title, 9, 2, C.white, "tiny", "top_left", 61),
    scrollingText("front-preview", "front", card.subtitle, 9, 9, accent, "tiny", "top_left", 61),
    ...backShell(provider, card.unreadCount ? `${card.unreadCount} UNREAD` : "MESSAGES", accent),
    scrollingText("back-title", "back", card.title, 80, 30, C.white, "extra_large", "center", 144),
    scrollingText("back-preview", "back", card.subtitle, 80, 55, accent, "small", "center", 144),
    text("back-left", "back", "START  OPEN", 8, 76, C.dim, "tiny", "bottom_left"),
    text("back-right", "back", controlHint(options), 152, 76, C.dim, "tiny", "bottom_right"),
  ], card.messageReceivedAt ? accent : null);
}

function mediaScene(card, options) {
  const palette = {
    spotify: [C.spotify, "#0B5C2AFF", "SPOTIFY"],
    youtubeMusic: [C.youtube, C.redDark, "YOUTUBE MUSIC"],
    tidal: [C.tidal, "#185C68FF", "TIDAL"],
  };
  const [accent, dark, provider] = palette[card.provider] || [C.cyan, C.cyanDark, "MEDIA"];
  const fraction = card.durationSeconds ? card.currentSeconds / card.durationSeconds : 0;
  return scene(`hub-${card.provider}`, accent, card.playing ? 31 : 27, [
    ...frontShell(accent, dark),
    scrollingText("front-title", "front", card.title, 9, 2, C.white, "tiny", "top_left", 61),
    scrollingText("front-artist", "front", card.subtitle, 9, 9, card.playing ? accent : C.dim, "tiny", "top_left", 61),
    ...progress("front-progress", "front", 9, 15, 61, fraction, accent, 1),
    ...backShell(provider, card.playing ? "PLAYING" : "PAUSED", accent),
    scrollingText("back-title", "back", card.title, 80, 29, C.white, "extra_large", "center", 144),
    scrollingText("back-artist", "back", card.subtitle, 80, 52, accent, "small", "center", 144),
    text("back-time", "back", `${duration(card.currentSeconds)} / ${duration(card.durationSeconds)}`, 80, 64, C.dim, "tiny", "center"),
    ...progress("back-progress", "back", 16, 69, 128, fraction, accent),
    text("back-left", "back", "START  PLAY/PAUSE", 8, 76, C.dim, "tiny", "bottom_left"),
    text("back-right", "back", options.controlMode ? "TURN  VOLUME" : controlHint(options), 152, 76, C.dim, "tiny", "bottom_right"),
  ]);
}

function genericScene(card, options) {
  return scene("hub-generic", C.cyan, 25, [
    ...frontShell(C.cyan, C.cyanDark),
    scrollingText("front-title", "front", card.title || "BUSY HUB", 9, 2, C.white, "tiny", "top_left", 61),
    scrollingText("front-subtitle", "front", card.subtitle || "READY", 9, 9, C.cyan, "tiny", "top_left", 61),
    ...backShell("BUSY HUB", "READY", C.cyan),
    text("back-main", "back", card.title || "READY", 80, 38, C.white, "extra_large", "center"),
    text("back-left", "back", "TURN  BROWSE", 8, 76, C.dim, "tiny", "bottom_left"),
    text("back-right", "back", controlHint(options), 152, 76, C.dim, "tiny", "bottom_right"),
  ]);
}

function frontShell(accent, dark) {
  return [
    rect("front-bg", "front", 0, 0, 72, 16, C.navy),
    gradient("front-accent", "front", 0, 0, 4, 16, [accent, dark]),
  ];
}

function backShell(title, status, accent) {
  return [
    rect("back-bg", "back", 0, 0, 160, 80, C.black),
    gradient("back-accent", "back", 0, 0, 6, 80, [accent, C.black]),
    text("back-header", "back", title, 12, 8, C.white, "small", "mid_left"),
    text("back-status", "back", status, 152, 8, accent, "small", "mid_right"),
    rect("back-rule", "back", 12, 14, 140, 1, C.rail),
  ];
}

function scene(kind, accent, priority, elements, ledColor = null) {
  const request = { application_name: "browser_buddy", priority, elements };
  if (ledColor) request.led_notification_color = ledColor;
  return { kind, accent, request };
}

function progress(id, display, x, y, width, value, color, height = 2) {
  const clamped = clamp(Number(value) || 0, 0, 1);
  return [
    rect(`${id}-track`, display, x, y, width, height, C.rail),
    rect(`${id}-fill`, display, x, y, Math.max(1, Math.round(width * clamped)), height, color),
  ];
}

function text(id, display, value, x, y, color, font, align = "center") {
  return {
    id,
    timeout: TIMEOUT_SECONDS,
    type: "text",
    text: printable(value),
    x,
    y,
    font,
    color,
    align,
    display,
  };
}

function scrollingText(id, display, value, x, y, color, font, align, width) {
  return {
    ...text(id, display, value, x, y, color, font, align),
    width,
    scroll_rate: 900,
    scroll_start_delay: 1_200,
    scroll_repeat_delay: 2_500,
  };
}

function rect(id, display, x, y, width, height, color) {
  return {
    id,
    timeout: TIMEOUT_SECONDS,
    type: "rectangle",
    x,
    y,
    align: "top_left",
    width,
    height,
    fill: "solid",
    fill_colors: [color],
    border_width: 0,
    display,
  };
}

function gradient(id, display, x, y, width, height, colors) {
  return {
    ...rect(id, display, x, y, width, height, colors[0]),
    fill: "gradient_v",
    fill_colors: colors,
  };
}

function relativeStart(seconds) {
  if (seconds == null) return "NO EVENTS";
  if (seconds < -60) return "IN PROGRESS";
  if (seconds <= 0) return "STARTING NOW";
  if (seconds < 60) return "IN <1 MIN";
  if (seconds < 3_600) return `IN ${Math.ceil(seconds / 60)} MIN`;
  const hours = Math.floor(seconds / 3_600);
  const mins = Math.ceil((seconds % 3_600) / 60);
  return `IN ${hours}H ${mins}M`;
}

function timeOf(timestamp) {
  if (!timestamp) return "CALENDAR";
  return new Date(timestamp).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }).toUpperCase();
}

function duration(seconds) {
  const total = Math.max(0, Math.floor(Number(seconds) || 0));
  const minutes = Math.floor(total / 60);
  const rest = total % 60;
  return `${String(minutes).padStart(2, "0")}:${String(rest).padStart(2, "0")}`;
}

function downloadFraction(item) {
  if (!item) return 0;
  if (item.state === "complete") return 1;
  return item.totalBytes > 0 ? clamp(item.bytesReceived / item.totalBytes, 0, 1) : 0;
}

function formatBytes(value) {
  const bytes = Math.max(0, Number(value) || 0);
  if (bytes < 1_024) return `${bytes} B`;
  if (bytes < 1_048_576) return `${Math.round(bytes / 1_024)} KB`;
  if (bytes < 1_073_741_824) return `${(bytes / 1_048_576).toFixed(1)} MB`;
  return `${(bytes / 1_073_741_824).toFixed(1)} GB`;
}

function basename(value) {
  const parts = String(value || "DOWNLOADS").split(/[\\/]/);
  return parts.at(-1) || "DOWNLOADS";
}

function controlHint(options) {
  return options.controlMode ? "BACK  DONE" : "PRESS  CONTROL";
}

function printable(value) {
  return String(value || " ").replace(/[^\x20-\x7E]/g, "?").replace(/\s+/g, " ").slice(0, 80) || " ";
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}
