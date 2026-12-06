import {
  createDurableObjectSqlDbStore,
  type DurableObjectStorageLike,
} from "@repo/db";
import {
  createVibeCloudApiApp,
  type ApiApp,
  type ApiEnvMap,
} from "./app.ts";
import {
  createMemoryCacheBlobStore,
  createR2CacheBlobStore,
  type R2BucketLike,
} from "./routes/cache.ts";

export interface DurableObjectIdLike {
  toString(): string;
}

export interface DurableObjectStubLike {
  fetch(request: Request): Promise<Response>;
}

export interface DurableObjectNamespaceLike {
  idFromName(name: string): DurableObjectIdLike;
  get(id: DurableObjectIdLike): DurableObjectStubLike;
}

export interface DurableObjectStateLike {
  readonly storage: DurableObjectStorageLike;
}

export interface AssetsFetcherLike {
  fetch(request: Request): Promise<Response>;
}

export interface VibeCloudWorkerEnv {
  readonly VIBECLOUD_STATE: DurableObjectNamespaceLike;
  readonly CACHE_BUCKET?: R2BucketLike;
  readonly ASSETS?: AssetsFetcherLike;
  readonly APP_BASE_URL?: string;
  readonly MASTER_ENCRYPTION_KEY?: string;
  readonly TRUSTED_CHECK_TOKEN?: string;
  readonly VIBECLOUD_TRUSTED_CACHE_TOKEN?: string;
  readonly STRIPE_SECRET_KEY?: string;
  readonly STRIPE_WEBHOOK_SECRET?: string;
  readonly GITHUB_CLIENT_ID?: string;
  readonly GITHUB_CLIENT_SECRET?: string;
  readonly GOOGLE_CLIENT_ID?: string;
  readonly GOOGLE_CLIENT_SECRET?: string;
  readonly RESEND_API_KEY?: string;
  readonly EMAIL_FROM?: string;
  readonly VIBECLOUD_CONTAINER_DRIVER?: string;
  readonly BOAT_API_KEY?: string;
  readonly BOAT_API_URL?: string;
  readonly CLOUDFLARE_API_TOKEN?: string;
  readonly CLOUDFLARE_ACCOUNT_ID?: string;
  readonly VIBECLOUD_DISPATCH_NAMESPACE?: string;
  readonly OPENROUTER_API_KEY?: string;
  readonly OPENAI_API_KEY?: string;
  readonly ANTHROPIC_API_KEY?: string;
  readonly GEMINI_API_KEY?: string;
}

function extractWorkerEnv(env: VibeCloudWorkerEnv, fallbackOrigin: string): ApiEnvMap {
  const out: Record<string, string | undefined> = {};
  const keys: readonly (keyof VibeCloudWorkerEnv)[] = [
    "APP_BASE_URL",
    "MASTER_ENCRYPTION_KEY",
    "TRUSTED_CHECK_TOKEN",
    "VIBECLOUD_TRUSTED_CACHE_TOKEN",
    "STRIPE_SECRET_KEY",
    "STRIPE_WEBHOOK_SECRET",
    "GITHUB_CLIENT_ID",
    "GITHUB_CLIENT_SECRET",
    "GOOGLE_CLIENT_ID",
    "GOOGLE_CLIENT_SECRET",
    "RESEND_API_KEY",
    "EMAIL_FROM",
    "VIBECLOUD_CONTAINER_DRIVER",
    "BOAT_API_KEY",
    "BOAT_API_URL",
    "CLOUDFLARE_API_TOKEN",
    "CLOUDFLARE_ACCOUNT_ID",
    "VIBECLOUD_DISPATCH_NAMESPACE",
    "OPENROUTER_API_KEY",
    "OPENAI_API_KEY",
    "ANTHROPIC_API_KEY",
    "GEMINI_API_KEY",
  ];
  for (const key of keys) {
    const value = env[key];
    if (typeof value === "string" && value.length > 0) {
      out[key] = value;
    }
  }
  if (!out.APP_BASE_URL) {
    out.APP_BASE_URL = fallbackOrigin;
  }
  return out;
}

export class VibeCloudStateDO {
  private readonly state: DurableObjectStateLike;
  private readonly env: VibeCloudWorkerEnv;
  private apiApp: ApiApp | undefined;

  constructor(state: DurableObjectStateLike, env: VibeCloudWorkerEnv) {
    this.state = state;
    this.env = env;
  }

  private ensureApp(requestOrigin: string): ApiApp {
    if (!this.apiApp) {
      const db = createDurableObjectSqlDbStore(this.state.storage);
      const blobStore = this.env.CACHE_BUCKET
        ? createR2CacheBlobStore(this.env.CACHE_BUCKET)
        : createMemoryCacheBlobStore();
      this.apiApp = createVibeCloudApiApp({
        db,
        blobStore,
        env: extractWorkerEnv(this.env, requestOrigin),
      });
    }
    return this.apiApp;
  }

  async fetch(request: Request): Promise<Response> {
    const origin = new URL(request.url).origin;
    return await this.ensureApp(origin).handle(request);
  }
}

export default {
  async fetch(request: Request, env: VibeCloudWorkerEnv): Promise<Response> {
    const url = new URL(request.url);
    if (
      url.pathname.startsWith("/api/") ||
      url.pathname.startsWith("/v8/") ||
      url.pathname.startsWith("/v1/")
    ) {
      const id = env.VIBECLOUD_STATE.idFromName("primary");
      return await env.VIBECLOUD_STATE.get(id).fetch(request);
    }
    if (!env.ASSETS) {
      return new Response("Static assets binding is not configured.", {
        status: 503,
        headers: { "content-type": "text/plain; charset=utf-8" },
      });
    }
    const assetResponse = await env.ASSETS.fetch(request);
    const headers = new Headers(assetResponse.headers);
    headers.set("x-content-type-options", "nosniff");
    headers.set("referrer-policy", "strict-origin-when-cross-origin");
    return new Response(assetResponse.body, {
      status: assetResponse.status,
      statusText: assetResponse.statusText,
      headers,
    });
  },
};
