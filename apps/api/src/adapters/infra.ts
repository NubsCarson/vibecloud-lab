export interface ContainerExecResult {
  readonly ok: boolean;
  readonly mode: "live" | "sandbox";
  readonly driver: "boat" | "sandbox";
  readonly externalId: string;
  readonly phase: "Ready" | "Hibernated" | "Destroyed";
  readonly error?: string;
}

export interface ContainerExecutor {
  readonly driver: "boat" | "sandbox";
  create(input: {
    readonly containerId: string;
    readonly projectId: string;
    readonly size: string;
  }): Promise<ContainerExecResult>;
  sleep(input: {
    readonly containerId: string;
    readonly projectId: string;
  }): Promise<ContainerExecResult>;
  wake(input: {
    readonly containerId: string;
    readonly projectId: string;
  }): Promise<ContainerExecResult>;
  destroy(input: {
    readonly containerId: string;
    readonly projectId: string;
  }): Promise<ContainerExecResult>;
}

export interface TenantDeployInput {
  readonly projectId: string;
  readonly projectSlug: string;
  readonly envKind: "preview" | "production";
  readonly versionNum: number;
  readonly liveUrl: string;
  readonly scriptSource?: string;
}

export interface TenantDeployResult {
  readonly ok: boolean;
  readonly mode: "live" | "sandbox";
  readonly driver: "cloudflare_dispatch" | "sandbox";
  readonly scriptName: string;
  readonly liveUrl: string;
  readonly error?: string;
}

export interface TenantDeployExecutor {
  readonly driver: "cloudflare_dispatch" | "sandbox";
  deploy(input: TenantDeployInput): Promise<TenantDeployResult>;
}

export interface InfraAdapterEnvMap {
  readonly VIBECLOUD_CONTAINER_DRIVER?: string;
  readonly BOAT_API_KEY?: string;
  readonly BOAT_API_URL?: string;
  readonly CLOUDFLARE_API_TOKEN?: string;
  readonly CLOUDFLARE_ACCOUNT_ID?: string;
  readonly VIBECLOUD_DISPATCH_NAMESPACE?: string;
}

const DEFAULT_BOAT_API_URL = "https://api.boat.dev/v1";
const BOAT_HTTP_TIMEOUT_MS = 10_000;
const CF_DISPATCH_TIMEOUT_MS = 15_000;

interface BoatContainerResponse {
  readonly id?: string;
  readonly error?: string;
}

interface CloudflareApiEnvelope {
  readonly success?: boolean;
  readonly errors?: readonly { readonly message?: string }[];
}

export class SandboxContainerExecutor implements ContainerExecutor {
  readonly driver = "sandbox" as const;

  create(input: {
    readonly containerId: string;
    readonly projectId: string;
    readonly size: string;
  }): Promise<ContainerExecResult> {
    return Promise.resolve({
      ok: true,
      mode: "sandbox",
      driver: "sandbox",
      externalId: input.containerId,
      phase: "Ready",
    });
  }

  sleep(input: {
    readonly containerId: string;
    readonly projectId: string;
  }): Promise<ContainerExecResult> {
    return Promise.resolve({
      ok: true,
      mode: "sandbox",
      driver: "sandbox",
      externalId: input.containerId,
      phase: "Hibernated",
    });
  }

  wake(input: {
    readonly containerId: string;
    readonly projectId: string;
  }): Promise<ContainerExecResult> {
    return Promise.resolve({
      ok: true,
      mode: "sandbox",
      driver: "sandbox",
      externalId: input.containerId,
      phase: "Ready",
    });
  }

  destroy(input: {
    readonly containerId: string;
    readonly projectId: string;
  }): Promise<ContainerExecResult> {
    return Promise.resolve({
      ok: true,
      mode: "sandbox",
      driver: "sandbox",
      externalId: input.containerId,
      phase: "Destroyed",
    });
  }
}

export class BoatContainerExecutor implements ContainerExecutor {
  readonly driver = "boat" as const;
  private readonly apiKey: string;
  private readonly apiUrl: string;
  private readonly fetchFn: typeof fetch;

