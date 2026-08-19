import test from "node:test";
import assert from "node:assert/strict";
import { buildHubScene } from "../hub-scenes.js";

test("renders polished front and rear scenes without borders", () => {
  const cards = [
    { kind: "alarm", title: "WAKE UP", subtitle: "START TO SNOOZE", label: "GOOD MORNING", active: true, enabled: true },
    { kind: "pomodoro", title: "FOCUS", subtitle: "RUNNING", phase: "focus", remainingSeconds: 754, progress: 0.5, session: 2, running: true },
    { kind: "calendar", title: "Design sync", subtitle: "NEXT MEETING", event: { startAt: 1_700_000, location: "Teams", joinable: true }, connected: true },
    { kind: "download", title: "release.zip", subtitle: "DOWNLOADING", item: { state: "in_progress", bytesReceived: 50, totalBytes: 100 } },
    { kind: "message", provider: "slack", title: "Sarah", subtitle: "Can you review this?", unreadCount: 2 },
    { kind: "media", provider: "spotify", title: "Night Drive", subtitle: "The Midnight", playing: true, currentSeconds: 20, durationSeconds: 100 },
  ];
  for (const card of cards) {
    const scene = buildHubScene(card, 1_000);
    assert.equal(scene.request.application_name, "browser_buddy");
    assert.ok(scene.request.elements.some((element) => element.display === "front"));
    assert.ok(scene.request.elements.some((element) => element.display === "back"));
    assert.ok(scene.request.elements.every((element) => element.border_width !== 1));
  }
});

test("keeps every fixed text element inside its physical display", () => {
  const cards = [
    { kind: "alarm", label: "GOOD MORNING", active: true, enabled: true },
    { kind: "pomodoro", title: "FOCUS", subtitle: "RUNNING", phase: "focus", remainingSeconds: 754, progress: 0.5, session: 2, running: true },
    { kind: "calendar", title: "A very long calendar title", event: { startAt: Date.now() + 480_000, location: "Teams", joinable: true }, connected: true },
    { kind: "download", title: "a-very-long-release-filename.zip", subtitle: "DOWNLOADING", item: { state: "in_progress", bytesReceived: 50, totalBytes: 100 } },
    { kind: "message", provider: "slack", title: "Christopher Martinez", subtitle: "Can you review this long message?", unreadCount: 2 },
    { kind: "media", provider: "spotify", title: "A very long song title", subtitle: "A very long artist name", playing: true, currentSeconds: 20, durationSeconds: 100 },
  ];
  for (const card of cards) assertSceneTextBounds(buildHubScene(card));
});

function assertSceneTextBounds(scene) {
  const fontWidths = { tiny: 4, small: 6, normal: 6, condensed: 4, extra_large: 10 };
  for (const element of scene.request.elements.filter((item) => item.type === "text")) {
    const limit = element.display === "front" ? 72 : 160;
    const width = element.width || (fontWidths[element.font] || 6) * String(element.text).length;
    let left = element.x;
    let right = element.x + width;
    if (element.align === "center") {
      left = element.x - width / 2;
      right = element.x + width / 2;
    } else if (String(element.align).includes("right")) {
      left = element.x - width;
      right = element.x;
    }
    assert.ok(left >= 0 && right <= limit, `${scene.kind}/${element.id} exceeds ${element.display}: ${element.text}`);
  }
}
