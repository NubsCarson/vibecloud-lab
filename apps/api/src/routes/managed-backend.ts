import {
  asOrgId,
  vibeAuthLoginRequestSchema,
  vibeAuthSignupRequestSchema,
  vibeBillingCheckoutRequestSchema,
  vibeBillingPlanRequestSchema,
  type ManagedBackendOverview,
  type ManagedBackendProvisionResult,
  type VibeAuthResponse,
  type VibeAuthUser,
  type VibeDbRow,
} from "@repo/contracts";
import type {
  OrgFieldCipher,
  ProjectBackendConfigRecord,
  ProjectRecord,
  VibeAuthUserRecord,
  VibeCloudRepositories,
  VibeDbRowRecord,
} from "@repo/db";
import {
  jsonResponse,
  readJsonBody,
  requireAuth,
  requireOrgPermission,
  type AuthenticatedContext,
  type RealtimeHub,
} from "../middleware/index.ts";
import type { CacheBlobStore } from "./cache.ts";
import type { RouteHandler } from "./identity.ts";
import { handleVibeAiChatCompletions, type ManagedBackendAiEnv } from "./managed-backend-ai.ts";
import {
  generateRandomHex,
  hashPasswordPbkdf2,
  sha256Hex,
  signHs256Jwt,
  verifyHs256Jwt,
  verifyPasswordPbkdf2,
} from "./managed-backend-crypto.ts";

const TABLE_NAME_RE = /^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/;
const STORAGE_KEY_RE = /^[A-Za-z0-9._/-]{1,256}$/;
const MAX_STORAGE_BYTES = 10 * 1024 * 1024;
const JWT_TTL_SECONDS = 60 * 60 * 24 * 7;

const APP_CORS_HEADERS: Readonly<Record<string, string>> = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
  "access-control-allow-headers":
    "Authorization, Content-Type, X-VibeCloud-Own-Key, X-VibeCloud-Own-Provider, X-VibeCloud-User-Token",
  "access-control-expose-headers":
    "X-VibeCloud-Provider-Cents, X-VibeCloud-Markup-Cents, X-VibeCloud-Total-Cents, X-VibeCloud-Meter",
};

const CONTROL_PROVISION_RE = /^\/api\/projects\/([^/]+)\/backend\/provision$/;
const CONTROL_OVERVIEW_RE = /^\/api\/projects\/([^/]+)\/backend\/overview$/;
const APP_BASE_RE = /^\/v1\/apps\/([^/]+)\/(.+)$/;

export interface ManagedBackendRouteDeps {
  readonly repos: VibeCloudRepositories;
  readonly cipher: OrgFieldCipher;
  readonly blobStore: CacheBlobStore;
  readonly hub: RealtimeHub;
  readonly appBaseUrl?: string;
  readonly stripeKey?: string | null;
  readonly aiEnv?: ManagedBackendAiEnv;
  readonly fetchImpl?: typeof fetch;
}

interface VerifiedAppRequest {
  readonly project: ProjectRecord;
  readonly config: ProjectBackendConfigRecord;
}

function appJson(body: unknown, status = 200): Response {
  return jsonResponse(body, status, APP_CORS_HEADERS);
}

function resolveOrigin(request: Request, appBaseUrl?: string): string {
  const configured = appBaseUrl?.trim();
  if (configured) {
    return configured.replace(/\/$/, "");
  }
  return new URL(request.url).origin;
}

function buildBackendUrls(origin: string, projectId: string) {
  const base = `${origin}/v1/apps/${encodeURIComponent(projectId)}`;
  return {
    dbUrl: `${base}/db`,
    authUrl: `${base}/auth`,
    storageUrl: `${base}/storage`,
    aiBaseUrl: `${base}/ai`,
    billingUrl: `${base}/billing`,
  };
}

