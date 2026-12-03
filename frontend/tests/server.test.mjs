import assert from "node:assert/strict";
import http from "node:http";
import { after, before, describe, it } from "node:test";
import { createAppServer } from "../server.mjs";

describe("Saffron & Sage Node.js Frontend Server", () => {
  let mockDjangoServer;
  let mockDjangoUrl;
  let appServer;
  let appUrl;
  let lastUpstreamHeaders = null;
  let nextMockMode = "normal";

  before(async () => {
    mockDjangoServer = http.createServer((req, res) => {
      lastUpstreamHeaders = req.headers;

      if (nextMockMode === "html_error") {
        res.writeHead(500, { "Content-Type": "text/html" });
        res.end("<h1>Internal Server Error</h1>");
        return;
      }

      if (req.url?.startsWith("/api/availability")) {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            date: "2026-12-15",
            guests: 2,
            slots: [{ time: "19:00", label: "7:00 PM", service: "Dinner" }],
          })
        );
        return;
      }

      if (req.url === "/api/reservations" && req.method === "POST") {
        let body = "";
        req.on("data", (c) => {
          body += c;
        });
        req.on("end", () => {
          const parsed = JSON.parse(body);
          res.writeHead(201, { "Content-Type": "application/json" });
          res.end(
            JSON.stringify({
              reference: "11111111-2222-4333-8444-555555555555",
              table_number: 1,
              ...parsed,
            })
          );
        });
        return;
      }

      res.writeHead(404, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "Not found" }));
    });

    await new Promise((resolve) => mockDjangoServer.listen(0, "127.0.0.1", resolve));
    const mockAddr = mockDjangoServer.address();
    mockDjangoUrl = `http://127.0.0.1:${mockAddr.port}`;

    appServer = createAppServer({
      djangoUrl: mockDjangoUrl,
      bookingApiKey: "secret-internal-key",
    });
    await new Promise((resolve) => appServer.listen(0, "127.0.0.1", resolve));
    const appAddr = appServer.address();
    appUrl = `http://127.0.0.1:${appAddr.port}`;
  });

  after(async () => {
    await new Promise((resolve) => appServer.close(resolve));
    await new Promise((resolve) => mockDjangoServer.close(resolve));
  });

  it("serves index.html, styles.css, booking.js without exposing BOOKING_API_KEY", async () => {
    const htmlRes = await fetch(`${appUrl}/`);
    assert.equal(htmlRes.status, 200);
    const html = await htmlRes.text();
    assert.match(html, /A table for you\./);
    assert.doesNotMatch(html, /secret-internal-key/);

    const cssRes = await fetch(`${appUrl}/styles.css`);
    assert.equal(cssRes.status, 200);
    assert.match(cssRes.headers.get("content-type") || "", /text\/css/);

    const jsRes = await fetch(`${appUrl}/booking.js`);
    assert.equal(jsRes.status, 200);
    const jsText = await jsRes.text();
    assert.doesNotMatch(jsText, /secret-internal-key/);
  });

  it("blocks path traversal and returns 404 for missing assets", async () => {
    const traversal = await fetch(`${appUrl}/../server.mjs`);
    assert.ok([403, 404].includes(traversal.status));

    const missing = await fetch(`${appUrl}/does-not-exist.png`);
    assert.equal(missing.status, 404);
  });

  it("forwards availability requests with X-Booking-Key", async () => {
    nextMockMode = "normal";
    const res = await fetch(`${appUrl}/api/availability?date=2026-12-15&guests=2`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.slots[0].time, "19:00");
    assert.equal(lastUpstreamHeaders["x-booking-key"], "secret-internal-key");
  });

  it("forwards POST /api/reservations with X-Booking-Key and rejects invalid payloads", async () => {
    nextMockMode = "normal";
    const badType = await fetch(`${appUrl}/api/reservations`, {
      method: "POST",
      headers: { "Content-Type": "text/plain" },
      body: "hello",
    });
    assert.equal(badType.status, 400);

    const oversized = await fetch(`${appUrl}/api/reservations`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ notes: "a".repeat(20000) }),
    });
    assert.equal(oversized.status, 413);

    const okRes = await fetch(`${appUrl}/api/reservations`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        date: "2026-12-15",
        time: "19:00",
        guests: 2,
        name: "Rohan Verma",
        email: "rohan@example.com",
        notes: "",
      }),
    });
    assert.equal(okRes.status, 201);
    const created = await okRes.json();
    assert.equal(created.table_number, 1);
    assert.equal(lastUpstreamHeaders["x-booking-key"], "secret-internal-key");
  });

  it("handles upstream non-JSON or unreachable backend cleanly with 502", async () => {
    nextMockMode = "html_error";
    const htmlErrRes = await fetch(`${appUrl}/api/availability?date=2026-12-15&guests=2`);
    assert.equal(htmlErrRes.status, 502);

    const downServer = createAppServer({
      djangoUrl: "http://127.0.0.1:1",
      bookingApiKey: "secret-internal-key",
    });
    await new Promise((resolve) => downServer.listen(0, "127.0.0.1", resolve));
    const downAddr = downServer.address();
    try {
      const downRes = await fetch(
        `http://127.0.0.1:${downAddr.port}/api/availability?date=2026-12-15&guests=2`
      );
      assert.equal(downRes.status, 502);
    } finally {
      await new Promise((resolve) => downServer.close(resolve));
    }
  });
});
