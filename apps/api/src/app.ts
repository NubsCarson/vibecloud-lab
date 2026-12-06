import { VIBECLOUD_API_PORT, type HealthResponse } from "@repo/contracts";
import {
  createNodeSqliteDbStore,
  createOrgFieldCipher,
  createVibeCloudRepositories,
  type DbStore,
  type OrgFieldCipher,
  type VibeCloudRepositories,
} from "@repo/db";
import {
  createContainerExecutor,
  createEmailDeliveryAdapter,
  createTenantDeployExecutor,
  type ContainerExecutor,
  type EmailDeliveryAdapter,
  type TenantDeployExecutor,
} from "./adapters/index.ts";
import { resolveSessionContext } from "./middleware/index.ts";
import {
  createCacheRoutes,
  createLocalFsCacheBlobStore,
  createMemoryCacheBlobStore,
  type CacheBlobStore,
} from "./routes/cache.ts";
import { createControlPlaneRouter, type ControlPlaneRouter } from "./routes/index.ts";

const DEV_MASTER_KEY_FALLBACK = "vibecloud-local-dev-master-key-v1-32b";
const DEV_TRUSTED_CHECK_TOKEN = "vibecloud-trusted-main-check-token";

export type ApiEnvMap = Readonly<Record<string, string | undefined>>;

export interface CreateVibeCloudApiAppOptions {
  readonly db?: DbStore;
  readonly blobStore?: CacheBlobStore;
  readonly env?: ApiEnvMap;
  readonly fetchImpl?: typeof fetch;
  readonly maxOrgCacheQuotaBytes?: number;
  readonly emailAdapter?: EmailDeliveryAdapter;
  readonly containerExecutor?: ContainerExecutor;
  readonly tenantDeployExecutor?: TenantDeployExecutor;
}

export interface ApiApp {
  readonly port: number;
  readonly db: DbStore;
  readonly repos: VibeCloudRepositories;
  readonly cipher: OrgFieldCipher;
  readonly controlPlane: ControlPlaneRouter;
  readonly seedTidewater: () => ReturnType<ControlPlaneRouter["seedTidewater"]>;
  readonly health: () => HealthResponse;
  handle(request: Request): Promise<Response>;
  close(): void;
}

function resolvePortNumber(env: ApiEnvMap): number {
  const raw = Number(env.VIBECLOUD_API_PORT ?? env.API_PORT ?? env.PORT ?? VIBECLOUD_API_PORT);
  return Number.isInteger(raw) && raw > 0 && raw < 65536 ? raw : VIBECLOUD_API_PORT;
}

function defaultBlobStore(env: ApiEnvMap, dbIsMemory: boolean): CacheBlobStore {
  if (dbIsMemory) {
    return createMemoryCacheBlobStore();
  }
  const cacheDir = env.CACHE_DIR?.trim() || ".cache/r2-artifacts";
  try {
    return createLocalFsCacheBlobStore(cacheDir);
  } catch {
    return createMemoryCacheBlobStore();
  }
}

export function createVibeCloudApiApp(
  options: CreateVibeCloudApiAppOptions = {},
): ApiApp {
  const env = options.env ?? process.env;
  const ownsDb = !options.db;
  const dbPath =
    (env.VIBECLOUD_DATABASE_PATH ?? env.DATABASE_PATH)?.trim() || ".cache/vibecloud.sqlite";
  const db = options.db ?? createNodeSqliteDbStore(dbPath);
  const repos = createVibeCloudRepositories(db);
  const masterKey = env.MASTER_ENCRYPTION_KEY?.trim() || DEV_MASTER_KEY_FALLBACK;
  const cipher = createOrgFieldCipher(masterKey);
  const port = resolvePortNumber(env);
  const appBaseUrl = env.APP_BASE_URL?.trim() || "http://127.0.0.1:5174";
  const blobStore = options.blobStore ?? defaultBlobStore(env, dbPath === ":memory:");
  const trustedCheckToken =
    (env.VIBECLOUD_TRUSTED_CACHE_TOKEN ?? env.TRUSTED_CHECK_TOKEN)?.trim() ||
    DEV_TRUSTED_CHECK_TOKEN;

  const emailAdapter =
    options.emailAdapter ??
    createEmailDeliveryAdapter({
      resendApiKey: env.RESEND_API_KEY,
      emailFrom: env.EMAIL_FROM,
      appBaseUrl,
      fetchImpl: options.fetchImpl,
    });
  const containerExecutor =
    options.containerExecutor ?? createContainerExecutor(env, options.fetchImpl);
  const tenantDeployExecutor =
    options.tenantDeployExecutor ?? createTenantDeployExecutor(env, options.fetchImpl);

  const controlPlane = createControlPlaneRouter({
    repos,
    cipher,
    blobStore,
    stripeKey: env.STRIPE_SECRET_KEY?.trim() || null,
    stripeWebhookKey: env.STRIPE_WEBHOOK_SECRET?.trim() || null,
    appBaseUrl,
    oauthEnv: {
      GITHUB_CLIENT_ID: env.GITHUB_CLIENT_ID,
      GITHUB_CLIENT_SECRET: env.GITHUB_CLIENT_SECRET,
      GOOGLE_CLIENT_ID: env.GOOGLE_CLIENT_ID,
      GOOGLE_CLIENT_SECRET: env.GOOGLE_CLIENT_SECRET,
    },
    aiEnv: {
      OPENROUTER_API_KEY: env.OPENROUTER_API_KEY,
      OPENAI_API_KEY: env.OPENAI_API_KEY,
      ANTHROPIC_API_KEY: env.ANTHROPIC_API_KEY,
      GEMINI_API_KEY: env.GEMINI_API_KEY,
    },
    emailAdapter,
    containerExecutor,
    tenantDeployExecutor,
    fetchImpl: options.fetchImpl,
  });

  const cacheRoutes = createCacheRoutes({
    repos,
    blobStore,
    trustedCheckToken,
    resolveOrgId: (request) => resolveSessionContext(request, repos)?.activeOrg?.id ?? null,
    ...(options.maxOrgCacheQuotaBytes !== undefined
      ? { maxOrgQuotaBytes: options.maxOrgCacheQuotaBytes }
      : {}),
  });

  const health = (): HealthResponse => ({
    ok: true,
    service: "vibecloud-api",
    version: "0.1.0",
    port,
  });

  return {
    port,
    db,
    repos,
    cipher,
    controlPlane,
    seedTidewater: () => controlPlane.seedTidewater(),
    health,
    async handle(request: Request): Promise<Response> {
      const url = new URL(request.url);
      if (url.pathname === "/api/health" && request.method.toUpperCase() === "GET") {
        return new Response(JSON.stringify(health()), {
          status: 200,
          headers: {
            "content-type": "application/json; charset=utf-8",
            "cache-control": "no-store",
            "x-content-type-options": "nosniff",
          },
        });
      }

      const cacheResponse = await cacheRoutes.handle(request);
      if (cacheResponse) {
        return cacheResponse;
      }

      const controlPlaneResponse = await controlPlane.handle(request);
      if (controlPlaneResponse) {
        return controlPlaneResponse;
      }

      return new Response(JSON.stringify({ error: "Not found" }), {
        status: 404,
        headers: {
          "content-type": "application/json; charset=utf-8",
          "cache-control": "no-store",
        },
      });
    },
    close(): void {
      if (ownsDb) {
        db.close();
      }
    },
  };
}

export const createApiApp = createVibeCloudApiApp;
