import { createHash, randomBytes } from "node:crypto";

export const VC_SESSION_COOKIE_HTTPS = "__Host-vc_session";
export const VC_SESSION_COOKIE_LOCAL = "vc_session";
export const VC_SESSION_TTL_SECONDS = 60 * 60 * 24 * 14;

export const FETCH_METADATA_EXEMPT_PATHS: readonly string[] = [
  "/api/billing/webhooks/stripe",
  "/api/auth/oauth/github/callback",
  "/api/auth/oauth/google/callback",
  "/api/auth/oauth/apple/callback",
  "/api/mcp",
];

const SAFE_METHODS = new Set<string>(["GET", "HEAD", "OPTIONS"]);
const ALLOWED_FETCH_SITES = new Set<string>(["same-origin", "same-site", "none"]);

export function jsonResponse(
  body: unknown,
  status = 200,
  extraHeaders?: HeadersInit,
): Response {
  const headers = new Headers(extraHeaders);
  headers.set("content-type", "application/json; charset=utf-8");
  headers.set("cache-control", "no-store");
  headers.set("x-content-type-options", "nosniff");
  headers.set("referrer-policy", "strict-origin-when-cross-origin");
  headers.set("vary", "Sec-Fetch-Dest, Sec-Fetch-Mode, Sec-Fetch-Site");
  return new Response(JSON.stringify(body), { status, headers });
}

export async function readJsonBody(request: Request): Promise<unknown> {
  try {
    const raw: unknown = await request.json();
    return raw;
  } catch {
    return null;
  }
}

export function checkFetchMetadata(request: Request): Response | null {
  if (SAFE_METHODS.has(request.method.toUpperCase())) {
    return null;
  }
  const pathname = new URL(request.url).pathname;
  if (
    FETCH_METADATA_EXEMPT_PATHS.includes(pathname) ||
    pathname.startsWith("/api/review/") ||
    pathname.startsWith("/api/device/") ||
    pathname.startsWith("/v1/apps/")
  ) {
    return null;
  }
  const fetchSite = request.headers.get("sec-fetch-site")?.trim().toLowerCase();
  if (!fetchSite || ALLOWED_FETCH_SITES.has(fetchSite)) {
    return null;
  }
  return jsonResponse(
    {
      code: "FORBIDDEN_CROSS_SITE",
      error: "Cross-site mutation rejected by Fetch Metadata policy",
    },
    403,
  );
}

export function isSecureRequest(request: Request): boolean {
  const forwarded = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim().toLowerCase();
  if (forwarded === "https") {
    return true;
  }
  return new URL(request.url).protocol === "https:";
}

export function parseCookies(cookieHeader: string | null): Readonly<Record<string, string>> {
  if (!cookieHeader) {
    return {};
  }
  const out: Record<string, string> = {};
  for (const part of cookieHeader.split(";")) {
    const idx = part.indexOf("=");
    if (idx <= 0) {
      continue;
    }
    const key = part.slice(0, idx).trim();
    const rawVal = part.slice(idx + 1).trim();
    if (!key) {
      continue;
    }
    try {
      out[key] = decodeURIComponent(rawVal);
    } catch {
      out[key] = rawVal;
    }
  }
  return out;
}

export function extractSessionCookie(request: Request): string | null {
  const cookies = parseCookies(request.headers.get("cookie"));
  const bearer = request.headers.get("authorization");
  if (bearer && bearer.toLowerCase().startsWith("bearer ")) {
    const token = bearer.slice(7).trim();
    if (token.length > 0) {
      return token;
    }
  }
  return cookies[VC_SESSION_COOKIE_HTTPS] ?? cookies[VC_SESSION_COOKIE_LOCAL] ?? null;
}

export function createOpaqueToken(byteLength = 32): string {
  return randomBytes(byteLength).toString("base64url");
}

export function hashOpaqueToken(rawToken: string): string {
  return createHash("sha256").update(rawToken, "utf8").digest("hex");
}

export function buildSessionSetCookie(
  rawToken: string,
  secure: boolean,
  maxAgeSeconds = VC_SESSION_TTL_SECONDS,
): string {
  const encoded = encodeURIComponent(rawToken);
  if (secure) {
    return `${VC_SESSION_COOKIE_HTTPS}=${encoded}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=${String(maxAgeSeconds)}`;
  }
  return `${VC_SESSION_COOKIE_LOCAL}=${encoded}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${String(maxAgeSeconds)}`;
}

export function buildClearSessionCookie(secure: boolean): string {
  if (secure) {
    return `${VC_SESSION_COOKIE_HTTPS}=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0`;
  }
  return `${VC_SESSION_COOKIE_LOCAL}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0`;
}

export function formatSseFrame(eventName: string, payload: unknown, id?: string): string {
  const idLine = id ? `id: ${id}\n` : "";
  return `${idLine}event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`;
}
