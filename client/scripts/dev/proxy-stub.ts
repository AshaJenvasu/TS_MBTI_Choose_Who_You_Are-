// DEV ONLY. Never imported by app code and never deployed.
// A tiny stand-in for the API, to check the /api dev proxy rules of ADR-007 section 4.
// Run:  bun run scripts/dev/proxy-stub.ts      (STUB_PORT, default 8799; listens on 127.0.0.1 only)
// Point the proxy at it:  API_PROXY_TARGET=http://127.0.0.1:8799
import { createServer } from "node:http";

const port = Number(process.env.STUB_PORT ?? 8799);

const server = createServer((req, res) => {
  const path = new URL(req.url ?? "/", "http://stub.invalid").pathname;

  // (a) echo the request headers the proxy must pass on
  if (path === "/api/_stub/echo") {
    res.writeHead(200, { "content-type": "application/json" });
    res.end(
      JSON.stringify({
        origin: req.headers.origin ?? null,
        cookie: req.headers.cookie ?? null,
      }),
    );
    return;
  }

  // (b) two cookies: the proxy must keep both, with every attribute
  if (path === "/api/_stub/cookie") {
    res.writeHead(200, {
      "content-type": "application/json",
      "set-cookie": [
        "stub_session=abc123; Path=/; Max-Age=3600; HttpOnly; SameSite=Lax",
        "stub_theme=dark; Path=/; SameSite=Lax",
      ],
    });
    res.end(JSON.stringify({ ok: true }));
    return;
  }

  // (c) a redirect to an external URL: the proxy must hand it to the client, not follow it
  if (path === "/api/_stub/redirect") {
    res.writeHead(302, { location: "https://example.invalid/landing" });
    res.end();
    return;
  }

  res.writeHead(404, { "content-type": "application/json" });
  res.end(JSON.stringify({ error: "stub: not found" }));
});

server.listen(port, "127.0.0.1", () => {
  console.log(`proxy stub on http://127.0.0.1:${port}`);
});
