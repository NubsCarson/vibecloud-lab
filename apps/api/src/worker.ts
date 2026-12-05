import { createApiApp, type ApiApp } from "./app.ts";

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

export interface AssetsFetcherLike {
  fetch(request: Request): Promise<Response>;
}

export interface VibeCloudWorkerEnv {
  readonly VIBECLOUD_STATE: DurableObjectNamespaceLike;
  readonly ASSETS?: AssetsFetcherLike;
}

export class VibeCloudStateDO {
  private apiApp: ApiApp | undefined;

  private ensureApp(): ApiApp {
    if (!this.apiApp) {
      this.apiApp = createApiApp();
    }
    return this.apiApp;
  }

  async fetch(request: Request): Promise<Response> {
    return await this.ensureApp().handle(request);
  }
}

export default {
  async fetch(request: Request, env: VibeCloudWorkerEnv): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/v8/")) {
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
