import http from "node:http";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PUBLIC_DIR = path.join(__dirname, "public");

const MAX_BODY_BYTES = 16 * 1024; // 16 KB limit for reservation JSON payloads
const BACKEND_TIMEOUT_MS = 8000;

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".ico": "image/x-icon",
};

const SECURITY_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "same-origin",
};

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body),
    "Cache-Control": "no-store",
    ...SECURITY_HEADERS,
  });
  res.end(body);
}

function readRequestBody(req, maxBytes) {
  return new Promise((resolve, reject) => {
    const contentLength = Number.parseInt(req.headers["content-length"] || "", 10);
    if (Number.isFinite(contentLength) && contentLength > maxBytes) {
      const err = new Error("Payload too large");
      err.code = "PAYLOAD_TOO_LARGE";
      req.resume();
      reject(err);
      return;
    }

    const chunks = [];
    let totalBytes = 0;
    let settled = false;

    req.on("data", (chunk) => {
      if (settled) return;
      totalBytes += chunk.length;
      if (totalBytes > maxBytes) {
        settled = true;
        const err = new Error("Payload too large");
        err.code = "PAYLOAD_TOO_LARGE";
        req.resume();
        reject(err);
        return;
      }
      chunks.push(chunk);
    });

    req.on("end", () => {
      if (settled) return;
      settled = true;
      resolve(Buffer.concat(chunks).toString("utf8"));
    });

    req.on("error", (err) => {
      if (settled) return;
      settled = true;
      reject(err);
    });
  });
}

async function serveStatic(req, res, pathname) {
  if (req.method !== "GET" && req.method !== "HEAD") {
    sendJson(res, 405, { error: "Method not allowed." });
    return;
  }

  let decodedPath;
  try {
    decodedPath = decodeURIComponent(pathname);
  } catch {
    sendJson(res, 400, { error: "Malformed URL." });
    return;
  }

  const relativePath = decodedPath === "/" ? "index.html" : decodedPath.replace(/^\/+/, "");
  const resolvedPath = path.resolve(PUBLIC_DIR, relativePath);

  // Prevent directory traversal outside PUBLIC_DIR
  if (resolvedPath !== PUBLIC_DIR && !resolvedPath.startsWith(PUBLIC_DIR + path.sep)) {
    sendJson(res, 403, { error: "Forbidden." });
    return;
  }

  try {
    const fileStats = await stat(resolvedPath);
    if (!fileStats.isFile()) {
      sendJson(res, 404, { error: "Not found." });
      return;
    }

    const ext = path.extname(resolvedPath).toLowerCase();
    const contentType = MIME_TYPES[ext] || "application/octet-stream";
    const data = await readFile(resolvedPath);
    const cacheControl =
      ext === ".html" ? "no-cache" : "public, max-age=86400";

    res.writeHead(200, {
      "Content-Type": contentType,
      "Content-Length": data.length,
      "Cache-Control": cacheControl,
      ...SECURITY_HEADERS,
    });

    if (req.method === "HEAD") {
      res.end();
      return;
    }
    res.end(data);
  } catch (err) {
    if (err && (err.code === "ENOENT" || err.code === "ENOTDIR")) {
      sendJson(res, 404, { error: "Not found." });
      return;
    }
    sendJson(res, 500, { error: "Unable to serve requested asset." });
  }
}

async function proxyToBackend(res, targetUrl, options) {
  let upstreamResponse;
  try {
    upstreamResponse = await fetch(targetUrl, {
      ...options,
      redirect: "manual",
      signal: AbortSignal.timeout(BACKEND_TIMEOUT_MS),
    });
  } catch (err) {
    const isTimeout = err && (err.name === "TimeoutError" || err.name === "AbortError");
    sendJson(res, isTimeout ? 504 : 502, {
      error: "Reservation service is temporarily unavailable. Please try again shortly.",
    });
    return;
  }

  const contentType = upstreamResponse.headers.get("content-type") || "";
  const rawText = await upstreamResponse.text();

  if (!contentType.includes("application/json")) {
    sendJson(res, 502, {
      error: "Received an unexpected response from the reservation service.",
    });
    return;
  }

  res.writeHead(upstreamResponse.status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(rawText),
    "Cache-Control": "no-store",
    ...SECURITY_HEADERS,
  });
  res.end(rawText);
}

export function createAppServer({
  djangoUrl = process.env.DJANGO_URL || "http://backend:8000",
  bookingApiKey = process.env.BOOKING_API_KEY || "",
} = {}) {
  const normalizedBaseUrl = djangoUrl.trim().replace(/\/+$/, "");

  const server = http.createServer(async (req, res) => {
    let urlObj;
    try {
      urlObj = new URL(req.url || "/", "http://localhost");
    } catch {
      sendJson(res, 400, { error: "Invalid request URL." });
      return;
    }

    const { pathname, search } = urlObj;

    if (pathname === "/health") {
      if (req.method !== "GET") {
        sendJson(res, 405, { error: "Method not allowed." });
        return;
      }
      sendJson(res, 200, { status: "ok" });
      return;
    }

    if (pathname === "/api/availability") {
      if (req.method !== "GET") {
        sendJson(res, 405, { error: "Method not allowed." });
        return;
      }
      if (!bookingApiKey) {
        sendJson(res, 500, { error: "Server booking API key is not configured." });
        return;
      }
      await proxyToBackend(res, `${normalizedBaseUrl}/api/availability${search}`, {
        method: "GET",
        headers: {
          "X-Booking-Key": bookingApiKey,
          Accept: "application/json",
        },
      });
      return;
    }

    if (pathname === "/api/reservations") {
      if (req.method !== "POST") {
        sendJson(res, 405, { error: "Method not allowed." });
        return;
      }
      if (!bookingApiKey) {
        sendJson(res, 500, { error: "Server booking API key is not configured." });
        return;
      }

      const contentType = (req.headers["content-type"] || "").toLowerCase();
      if (!contentType.includes("application/json")) {
        sendJson(res, 400, { error: "Content-Type must be application/json." });
        return;
      }

      let rawBody;
      try {
        rawBody = await readRequestBody(req, MAX_BODY_BYTES);
      } catch (err) {
        if (err && err.code === "PAYLOAD_TOO_LARGE") {
          sendJson(res, 413, { error: "Request body exceeds the 16 KB limit." });
          return;
        }
        sendJson(res, 400, { error: "Unable to read request body." });
        return;
      }

      try {
        const parsed = JSON.parse(rawBody);
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
          sendJson(res, 400, { error: "Request body must be a JSON object." });
          return;
        }
      } catch {
        sendJson(res, 400, { error: "Request body must contain valid JSON." });
        return;
      }

      await proxyToBackend(res, `${normalizedBaseUrl}/api/reservations`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Booking-Key": bookingApiKey,
          Accept: "application/json",
        },
        body: rawBody,
      });
      return;
    }

    await serveStatic(req, res, pathname);
  });

  server.requestTimeout = 15000;
  server.headersTimeout = 10000;
  return server;
}

const isMainModule =
  process.argv[1] && path.resolve(process.argv[1]) === __filename;

if (isMainModule) {
  const port = Number.parseInt(process.env.PORT || "3000", 10) || 3000;
  const host = "0.0.0.0";
  const server = createAppServer();
  server.listen(port, host, () => {
    console.log(`Saffron & Sage frontend listening on http://${host}:${port}`);
  });

  const shutdown = () => {
    server.close(() => process.exit(0));
  };
  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);
}
