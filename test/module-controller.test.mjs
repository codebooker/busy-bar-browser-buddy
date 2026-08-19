import test from "node:test";
import assert from "node:assert/strict";
import { permissionRequestForModule, setModuleEnabled } from "../module-controller.js";

test("builds permission requests only for optional capabilities", () => {
  assert.equal(permissionRequestForModule({ core: true }), null);
  assert.deepEqual(permissionRequestForModule({ permission: "downloads" }), { permissions: ["downloads"] });
  assert.deepEqual(permissionRequestForModule({ origins: ["https://app.slack.com/*"] }), { origins: ["https://app.slack.com/*"] });
});

test("enables core modules without prompting for permission", async () => {
  const sent = [];
  const result = await setModuleEnabled({
    id: "teams",
    enabled: true,
    definition: { core: true },
    permissions: permissionMock(),
    runtime: runtimeMock(sent),
  });
  assert.equal(result.ok, true);
  assert.deepEqual(sent, [{ type: "set-module", moduleId: "teams", enabled: true }]);
});

test("requests optional access before enabling a connected module", async () => {
  const sent = [];
  const permissions = permissionMock({ granted: false, requestResult: true });
  const result = await setModuleEnabled({
    id: "slack",
    enabled: true,
    definition: { origins: ["https://app.slack.com/*"] },
    permissions,
    runtime: runtimeMock(sent),
  });
  assert.equal(result.ok, true);
  assert.equal(permissions.calls.request, 1);
  assert.equal(permissions.calls.remove, 0);
  assert.equal(sent.length, 1);
});

test("invokes the permission prompt before the first asynchronous yield", async () => {
  let releaseContains;
  const calls = [];
  const contains = new Promise((resolve) => { releaseContains = resolve; });
  const operation = setModuleEnabled({
    id: "outlook",
    enabled: true,
    definition: { origins: ["https://outlook.office.com/*"] },
    permissions: {
      contains: () => { calls.push("contains"); return contains; },
      request: async () => { calls.push("request"); return true; },
      remove: async () => true,
    },
    runtime: { sendMessage: async () => ({ ok: true, moduleConfig: { outlook: true } }) },
  });
  assert.deepEqual(calls, ["contains", "request"]);
  releaseContains(false);
  assert.equal((await operation).ok, true);
});

test("leaves module state untouched when optional access is declined", async () => {
  const sent = [];
  const result = await setModuleEnabled({
    id: "downloads",
    enabled: true,
    definition: { permission: "downloads" },
    permissions: permissionMock({ granted: false, requestResult: false }),
    runtime: runtimeMock(sent),
  });
  assert.equal(result.ok, false);
  assert.equal(result.cancelled, true);
  assert.equal(sent.length, 0);
});

test("rolls back newly granted access when the module update fails", async () => {
  const permissions = permissionMock({ granted: false, requestResult: true });
  const result = await setModuleEnabled({
    id: "spotify",
    enabled: true,
    definition: { origins: ["https://open.spotify.com/*"] },
    permissions,
    runtime: { sendMessage: async () => ({ ok: false, error: "registration failed" }) },
  });
  assert.equal(result.ok, false);
  assert.equal(permissions.calls.remove, 1);
});

test("disables the module before revoking its optional access", async () => {
  const order = [];
  const permissions = permissionMock({ granted: true, order });
  const result = await setModuleEnabled({
    id: "outlook",
    enabled: false,
    definition: { origins: ["https://outlook.office.com/*"] },
    permissions,
    runtime: { sendMessage: async () => { order.push("module"); return { ok: true, moduleConfig: { outlook: false } }; } },
  });
  assert.equal(result.ok, true);
  assert.deepEqual(order, ["contains", "module", "remove"]);
});

function permissionMock({ granted = false, requestResult = true, order = [] } = {}) {
  const calls = { contains: 0, request: 0, remove: 0 };
  return {
    calls,
    contains: async () => { calls.contains += 1; order.push("contains"); return granted; },
    request: async () => { calls.request += 1; order.push("request"); return requestResult; },
    remove: async () => { calls.remove += 1; order.push("remove"); return true; },
  };
}

function runtimeMock(sent) {
  return {
    sendMessage: async (message) => {
      sent.push(message);
      return { ok: true, moduleConfig: { [message.moduleId]: message.enabled } };
    },
  };
}
