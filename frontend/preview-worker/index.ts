/**
 * Preview Worker thin proxy for real-engine mode (gated behind ENABLE_ENGINE_PROXY).
 *
 * - Non-/api/* requests are served from the static ASSETS binding.
 * - /api/* requests fail closed unless ENABLE_ENGINE_PROXY === "true" and both
 *   ENGINE_URL (var) and ENGINE_KEY (Worker secret) are configured.
 * - Strips the leading /api prefix before forwarding to ENGINE_URL
 *   (e.g. POST /api/v1/scans -> POST ${ENGINE_URL}/v1/scans).
 * - Attaches X-Engine-Key from the Worker secret and X-Client-IP from Cloudflare's
 *   trusted CF-Connecting-IP header (stripping any untrusted client headers).
 */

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

function jsonError(status: number, error: string): Response {
  return new Response(JSON.stringify({ error }), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

function buildUpstreamUrl(requestUrl: string, engineBaseUrl: string): URL | null {
  let base: URL;
  try {
    base = new URL(engineBaseUrl);
  } catch {
    return null;
  }
  if (base.protocol !== "https:" && base.protocol !== "http:") {
    return null;
  }

  const incoming = new URL(requestUrl);
  const strippedPath = incoming.pathname.replace(/^\/api(?=\/|$)/, "") || "/";
  const basePath = base.pathname.replace(/\/+$/, "");
  const target = new URL(`${basePath}${strippedPath}${incoming.search}`, base.origin);
  return target;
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

  // Fail closed when real-engine mode flag is off
  if (env.ENABLE_ENGINE_PROXY !== "true") {
    return jsonError(503, "Real-engine proxy mode is disabled.");
  }

  const engineUrl = env.ENGINE_URL?.trim();
  const engineKey = env.ENGINE_KEY?.trim();
  if (!engineUrl || !engineKey) {
    return jsonError(503, "Engine proxy is not configured.");
  }

  const upstreamUrl = buildUpstreamUrl(request.url, engineUrl);
  if (!upstreamUrl) {
    return jsonError(500, "Invalid ENGINE_URL configuration.");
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

  const hasBody = request.method !== "GET" && request.method !== "HEAD";
  let upstreamResponse: Response;
  try {
    upstreamResponse = await fetchImpl(upstreamUrl.toString(), {
      method: request.method,
      headers,
      body: hasBody ? request.body : undefined,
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
