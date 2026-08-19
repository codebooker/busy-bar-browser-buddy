import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const port = Number(process.env.BUSY_HUB_QA_PORT) || 8766;
const mimeTypes = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
};

createServer(async (request, response) => {
  try {
    const url = new URL(request.url, `http://${request.headers.host}`);
    const relativePath = url.pathname === "/" ? "settings.html" : decodeURIComponent(url.pathname.slice(1));
    const filePath = resolve(root, relativePath);
    if (filePath !== root && !filePath.startsWith(`${root}${sep}`)) throw new Error("Invalid path");
    let body = await readFile(filePath);
    if (relativePath === "settings.html" || relativePath === "popup.html") {
      let html = body.toString("utf8").replace(
        `<script type="module" src="${relativePath === "settings.html" ? "settings.js" : "popup.js"}"></script>`,
        `<script src="qa/fixtures/mock-chrome.js"></script><script type="module" src="${relativePath === "settings.html" ? "settings.js" : "popup.js"}"></script>`,
      );
      if (relativePath === "settings.html" && url.searchParams.get("deny") === "1") html = html.replace('<body class="settings-page">', '<body class="settings-page" data-deny-permission="true">');
      body = Buffer.from(html);
    }
    response.writeHead(200, { "Content-Type": mimeTypes[extname(filePath)] || "application/octet-stream" });
    response.end(body);
  } catch (error) {
    response.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    response.end(error.message || "Not found");
  }
}).listen(port, "127.0.0.1", () => {
  console.log(`Browser Buddy UI QA: http://127.0.0.1:${port}/settings.html`);
});