function mapDbRowDto(row: VibeDbRowRecord): VibeDbRow {
  return {
    id: row.id,
    table: row.tableName,
    data: row.data,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function mapAuthUserDto(user: VibeAuthUserRecord): VibeAuthUser {
  return {
    id: user.id,
    projectId: user.projectId,
    email: user.email,
    name: user.name,
    createdAt: user.createdAt,
  };
}

function extractBearerToken(request: Request): string | null {
  const auth = request.headers.get("authorization") ?? "";
  if (!auth.toLowerCase().startsWith("bearer ")) {
    return null;
  }
  const token = auth.slice(7).trim();
  return token.length > 0 ? token : null;
}

async function authenticateAppKey(
  request: Request,
  projectId: string,
  repos: VibeCloudRepositories,
): Promise<VerifiedAppRequest | null> {
  const token = extractBearerToken(request);
  if (!token) {
    return null;
  }
  const keyHash = await sha256Hex(token);
  const config = repos.backendConfigs.findByKeyHash(keyHash);
  if (!config || config.projectId !== projectId) {
    return null;
  }
  const project = repos.projects.findById(projectId);
  if (!project || project.deletedAt !== null) {
    return null;
  }
  return { project, config };
}

function buildOverviewDto(
  projectId: string,
  origin: string,
  repos: VibeCloudRepositories,
): ManagedBackendOverview {
  const config = repos.backendConfigs.findByProjectId(projectId);
  const urls = buildBackendUrls(origin, projectId);
  const tableStats = repos.vibeDb.listTables(projectId);
  const totalRows = tableStats.reduce((sum, item) => sum + item.rowCount, 0);
  const userCount = repos.vibeAuth.countByProject(projectId);
  const storageStats = repos.vibeStorage.statsByProject(projectId);
  const aiUsage = repos.vibeAi.aggregateByProject(projectId);
  const plans = repos.vibeBilling.listPlans(projectId);
  const entitlements = repos.vibeBilling.listEntitlements(projectId);
  const activeEntitlements = entitlements.filter((item) => item.status === "active");
  const revenueCents = activeEntitlements.reduce((sum, item) => sum + item.amountCents, 0);

  return {
    projectId,
    provisioned: Boolean(config),
    keyHint: config?.keyHint ?? null,
    ...urls,
    tables: tableStats.map((item) => ({
      table: item.tableName,
      rowCount: item.rowCount,
      updatedAt: item.updatedAt,
    })),
    totalRows,
    userCount,
    storageObjectCount: storageStats.count,
    storageTotalBytes: storageStats.totalBytes,
    aiUsage,
    billing: {
      plans,
      checkoutCount: entitlements.length,
      activeEntitlements: activeEntitlements.length,
      revenueCents,
    },
  };
}

async function handleProvision(
  request: Request,
  projectId: string,
  session: AuthenticatedContext | null,
  deps: ManagedBackendRouteDeps,
): Promise<Response> {
  const denied = requireOrgPermission(session, "Build");
  if (denied || !session?.activeOrg) {
    return denied ?? jsonResponse({ error: "Organization context required" }, 403);
  }
  const project = deps.repos.projects.findById(projectId);
  if (!project || project.orgId !== session.activeOrg.id || project.deletedAt !== null) {
    return jsonResponse({ error: "Project not found" }, 404);
  }

  let config = deps.repos.backendConfigs.findByProjectId(project.id);
  let appKey: string;
  if (config) {
    appKey = deps.cipher.decrypt(config.appKeyEnc, `managed-backend:key:${project.id}`);
  } else {
    appKey = `vc_app_${generateRandomHex(24)}`;
    const appKeyHash = await sha256Hex(appKey);
    const jwtSigningKey = generateRandomHex(32);
    const keyHint = `${appKey.slice(0, 11)}...${appKey.slice(-4)}`;
    config = deps.repos.backendConfigs.createIfMissing({
      projectId: project.id,
      orgId: project.orgId,
      appKeyHash,
      appKeyEnc: deps.cipher.encrypt(appKey, `managed-backend:key:${project.id}`),
      keyHint,
      jwtSigningEnc: deps.cipher.encrypt(jwtSigningKey, `managed-backend:jwt:${project.id}`),
    });
    const summary = `Provisioned managed backend (VibeDB, VibeAuth, R2 Storage, VibeAI, VibeBilling) for ${project.name}`;
    deps.repos.activityLog.append({
      orgId: project.orgId,
      category: "project",
      actorUserId: session.user.id,
      actorName: session.user.name,
      actorRole: session.role ?? "Developer",
      summary,
      metadata: { projectId: project.id, keyHint },
    });
    deps.hub.publish({
      type: "activity_logged",
      orgId: asOrgId(project.orgId),
      summary,
    });
  }

  const origin = resolveOrigin(request, deps.appBaseUrl);
  const urls = buildBackendUrls(origin, project.id);
  const envVars: Readonly<Record<string, string>> = {
    VIBECLOUD_PROJECT_ID: project.id,
    VIBECLOUD_APP_KEY: appKey,
    VIBECLOUD_DB_URL: urls.dbUrl,
    VIBECLOUD_AUTH_URL: urls.authUrl,
    VIBECLOUD_STORAGE_URL: urls.storageUrl,
    VIBECLOUD_AI_BASE_URL: urls.aiBaseUrl,
    VIBECLOUD_BILLING_URL: urls.billingUrl,
  };

  const result: ManagedBackendProvisionResult = {
    projectId: project.id,
    appKey,
    ...urls,
    envVars,
    provisionedAt: config.createdAt,
  };
  return jsonResponse(result, 200);
}

function handleOverview(
  request: Request,
  projectId: string,
  session: AuthenticatedContext | null,
  deps: ManagedBackendRouteDeps,
): Response {
  const denied = requireAuth(session);
  if (denied || !session?.activeOrg) {
    return denied ?? jsonResponse({ error: "Organization context required" }, 403);
  }
  const project = deps.repos.projects.findById(projectId);
  if (!project || project.orgId !== session.activeOrg.id) {
    return jsonResponse({ error: "Project not found" }, 404);
  }
  const origin = resolveOrigin(request, deps.appBaseUrl);
  return jsonResponse(buildOverviewDto(project.id, origin, deps.repos), 200);
}

function readNestedField(data: Readonly<Record<string, unknown>>, fieldPath: string): unknown {
  let cursor: unknown = data;
  for (const part of fieldPath.split(".")) {
    if (cursor && typeof cursor === "object" && part in (cursor as Record<string, unknown>)) {
      cursor = (cursor as Record<string, unknown>)[part];
    } else {
      return undefined;
    }
  }
  return cursor;
}

async function handleVibeDbRoutes(
  request: Request,
  projectId: string,
  subPath: string,
  method: string,
  repos: VibeCloudRepositories,
): Promise<Response | null> {
  if (subPath === "db/tables" && method === "GET") {
    const tables = repos.vibeDb.listTables(projectId).map((item) => ({
      table: item.tableName,
      rowCount: item.rowCount,
      updatedAt: item.updatedAt,
    }));
    return appJson({ projectId, tables }, 200);
  }

  const rowMatch = /^db\/tables\/([^/]+)\/([^/]+)$/.exec(subPath);
  if (rowMatch) {
    const table = decodeURIComponent(rowMatch[1] ?? "");
    const rowId = decodeURIComponent(rowMatch[2] ?? "");
    if (!TABLE_NAME_RE.test(table)) {
      return appJson({ error: "Invalid table name" }, 400);
    }
    if (method === "PATCH") {
      const raw = await readJsonBody(request);
      if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
        return appJson({ error: "PATCH payload must be a JSON object" }, 400);
      }
      const updated = repos.vibeDb.patchRow(
        projectId,
        table,
        rowId,
        raw as Readonly<Record<string, unknown>>,
      );
      if (!updated) {
        return appJson({ error: "Row not found" }, 404);
      }
      return appJson(mapDbRowDto(updated), 200);
    }
    if (method === "DELETE") {
      const deleted = repos.vibeDb.deleteRow(projectId, table, rowId);
      if (!deleted) {
        return appJson({ error: "Row not found" }, 404);
      }
      return appJson({ deleted: true, id: rowId, table }, 200);
    }
    return appJson({ error: "Method not allowed" }, 405);
  }

  const tableMatch = /^db\/tables\/([^/]+)$/.exec(subPath);
  if (tableMatch) {
    const table = decodeURIComponent(tableMatch[1] ?? "");
    if (!TABLE_NAME_RE.test(table)) {
      return appJson({ error: "Invalid table name" }, 400);
    }
    if (method === "GET") {
      const url = new URL(request.url);
      const rawLimit = Number.parseInt(url.searchParams.get("limit") ?? "100", 10);
      const rawOffset = Number.parseInt(url.searchParams.get("offset") ?? "0", 10);
      const limit = Number.isInteger(rawLimit) && rawLimit > 0 ? Math.min(rawLimit, 500) : 100;
      const offset = Number.isInteger(rawOffset) && rawOffset >= 0 ? rawOffset : 0;
      const eqParam = url.searchParams.get("eq");

      let rows = repos.vibeDb.listRows(projectId, table);
      if (eqParam) {
        const colonIdx = eqParam.indexOf(":");
        if (colonIdx > 0) {
          const field = eqParam.slice(0, colonIdx);
          const expected = eqParam.slice(colonIdx + 1);
          rows = rows.filter((row) => {
            const actual = readNestedField(row.data, field);
            if (typeof actual === "string" || typeof actual === "number" || typeof actual === "boolean") {
              return String(actual) === expected;
            }
            return false;
          });
        }
      }
      const page = rows.slice(offset, offset + limit).map(mapDbRowDto);
      return appJson({ table, rows: page, total: rows.length, limit, offset }, 200);
    }
    if (method === "POST") {
      const raw = await readJsonBody(request);
      if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
        return appJson({ error: "Row payload must be a JSON object" }, 400);
      }
      const inserted = repos.vibeDb.insertRow(
        projectId,
        table,
        raw as Readonly<Record<string, unknown>>,
      );
      return appJson(mapDbRowDto(inserted), 201);
    }
    return appJson({ error: "Method not allowed" }, 405);
  }

  return null;
}

