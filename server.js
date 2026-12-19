// Small static file server for nyxar.cloud with no dependencies.
// Railway sets PORT automatically. Run locally with: npm start
import { createServer } from "node:http";
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { extname, join, normalize, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createGzip } from "node:zlib";
import { createApi } from "./api.js";

const PORT = process.env.PORT || 3000;
const ROOT = resolve(fileURLToPath(new URL("./public", import.meta.url)));

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".wasm": "application/wasm",
  ".iso": "application/octet-stream",
  ".img": "application/octet-stream",
  ".bin": "application/octet-stream",
  ".mp3": "audio/mpeg",
  ".ogg": "audio/ogg",
  ".wav": "audio/wav",
  ".m4a": "audio/mp4",
  ".ttf": "font/ttf",
  ".woff": "font/woff",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".ico": "image/x-icon",
  ".txt": "text/plain; charset=utf-8",
  ".woff2": "font/woff2",
};
const COMPRESSIBLE = new Set([".html", ".css", ".js", ".json", ".svg", ".txt", ".webmanifest"]);
// Code files are re-checked on every visit so updates show up right away;
// a 304 "not modified" answer keeps that fast.
const ALWAYS_FRESH = new Set([".html", ".css", ".js", ".json", ".webmanifest"]);

const SECURITY_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "X-Frame-Options": "SAMEORIGIN",
};

async function findFile(urlPath) {
  let p;
  try { p = decodeURIComponent(urlPath.split("?")[0]); } catch { return null; }
  const full = normalize(join(ROOT, p));
  if (!full.startsWith(ROOT)) return null; // block ../ tricks
  try {
    const s = await stat(full);
    if (s.isDirectory()) {
      const index = join(full, "index.html");
      const si = await stat(index);
      return { path: index, size: si.size, mtime: si.mtime };
    }
    return { path: full, size: s.size, mtime: s.mtime };
  } catch {
    return null;
  }
}

function send(req, res, file, status = 200) {
  const ext = extname(file.path).toLowerCase();
  const headers = {
    ...SECURITY_HEADERS,
    "Content-Type": TYPES[ext] || "application/octet-stream",
    "Cache-Control": ALWAYS_FRESH.has(ext) ? "no-cache" : "public, max-age=86400",
    "Last-Modified": file.mtime.toUTCString(),
  };
  const since = Date.parse(req.headers["if-modified-since"] || "");
  if (status === 200 && since && Math.floor(file.mtime.getTime() / 1000) <= Math.floor(since / 1000)) {
    res.writeHead(304, { "Cache-Control": headers["Cache-Control"], "Last-Modified": headers["Last-Modified"] });
    return res.end();
  }
  const gzip = COMPRESSIBLE.has(ext) && /\bgzip\b/.test(req.headers["accept-encoding"] || "");
  if (gzip) {
    headers["Content-Encoding"] = "gzip";
    headers["Vary"] = "Accept-Encoding";
  } else {
    headers["Content-Length"] = file.size;
  }
  res.writeHead(status, headers);
  if (req.method === "HEAD") return res.end();
  const stream = createReadStream(file.path);
  stream.on("error", () => res.destroy());
  (gzip ? stream.pipe(createGzip()) : stream).pipe(res);
}

const handleApi = await createApi();

const server = createServer(async (req, res) => {
  // www.nyxar.cloud -> nyxar.cloud
  const host = (req.headers.host || "").toLowerCase();
  if (host.startsWith("www.")) {
    res.writeHead(301, { Location: `https://${host.slice(4)}${req.url}` }).end();
    return;
  }
  if (req.url.startsWith("/api/") && await handleApi(req, res)) return;
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.writeHead(405, { Allow: "GET, HEAD" }).end();
    return;
  }
  if (req.url === "/health") {
    res.writeHead(200, { "Content-Type": "text/plain" }).end("ok");
    return;
  }
  const file = await findFile(req.url);
  if (file) return send(req, res, file);
  const notFound = await findFile("/404.html");
  if (notFound) return send(req, res, notFound, 404);
  res.writeHead(404).end("Not found");
});

server.listen(PORT, () => console.log(`nyxar.cloud running at http://localhost:${PORT}`));