  constructor(options: {
    readonly apiKey: string;
    readonly apiUrl?: string;
    readonly fetchImpl?: typeof fetch;
  }) {
    this.apiKey = options.apiKey.trim();
    this.apiUrl = (options.apiUrl?.trim() || DEFAULT_BOAT_API_URL).replace(/\/+$/, "");
    this.fetchFn = options.fetchImpl ?? ((req, init) => fetch(req, init));
  }

  private async requestBoat(
    method: string,
    path: string,
    fallbackId: string,
    targetPhase: "Ready" | "Hibernated" | "Destroyed",
    payload?: Readonly<Record<string, unknown>>,
  ): Promise<ContainerExecResult> {
    try {
      const res = await this.fetchFn(`${this.apiUrl}${path}`, {
        method,
        headers: {
          accept: "application/json",
          authorization: `Bearer ${this.apiKey}`,
          ...(payload ? { "content-type": "application/json" } : {}),
        },
        ...(payload ? { body: JSON.stringify(payload) } : {}),
        signal: AbortSignal.timeout(BOAT_HTTP_TIMEOUT_MS),
      });
      const body = (await res.json().catch(() => ({}))) as BoatContainerResponse;
      if (!res.ok) {
        return {
          ok: false,
          mode: "live",
          driver: "boat",
          externalId: fallbackId,
          phase: targetPhase,
          error: body.error ?? `boat.dev API returned HTTP ${String(res.status)}`,
        };
      }
      return {
        ok: true,
        mode: "live",
        driver: "boat",
        externalId: body.id ?? fallbackId,
        phase: targetPhase,
      };
    } catch (error) {
      return {
        ok: false,
        mode: "live",
        driver: "boat",
        externalId: fallbackId,
        phase: targetPhase,
        error: error instanceof Error ? error.message : "boat.dev request failed",
      };
    }
  }

  async create(input: {
    readonly containerId: string;
    readonly projectId: string;
    readonly size: string;
  }): Promise<ContainerExecResult> {
    return await this.requestBoat("POST", "/containers", input.containerId, "Ready", {
      id: input.containerId,
      projectId: input.projectId,
      size: input.size,
    });
  }

  async sleep(input: {
    readonly containerId: string;
    readonly projectId: string;
  }): Promise<ContainerExecResult> {
    return await this.requestBoat(
      "POST",
      `/containers/${encodeURIComponent(input.containerId)}/sleep`,
      input.containerId,
      "Hibernated",
    );
  }

  async wake(input: {
    readonly containerId: string;
    readonly projectId: string;
  }): Promise<ContainerExecResult> {
    return await this.requestBoat(
      "POST",
      `/containers/${encodeURIComponent(input.containerId)}/wake`,
      input.containerId,
      "Ready",
    );
  }

  async destroy(input: {
    readonly containerId: string;
    readonly projectId: string;
  }): Promise<ContainerExecResult> {
    return await this.requestBoat(
      "DELETE",
      `/containers/${encodeURIComponent(input.containerId)}`,
      input.containerId,
      "Destroyed",
    );
  }
}

export function buildTenantScriptName(
  projectSlug: string,
  envKind: "preview" | "production",
  versionNum: number,
): string {
  const safeSlug = projectSlug
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 36);
  return envKind === "production"
    ? `${safeSlug || "app"}-prod`
    : `${safeSlug || "app"}-prev-v${String(versionNum)}`;
}

export class SandboxTenantDeployExecutor implements TenantDeployExecutor {
  readonly driver = "sandbox" as const;

  deploy(input: TenantDeployInput): Promise<TenantDeployResult> {
    return Promise.resolve({
      ok: true,
      mode: "sandbox",
      driver: "sandbox",
      scriptName: buildTenantScriptName(input.projectSlug, input.envKind, input.versionNum),
      liveUrl: input.liveUrl,
    });
  }
}

export class CloudflareDispatchDeployExecutor implements TenantDeployExecutor {
  readonly driver = "cloudflare_dispatch" as const;
  private readonly apiToken: string;
  private readonly accountId: string;
  private readonly dispatchNamespace: string;
  private readonly fetchFn: typeof fetch;