async function handleVibeStorageRoutes(
  request: Request,
  projectId: string,
  subPath: string,
  method: string,
  deps: ManagedBackendRouteDeps,
): Promise<Response | null> {
  const storageMatch = /^storage\/(.+)$/.exec(subPath);
  if (!storageMatch) {
    return null;
  }
  const objectKey = decodeURIComponent(storageMatch[1] ?? "");
  if (!STORAGE_KEY_RE.test(objectKey) || objectKey.includes("..") || objectKey.startsWith("/")) {
    return appJson({ error: "Invalid storage object key" }, 400);
  }
  const storageKey = `vibe-storage/${projectId}/${objectKey}`;

  if (method === "PUT") {
    const bytes = new Uint8Array(await request.arrayBuffer());
    if (bytes.byteLength > MAX_STORAGE_BYTES) {
      return appJson({ error: "Storage object exceeds 10 MB limit" }, 413);
    }
    const sha256 = await sha256Hex(bytes);
    const contentType = request.headers.get("content-type")?.trim() || "application/octet-stream";
    await deps.blobStore.put(storageKey, bytes);
    const record = deps.repos.vibeStorage.upsert({
      projectId,
      objectKey,
      storageKey,
      contentType,
      bytes: bytes.byteLength,
      sha256,
    });
    return appJson(
      {
        key: record.objectKey,
        storageKey: record.storageKey,
        contentType: record.contentType,
        bytes: record.bytes,
        sha256: record.sha256,
        updatedAt: record.updatedAt,
      },
      200,
    );
  }

  if (method === "GET") {
    const record = deps.repos.vibeStorage.findByKey(projectId, objectKey);
    if (!record) {
      return appJson({ error: "Storage object not found" }, 404);
    }
    const bytes = await deps.blobStore.get(record.storageKey);
    if (!bytes) {
      return appJson({ error: "Storage object missing from bucket" }, 404);
    }
    return new Response(new Uint8Array(bytes), {
      status: 200,
      headers: {
        "content-type": record.contentType,
        "content-length": String(bytes.byteLength),
        etag: `"${record.sha256}"`,
        "x-vibecloud-storage-key": record.storageKey,
        "x-content-type-options": "nosniff",
        ...APP_CORS_HEADERS,
      },
    });
  }

  if (method === "DELETE") {
    const record = deps.repos.vibeStorage.findByKey(projectId, objectKey);
    if (!record) {
      return appJson({ error: "Storage object not found" }, 404);
    }
    await deps.blobStore.delete(record.storageKey);
    deps.repos.vibeStorage.deleteByKey(projectId, objectKey);
    return appJson({ deleted: true, key: objectKey }, 200);
  }

  return appJson({ error: "Method not allowed" }, 405);
}

