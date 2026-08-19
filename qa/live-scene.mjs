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
  "teams-live": { callState: "active", callerName: "Sarah Chen", isMuted: false, durationSeconds: 754, presence: "busy" },
  "teams-muted": { callState: "active", callerName: "Sarah Chen", isMuted: true, durationSeconds: 754, presence: "busy" },
  "teams-sharing": { callState: "active", callerName: "Sarah Chen", isSharing: true, durationSeconds: 754, presence: "dnd" },
  "teams-message": { callState: "idle", unreadCount: 3, messageSender: "Sarah Chen", messagePreview: "Can you join the 3pm sync?", messageReceivedAt: now },
};
const hubCards = {
  alarm: { id: "alarm", kind: "alarm", title: "WAKE UP", subtitle: "START TO SNOOZE", label: "GOOD MORNING", active: true },
  focus: { id: "pomodoro", kind: "pomodoro", title: "FOCUS", subtitle: "RUNNING", phase: "focus", remainingSeconds: 1476, progress: 0.016, session: 1, running: true },
  break: { id: "pomodoro", kind: "pomodoro", title: "BREAK", subtitle: "RUNNING", phase: "break", remainingSeconds: 276, progress: 0.08, session: 1, running: true },
  calendar: { id: "outlook", kind: "calendar", title: "PRODUCT DESIGN SYNC", event: { startAt: now + 8 * 60_000, location: "TEAMS", joinable: true }, connected: true },
  download: { id: "downloads", kind: "download", title: "browser-buddy.zip", subtitle: "DOWNLOADING", item: { state: "in_progress", bytesReceived: 7_340_032, totalBytes: 12_582_912 } },
  slack: { id: "slack", kind: "message", provider: "slack", title: "SARAH CHEN", subtitle: "Can you join the 3pm sync?", unreadCount: 3, messageReceivedAt: now },
  discord: { id: "discord", kind: "message", provider: "discord", title: "ALEX", subtitle: "The build is ready", unreadCount: 2, messageReceivedAt: now },
  spotify: { id: "spotify", kind: "media", provider: "spotify", title: "MIDNIGHT CITY", subtitle: "M83", playing: true, currentSeconds: 104, durationSeconds: 244, volume: 0.72 },
  youtube: { id: "youtubeMusic", kind: "media", provider: "youtubeMusic", title: "NIGHTCALL", subtitle: "KAVINSKY", playing: true, currentSeconds: 52, durationSeconds: 258, volume: 0.72 },
  tidal: { id: "tidal", kind: "media", provider: "tidal", title: "INNERBLOOM", subtitle: "RUFUS DU SOL", playing: true, currentSeconds: 201, durationSeconds: 549, volume: 0.72 },
};

const scene = teamsStates[sceneId]
  ? buildTeamsScene({ teams: { ...teamsStates[sceneId], isFresh: true, hasFreshMessage: sceneId === "teams-message" } }, now)
  : hubCards[sceneId]
    ? buildHubScene(hubCards[sceneId], now)
    : null;

if (!scene) throw new Error(`Unknown scene: ${sceneId}`);
await clearDeviceScene(deviceUrl);
await drawDeviceScene(deviceUrl, scene.request);
console.log(sceneId);
