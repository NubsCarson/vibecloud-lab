import { z } from "zod";
import { resolveScopedToken } from "../credentials.ts";
import { extractHost, requestJson } from "../http.ts";
import type {
  CliExecutionResult,
  CliRuntimeContext,
  ParsedFlags,
} from "../types.ts";

const cacheStatusSchema = z
  .object({
    status: z.string().min(1),
    quotaBytes: z.number().int().nonnegative().optional(),
    usedBytes: z.number().int().nonnegative().optional(),
    storage: z.string().min(1).optional(),
  })
  .passthrough();

export async function runCache(
  flags: ParsedFlags,
  ctx: CliRuntimeContext,
): Promise<CliExecutionResult> {
  const endpoint = `${ctx.apiUrl}/v8/artifacts`;
  const statusUrl = `${endpoint}/status`;
  const credential = await resolveScopedToken(
    ctx.credentialsFile,
    ctx.env,
    extractHost(ctx.apiUrl),
  );

  const r2Configured = Boolean(
    ctx.env.VIBECLOUD_CACHE_BUCKET ||
      ctx.env.R2_BUCKET_NAME ||
      ctx.env.R2_ACCESS_KEY_ID,
  );
  const cloudflareConfigured = Boolean(
    ctx.env.CLOUDFLARE_ACCOUNT_ID && ctx.env.CLOUDFLARE_API_TOKEN,
  );

  let reachable = false;
  let httpStatus = 0;
  let cacheStatus = "offline";
  let quotaBytes = 20_000_000_000;
  let usedBytes = 0;
  let storageBackend = r2Configured ? "r2" : "local-sqlite-blob";
  let probeResult: { readonly hash: string; readonly hit: boolean; readonly status: number } | null =
    null;

  if (!flags.offline) {
    const res = await requestJson(statusUrl, {
      method: "GET",
      token: credential?.token,
      fetchImpl: ctx.fetchImpl,
    });
    reachable = res.reachable;
    httpStatus = res.status;
    if (res.reachable && res.ok) {
      const parsed = cacheStatusSchema.safeParse(res.data);
      cacheStatus = parsed.success ? parsed.data.status : "enabled";
      if (parsed.success && parsed.data.quotaBytes !== undefined) {
        quotaBytes = parsed.data.quotaBytes;
      }
      if (parsed.success && parsed.data.usedBytes !== undefined) {
        usedBytes = parsed.data.usedBytes;
      }
      if (parsed.success && parsed.data.storage) {
        storageBackend = parsed.data.storage;
      }
    } else if (res.reachable) {
      cacheStatus = `http-${String(res.status)}`;
    } else {
      cacheStatus = "unreachable";
    }

    if (flags.probe && reachable) {
      const probeRes = await requestJson(
        `${endpoint}/${encodeURIComponent(flags.probe)}`,
        {
          method: "HEAD",
          token: credential?.token,
          fetchImpl: ctx.fetchImpl,
        },
      );
      probeResult = {
        hash: flags.probe,
        hit: probeRes.status === 200,
        status: probeRes.status,
      };
    }
  }

  const ok = flags.offline ? true : reachable && httpStatus >= 200 && httpStatus < 300;
  const turboTeam = ctx.env.TURBO_TEAM ?? "vibecloud";
  const payload = {
    ok,
    command: "cache",
    protocol: "turborepo-remote-cache-v8",
    endpoint,
    statusUrl,
    reachable,
    httpStatus,
    cacheStatus,
    storageBackend,
    quotaGb: Math.round(quotaBytes / 1_000_000_000),
    usedBytes,
    r2Configured,
    cloudflareConfigured,
    authenticated: Boolean(credential),
    ...(probeResult ? { probe: probeResult } : {}),
    turboEnv: {
      TURBO_API: ctx.apiUrl,
      TURBO_TEAM: turboTeam,
    },
  };

  const lines = [
    `Turborepo Remote Cache v8: ${endpoint}`,
    `Status: ${cacheStatus} (HTTP ${String(httpStatus)}) | Backend: ${storageBackend}`,
    `Quota: ${String(payload.quotaGb)} GB LRU | R2 configured: ${String(r2Configured)} | Auth: ${String(payload.authenticated)}`,
    `Export: TURBO_API=${ctx.apiUrl} TURBO_TEAM=${turboTeam}`,
  ];
  if (probeResult) {
    lines.push(
      `Probe ${probeResult.hash}: ${probeResult.hit ? "HIT" : "MISS"} (HTTP ${String(probeResult.status)})`,
    );
  }

  return {
    exitCode: ok ? 0 : 1,
    payload,
    text: `${lines.join("\n")}\n`,
  };
}
