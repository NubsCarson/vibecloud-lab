import {
  asOrgId,
  demoRoleSwitchSchema,
  magicLinkRequestSchema,
  UNKNOWN_PASSKEY_ERROR,
} from "@repo/contracts";
import type { OrgFieldCipher, VibeCloudRepositories } from "@repo/db";
import {
  createInitialOrgWallet,
  evaluateMagicLink,
  evaluatePasskeySignIn,
  MAGIC_LINK_TTL_MS,
} from "@repo/domain";
import { z } from "zod";
import {
  base64UrlToBytes,
  buildOAuthAuthorizationUrl,
  createEmailDeliveryAdapter,
  createOAuthStateStore,
  createWebAuthnChallengeStore,
  exchangeOAuthCode,
  generatePkcePair,
  resolveOAuthProviderConfig,
  verifyWebAuthnAssertion,
  type EmailDeliveryAdapter,
  type OAuthEnvMap,
  type OAuthStateStore,
  type SupportedOAuthProvider,
  type WebAuthnChallengeStore,
} from "../adapters/index.ts";
import {
  buildAuthMeResponse,
  buildClearSessionCookie,
  buildSessionSetCookie,
  createOpaqueToken,
  hashOpaqueToken,
  isSecureRequest,
  jsonResponse,
  mapPasskeyDto,
  readJsonBody,
  requireAuth,
  resolveSessionContext,
  VC_SESSION_TTL_SECONDS,
  type AuthenticatedContext,
  type RealtimeHub,
} from "../middleware/index.ts";
import { seedTidewaterSandbox, TIDEWATER_ORG_ID } from "./seed-tidewater.ts";

export interface AuthRouteDeps {
  readonly repos: VibeCloudRepositories;
  readonly cipher: OrgFieldCipher;
  readonly hub: RealtimeHub;
  readonly appBaseUrl?: string;
  readonly oauthEnv?: OAuthEnvMap;
  readonly emailAdapter?: EmailDeliveryAdapter;
  readonly challengeStore?: WebAuthnChallengeStore;
  readonly oauthStateStore?: OAuthStateStore;
  readonly fetchImpl?: typeof fetch;
}

export interface AuthRoutesHandler {
  handle(request: Request, session: AuthenticatedContext | null): Promise<Response | null>;
}

interface ResolvedAuthDeps extends AuthRouteDeps {
  readonly appBaseUrl: string;
  readonly oauthEnv: OAuthEnvMap;
  readonly emailAdapter: EmailDeliveryAdapter;
  readonly challengeStore: WebAuthnChallengeStore;
  readonly oauthStateStore: OAuthStateStore;
}

const verifyMagicLinkSchema = z.object({
  token: z.string().trim().min(1),
});

const verifyPasskeySchema = z.object({
  credId: z.string().trim().min(1).optional(),
  credentialId: z.string().trim().min(1).optional(),
  clientDataJSON: z.string().trim().min(1).optional(),
  authenticatorData: z.string().trim().min(1).optional(),
  signature: z.string().trim().min(1).optional(),
});

const registerPasskeySchema = z.object({
  label: z.string().trim().min(1).max(80),
  credId: z.string().trim().min(1).max(200).optional(),
  publicKeyB64: z.string().trim().min(16).max(4096).optional(),
});

function createUserSession(
  repos: VibeCloudRepositories,
  userId: string,
  orgId: string | null,
  deviceLabel: string,
  request: Request,
): { readonly rawToken: string; readonly sessionId: string; readonly setCookie: string } {
  const rawToken = createOpaqueToken(32);
  const sessionId = hashOpaqueToken(rawToken);
  const expiresAt = Date.now() + VC_SESSION_TTL_SECONDS * 1000;
  repos.sessions.create({
    id: sessionId,
    userId,
    orgId,
    deviceLabel,
    expiresAt,
  });
  return {
    rawToken,
    sessionId,
    setCookie: buildSessionSetCookie(rawToken, isSecureRequest(request)),
  };
}

