import { describe, it, expect, vi } from "vitest";
import {
  handlePreviewRequest,
  MAX_ASK_BODY_BYTES,
  MAX_SCAN_BODY_BYTES,
  type PreviewWorkerEnv,
} from "../index";

function makeEnv(overrides: Partial<PreviewWorkerEnv> = {}): PreviewWorkerEnv {
  return {
    ASSETS: {
      fetch: vi.fn(async () => new Response("<html>asset</html>", { status: 200 })),
    },
    ENABLE_ENGINE_PROXY: "true",
    ENGINE_URL: "https://engine.example.run.app",
    ENGINE_KEY: "secret-from-worker-binding",
    ...overrides,
  };
}

function makeChunkedRequest(url: string, totalBytes: number): Request {
  const chunkSize = 64 * 1024;
  let sent = 0;
  const stream = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (sent >= totalBytes) {
        controller.close();
        return;
      }
      const next = Math.min(chunkSize, totalBytes - sent);
      sent += next;
      controller.enqueue(new Uint8Array(next));
    },
  });
  return new Request(url, {
    method: "POST",
    headers: { "Content-Type": "application/octet-stream" },
    body: stream,
    // @ts-expect-error duplex is required by Node/undici for ReadableStream request bodies
    duplex: "half",
  });
}

