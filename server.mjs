import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { handle } from "./core/pricemend.ts";
const files = new Map([
  ["/", ["../public/index.html", "text/html; charset=utf-8"]],
  ["/client.js", ["client.js", "text/javascript; charset=utf-8"]],
  ["/styles.css", ["styles.css", "text/css; charset=utf-8"]],
  ["/camera.webp", ["../public/camera.webp", "image/webp"]],
  ["/inter.woff2", ["../public/inter.woff2", "font/woff2"]],
  ["/favicon.svg", ["../public/favicon.svg", "image/svg+xml"]],
]);
const port = Number(process.env.PORT || 4177);
const origin = "http://127.0.0.1:" + port;
const server = createServer(async (req, res) => {
  try {
    if (
      req.headers.host !== new URL(origin).host ||
      (req.headers.origin && req.headers.origin !== origin)
    ) {
      res.writeHead(403).end();
      return;
    }
    if (
      (req.url === "/api/compare" || req.url === "/api/plan") &&
      req.method === "POST"
    ) {
      let raw = "";
      for await (const chunk of req) {
        raw += chunk;
        if (raw.length > 2048) {
          res.writeHead(413).end();
          return;
        }
      }
      const request = new Request(origin + req.url, {
        method: "POST",
        headers: { "content-type": req.headers["content-type"] || "" },
        body: raw,
      });
      const result = await handle(request, process.env.PRICEMEND_API_KEY);
      res
        .writeHead(result.status, Object.fromEntries(result.headers))
        .end(await result.text());
      return;
    }
    const file = files.get(req.url);
    if (!file || req.method !== "GET") {
      res.writeHead(404).end();
      return;
    }
    const data = await readFile(new URL(file[0], import.meta.url));
    res
      .writeHead(200, {
        "Content-Type": file[1],
        "X-Content-Type-Options": "nosniff",
      })
      .end(data);
  } catch {
    res.writeHead(500).end("Unable to serve this request.");
  }
});
server.listen(port, "127.0.0.1", () =>
  console.log(
    "Switchpoint is ready. Open " +
      origin +
      " in your browser. Press Ctrl+C to stop.",
  ),
);