function ensurePersonalOrgForUser(
  repos: VibeCloudRepositories,
  userId: string,
  email: string,
  name: string,
): string {
  const existingOrgs = repos.orgs.listForUser(userId);
  const firstOrg = existingOrgs[0];
  if (firstOrg) {
    return firstOrg.id;
  }
  const user = repos.users.findById(userId);
  const localPart = email.split("@")[0] ?? "studio";
  const slugBase = localPart
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 24);
  const slug = `${slugBase || "studio"}-${userId.slice(-4)}`;
  const org = repos.orgs.create({
    slug,
    name: `${name}'s Studio`,
  });
  repos.orgMembers.upsert({ orgId: org.id, userId, role: "Owner" });

  const trialEligible = !(user?.trialClaimed ?? false);
  const initialWallet = createInitialOrgWallet({
    orgId: asOrgId(org.id),
    trialEligible,
    now: Date.now(),
  });
  if (trialEligible) {
    repos.users.markTrialClaimed(userId);
  }
  repos.wallets.upsert({
    orgId: org.id,
    balanceCents: initialWallet.balanceCents,
    trialGranted: initialWallet.trialGranted,
    trialCreditCents: initialWallet.trialCents,
    trialDaysRemaining: trialEligible ? 30 : 0,
    includedCents: initialWallet.includedCents,
    buildersCount: 1,
    billersCount: 0,
    planDue: false,
    planDeclined: false,
    spentCents: 0,
    markupSpentCents: 0,
    monthlyCapCents: 5000,
    buildsPaused: initialWallet.buildsPaused,
    productionUp: false,
    autoTopupEnabled: false,
    declinedTopups: 0,
    cardLast4: null,
    stripeCustomerId: null,
    activeDealKeyCode: null,
    carriedMillicents: {},
  });
  return org.id;
}

async function handleSignInRoutes(
  deps: ResolvedAuthDeps,
  request: Request,
  url: URL,
  method: string,
  session: AuthenticatedContext | null,
): Promise<Response | null> {
  if (url.pathname === "/api/auth/me" && method === "GET") {
    return jsonResponse(buildAuthMeResponse(session), 200);
  }

  if (url.pathname === "/api/auth/demo" && method === "POST") {
    const seeded = seedTidewaterSandbox(deps.repos, deps.cipher);
    const created = createUserSession(
      deps.repos,
      seeded.maraUserId,
      seeded.orgId,
      "Tidewater Sandbox Browser",
      request,
    );
    const nextRequest = new Request(request.url, {
      headers: { authorization: `Bearer ${created.rawToken}` },
    });
    const nextSession = resolveSessionContext(nextRequest, deps.repos);
    return jsonResponse(buildAuthMeResponse(nextSession), 200, {
      "set-cookie": created.setCookie,
    });
  }

  if (url.pathname === "/api/auth/demo/role" && method === "POST") {
    const authErr = requireAuth(session);
    if (authErr || !session) {
      return authErr;
    }
    const raw = await readJsonBody(request);
    const parsed = demoRoleSwitchSchema.safeParse(raw);
    if (!parsed.success) {
      return jsonResponse({ error: "Invalid demo role" }, 400);
    }
    const roleOverride = parsed.data.role === "Owner" ? null : parsed.data.role;
    deps.repos.sessions.setRoleOverride(
      session.sessionId,
      roleOverride,
      session.activeOrg?.id ?? TIDEWATER_ORG_ID,
    );
    const updated = resolveSessionContext(request, deps.repos);
    return jsonResponse(buildAuthMeResponse(updated), 200);
  }

  if (url.pathname === "/api/auth/magic-link" && method === "POST") {
    const raw = await readJsonBody(request);
    const parsed = magicLinkRequestSchema.safeParse(raw);
    if (!parsed.success) {
      return jsonResponse({ error: "Valid email address is required" }, 400);
    }
    const rawToken = createOpaqueToken(24);
    const tokenHash = hashOpaqueToken(rawToken);
    deps.repos.magicLinks.create({
      tokenHash,
      email: parsed.data.email,
      expiresAt: Date.now() + MAGIC_LINK_TTL_MS,
    });
    const delivery = await deps.emailAdapter.sendMagicLink({
      to: parsed.data.email,
      token: rawToken,
      expiresInMinutes: 15,
    });
    return jsonResponse(
      {
        sent: delivery.delivered,
        expiresInMinutes: 15,
        deliveryMode: delivery.mode,
        provider: delivery.provider,
        messageId: delivery.messageId,
        ...(delivery.error ? { error: delivery.error } : {}),
        ...(delivery.mode === "sandbox" ? { token: rawToken } : {}),
      },
      delivery.delivered ? 200 : 502,
    );
  }

  if (url.pathname === "/api/auth/magic-link/verify" && method === "POST") {
    const raw = await readJsonBody(request);
    const parsed = verifyMagicLinkSchema.safeParse(raw);
    if (!parsed.success) {
      return jsonResponse({ error: "Magic link token is required" }, 400);
    }
    const tokenHash = hashOpaqueToken(parsed.data.token);
    const link = deps.repos.magicLinks.findValidByHash(tokenHash, Date.now());
    if (!link) {
      return jsonResponse(
        { code: "INVALID_MAGIC_LINK", error: "This sign-in link has expired or been replaced." },
        401,
      );
    }
    const decision = evaluateMagicLink({
      createdAt: link.createdAt,
      usedAt: link.usedAt,
      invalidated: link.invalidatedAt !== null,
      now: Date.now(),
    });
    if (!decision.valid) {
      return jsonResponse(
        { code: "INVALID_MAGIC_LINK", error: "This sign-in link is no longer valid." },
        401,
      );
    }
    deps.repos.magicLinks.markUsed(tokenHash, Date.now());
    const existing = deps.repos.users.findByEmail(link.email);
    const localName = link.email.split("@")[0] ?? "user";
    const displayName =
      existing?.name ??
      localName
        .replace(/[._-]+/g, " ")
        .replace(/\b\w/g, (ch) => ch.toUpperCase());
    const user = deps.repos.users.upsert({
      email: link.email,
      name: displayName,
    });
    const orgId = ensurePersonalOrgForUser(deps.repos, user.id, user.email, user.name);
    const created = createUserSession(deps.repos, user.id, orgId, "Magic link browser", request);
    const nextRequest = new Request(request.url, {
      headers: { authorization: `Bearer ${created.rawToken}` },
    });
    const nextSession = resolveSessionContext(nextRequest, deps.repos);
    return jsonResponse(buildAuthMeResponse(nextSession), 200, {
      "set-cookie": created.setCookie,
    });
  }

  return null;
}