  constructor(options: {
    readonly apiToken: string;
    readonly accountId: string;
    readonly dispatchNamespace: string;
    readonly fetchImpl?: typeof fetch;
  }) {
    this.apiToken = options.apiToken.trim();
    this.accountId = options.accountId.trim();
    this.dispatchNamespace = options.dispatchNamespace.trim();
    this.fetchFn = options.fetchImpl ?? ((req, init) => fetch(req, init));
  }

  async deploy(input: TenantDeployInput): Promise<TenantDeployResult> {
    const scriptName = buildTenantScriptName(input.projectSlug, input.envKind, input.versionNum);
    const moduleCode =
      input.scriptSource ??
      [
        "export default {",
        "  fetch() {",
        `    return new Response(${JSON.stringify(`VibeCloud ${input.projectSlug} (${input.envKind} v${String(input.versionNum)})`)}, {`,
        '      headers: { "content-type": "text/plain; charset=utf-8" },',
        "    });",
        "  },",
        "};",
      ].join("\n");

    const form = new FormData();
    form.set(
      "metadata",
      new Blob(
        [
          JSON.stringify({
            main_module: "worker.mjs",
            compatibility_date: "2026-08-01",
            tags: [input.projectSlug, input.envKind, `v${String(input.versionNum)}`],
          }),
        ],
        { type: "application/json" },
      ),
    );
    form.set(
      "worker.mjs",
      new Blob([moduleCode], { type: "application/javascript+module" }),
      "worker.mjs",
    );

    const endpoint = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(this.accountId)}/workers/dispatch/namespaces/${encodeURIComponent(this.dispatchNamespace)}/scripts/${encodeURIComponent(scriptName)}`;

    try {
      const res = await this.fetchFn(endpoint, {
        method: "PUT",
        headers: {
          authorization: `Bearer ${this.apiToken}`,
        },
        body: form,
        signal: AbortSignal.timeout(CF_DISPATCH_TIMEOUT_MS),
      });
      const envelope = (await res.json().catch(() => ({}))) as CloudflareApiEnvelope;
      if (!res.ok || envelope.success === false) {
        const reason =
          envelope.errors?.map((e) => e.message).filter(Boolean).join("; ") ||
          `Cloudflare dispatch upload returned HTTP ${String(res.status)}`;
        return {
          ok: false,
          mode: "live",
          driver: "cloudflare_dispatch",
          scriptName,
          liveUrl: input.liveUrl,
          error: reason,
        };
      }
      return {
        ok: true,
        mode: "live",
        driver: "cloudflare_dispatch",
        scriptName,
        liveUrl: input.liveUrl,
      };
    } catch (error) {
      return {
        ok: false,
        mode: "live",
        driver: "cloudflare_dispatch",
        scriptName,
        liveUrl: input.liveUrl,
        error: error instanceof Error ? error.message : "Cloudflare dispatch upload failed",
      };
    }
  }
}

export function createContainerExecutor(
  env: InfraAdapterEnvMap,
  fetchImpl?: typeof fetch,
): ContainerExecutor {
  const driver = env.VIBECLOUD_CONTAINER_DRIVER?.trim().toLowerCase();
  const apiKey = env.BOAT_API_KEY?.trim();
  if (driver === "boat" && apiKey) {
    return new BoatContainerExecutor({
      apiKey,
      apiUrl: env.BOAT_API_URL,
      fetchImpl,
    });
  }
  return new SandboxContainerExecutor();
}

export function createTenantDeployExecutor(
  env: InfraAdapterEnvMap,
  fetchImpl?: typeof fetch,
): TenantDeployExecutor {
  const apiToken = env.CLOUDFLARE_API_TOKEN?.trim();
  const accountId = env.CLOUDFLARE_ACCOUNT_ID?.trim();
  const dispatchNamespace = env.VIBECLOUD_DISPATCH_NAMESPACE?.trim();
  if (apiToken && accountId && dispatchNamespace) {
    return new CloudflareDispatchDeployExecutor({
      apiToken,
      accountId,
      dispatchNamespace,
      fetchImpl,
    });
  }
  return new SandboxTenantDeployExecutor();
}
