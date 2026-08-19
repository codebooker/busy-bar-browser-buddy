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
  for (const card of cards) assertSceneBounds(buildHubScene(card));
});

test("keeps front information lanes and rear media controls separated", () => {
  const cases = [
    [{ kind: "alarm", label: "GOOD MORNING", active: true, enabled: true }, [["front-kicker", "front-main"]]],
    [{ kind: "pomodoro", title: "FOCUS", subtitle: "RUNNING", phase: "focus", remainingSeconds: 754, progress: 0.5, session: 2, running: true }, [["front-kicker", "front-main"], ["front-main", "front-progress-track"]]],
    [{ kind: "calendar", title: "Design sync", event: { startAt: Date.now() + 480_000, location: "Teams" }, connected: true }, [["front-title", "front-main"]]],
    [{ kind: "download", title: "release.zip", subtitle: "DOWNLOADING", item: { state: "in_progress", bytesReceived: 50, totalBytes: 100 } }, [["front-title", "front-main"], ["front-main", "front-progress-track"]]],
  ];
  for (const [card, pairs] of cases) {
    const scene = buildHubScene(card);
    for (const [first, second] of pairs) assertOrdered(scene, first, second);
  }

  const media = buildHubScene({ kind: "media", provider: "spotify", title: "Night Drive", subtitle: "The Midnight", playing: true, currentSeconds: 20, durationSeconds: 100 });
  for (const [first, second] of [
    ["back-title", "back-artist"],
    ["back-artist", "back-progress-track"],
    ["back-progress-track", "back-time"],
    ["back-time", "back-left"],
  ]) assertOrdered(media, first, second);
});

function assertSceneBounds(scene) {
  const fontWidths = { tiny: 4, small: 6, normal: 6, condensed: 4, extra_large: 10 };
  for (const element of scene.request.elements) {
    const widthLimit = element.display === "front" ? 72 : 160;
    const heightLimit = element.display === "front" ? 16 : 80;
    if (element.type === "text") {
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
      assert.ok(left >= 0 && right <= widthLimit, `${scene.kind}/${element.id} exceeds ${element.display}: ${element.text}`);
    }
    const { top, bottom } = verticalBox(element);
    assert.ok(top >= 0 && bottom <= heightLimit, `${scene.kind}/${element.id} exceeds ${element.display} vertically`);
  }
}

const FONT_HEIGHTS = { tiny: 6, small: 9, normal: 11, condensed: 11, extra_large: 14 };

function verticalBox(element) {
  const height = element.type === "text" ? FONT_HEIGHTS[element.font] : element.height;
  const align = element.align || "top_left";
  const top = align === "center" || align.startsWith("mid_")
    ? element.y - Math.round(height / 2)
    : align.startsWith("bottom_")
      ? element.y - height
      : element.y;
  return { top, bottom: top + height };
}

function assertOrdered(scene, firstId, secondId) {
  const first = scene.request.elements.find((element) => element.id === firstId);
  const second = scene.request.elements.find((element) => element.id === secondId);
  assert.ok(first && second, `${scene.kind} is missing ${firstId} or ${secondId}`);
  const a = verticalBox(first);
  const b = verticalBox(second);
  assert.ok(a.bottom <= b.top, `${scene.kind}/${firstId} overlaps ${secondId}`);
}