async function handleOAuthRoutes(
  deps: ResolvedAuthDeps,
  request: Request,
  url: URL,
  method: string,
): Promise<Response | null> {
  const oauthMatch = /^\/api\/auth\/oauth\/(github|google|apple)$/.exec(url.pathname);
  if (oauthMatch && method === "GET") {
    const provider = (oauthMatch[1] ?? "github") as SupportedOAuthProvider;
    const base = deps.appBaseUrl.replace(/\/+$/, "");
    const config = resolveOAuthProviderConfig(provider, deps.oauthEnv, url.origin);
    if (!config.configured) {
      return jsonResponse(
        {
          provider,
          configured: false,
          mode: "sandbox",
          redirectUrl: `${base}/#signin?oauth=${provider}`,
          sandboxAvailable: true,
        },
        200,
      );
    }
    const pkce = await generatePkcePair();
    const stateRecord = deps.oauthStateStore.issue({
      provider,
      codeVerifier: pkce.codeVerifier,
      redirectUri: config.redirectUri,
    });
    const redirectUrl = buildOAuthAuthorizationUrl(config, stateRecord.state, pkce.codeChallenge);
    return jsonResponse(
      {
        provider,
        configured: true,
        mode: "live",
        redirectUrl,
        state: stateRecord.state,
        codeChallengeMethod: pkce.method,
        sandboxAvailable: true,
      },
      200,
    );
  }

  const callbackMatch = /^\/api\/auth\/oauth\/(github|google|apple)\/callback$/.exec(url.pathname);
  if (callbackMatch && method === "GET") {
    const provider = (callbackMatch[1] ?? "github") as SupportedOAuthProvider;
    const code = url.searchParams.get("code")?.trim() ?? "";
    const state = url.searchParams.get("state")?.trim() ?? "";
    if (!code || !state) {
      return jsonResponse(
        { code: "OAUTH_INVALID_CALLBACK", error: "OAuth code and state are required." },
        400,
      );
    }
    const stateRecord = deps.oauthStateStore.consume(state);
    if (!stateRecord || stateRecord.provider !== provider) {
      return jsonResponse(
        { code: "OAUTH_INVALID_STATE", error: "OAuth state is invalid, expired, or already used." },
        400,
      );
    }
    const config = resolveOAuthProviderConfig(provider, deps.oauthEnv, url.origin);
    if (!config.configured) {
      return jsonResponse(
        { code: "OAUTH_NOT_CONFIGURED", error: `${provider} OAuth is not configured on this server.` },
        503,
      );
    }
    try {
      const profile = await exchangeOAuthCode({
        config,
        code,
        codeVerifier: stateRecord.codeVerifier,
        fetchImpl: deps.fetchImpl,
      });
      const user = deps.repos.users.upsert({
        email: profile.email,
        name: profile.name,
      });
      const orgId = ensurePersonalOrgForUser(deps.repos, user.id, user.email, user.name);
      const created = createUserSession(
        deps.repos,
        user.id,
        orgId,
        `${provider.toUpperCase()} OAuth browser`,
        request,
      );
      const nextRequest = new Request(request.url, {
        headers: { authorization: `Bearer ${created.rawToken}` },
      });
      const nextSession = resolveSessionContext(nextRequest, deps.repos);
      const wantsJson = (request.headers.get("accept") ?? "").includes("application/json");
      if (wantsJson) {
        return jsonResponse(
          { ...buildAuthMeResponse(nextSession), provider: profile.provider },
          200,
          { "set-cookie": created.setCookie },
        );
      }
      const target = `${deps.appBaseUrl.replace(/\/+$/, "")}/#projects`;
      return new Response(null, {
        status: 302,
        headers: {
          location: target,
          "set-cookie": created.setCookie,
          "cache-control": "no-store",
        },
      });
    } catch (error) {
      return jsonResponse(
        {
          code: "OAUTH_EXCHANGE_FAILED",
          error: error instanceof Error ? error.message : "OAuth code exchange failed.",
        },
        401,
      );
    }
  }

  return null;
}

