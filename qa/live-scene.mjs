import { buildTeamsScene } from "../display-scenes.js";
import { buildHubScene } from "../hub-scenes.js";
import { clearDeviceScene, drawDeviceScene } from "../device-client.js";

const sceneId = process.argv[2] || "clock";
const deviceUrl = process.argv[3] || "http://10.0.4.20/api";
const now = Date.now();

for (const legacyName of ["busy_browser_buddy", "busy_browser_hub", "teams_bridge"]) {
  await clearDeviceScene(deviceUrl, fetch, legacyName).catch(() => {});
}

if (sceneId === "clock") {
  await clearDeviceScene(deviceUrl);
  console.log("clock");
  process.exit(0);
}

const teamsStates = {
  "teams-incoming": { callState: "incoming", callerName: "Sarah Chen", presence: "busy" },
  "teams-incoming-long": { callState: "incoming", callerName: "Christopher Martinez", presence: "busy" },
  "teams-live": { callState: "active", callerName: "Sarah Chen", isMuted: false, durationSeconds: 754, presence: "busy" },
  "teams-live-hour": { callState: "active", callerName: "Christopher Martinez", isMuted: false, durationSeconds: 3_754, presence: "busy" },
  "teams-muted": { callState: "active", callerName: "Sarah Chen", isMuted: true, durationSeconds: 754, presence: "busy" },
  "teams-sharing": { callState: "active", callerName: "Sarah Chen", isSharing: true, durationSeconds: 754, presence: "dnd" },
  "teams-message": { callState: "idle", unreadCount: 3, messageSender: "Sarah Chen", messagePreview: "Can you join the 3pm sync?", messageReceivedAt: now },
  "teams-message-long": { callState: "idle", unreadCount: 42, messageSender: "Christopher Martinez", messagePreview: "Can you review the launch checklist before the meeting?", messageReceivedAt: now },
};
const hubCards = {
  generic: { id: "generic", kind: "generic", title: "BROWSER BUDDY", subtitle: "READY" },
  alarm: { id: "alarm", kind: "alarm", title: "WAKE UP", subtitle: "START TO SNOOZE", label: "GOOD MORNING", active: true },
  "alarm-armed": { id: "alarm", kind: "alarm", title: "ALARM", subtitle: "NEXT 7:00 AM", label: "GOOD MORNING", active: false, enabled: true, nextAt: now + 3 * 60 * 60_000 },
  "alarm-off": { id: "alarm", kind: "alarm", title: "ALARM", subtitle: "OFF", label: "GOOD MORNING", active: false, enabled: false },
  focus: { id: "pomodoro", kind: "pomodoro", title: "FOCUS", subtitle: "RUNNING", phase: "focus", remainingSeconds: 1476, progress: 0.016, session: 1, running: true },
  "focus-paused": { id: "pomodoro", kind: "pomodoro", title: "FOCUS", subtitle: "PAUSED", phase: "focus", remainingSeconds: 754, progress: 0.5, session: 4, running: false, paused: true },
  "focus-ready": { id: "pomodoro", kind: "pomodoro", title: "FOCUS", subtitle: "READY", phase: "focus", remainingSeconds: 1500, progress: 0, session: 1, running: false },
  break: { id: "pomodoro", kind: "pomodoro", title: "BREAK", subtitle: "RUNNING", phase: "break", remainingSeconds: 276, progress: 0.08, session: 1, running: true },
  calendar: { id: "outlook", kind: "calendar", title: "PRODUCT DESIGN SYNC", event: { startAt: now + 8 * 60_000, location: "TEAMS", joinable: true }, connected: true },
  "calendar-soon": { id: "outlook", kind: "calendar", title: "Quarterly business review with leadership", event: { startAt: now + 30_000, location: "ROOM 42", joinable: true }, connected: true },
  "calendar-starting": { id: "outlook", kind: "calendar", title: "Weekly launch meeting", event: { startAt: now - 30_000, location: "TEAMS", joinable: true }, connected: true },
  "calendar-progress": { id: "outlook", kind: "calendar", title: "Engineering all hands", event: { startAt: now - 2 * 60_000, location: "AUDITORIUM", joinable: false }, connected: true },
  "calendar-empty": { id: "outlook", kind: "calendar", title: "OUTLOOK", event: null, connected: false },
  download: { id: "downloads", kind: "download", title: "browser-buddy.zip", subtitle: "DOWNLOADING", item: { state: "in_progress", bytesReceived: 7_340_032, totalBytes: 12_582_912 } },
  "download-complete": { id: "downloads", kind: "download", title: "busy-bar-browser-buddy-release.zip", subtitle: "COMPLETE", item: { state: "complete", bytesReceived: 12_582_912, totalBytes: 12_582_912 } },
  "download-failed": { id: "downloads", kind: "download", title: "browser-buddy.zip", subtitle: "FAILED", item: { state: "interrupted", error: "NETWORK_FAILED", bytesReceived: 2_097_152, totalBytes: 12_582_912 } },
  "download-empty": { id: "downloads", kind: "download", title: "DOWNLOADS", subtitle: "ALL CLEAR", item: null },
  slack: { id: "slack", kind: "message", provider: "slack", title: "SARAH CHEN", subtitle: "Can you join the 3pm sync?", unreadCount: 3, messageReceivedAt: now },
  "slack-idle": { id: "slack", kind: "message", provider: "slack", title: "SLACK", subtitle: "NO NEW MESSAGES", unreadCount: 0, messageReceivedAt: null, connected: true },
  discord: { id: "discord", kind: "message", provider: "discord", title: "ALEX", subtitle: "The build is ready", unreadCount: 2, messageReceivedAt: now },
  "discord-closed": { id: "discord", kind: "message", provider: "discord", title: "DISCORD", subtitle: "WEB APP CLOSED", unreadCount: 0, messageReceivedAt: null, connected: false },
  spotify: { id: "spotify", kind: "media", provider: "spotify", title: "MIDNIGHT CITY", subtitle: "M83", playing: true, currentSeconds: 104, durationSeconds: 244, volume: 0.72 },
  "spotify-paused": { id: "spotify", kind: "media", provider: "spotify", title: "MIDNIGHT CITY", subtitle: "M83", playing: false, currentSeconds: 104, durationSeconds: 244, volume: 0.72 },
  youtube: { id: "youtubeMusic", kind: "media", provider: "youtubeMusic", title: "NIGHTCALL", subtitle: "KAVINSKY", playing: true, currentSeconds: 52, durationSeconds: 258, volume: 0.72 },
  "youtube-closed": { id: "youtubeMusic", kind: "media", provider: "youtubeMusic", title: "YOUTUBE MUSIC", subtitle: "WEB PLAYER CLOSED", playing: false, currentSeconds: 0, durationSeconds: 0, volume: 0 },
  tidal: { id: "tidal", kind: "media", provider: "tidal", title: "INNERBLOOM", subtitle: "RUFUS DU SOL", playing: true, currentSeconds: 201, durationSeconds: 549, volume: 0.72 },
  "tidal-long": { id: "tidal", kind: "media", provider: "tidal", title: "A VERY LONG TRACK TITLE THAT MUST SCROLL", subtitle: "AN ARTIST WITH A VERY LONG NAME", playing: true, currentSeconds: 3_601, durationSeconds: 7_999, volume: 0.72 },
};

const scene = teamsStates[sceneId]
  ? buildTeamsScene({ teams: { ...teamsStates[sceneId], isFresh: true, hasFreshMessage: sceneId.startsWith("teams-message") } }, now)
  : hubCards[sceneId]
    ? buildHubScene(hubCards[sceneId], now)
    : null;

if (!scene) throw new Error(`Unknown scene: ${sceneId}`);
await clearDeviceScene(deviceUrl);
await drawDeviceScene(deviceUrl, scene.request);
console.log(sceneId);
