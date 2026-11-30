/**
 * Preview Worker thin proxy for real-engine mode (gated behind ENABLE_ENGINE_PROXY).
 *
 * Security boundaries:
 * - Non-/api/* requests are served from the static ASSETS binding.
 * - ONLY three routes are allowed under /api/*:
 *     - POST /api/v1/scans  (body cap: 26 MB)
 *     - POST /api/v1/ask    (body cap: 256 KB)
 *     - GET  /api/health    (no body)
 *   Every other /api/* path or HTTP method returns 404 without calling the engine.
 * - Fails closed (503) unless ENABLE_ENGINE_PROXY === "true" and both ENGINE_URL
 *   and the ENGINE_KEY Worker secret are configured.
 * - Enforces body size caps both via Content-Length fast-path AND via streamed byte
 *   counting so chunked uploads cannot bypass the cap (returns 413 without calling engine).
 * - Attaches X-Engine-Key from the Worker secret and X-Client-IP from Cloudflare's
 *   trusted CF-Connecting-IP header (stripping any untrusted client headers).
 */

export const MAX_SCAN_BODY_BYTES = 26 * 1024 * 1024; // 26 MB
export const MAX_ASK_BODY_BYTES = 256 * 1024; // 256 KB

export interface AssetFetcher {
  fetch(request: Request): Promise<Response>;
}

export interface PreviewWorkerEnv {
  ASSETS: AssetFetcher;
  /** Must be explicitly "true" to activate real-engine proxying. */
  ENABLE_ENGINE_PROXY?: string;
  /** Base URL of the Cloud Run engine, e.g. https://check-the-lease-engine-xxxx.run.app */
  ENGINE_URL?: string;
  /** Worker secret set via `wrangler secret put ENGINE_KEY -c wrangler.preview-live.jsonc`. */
  ENGINE_KEY?: string;
}

interface AllowedRoute {
  method: "GET" | "POST";
  upstreamPath: string;
  maxBodyBytes: number;
}

const ALLOWED_ROUTES: Record<string, AllowedRoute> = {
  "/api/v1/scans": {
    method: "POST",
    upstreamPath: "/v1/scans",
    maxBodyBytes: MAX_SCAN_BODY_BYTES,
  },
  "/api/v1/ask": {
    method: "POST",
    upstreamPath: "/v1/ask",
    maxBodyBytes: MAX_ASK_BODY_BYTES,
  },
  "/api/health": {
    method: "GET",
    upstreamPath: "/health",
    maxBodyBytes: 0,
  },
};

function jsonError(status: number, error: string): Response {
  return new Response(JSON.stringify({ error }), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

function buildUpstreamUrl(upstreamPath: string, search: string, engineBaseUrl: string): URL | null {
  let base: URL;
  try {
    base = new URL(engineBaseUrl);
  } catch {
    return null;
  }
  if (base.protocol !== "https:" && base.protocol !== "http:") {
    return null;
  }

  const basePath = base.pathname.replace(/\/+$/, "");
  return new URL(`${basePath}${upstreamPath}${search}`, base.origin);
}

/**
 * Reads a request body up to maxBytes, aborting and returning null if the stream
 * exceeds maxBytes (prevents chunked-transfer bypasses).
 */
async function readBoundedBody(request: Request, maxBytes: number): Promise<Uint8Array | null> {
  const declaredLen = request.headers.get("Content-Length");
  if (declaredLen !== null) {
    const parsed = Number(declaredLen);
    if (!Number.isFinite(parsed) || parsed < 0 || parsed > maxBytes) {
      return null;
    }
  }

  if (!request.body) {
    return new Uint8Array(0);
  }

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => {});
        return null;
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const combined = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return combined;
}

export async function handlePreviewRequest(
  request: Request,
  env: PreviewWorkerEnv,
  fetchImpl: typeof fetch = fetch,
): Promise<Response> {
  const url = new URL(request.url);

  // Serve static frontend assets for all non-API routes
  if (!url.pathname.startsWith("/api/") && url.pathname !== "/api") {
    return env.ASSETS.fetch(request);
  }

  // Strict allow-list: ONLY POST /api/v1/scans, POST /api/v1/ask, and GET /api/health
  const normalizedPath = url.pathname.replace(/\/+$/, "");
  const route = ALLOWED_ROUTES[normalizedPath];
  if (!route || request.method.toUpperCase() !== route.method) {
    return jsonError(404, "Not found.");
  }

  // Fail closed when real-engine mode flag is off
  if (env.ENABLE_ENGINE_PROXY !== "true") {
    return jsonError(503, "Real-engine proxy mode is disabled.");
  }

  const engineUrl = env.ENGINE_URL?.trim();
  const engineKey = env.ENGINE_KEY?.trim();
  if (!engineUrl || !engineKey) {
    return jsonError(503, "Engine proxy is not configured.");
  }

  const upstreamUrl = buildUpstreamUrl(route.upstreamPath, url.search, engineUrl);
  if (!upstreamUrl) {
    return jsonError(500, "Invalid ENGINE_URL configuration.");
  }

  // Enforce strict body cap before calling the engine
  let bodyToForward: Uint8Array | undefined;
  if (route.method === "POST") {
    const bounded = await readBoundedBody(request, route.maxBodyBytes);
    if (bounded === null) {
      return jsonError(413, "Request body exceeds allowed size limit.");
    }
    bodyToForward = bounded;
  }

  // Build clean forwarded headers, stripping untrusted identity/proxy headers
  const headers = new Headers();
  const contentType = request.headers.get("Content-Type");
  if (contentType) headers.set("Content-Type", contentType);
  const accept = request.headers.get("Accept");
  if (accept) headers.set("Accept", accept);
  const acceptLang = request.headers.get("Accept-Language");
  if (acceptLang) headers.set("Accept-Language", acceptLang);

  // Authoritative authentication & client IP headers
  headers.set("X-Engine-Key", engineKey);
  const clientIp = request.headers.get("CF-Connecting-IP")?.trim();
  if (clientIp) {
    headers.set("X-Client-IP", clientIp);
  }

  let upstreamResponse: Response;
  try {
    upstreamResponse = await fetchImpl(upstreamUrl.toString(), {
      method: route.method,
      headers,
      body: bodyToForward,
    });
  } catch {
    return jsonError(502, "Could not reach the analysis engine.");
  }

  const responseHeaders = new Headers(upstreamResponse.headers);
  responseHeaders.set("Cache-Control", "no-store");

  return new Response(upstreamResponse.body, {
    status: upstreamResponse.status,
    statusText: upstreamResponse.statusText,
    headers: responseHeaders,
  });
}

export default {
  async fetch(request: Request, env: PreviewWorkerEnv): Promise<Response> {
    return handlePreviewRequest(request, env);
  },
};