function extractChallengeFromClientData(clientDataJSON: string): string | null {
  try {
    const parsed = JSON.parse(
      new TextDecoder().decode(base64UrlToBytes(clientDataJSON)),
    ) as { readonly challenge?: unknown };
    return typeof parsed.challenge === "string" ? parsed.challenge : null;
  } catch {
    return null;
  }
}

function allowedWebAuthnOrigins(requestUrl: URL, appBaseUrl: string): readonly string[] {
  const origins = new Set<string>([requestUrl.origin]);
  try {
    origins.add(new URL(appBaseUrl).origin);
  } catch {
    origins.add("http://localhost:5174");
  }
  return [...origins];
}

function resolveRpId(requestUrl: URL, appBaseUrl: string): string {
  try {
    return new URL(appBaseUrl).hostname;
  } catch {
    return requestUrl.hostname;
  }
}

async function handlePasskeyRoutes(
  deps: ResolvedAuthDeps,
  request: Request,
  url: URL,
  method: string,
  session: AuthenticatedContext | null,
): Promise<Response | null> {
  if (url.pathname === "/api/auth/passkey/challenge" && method === "POST") {
    const record = deps.challengeStore.issue(session?.user.id ?? null);
    const rpId = resolveRpId(url, deps.appBaseUrl);
    return jsonResponse(
      {
        challenge: record.challenge,
        rpId,
        timeoutMs: 300_000,
        expiresAt: record.expiresAt,
      },
      200,
    );
  }

  if (url.pathname === "/api/auth/passkey/register" && method === "POST") {
    const authErr = requireAuth(session);
    if (authErr || !session) {
      return authErr;
    }
    const raw = await readJsonBody(request);
    const parsed = registerPasskeySchema.safeParse(raw);
    if (!parsed.success) {
      return jsonResponse({ error: "Passkey label is required" }, 400);
    }
    const credId = parsed.data.credId ?? `cred_${createOpaqueToken(12)}`;
    const passkey = deps.repos.passkeys.create({
      userId: session.user.id,
      label: parsed.data.label,
      credentialId: credId,
      publicKeyB64: parsed.data.publicKeyB64 ?? btoa(`pk:${credId}`),
    });
    return jsonResponse({ passkey: mapPasskeyDto(passkey) }, 201);
  }

  if (url.pathname === "/api/auth/passkey/verify" && method === "POST") {
    const raw = await readJsonBody(request);
    const parsed = verifyPasskeySchema.safeParse(raw ?? {});
    if (!parsed.success) {
      return jsonResponse({ error: "Invalid passkey verification payload" }, 400);
    }

    const credId = parsed.data.credentialId ?? parsed.data.credId;
    const hasWebAuthnAssertion = Boolean(
      parsed.data.clientDataJSON || parsed.data.authenticatorData || parsed.data.signature,
    );

    if (hasWebAuthnAssertion) {
      if (
        !credId ||
        !parsed.data.clientDataJSON ||
        !parsed.data.authenticatorData ||
        !parsed.data.signature
      ) {
        return jsonResponse(
          {
            code: "INVALID_WEBAUTHN_PAYLOAD",
            error: "credentialId, clientDataJSON, authenticatorData, and signature are required.",
          },
          400,
        );
      }
      const record = deps.repos.passkeys.findByCredentialId(credId);
      if (!record) {
        const decision = evaluatePasskeySignIn(false);
        return jsonResponse(
          { code: "UNKNOWN_PASSKEY", error: decision.error ?? UNKNOWN_PASSKEY_ERROR },
          401,
        );
      }
      const presentedChallenge = extractChallengeFromClientData(parsed.data.clientDataJSON);
      const issuedChallenge = presentedChallenge
        ? deps.challengeStore.consume(presentedChallenge)
        : null;
      if (!issuedChallenge) {
        return jsonResponse(
          {
            code: "CHALLENGE_MISMATCH",
            error: "WebAuthn challenge is missing, expired, or already used.",
          },
          401,
        );
      }
      const rpId = resolveRpId(url, deps.appBaseUrl);
      const outcome = await verifyWebAuthnAssertion({
        clientDataJSON: parsed.data.clientDataJSON,
        authenticatorData: parsed.data.authenticatorData,
        signature: parsed.data.signature,
        publicKeyB64: record.publicKeyB64,
        expectedChallenge: issuedChallenge.challenge,
        expectedOrigins: allowedWebAuthnOrigins(url, deps.appBaseUrl),
        expectedRpId: rpId,
        previousSignCount: record.counter,
      });
      if (!outcome.verified) {
        return jsonResponse(
          {
            code: outcome.code ?? "INVALID_SIGNATURE",
            error: outcome.error ?? "WebAuthn passkey verification failed.",
          },
          401,
        );
      }
      deps.repos.passkeys.touchCounter(
        record.id,
        Math.max(record.counter + 1, outcome.nextSignCount ?? record.counter + 1),
      );
      if (session && session.user.id === record.userId) {
        return jsonResponse(
          { ...buildAuthMeResponse(session), passkeyVerified: true, verifiedCrypto: true },
          200,
        );
      }
      const orgs = deps.repos.orgs.listForUser(record.userId);
      const created = createUserSession(
        deps.repos,
        record.userId,
        orgs[0]?.id ?? null,
        `Passkey (${record.label})`,
        request,
      );
      const nextRequest = new Request(request.url, {
        headers: { authorization: `Bearer ${created.rawToken}` },
      });
      const nextSession = resolveSessionContext(nextRequest, deps.repos);
      return jsonResponse(
        { ...buildAuthMeResponse(nextSession), passkeyVerified: true, verifiedCrypto: true },
        200,
        { "set-cookie": created.setCookie },
      );
    }

    if (credId) {
      const record = deps.repos.passkeys.findByCredentialId(credId);
      if (!record) {
        const decision = evaluatePasskeySignIn(false);
        return jsonResponse(
          {
            code: "UNKNOWN_PASSKEY",
            error: decision.error ?? UNKNOWN_PASSKEY_ERROR,
          },
          401,
        );
      }
      deps.repos.passkeys.touchCounter(record.id, record.counter + 1);
      if (session && session.user.id === record.userId) {
        return jsonResponse({ ...buildAuthMeResponse(session), passkeyVerified: true }, 200);
      }
      const orgs = deps.repos.orgs.listForUser(record.userId);
      const created = createUserSession(
        deps.repos,
        record.userId,
        orgs[0]?.id ?? null,
        `Passkey (${record.label})`,
        request,
      );
      const nextRequest = new Request(request.url, {
        headers: { authorization: `Bearer ${created.rawToken}` },
      });
      const nextSession = resolveSessionContext(nextRequest, deps.repos);
      return jsonResponse({ ...buildAuthMeResponse(nextSession), passkeyVerified: true }, 200, {
        "set-cookie": created.setCookie,
      });
    }

    if (session && session.passkeys.length > 0) {
      const first = deps.repos.passkeys.listByUserId(session.user.id)[0];
      if (first) {
        deps.repos.passkeys.touchCounter(first.id, first.counter + 1);
      }
      return jsonResponse({ ...buildAuthMeResponse(session), passkeyVerified: true }, 200);
    }

    const decision = evaluatePasskeySignIn(false);
    return jsonResponse(
      {
        code: "UNKNOWN_PASSKEY",
        error: decision.error ?? UNKNOWN_PASSKEY_ERROR,
      },
      401,
    );
  }

  return null;
}

