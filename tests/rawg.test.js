import { test } from "node:test";
import assert from "node:assert/strict";
import handler from "../api/games.js";
function stub() {
  const out = { headers: {} },
    res = {
      status(n) {
        out.status = n;
        return this;
      },
      setHeader(k, v) {
        out.headers[k] = v;
      },
      json(x) {
        out.body = x;
        return this;
      },
    };
  return { out, res };
}
test("rejects unsupported methods and does not expose a missing secret", async () => {
  const original = process.env.RAWG_API_KEY;
  delete process.env.RAWG_API_KEY;
  try {
    let s = stub();
    await handler({ method: "POST" }, s.res);
    assert.equal(s.out.status, 405);
    s = stub();
    await handler({ method: "GET" }, s.res);
    assert.equal(s.out.status, 503);
    assert.equal(s.out.body.error, "RAWG not configured");
  } finally {
    if (original !== undefined) process.env.RAWG_API_KEY = original;
  }
});
test("maps RAWG data from a controlled response without leaking the key", async () => {
  const original = process.env.RAWG_API_KEY;
  const originalFetch = globalThis.fetch;
  process.env.RAWG_API_KEY = "local-mock-key";
  globalThis.fetch = async (url, { signal }) => {
    assert.equal(url.origin, "https://api.rawg.io");
    assert.equal(url.pathname, "/api/games");
    assert.equal(url.searchParams.get("key"), "local-mock-key");
    assert(signal instanceof AbortSignal);
    return {
      ok: true,
      json: async () => ({
        results: [
          {
            id: 7,
            name: "Demo Game",
            slug: "demo-game",
            rating: 4.7,
            genres: [{ slug: "puzzle" }],
            platforms: [{ platform: { name: "PC" } }],
          },
        ],
      }),
    };
  };
  try {
    const { out, res } = stub();
    await handler({ method: "GET" }, res);
    assert.equal(out.status, 200);
    assert.equal(out.body[0].genre, "Головоломка");
    assert.equal(out.body[0].platform, "PC");
    assert(!JSON.stringify(out).includes("local-mock-key"));
  } finally {
    globalThis.fetch = originalFetch;
    if (original === undefined) delete process.env.RAWG_API_KEY;
    else process.env.RAWG_API_KEY = original;
  }
});
