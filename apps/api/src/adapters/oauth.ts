import { bytesToBase64Url } from "./webauthn.ts";

export type SupportedOAuthProvider = "github" | "google" | "apple";

export interface OAuthEnvMap {
  readonly GITHUB_CLIENT_ID?: string;
  readonly GITHUB_CLIENT_SECRET?: string;
  readonly GOOGLE_CLIENT_ID?: string;
  readonly GOOGLE_CLIENT_SECRET?: string;
}

export interface OAuthProviderConfig {
  readonly provider: SupportedOAuthProvider;
  readonly configured: boolean;
  readonly clientId: string;
  readonly clientCredential: string;
  readonly authorizeUrl: string;
  readonly tokenUrl: string;
  readonly redirectUri: string;
  readonly scope: string;
}

export interface PkcePair {
  readonly codeVerifier: string;
  readonly codeChallenge: string;
  readonly method: "S256";
}

export interface OAuthStateRecord {
  readonly state: string;
  readonly provider: SupportedOAuthProvider;
  readonly codeVerifier: string;
  readonly redirectUri: string;
  readonly createdAt: number;
  readonly expiresAt: number;
}

export interface OAuthStateStore {
  issue(input: {
    readonly provider: SupportedOAuthProvider;
    readonly codeVerifier: string;
    readonly redirectUri: string;
    readonly now?: number;
  }): OAuthStateRecord;
  consume(state: string, now?: number): OAuthStateRecord | null;
}

export interface OAuthVerifiedProfile {
  readonly provider: SupportedOAuthProvider;
  readonly providerUserId: string;
  readonly email: string;
  readonly name: string;
  readonly emailVerified: boolean;
}

interface TokenExchangePayload {
  readonly access_token?: string;
  readonly error?: string;
  readonly error_description?: string;
}

interface GitHubUserPayload {
  readonly id?: number;
  readonly login?: string;
  readonly name?: string | null;
  readonly email?: string | null;
}

interface GitHubEmailPayload {
  readonly email: string;
  readonly primary: boolean;
  readonly verified: boolean;
}

interface GoogleUserInfoPayload {
  readonly sub?: string;
  readonly email?: string;
  readonly email_verified?: boolean;
  readonly name?: string;
}

const OAUTH_HTTP_TIMEOUT_MS = 8000;

export async function generatePkcePair(): Promise<PkcePair> {
  const bytes = new Uint8Array(32);
  globalThis.crypto.getRandomValues(bytes);
  const codeVerifier = bytesToBase64Url(bytes);
  const encoded = new TextEncoder().encode(codeVerifier);
  const copy = new Uint8Array(encoded.byteLength);
  copy.set(encoded);
  const digest = new Uint8Array(
    await globalThis.crypto.subtle.digest("SHA-256", copy.buffer),
  );
  return {
    codeVerifier,
    codeChallenge: bytesToBase64Url(digest),
    method: "S256",
  };
}

export function createOAuthStateStore(ttlMs = 600_000): OAuthStateStore {
  const store = new Map<string, OAuthStateRecord>();

  const prune = (now: number): void => {
    for (const [key, entry] of store.entries()) {
      if (now >= entry.expiresAt) {
        store.delete(key);
      }
    }
  };

  return {
    issue(input): OAuthStateRecord {
      const now = input.now ?? Date.now();
      prune(now);
      const random = new Uint8Array(24);
      globalThis.crypto.getRandomValues(random);
      const record: OAuthStateRecord = {
        state: bytesToBase64Url(random),
        provider: input.provider,
        codeVerifier: input.codeVerifier,
        redirectUri: input.redirectUri,
        createdAt: now,
        expiresAt: now + ttlMs,
      };
      store.set(record.state, record);
      return record;
    },
    consume(state: string, now = Date.now()): OAuthStateRecord | null {
      prune(now);
      const record = store.get(state);
      if (!record) {
        return null;
      }
      store.delete(state);
      return now >= record.expiresAt ? null : record;
    },
  };
}

export function resolveOAuthProviderConfig(
  provider: SupportedOAuthProvider,
  env: OAuthEnvMap,
  callbackOrigin: string,
): OAuthProviderConfig {
  const origin = callbackOrigin.replace(/\/+$/, "");
  const redirectUri = `${origin}/api/auth/oauth/${provider}/callback`;

  if (provider === "github") {
    const clientId = env.GITHUB_CLIENT_ID?.trim() ?? "";
    const clientCredential = env.GITHUB_CLIENT_SECRET?.trim() ?? "";
    return {
      provider,
      configured: clientId.length > 0 && clientCredential.length > 0,
      clientId,
      clientCredential,
      authorizeUrl: "https://github.com/login/oauth/authorize",
      tokenUrl: "https://github.com/login/oauth/access_token",
      redirectUri,
      scope: "read:user user:email",
    };
  }

  if (provider === "google") {
    const clientId = env.GOOGLE_CLIENT_ID?.trim() ?? "";
    const clientCredential = env.GOOGLE_CLIENT_SECRET?.trim() ?? "";
    return {
      provider,
      configured: clientId.length > 0 && clientCredential.length > 0,
      clientId,
      clientCredential,
      authorizeUrl: "https://accounts.google.com/o/oauth2/v2/auth",
      tokenUrl: "https://oauth2.googleapis.com/token",
      redirectUri,
      scope: "openid email profile",
    };
  }

  return {
    provider: "apple",
    configured: false,
    clientId: "",
    clientCredential: "",
    authorizeUrl: "https://appleid.apple.com/auth/authorize",
    tokenUrl: "https://appleid.apple.com/auth/token",
    redirectUri,
    scope: "name email",
  };
}

