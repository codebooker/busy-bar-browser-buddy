import { execFile } from "node:child_process";
import { copyFile, cp, mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const manifest = JSON.parse(await readFile(resolve(root, "manifest.json"), "utf8"));
const output = resolve(root, "dist", `busybar-browser-buddy-${manifest.version}-alpha.zip`);
const staging = await mkdtemp(resolve(tmpdir(), "busybar-browser-buddy-package-"));
const runtimeFiles = [
  "LICENSE",
  "PRIVACY.md",
  "README.md",
  "content.js",
  "device-client.js",
  "device-input-stream.js",
  "display-scenes.js",
  "hub-model.js",
  "hub-scenes.js",
  "manifest.json",
  "module-controller.js",
  "popup.css",
  "popup.html",
  "popup.js",
  "service-worker.js",
  "settings.html",
  "settings.js",
  "web-adapter.js",
];

try {
  for (const relativePath of runtimeFiles) {
    const target = resolve(staging, relativePath);
    await mkdir(dirname(target), { recursive: true });
    await copyFile(resolve(root, relativePath), target);
  }
  await cp(resolve(root, "icons"), resolve(staging, "icons"), { recursive: true });
  await mkdir(dirname(output), { recursive: true });
  await rm(output, { force: true });
  await execFileAsync("zip", ["-q", "-r", output, "."], { cwd: staging });
  console.log(`${basename(output)}\n${output}`);
} finally {
  await rm(staging, { recursive: true, force: true });
}
