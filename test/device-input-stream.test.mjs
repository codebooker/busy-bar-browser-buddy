import test from "node:test";
import assert from "node:assert/strict";
import { busyStateWebSocketUrl, parseBusyInputEvents } from "../device-input-stream.js";

test("builds the BUSY Bar state-stream URL", () => {
  assert.equal(busyStateWebSocketUrl("http://10.0.4.20/api"), "ws://10.0.4.20/api/status/ws");
  assert.equal(busyStateWebSocketUrl("https://bar.example/api/"), "wss://bar.example/api/status/ws");
});

test("decodes START press and release events from BUSY protobuf state packets", () => {
  const press = Uint8Array.from([0x12, 0x06, 0x5a, 0x04, 0x0a, 0x02, 0x08, 0x02]);
  const release = Uint8Array.from([0x12, 0x08, 0x5a, 0x06, 0x0a, 0x04, 0x08, 0x02, 0x10, 0x01]);
  assert.deepEqual(parseBusyInputEvents(press), [{ type: "button", button: "START", action: "PRESS" }]);
  assert.deepEqual(parseBusyInputEvents(release), [{ type: "button", button: "START", action: "RELEASE" }]);
});

test("decodes clockwise and counter-clockwise encoder deltas", () => {
  const clockwise = Uint8Array.from([0x12, 0x06, 0x5a, 0x04, 0x1a, 0x02, 0x08, 0x02]);
  const counterClockwise = Uint8Array.from([0x12, 0x06, 0x5a, 0x04, 0x1a, 0x02, 0x08, 0x01]);
  assert.deepEqual(parseBusyInputEvents(clockwise), [{ type: "encoder", delta: 1 }]);
  assert.deepEqual(parseBusyInputEvents(counterClockwise), [{ type: "encoder", delta: -1 }]);
});

test("ignores unrelated BUSY state updates", () => {
  assert.deepEqual(parseBusyInputEvents(Uint8Array.from([0x12, 0x02, 0x08, 0x01])), []);
});
