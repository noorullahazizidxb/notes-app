/**
 * Cloudflare Pages Function: forwards every /api/* request on the custom domain to the
 * migrated API origin (API_ORIGIN), preserving method, headers, body, redirects and cookies.
 * Google OAuth callbacks stay on the registered custom-domain redirect URI.
 */
type PagesFunctionHandler = (context: { request: Request; env: Env }) => Promise<Response>;

interface Env {
  readonly API_ORIGIN?: string;
  readonly PROXY_SHARED_SECRET?: string;
}

const DEFAULT_API_ORIGIN = "https://notes-api-v1p9.onrender.com";

const HOP_BY_HOP_HEADERS: readonly string[] = [
  "connection",
  "keep-alive",
  "transfer-encoding",
  "upgrade",
  "host",
  "content-length",
];

export const onRequest: PagesFunctionHandler = async ({ request, env }) => {
  const incoming = new URL(request.url);
  const origin = (env.API_ORIGIN?.trim() || DEFAULT_API_ORIGIN).replace(/\/+$/, "");
  const target = new URL(incoming.pathname + incoming.search, origin + "/");

  const headers = new Headers(request.headers);
  for (const name of HOP_BY_HOP_HEADERS) headers.delete(name);
  headers.set("x-forwarded-host", incoming.host);
  headers.set("x-forwarded-proto", incoming.protocol.replace(":", ""));
  // Used by the API's rate limiter; overwrites anything the caller sent.
  headers.delete("x-notes-client-ip");
  headers.delete("x-notes-proxy-secret");
  if (env.PROXY_SHARED_SECRET) headers.set("x-notes-proxy-secret", env.PROXY_SHARED_SECRET);
  const clientIp = request.headers.get("cf-connecting-ip");
  if (clientIp) headers.set("x-notes-client-ip", clientIp);

  const hasBody = request.method !== "GET" && request.method !== "HEAD";
  const upstream = await fetch(target, {
    method: request.method,
    headers,
    body: hasBody ? await request.arrayBuffer() : undefined,
    redirect: "manual",
  });

  const responseHeaders = new Headers(upstream.headers);
  responseHeaders.delete("content-encoding");
  responseHeaders.delete("content-length");
  responseHeaders.delete("transfer-encoding");
  return new Response(upstream.body, {
    status: upstream.status,
    statusText: upstream.statusText,
    headers: responseHeaders,
  });
};