function handleSessionManagementRoutes(
  deps: ResolvedAuthDeps,
  request: Request,
  url: URL,
  method: string,
  session: AuthenticatedContext | null,
): Response | null {

  if (url.pathname === "/api/auth/logout" && method === "POST") {
    if (session) {
      deps.repos.sessions.revokeById(session.sessionId);
    }
    return jsonResponse({ ok: true }, 200, {
      "set-cookie": buildClearSessionCookie(isSecureRequest(request)),
    });
  }

  if (url.pathname === "/api/auth/sessions" && method === "GET") {
    const authErr = requireAuth(session);
    if (authErr || !session) {
      return authErr;
    }
    const list = deps.repos.sessions.listActiveByUserId(session.user.id).map((item) => ({
      id: item.id,
      userId: item.userId,
      deviceLabel: item.deviceLabel,
      expiresAt: item.expiresAt,
      current: item.id === session.sessionId,
    }));
    return jsonResponse({ sessions: list }, 200);
  }

  if (url.pathname === "/api/auth/sessions/revoke-others" && method === "POST") {
    const authErr = requireAuth(session);
    if (authErr || !session) {
      return authErr;
    }
    const revokedCount = deps.repos.sessions.revokeOtherSessions(
      session.user.id,
      session.sessionId,
    );
    return jsonResponse({ ok: true, revokedCount }, 200);
  }

  const revokeSessionMatch = /^\/api\/auth\/sessions\/([^/]+)\/revoke$/.exec(url.pathname);
  if (revokeSessionMatch && method === "POST") {
    const authErr = requireAuth(session);
    if (authErr || !session) {
      return authErr;
    }
    const targetId = decodeURIComponent(revokeSessionMatch[1] ?? "");
    deps.repos.sessions.revokeById(targetId);
    return jsonResponse({ ok: true, id: targetId }, 200);
  }

  if (url.pathname === "/api/account" && method === "DELETE") {
    const authErr = requireAuth(session);
    if (authErr || !session) {
      return authErr;
    }
    for (const org of session.orgs) {
      const member = deps.repos.orgMembers.findByOrgAndUser(org.id, session.user.id);
      if (member?.role === "Owner" && org.phase === "Active") {
        const owners = deps.repos.orgMembers.countOwners(org.id);
        if (owners <= 1) {
          return jsonResponse(
            {
              code: "LAST_OWNER",
              error: `You are the last Owner of ${org.name}. Appoint another Owner or close the organization first.`,
            },
            400,
          );
        }
      }
    }
    deps.repos.users.markTrialClaimed(session.user.id);
    deps.repos.users.softDelete(session.user.id);
    deps.repos.sessions.revokeAllForUser(session.user.id);
    return jsonResponse({ ok: true, deleted: true }, 200, {
      "set-cookie": buildClearSessionCookie(isSecureRequest(request)),
    });
  }

  return null;
}

