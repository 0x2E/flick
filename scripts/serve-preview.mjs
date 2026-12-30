#!/usr/bin/env node
// Serves the packaged NSH web build of Flick in a macOS desktop preview stage over the LAN.
//   /       preview.html (macOS desktop stage framing Flick)
//   /app/   packaged NSH web app (.nsh/out/Flick)
// Env: HOST (default 0.0.0.0), PORT (default 4174), DIST (default .nsh/out/Flick).
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { createServer } from "node:http";
import { networkInterfaces } from "node:os";
import { dirname, extname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const HOST = process.env.HOST || "0.0.0.0";
const PORT = Number(process.env.PORT || 4174);
const DIST = resolve(root, process.env.DIST || ".nsh/out/Flick");
const PREVIEW = join(root, "scripts", "preview.html");

const FAVICON = Buffer.from(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">' +
    '<rect x="0.75" y="0.75" width="22.5" height="22.5" rx="5.2" fill="#F5F6FA" stroke="#D2D6DF" stroke-width="1.2"/>' +
    '<path d="M5.95 10.11Q6.2 9.3 7.01 9.04L18.09 5.5Q18.9 5.24 18.65 6.05L18.05 8.08Q17.8 8.89 16.99 9.15L5.91 12.69Q5.1 12.95 5.35 12.14ZM5.95 15.86Q6.2 15.05 7.01 14.79L14.29 12.46Q15.1 12.2 14.85 13.01L14.25 15.04Q14 15.85 13.19 16.11L5.91 18.44Q5.1 18.7 5.35 17.89Z" fill="#23262E"/>' +
    "</svg>",
);

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".wasm": "application/wasm",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".bin": "application/octet-stream",
};

async function fileInfo(path) {
  try {
    const info = await stat(path);
    return info.isFile() ? info : null;
  } catch {
    return null;
  }
}

async function sendFile(req, res, path, { revalidate }) {
  const accept = String(req.headers["accept-encoding"] || "");
  let body = path;
  let encoding;
  for (const [suffix, name] of [
    [".br", "br"],
    [".gz", "gzip"],
  ]) {
    if (accept.includes(name) && (await fileInfo(path + suffix))) {
      body = path + suffix;
      encoding = name;
      break;
    }
  }
  const info = await fileInfo(body);
  if (!info) return notFound(res);
  const headers = {
    "Content-Type": TYPES[extname(path).toLowerCase()] || "application/octet-stream",
    "Content-Length": info.size,
    "Cache-Control": revalidate ? "no-cache" : "public, max-age=31536000, immutable",
    Vary: "Accept-Encoding",
  };
  if (encoding) headers["Content-Encoding"] = encoding;
  res.writeHead(200, headers);
  if (req.method === "HEAD") return res.end();
  createReadStream(body).pipe(res);
}

function notFound(res) {
  res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
  res.end("404 Not Found\n");
}

const server = createServer(async (req, res) => {
  try {
    if (req.method !== "GET" && req.method !== "HEAD") {
      res.writeHead(405, { Allow: "GET, HEAD" });
      return res.end();
    }
    const url = new URL(req.url || "/", "http://localhost");
    const path = decodeURIComponent(url.pathname);

    if (path === "/" || path === "/index.html" || path === "/preview.html") {
      return sendFile(req, res, PREVIEW, { revalidate: true });
    }
    if (path === "/favicon.ico") {
      res.writeHead(200, {
        "Content-Type": "image/svg+xml",
        "Content-Length": FAVICON.length,
        "Cache-Control": "public, max-age=86400",
      });
      return res.end(req.method === "HEAD" ? undefined : FAVICON);
    }
    if (path === "/app") {
      res.writeHead(301, { Location: `/app/${url.search}` });
      return res.end();
    }
    if (path.startsWith("/app/")) {
      const rel = path.slice("/app/".length) || "index.html";
      const file = resolve(DIST, rel);
      if (file !== DIST && !file.startsWith(DIST + sep)) return notFound(res);
      return sendFile(req, res, file, { revalidate: rel === "index.html" });
    }
    return notFound(res);
  } catch (err) {
    res.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
    res.end(String(err));
  }
});

server.listen(PORT, HOST, () => {
  const ips = [];
  for (const ifaces of Object.values(networkInterfaces())) {
    for (const iface of ifaces || []) {
      if (iface.family === "IPv4" && !iface.internal) ips.push(iface.address);
    }
  }
  console.log(`Flick preview serving ${DIST}`);
  console.log(`  Local:   http://127.0.0.1:${PORT}/`);
  for (const ip of ips) {
    console.log(`  Network: http://${ip}:${PORT}/`);
  }
});