export function buildOAuthAuthorizationUrl(
  config: OAuthProviderConfig,
  state: string,
  codeChallenge: string,
): string {
  const url = new URL(config.authorizeUrl);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("client_id", config.clientId);
  url.searchParams.set("redirect_uri", config.redirectUri);
  url.searchParams.set("scope", config.scope);
  url.searchParams.set("state", state);
  url.searchParams.set("code_challenge", codeChallenge);
  url.searchParams.set("code_challenge_method", "S256");
  return url.toString();
}

export async function exchangeOAuthCode(input: {
  readonly config: OAuthProviderConfig;
  readonly code: string;
  readonly codeVerifier: string;
  readonly fetchImpl?: typeof fetch;
}): Promise<OAuthVerifiedProfile> {
  const fetchFn = input.fetchImpl ?? ((req, init) => fetch(req, init));
  const form = new URLSearchParams({
    grant_type: "authorization_code",
    client_id: input.config.clientId,
    client_secret: input.config.clientCredential,
    code: input.code,
    redirect_uri: input.config.redirectUri,
    code_verifier: input.codeVerifier,
  });

  const tokenRes = await fetchFn(input.config.tokenUrl, {
    method: "POST",
    headers: {
      accept: "application/json",
      "content-type": "application/x-www-form-urlencoded",
    },
    body: form.toString(),
    signal: AbortSignal.timeout(OAUTH_HTTP_TIMEOUT_MS),
  });
  if (!tokenRes.ok) {
    throw new Error(`OAuth token exchange failed with HTTP ${String(tokenRes.status)}`);
  }
  const tokenBody = (await tokenRes.json()) as TokenExchangePayload;
  const accessToken = tokenBody.access_token?.trim();
  if (!accessToken) {
    throw new Error(tokenBody.error_description || tokenBody.error || "Missing OAuth access_token");
  }

  if (input.config.provider === "github") {
    const headers = {
      accept: "application/vnd.github+json",
      authorization: `Bearer ${accessToken}`,
      "user-agent": "vibecloud-control-plane",
    };
    const userRes = await fetchFn("https://api.github.com/user", {
      method: "GET",
      headers,
      signal: AbortSignal.timeout(OAUTH_HTTP_TIMEOUT_MS),
    });
    if (!userRes.ok) {
      throw new Error(`GitHub profile fetch failed with HTTP ${String(userRes.status)}`);
    }
    const user = (await userRes.json()) as GitHubUserPayload;
    let verifiedEmail = "";
    const emailsRes = await fetchFn("https://api.github.com/user/emails", {
      method: "GET",
      headers,
      signal: AbortSignal.timeout(OAUTH_HTTP_TIMEOUT_MS),
    });
    if (emailsRes.ok) {
      const emails = (await emailsRes.json()) as readonly GitHubEmailPayload[];
      const primary = emails.find((item) => item.primary && item.verified);
      const anyVerified = emails.find((item) => item.verified);
      verifiedEmail = primary?.email ?? anyVerified?.email ?? "";
    }
    if (!verifiedEmail && user.email) {
      verifiedEmail = user.email;
    }
    if (!verifiedEmail) {
      throw new Error("GitHub account has no verified email address.");
    }
    return {
      provider: "github",
      providerUserId: String(user.id ?? user.login ?? verifiedEmail),
      email: verifiedEmail.toLowerCase(),
      name: user.name?.trim() || user.login?.trim() || verifiedEmail.split("@")[0] || "Builder",
      emailVerified: true,
    };
  }

  const profileRes = await fetchFn("https://openidconnect.googleapis.com/v1/userinfo", {
    method: "GET",
    headers: {
      accept: "application/json",
      authorization: `Bearer ${accessToken}`,
    },
    signal: AbortSignal.timeout(OAUTH_HTTP_TIMEOUT_MS),
  });
  if (!profileRes.ok) {
    throw new Error(`Google userinfo fetch failed with HTTP ${String(profileRes.status)}`);
  }
  const profile = (await profileRes.json()) as GoogleUserInfoPayload;
  if (!profile.email || profile.email_verified === false) {
    throw new Error("Google account email is missing or unverified.");
  }
  return {
    provider: "google",
    providerUserId: profile.sub ?? profile.email,
    email: profile.email.toLowerCase(),
    name: profile.name?.trim() || profile.email.split("@")[0] || "Builder",
    emailVerified: true,
  };
}