describe("preview Worker /api/* real-engine proxy", () => {
  it("serves non-/api/* routes directly from ASSETS", async () => {
    const env = makeEnv({ ENABLE_ENGINE_PROXY: "false" });
    const res = await handlePreviewRequest(new Request("https://preview.example/states/ca"), env);
    expect(res.status).toBe(200);
    expect(await res.text()).toBe("<html>asset</html>");
    expect(env.ASSETS.fetch).toHaveBeenCalledTimes(1);
  });

  it("allows POST /api/v1/scans with X-Engine-Key secret and CF-Connecting-IP as X-Client-IP", async () => {
    const env = makeEnv();
    const fetchSpy = vi.fn(async () => new Response(JSON.stringify({ ok: true }), { status: 200 }));

    const req = new Request("https://preview.example/api/v1/scans?lang=es", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "CF-Connecting-IP": "203.0.113.42",
        "X-Engine-Key": "spoofed-key",
        "X-Client-IP": "198.51.100.99",
      },
      body: JSON.stringify({ state: "CA" }),
    });

    const res = await handlePreviewRequest(req, env, fetchSpy as unknown as typeof fetch);
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(fetchSpy).toHaveBeenCalledTimes(1);

    const [targetUrl, init] = fetchSpy.mock.calls[0] as [string, RequestInit];
    expect(targetUrl).toBe("https://engine.example.run.app/v1/scans?lang=es");
    const forwarded = new Headers(init.headers);
    expect(forwarded.get("X-Engine-Key")).toBe("secret-from-worker-binding");
    expect(forwarded.get("X-Client-IP")).toBe("203.0.113.42");
  });

  it("allows POST /api/v1/ask and GET /api/health", async () => {
    const env = makeEnv();
    const fetchSpy = vi.fn(async () => new Response(JSON.stringify({ status: "ok" }), { status: 200 }));

    const askRes = await handlePreviewRequest(
      new Request("https://preview.example/api/v1/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json", "CF-Connecting-IP": "198.51.100.7" },
        body: JSON.stringify({ state: "CA", question: "Deposit cap?" }),
      }),
      env,
      fetchSpy as unknown as typeof fetch,
    );
    expect(askRes.status).toBe(200);
    expect((fetchSpy.mock.calls[0] as [string])[0]).toBe("https://engine.example.run.app/v1/ask");

    const healthRes = await handlePreviewRequest(
      new Request("https://preview.example/api/health", { method: "GET" }),
      env,
      fetchSpy as unknown as typeof fetch,
    );
    expect(healthRes.status).toBe(200);
    expect((fetchSpy.mock.calls[1] as [string])[0]).toBe("https://engine.example.run.app/health");
  });

  it("returns 404 without calling the engine for any disallowed path or HTTP method", async () => {
    const env = makeEnv();
    const fetchSpy = vi.fn();

    const disallowed: Array<[string, string]> = [
      ["GET", "https://preview.example/api/v1/scans"],
      ["DELETE", "https://preview.example/api/v1/scans"],
      ["POST", "https://preview.example/api/v1/scans/extra"],
      ["GET", "https://preview.example/api/v1/ask"],
      ["PUT", "https://preview.example/api/v1/ask"],
      ["POST", "https://preview.example/api/health"],
      ["POST", "https://preview.example/api/v1/feedback"],
      ["GET", "https://preview.example/api/admin"],
      ["GET", "https://preview.example/api"],
    ];

    for (const [method, url] of disallowed) {
      const res = await handlePreviewRequest(
        new Request(url, { method }),
        env,
        fetchSpy as unknown as typeof fetch,
      );
      expect(res.status, `${method} ${url} should return 404`).toBe(404);
    }

    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("fails closed with 503 on allowed routes when ENABLE_ENGINE_PROXY is off or secret is missing", async () => {
    const fetchSpy = vi.fn();

    const disabledRes = await handlePreviewRequest(
      new Request("https://preview.example/api/health"),
      makeEnv({ ENABLE_ENGINE_PROXY: "false" }),
      fetchSpy as unknown as typeof fetch,
    );
    expect(disabledRes.status).toBe(503);

    const missingKeyRes = await handlePreviewRequest(
      new Request("https://preview.example/api/v1/ask", { method: "POST", body: "{}" }),
      makeEnv({ ENGINE_KEY: undefined }),
      fetchSpy as unknown as typeof fetch,
    );
    expect(missingKeyRes.status).toBe(503);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("rejects POST /api/v1/scans over 26 MB (Content-Length and streamed) with 413 without calling engine", async () => {
    const env = makeEnv();
    const fetchSpy = vi.fn();

    // 1. Declared Content-Length > 26 MB
    const headerOver = new Request("https://preview.example/api/v1/scans", {
      method: "POST",
      headers: { "Content-Length": String(MAX_SCAN_BODY_BYTES + 1) },
      body: "small",
    });
    const res1 = await handlePreviewRequest(headerOver, env, fetchSpy as unknown as typeof fetch);
    expect(res1.status).toBe(413);

    // 2. Chunked stream > 26 MB without Content-Length
    const streamOver = makeChunkedRequest("https://preview.example/api/v1/scans", MAX_SCAN_BODY_BYTES + 1024);
    const res2 = await handlePreviewRequest(streamOver, env, fetchSpy as unknown as typeof fetch);
    expect(res2.status).toBe(413);

    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("rejects POST /api/v1/ask over 256 KB (Content-Length and streamed) with 413 without calling engine", async () => {
    const env = makeEnv();
    const fetchSpy = vi.fn();

    // 1. Declared Content-Length > 256 KB
    const headerOver = new Request("https://preview.example/api/v1/ask", {
      method: "POST",
      headers: { "Content-Length": String(MAX_ASK_BODY_BYTES + 1) },
      body: "small",
    });
    const res1 = await handlePreviewRequest(headerOver, env, fetchSpy as unknown as typeof fetch);
    expect(res1.status).toBe(413);

    // 2. Chunked stream > 256 KB without Content-Length
    const streamOver = makeChunkedRequest("https://preview.example/api/v1/ask", MAX_ASK_BODY_BYTES + 512);
    const res2 = await handlePreviewRequest(streamOver, env, fetchSpy as unknown as typeof fetch);
    expect(res2.status).toBe(413);

    // 3. Exactly 256 KB succeeds
    const okSpy = vi.fn(async () => new Response(JSON.stringify({ ok: true }), { status: 200 }));
    const atLimit = makeChunkedRequest("https://preview.example/api/v1/ask", MAX_ASK_BODY_BYTES);
    const res3 = await handlePreviewRequest(atLimit, env, okSpy as unknown as typeof fetch);
    expect(res3.status).toBe(200);
    expect(okSpy).toHaveBeenCalledTimes(1);

    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
