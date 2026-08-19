import test from "node:test";
import assert from "node:assert/strict";
import { buildAmbientCards, cycleCard, mergeModuleConfig, remainingPomodoroSeconds } from "../hub-model.js";

test("builds cards only for enabled modules", () => {
  const cards = buildAmbientCards({
    modules: { alarm: true, pomodoro: true, downloads: true, outlook: true },
    alarm: { enabled: true, nextAt: Date.now() + 60_000, time: "07:00" },
    pomodoro: { durationMinutes: 25 },
    downloads: [],
    providers: {},
  });
  assert.deepEqual(cards.map((card) => card.id), ["alarm", "pomodoro", "outlook", "downloads"]);
});

test("cycles cards in both directions and wraps", () => {
  const cards = [{ id: "one" }, { id: "two" }, { id: "three" }];
  assert.equal(cycleCard(cards, "one", 1).id, "two");
  assert.equal(cycleCard(cards, "one", -1).id, "three");
});

test("calculates a running pomodoro from its persisted deadline", () => {
  assert.equal(remainingPomodoroSeconds({ running: true, endsAt: 61_000 }, 1_000), 60);
});

test("preserves explicit on and off states for every module toggle", () => {
  const modules = mergeModuleConfig({
    teams: false,
    alarm: false,
    pomodoro: false,
    downloads: true,
    outlook: true,
    slack: true,
    discord: true,
    spotify: true,
    youtubeMusic: true,
    tidal: true,
  });
  assert.deepEqual(modules, {
    teams: false,
    alarm: false,
    pomodoro: false,
    downloads: true,
    outlook: true,
    slack: true,
    discord: true,
    spotify: true,
    youtubeMusic: true,
    tidal: true,
  });
});