async function issueAuthResponse(
  user: VibeAuthUserRecord,
  config: ProjectBackendConfigRecord,
  cipher: OrgFieldCipher,
): Promise<VibeAuthResponse> {
  const signingKey = cipher.decrypt(config.jwtSigningEnc, `managed-backend:jwt:${user.projectId}`);
  const nowSec = Math.floor(Date.now() / 1000);
  const expSec = nowSec + JWT_TTL_SECONDS;
  const token = await signHs256Jwt(
    {
      sub: user.id,
      pid: user.projectId,
      email: user.email,
      name: user.name,
      iat: nowSec,
      exp: expSec,
    },
    signingKey,
  );
  return {
    user: mapAuthUserDto(user),
    token,
    expiresAt: expSec * 1000,
  };
}

async function handleVibeAuthRoutes(
  request: Request,
  projectId: string,
  subPath: string,
  method: string,
  deps: ManagedBackendRouteDeps,
): Promise<Response | null> {
  if (subPath === "auth/me" && method === "GET") {
    const config = deps.repos.backendConfigs.findByProjectId(projectId);
    if (!config) {
      return appJson({ error: "Managed backend is not provisioned for this project" }, 404);
    }
    const explicitUserToken = request.headers.get("x-vibecloud-user-token")?.trim() || null;
    const bearer = extractBearerToken(request);
    let jwt: string | null = explicitUserToken;
    if (!jwt && bearer && !bearer.startsWith("vc_app_")) {
      jwt = bearer;
    } else if (bearer?.startsWith("vc_app_")) {
      const verified = await authenticateAppKey(request, projectId, deps.repos);
      if (!verified) {
        return appJson({ error: "Invalid VibeCloud app key" }, 401);
      }
    }
    if (!jwt) {
      return appJson({ error: "User token required in Authorization or X-VibeCloud-User-Token" }, 401);
    }
    const signingKey = deps.cipher.decrypt(config.jwtSigningEnc, `managed-backend:jwt:${projectId}`);
    const payload = await verifyHs256Jwt<{ readonly sub?: string; readonly pid?: string }>(
      jwt,
      signingKey,
    );
    if (!payload?.sub || payload.pid !== projectId) {
      return appJson({ error: "Invalid or expired user token" }, 401);
    }
    const user = deps.repos.vibeAuth.findById(projectId, payload.sub);
    if (!user) {
      return appJson({ error: "User not found" }, 401);
    }
    return appJson({ user: mapAuthUserDto(user) }, 200);
  }

  if (subPath !== "auth/signup" && subPath !== "auth/login") {
    return null;
  }

  const verified = await authenticateAppKey(request, projectId, deps.repos);
  if (!verified) {
    return appJson({ error: "Valid VibeCloud app key required" }, 401);
  }
  if (method !== "POST") {
    return appJson({ error: "Method not allowed" }, 405);
  }

  if (subPath === "auth/signup") {
    const raw = await readJsonBody(request);
    const parsed = vibeAuthSignupRequestSchema.safeParse(raw);
    if (!parsed.success) {
      return appJson({ error: "Provide a valid email and password (min 8 chars)" }, 400);
    }
    const existing = deps.repos.vibeAuth.findByEmail(projectId, parsed.data.email);
    if (existing) {
      return appJson({ code: "EMAIL_EXISTS", error: "An account with this email already exists" }, 409);
    }
    const passwordHash = await hashPasswordPbkdf2(parsed.data.password);
    const derivedName = parsed.data.name ?? (parsed.data.email.split("@")[0] || "User");
    const created = deps.repos.vibeAuth.createUser({
      projectId,
      email: parsed.data.email,
      name: derivedName,
      passwordHash,
    });
    const authPayload = await issueAuthResponse(created, verified.config, deps.cipher);
    return appJson(authPayload, 201);
  }

  const raw = await readJsonBody(request);
  const parsed = vibeAuthLoginRequestSchema.safeParse(raw);
  if (!parsed.success) {
    return appJson({ error: "Provide email and password" }, 400);
  }
  const user = deps.repos.vibeAuth.findByEmail(projectId, parsed.data.email);
  if (!user) {
    return appJson({ code: "INVALID_CREDENTIALS", error: "Invalid email or password" }, 401);
  }
  const ok = await verifyPasswordPbkdf2(parsed.data.password, user.passwordHash);
  if (!ok) {
    return appJson({ code: "INVALID_CREDENTIALS", error: "Invalid email or password" }, 401);
  }
  const authPayload = await issueAuthResponse(user, verified.config, deps.cipher);
  return appJson(authPayload, 200);
}

