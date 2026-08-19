import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";

test("extension declares the local-first Browser Buddy", async () => {
  const manifest = JSON.parse(await fs.readFile(new URL("../manifest.json", import.meta.url), "utf8"));
  const contentScript = manifest.content_scripts[0];
  assert.equal(manifest.manifest_version, 3);
  assert.equal(manifest.background.type, "module");
  assert.equal(manifest.version, "0.5.0");
  assert.equal(manifest.name, "BUSY Bar Browser Buddy");
  assert.ok(manifest.permissions.includes("alarms"));
  assert.ok(manifest.permissions.includes("scripting"));
  assert.ok(manifest.optional_permissions.includes("downloads"));
  assert.equal(manifest.icons[128], "icons/icon-128.png");
  assert.equal(contentScript.all_frames, true);
  assert.equal(contentScript.match_about_blank, true);
  assert.equal(contentScript.match_origin_as_fallback, true);
  assert.ok(manifest.optional_host_permissions.includes("http://*/*"));
  assert.ok(!manifest.host_permissions.some((origin) => origin.includes("127.0.0.1")));

  const worker = await fs.readFile(new URL("../service-worker.js", import.meta.url), "utf8");
  const content = await fs.readFile(new URL("../content.js", import.meta.url), "utf8");
  assert.match(worker, /BusyInputStream/);
  assert.match(worker, /toggle-teams-mute/);
  assert.match(worker, /SNOOZE_MINUTES/);
  assert.match(worker, /syncProviderScripts/);
  assert.match(worker, /moduleConfig\.teams \? bestTeamsState/);
  assert.match(content, /toggleTeamsMute/);
});