export function createAuthRoutes(deps: AuthRouteDeps): AuthRoutesHandler {
  const appBaseUrl = deps.appBaseUrl ?? "http://localhost:5174";
  const resolved: ResolvedAuthDeps = {
    ...deps,
    appBaseUrl,
    oauthEnv: deps.oauthEnv ?? {},
    emailAdapter:
      deps.emailAdapter ??
      createEmailDeliveryAdapter({
        appBaseUrl,
        fetchImpl: deps.fetchImpl,
      }),
    challengeStore: deps.challengeStore ?? createWebAuthnChallengeStore(),
    oauthStateStore: deps.oauthStateStore ?? createOAuthStateStore(),
  };

  return {
    async handle(request: Request, session: AuthenticatedContext | null): Promise<Response | null> {
      const url = new URL(request.url);
      const method = request.method.toUpperCase();
      const first = await handleSignInRoutes(resolved, request, url, method, session);
      if (first) {
        return first;
      }
      const oauth = await handleOAuthRoutes(resolved, request, url, method);
      if (oauth) {
        return oauth;
      }
      const passkey = await handlePasskeyRoutes(resolved, request, url, method, session);
      if (passkey) {
        return passkey;
      }
      return handleSessionManagementRoutes(resolved, request, url, method, session);
    },
  };
}