async function createStripeCheckoutSession(
  stripeKey: string,
  input: {
    readonly planName: string;
    readonly amountCents: number;
    readonly interval: "month" | "one_time";
    readonly email: string;
    readonly successUrl: string;
    readonly cancelUrl: string;
    readonly projectId: string;
    readonly planSlug: string;
  },
  fetchFn: typeof fetch,
): Promise<{ readonly id: string; readonly url: string }> {
  const params = new URLSearchParams();
  params.set("mode", input.interval === "month" ? "subscription" : "payment");
  params.set("customer_email", input.email);
  params.set("success_url", input.successUrl);
  params.set("cancel_url", input.cancelUrl);
  params.set("line_items[0][quantity]", "1");
  params.set("line_items[0][price_data][currency]", "usd");
  params.set("line_items[0][price_data][unit_amount]", String(input.amountCents));
  params.set("line_items[0][price_data][product_data][name]", input.planName);
  if (input.interval === "month") {
    params.set("line_items[0][price_data][recurring][interval]", "month");
  }
  params.set("metadata[vibecloud_project_id]", input.projectId);
  params.set("metadata[vibecloud_plan_slug]", input.planSlug);

  const res = await fetchFn("https://api.stripe.com/v1/checkout/sessions", {
    method: "POST",
    headers: {
      authorization: `Bearer ${stripeKey}`,
      "content-type": "application/x-www-form-urlencoded",
    },
    body: params.toString(),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) {
    throw new Error(`Stripe checkout session creation failed (HTTP ${String(res.status)})`);
  }
  const data = (await res.json()) as { readonly id?: string; readonly url?: string };
  if (!data.id || !data.url) {
    throw new Error("Stripe checkout response missing session URL");
  }
  return { id: data.id, url: data.url };
}

async function handleVibeBillingRoutes(
  request: Request,
  projectId: string,
  subPath: string,
  method: string,
  deps: ManagedBackendRouteDeps,
): Promise<Response | null> {
  if (subPath === "billing/plans") {
    if (method === "GET") {
      return appJson({ projectId, plans: deps.repos.vibeBilling.listPlans(projectId) }, 200);
    }
    if (method !== "POST") {
      return appJson({ error: "Method not allowed" }, 405);
    }
    const raw = await readJsonBody(request);
    const parsed = vibeBillingPlanRequestSchema.safeParse(raw);
    if (!parsed.success) {
      return appJson({ error: "Invalid billing plan payload" }, 400);
    }
    const plan = deps.repos.vibeBilling.upsertPlan({
      projectId,
      slug: parsed.data.slug,
      name: parsed.data.name,
      amountCents: parsed.data.amountCents,
      interval: parsed.data.interval,
    });
    return appJson({ plan }, 201);
  }

  if (subPath === "billing/checkout") {
    if (method !== "POST") {
      return appJson({ error: "Method not allowed" }, 405);
    }
    const raw = await readJsonBody(request);
    const parsed = vibeBillingCheckoutRequestSchema.safeParse(raw);
    if (!parsed.success) {
      return appJson({ error: "Invalid checkout request payload" }, 400);
    }
    const plan = deps.repos.vibeBilling.findPlanBySlug(projectId, parsed.data.planSlug);
    if (!plan) {
      return appJson({ error: "Billing plan not found" }, 404);
    }
    const origin = resolveOrigin(request, deps.appBaseUrl);
    const successUrl = parsed.data.successUrl ?? `${origin}/?checkout=success&plan=${encodeURIComponent(plan.slug)}`;
    const cancelUrl = parsed.data.cancelUrl ?? `${origin}/?checkout=canceled`;

    if (deps.stripeKey?.trim()) {
      try {
        const session = await createStripeCheckoutSession(
          deps.stripeKey.trim(),
          {
            planName: plan.name,
            amountCents: plan.amountCents,
            interval: plan.interval,
            email: parsed.data.email,
            successUrl,
            cancelUrl,
            projectId,
            planSlug: plan.slug,
          },
          deps.fetchImpl ?? fetch,
        );
        const entitlement = deps.repos.vibeBilling.createEntitlement({
          projectId,
          email: parsed.data.email,
          planSlug: plan.slug,
          planName: plan.name,
          status: "pending",
          amountCents: plan.amountCents,
          interval: plan.interval,
          checkoutSessionId: session.id,
        });
        return appJson(
          {
            mode: "stripe",
            sessionId: session.id,
            checkoutUrl: session.url,
            plan,
            entitlement,
          },
          200,
        );
      } catch (err) {
        return appJson(
          { error: err instanceof Error ? err.message : "Stripe checkout failed" },
          502,
        );
      }
    }

    const sessionId = `cs_sandbox_${crypto.randomUUID().slice(0, 12)}`;
    const entitlement = deps.repos.vibeBilling.createEntitlement({
      projectId,
      email: parsed.data.email,
      planSlug: plan.slug,
      planName: plan.name,
      status: "active",
      amountCents: plan.amountCents,
      interval: plan.interval,
      checkoutSessionId: sessionId,
    });
    return appJson(
      {
        mode: "sandbox",
        sessionId,
        checkoutUrl: successUrl,
        plan,
        entitlement,
      },
      200,
    );
  }

  if (subPath === "billing/entitlements") {
    if (method !== "GET") {
      return appJson({ error: "Method not allowed" }, 405);
    }
    const email = new URL(request.url).searchParams.get("email");
    const entitlements = deps.repos.vibeBilling.listEntitlements(projectId, email);
    const activePlans = [
      ...new Set(entitlements.filter((item) => item.status === "active").map((item) => item.planSlug)),
    ];
    return appJson({ projectId, email: email ?? null, entitlements, activePlans }, 200);
  }

  return null;
}

export function createManagedBackendRoutes(deps: ManagedBackendRouteDeps): RouteHandler {
  return {
    async handle(request: Request, session: AuthenticatedContext | null): Promise<Response | null> {
      const url = new URL(request.url);
      const pathname = url.pathname;
      const method = request.method.toUpperCase();

      const provisionMatch = CONTROL_PROVISION_RE.exec(pathname);
      if (provisionMatch) {
        if (method !== "POST") {
          return jsonResponse({ error: "Method not allowed" }, 405);
        }
        return await handleProvision(
          request,
          decodeURIComponent(provisionMatch[1] ?? ""),
          session,
          deps,
        );
      }

      const overviewMatch = CONTROL_OVERVIEW_RE.exec(pathname);
      if (overviewMatch) {
        if (method !== "GET") {
          return jsonResponse({ error: "Method not allowed" }, 405);
        }
        return handleOverview(
          request,
          decodeURIComponent(overviewMatch[1] ?? ""),
          session,
          deps,
        );
      }

      const appMatch = APP_BASE_RE.exec(pathname);
      if (!appMatch) {
        return null;
      }
      if (method === "OPTIONS") {
        return new Response(null, { status: 204, headers: APP_CORS_HEADERS });
      }

      const projectId = decodeURIComponent(appMatch[1] ?? "");
      const subPath = appMatch[2] ?? "";

      const authResponse = await handleVibeAuthRoutes(request, projectId, subPath, method, deps);
      if (authResponse) {
        return authResponse;
      }

      const verified = await authenticateAppKey(request, projectId, deps.repos);
      if (!verified) {
        return appJson({ code: "UNAUTHORIZED_APP_KEY", error: "Valid VibeCloud app key required" }, 401);
      }

      const dbResponse = await handleVibeDbRoutes(request, projectId, subPath, method, deps.repos);
      if (dbResponse) {
        return dbResponse;
      }

      const storageResponse = await handleVibeStorageRoutes(request, projectId, subPath, method, deps);
      if (storageResponse) {
        return storageResponse;
      }

      if (subPath === "ai/chat/completions") {
        if (method !== "POST") {
          return appJson({ error: "Method not allowed" }, 405);
        }
        return await handleVibeAiChatCompletions(request, verified.project, {
          repos: deps.repos,
          aiEnv: deps.aiEnv,
          fetchImpl: deps.fetchImpl,
          corsHeaders: APP_CORS_HEADERS,
        });
      }

      const billingResponse = await handleVibeBillingRoutes(request, projectId, subPath, method, deps);
      if (billingResponse) {
        return billingResponse;
      }

      return appJson({ error: "Managed backend endpoint not found" }, 404);
    },
  };
}
