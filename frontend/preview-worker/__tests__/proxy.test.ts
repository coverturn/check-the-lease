import { describe, it, expect, vi } from "vitest";
import { handlePreviewRequest, type PreviewWorkerEnv } from "../index";

function makeEnv(overrides: Partial<PreviewWorkerEnv> = {}): PreviewWorkerEnv {
  return {
    ASSETS: {
      fetch: vi.fn(async () => new Response("<html>asset</html>", { status: 200 })),
    },
    ENABLE_ENGINE_PROXY: "false",
    ...overrides,
  };
}

describe("preview Worker /api/* real-engine proxy", () => {
  it("serves non-/api/* routes directly from ASSETS", async () => {
    const env = makeEnv();
    const res = await handlePreviewRequest(new Request("https://preview.example/states/ca"), env);
    expect(res.status).toBe(200);
    expect(await res.text()).toBe("<html>asset</html>");
    expect(env.ASSETS.fetch).toHaveBeenCalledTimes(1);
  });

  it("fails closed with 503 on /api/* when ENABLE_ENGINE_PROXY is not 'true'", async () => {
    const env = makeEnv({
      ENABLE_ENGINE_PROXY: "false",
      ENGINE_URL: "https://engine.example.run.app",
      ENGINE_KEY: "test-secret-value",
    });
    const fetchSpy = vi.fn();
    const res = await handlePreviewRequest(
      new Request("https://preview.example/api/v1/scans", { method: "POST" }),
      env,
      fetchSpy,
    );
    expect(res.status).toBe(503);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("fails closed with 503 when ENGINE_URL or ENGINE_KEY secret is missing", async () => {
    const env = makeEnv({
      ENABLE_ENGINE_PROXY: "true",
      ENGINE_URL: "https://engine.example.run.app",
      ENGINE_KEY: undefined,
    });
    const fetchSpy = vi.fn();
    const res = await handlePreviewRequest(
      new Request("https://preview.example/api/v1/ask", { method: "POST" }),
      env,
      fetchSpy,
    );
    expect(res.status).toBe(503);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("proxies /api/* to ENGINE_URL with X-Engine-Key secret and CF-Connecting-IP as X-Client-IP", async () => {
    const env = makeEnv({
      ENABLE_ENGINE_PROXY: "true",
      ENGINE_URL: "https://engine.example.run.app",
      ENGINE_KEY: "secret-from-worker-binding",
    });

    const fetchSpy = vi.fn(async (_url: RequestInfo | URL, _init?: RequestInit) => {
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });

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
    const [targetUrl, init] = fetchSpy.mock.calls[0];
    expect(targetUrl).toBe("https://engine.example.run.app/v1/scans?lang=es");

    const forwardedHeaders = new Headers(init?.headers);
    expect(forwardedHeaders.get("X-Engine-Key")).toBe("secret-from-worker-binding");
    expect(forwardedHeaders.get("X-Client-IP")).toBe("203.0.113.42");
    expect(forwardedHeaders.get("Content-Type")).toBe("application/json");
  });
});
