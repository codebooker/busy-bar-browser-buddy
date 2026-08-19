import test from "node:test";
import assert from "node:assert/strict";
import { buildTeamsScene, shouldUseTeamsScene } from "../display-scenes.js";

function state(overrides = {}) {
  return {
    teams: {
      isFresh: true,
      callState: "idle",
      isMuted: false,
      isSharing: false,
      hasFreshMessage: false,
      unreadCount: 0,
      ...overrides,
    },
  };
}

test("leaves the native clock in control while Teams is idle", () => {
  assert.equal(shouldUseTeamsScene(state()), false);
});

test("builds the supported incoming, live, muted, sharing, and message scenes", () => {
  const cases = [
    [{ callState: "incoming", callerName: "Sarah Chen" }, "teams-incoming"],
    [{ callState: "active", callStartedAt: 1_000 }, "teams-live"],
    [{ callState: "active", isMuted: true }, "teams-muted"],
    [{ callState: "active", isSharing: true }, "teams-sharing"],
    [{ hasFreshMessage: true, unreadCount: 3, messageSender: "Sarah Chen" }, "teams-message"],
  ];

  for (const [teams, kind] of cases) {
    const current = state(teams);
    assert.equal(shouldUseTeamsScene(current), true);
    const scene = buildTeamsScene(current, 13_000);
    assert.equal(scene.kind, kind);
    assert.ok(scene.request.elements.length > 0);
    assert.ok(scene.request.elements.every((element) => element.border_width !== 1));
  }
});

test("message badges cap counts above nine", () => {
  const scene = buildTeamsScene(state({ hasFreshMessage: true, unreadCount: 12 }));
  const count = scene.request.elements.find((element) => element.id === "front-count");
  assert.equal(count.text, "9+");
});

test("uses top LEDs only while the microphone is live", () => {
  const live = buildTeamsScene(state({ callState: "active", isMuted: false }));
  const muted = buildTeamsScene(state({ callState: "active", isMuted: true }));
  const sharingLive = buildTeamsScene(state({ callState: "active", isSharing: true, isMuted: false }));
  const sharingMuted = buildTeamsScene(state({ callState: "active", isSharing: true, isMuted: true }));
  assert.equal(live.request.led_notification_color, "#FF344FFF");
  assert.equal(sharingLive.request.led_notification_color, "#FF344FFF");
  assert.equal(muted.request.led_notification_color, undefined);
  assert.equal(sharingMuted.request.led_notification_color, undefined);
});

test("bounds long Teams message names before the unread badge", () => {
  const scene = buildTeamsScene({ teams: {
    callState: "idle",
    unreadCount: 12,
    messageSender: "Christopher Martinez",
    messagePreview: "Can you join the 3pm sync?",
  } });
  const sender = scene.request.elements.find((element) => element.id === "front-who");
  assert.ok(sender.width > 0);
  assert.ok(sender.x + sender.width < 56);
});

test("keeps all Teams text lanes inside both physical displays", () => {
  const states = [
    { callState: "incoming", callerName: "Christopher Martinez" },
    { callState: "active", callerName: "Christopher Martinez", durationSeconds: 754 },
    { callState: "active", isMuted: true, durationSeconds: 754 },
    { callState: "active", isSharing: true, durationSeconds: 754 },
    { callState: "idle", unreadCount: 12, messageSender: "Christopher Martinez", messagePreview: "Can you join the 3pm sync?" },
  ];
  const fontWidths = { tiny: 4, small: 6, normal: 6, condensed: 4, extra_large: 10 };
  for (const teams of states) {
    const scene = buildTeamsScene({ teams });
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
});
