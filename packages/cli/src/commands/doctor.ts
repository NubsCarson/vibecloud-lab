import { access, readFile, stat } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { z } from "zod";
import { requestJson } from "../http.ts";
import type {
  CliExecutionResult,
  CliRuntimeContext,
  ParsedFlags,
} from "../types.ts";

export const EXPECTED_GEN_MODULES = [
  "agents.ts",
  "approvals.ts",
  "billing.ts",
  "billing__prices.ts",
  "builds.ts",
  "cache.ts",
  "chat.ts",
  "checks.ts",
  "containers.ts",
  "containers__pool.ts",
  "handoff.ts",
  "hosting.ts",
  "identity.ts",
  "keys.ts",
  "prd.ts",
  "projects.ts",
  "review.ts",
  "swarm.ts",
] as const;

const specLockSchema = z.object({
  version: z.number().int().positive(),
  specs: z.record(z.string(), z.unknown()),
});

async function pathExists(filePath: string): Promise<boolean> {
  try {
    await access(filePath);
    return true;
  } catch {
    return false;
  }
}

async function resolveWorkspaceRoot(startDir: string): Promise<string> {
  let current = resolve(startDir);
  for (let depth = 0; depth < 8; depth += 1) {
    if (await pathExists(join(current, "spec", "lock.json"))) {
      return current;
    }
    const parent = dirname(current);
    if (parent === current) {
      break;
    }
    current = parent;
  }
  return resolve(startDir);
}

async function checkSpecLock(rootDir: string): Promise<{
  readonly ok: boolean;
  readonly path: string;
  readonly lockedFiles: number;
  readonly domains: number;
}> {
  const lockPath = join(rootDir, "spec", "lock.json");
  try {
    const raw = await readFile(lockPath, "utf8");
    const parsed = specLockSchema.safeParse(JSON.parse(raw));
    if (!parsed.success) {
      return { ok: false, path: lockPath, lockedFiles: 0, domains: 0 };
    }
    const keys = Object.keys(parsed.data.specs);
    const domainSet = new Set(
      keys
        .map((key) => key.split("/")[1])
        .filter((segment): segment is string => Boolean(segment)),
    );
    return {
      ok: keys.length >= 16 && domainSet.size >= 16,
      path: lockPath,
      lockedFiles: keys.length,
      domains: domainSet.size,
    };
  } catch {
    return { ok: false, path: lockPath, lockedFiles: 0, domains: 0 };
  }
}

async function checkGeneratedModules(rootDir: string): Promise<{
  readonly ok: boolean;
  readonly expectedCount: number;
  readonly foundCount: number;
  readonly missing: readonly string[];
}> {
  const missing: string[] = [];
  for (const mod of EXPECTED_GEN_MODULES) {
    const fullPath = join(rootDir, "gen", mod);
    try {
      const info = await stat(fullPath);
      if (!info.isFile() || info.size === 0) {
        missing.push(mod);
      }
    } catch {
      missing.push(mod);
    }
  }
  return {
    ok: missing.length === 0,
    expectedCount: EXPECTED_GEN_MODULES.length,
    foundCount: EXPECTED_GEN_MODULES.length - missing.length,
    missing,
  };
}

async function checkPrototypeJourneys(rootDir: string): Promise<{
  readonly ok: boolean;
  readonly journeysFilePresent: boolean;
  readonly checkFilePresent: boolean;
  readonly journeyCount: number;
}> {
  const journeysPath = join(rootDir, "prototype", "journeys.mjs");
  const checkPath = join(rootDir, "prototype", "check.mjs");
  const checkFilePresent = await pathExists(checkPath);
  try {
    const src = await readFile(journeysPath, "utf8");
    const matches = src.match(/^\s{2}\["[^"]+",\s*"[^"]+",\s*async\s*\(/gm) ?? [];
    return {
      ok: checkFilePresent && matches.length === 13,
      journeysFilePresent: true,
      checkFilePresent,
      journeyCount: matches.length,
    };
  } catch {
    return {
      ok: false,
      journeysFilePresent: false,
      checkFilePresent,
      journeyCount: 0,
    };
  }
}

async function checkServices(
  ctx: CliRuntimeContext,
  offline: boolean,
): Promise<{
  readonly api: { readonly url: string; readonly reachable: boolean; readonly status: number };
  readonly app: { readonly url: string; readonly reachable: boolean; readonly status: number };
}> {
  const apiUrl = `${ctx.apiUrl}/api/health`;
  const appUrl = `${ctx.appUrl}/`;
  if (offline) {
    return {
      api: { url: apiUrl, reachable: false, status: 0 },
      app: { url: appUrl, reachable: false, status: 0 },
    };
  }
  const [apiRes, appRes] = await Promise.all([
    requestJson(apiUrl, { method: "GET", timeoutMs: 1200, fetchImpl: ctx.fetchImpl }),
    requestJson(appUrl, { method: "HEAD", timeoutMs: 1200, fetchImpl: ctx.fetchImpl }),
  ]);
  return {
    api: { url: apiUrl, reachable: apiRes.reachable && apiRes.ok, status: apiRes.status },
    app: { url: appUrl, reachable: appRes.reachable && appRes.ok, status: appRes.status },
  };
}

function collectProductionEnvFlags(
  env: Readonly<Record<string, string | undefined>>,
): Readonly<{
  stripeSecretKeyConfigured: boolean;
  stripeWebhookSecretConfigured: boolean;
  r2BucketConfigured: boolean;
  r2CredentialsConfigured: boolean;
  cloudflareAccountIdConfigured: boolean;
  cloudflareApiTokenConfigured: boolean;
  encryptionKeyConfigured: boolean;
}> {
  return {
    stripeSecretKeyConfigured: Boolean(env.STRIPE_SECRET_KEY),
    stripeWebhookSecretConfigured: Boolean(env.STRIPE_WEBHOOK_SECRET),
    r2BucketConfigured: Boolean(env.VIBECLOUD_CACHE_BUCKET || env.R2_BUCKET_NAME),
    r2CredentialsConfigured: Boolean(env.R2_ACCESS_KEY_ID && env.R2_SECRET_ACCESS_KEY),
    cloudflareAccountIdConfigured: Boolean(env.CLOUDFLARE_ACCOUNT_ID),
    cloudflareApiTokenConfigured: Boolean(env.CLOUDFLARE_API_TOKEN),
    encryptionKeyConfigured: Boolean(env.VIBECLOUD_ENCRYPTION_KEY),
  };
}

export async function runDoctor(
  flags: ParsedFlags,
  ctx: CliRuntimeContext,
): Promise<CliExecutionResult> {
  const rootDir = await resolveWorkspaceRoot(ctx.cwd);
  const [specLock, generatedModules, prototype, services] = await Promise.all([
    checkSpecLock(rootDir),
    checkGeneratedModules(rootDir),
    checkPrototypeJourneys(rootDir),
    checkServices(ctx, flags.offline),
  ]);
  const productionEnv = collectProductionEnvFlags(ctx.env);
  const localOk = specLock.ok && generatedModules.ok && prototype.ok;
  const liveOk = services.api.reachable && services.app.reachable;
  const ok = flags.requireLive ? localOk && liveOk : localOk;

  const payload = {
    ok,
    command: "doctor",
    workspaceRoot: rootDir,
    specLock,
    generatedModules,
    prototype,
    services,
    productionEnv,
  };

  const lines = [
    `VibeCloud Doctor (${ok ? "OK" : "ISSUES FOUND"})`,
    `  spec/lock.json: ${specLock.ok ? "ok" : "missing"} (${String(specLock.lockedFiles)} specs across ${String(specLock.domains)} domains)`,
    `  gen/*.ts: ${String(generatedModules.foundCount)}/${String(generatedModules.expectedCount)} modules present`,
    `  prototype: ${String(prototype.journeyCount)} journeys (${prototype.ok ? "ok" : "incomplete"})`,
    `  api (${services.api.url}): ${services.api.reachable ? "up" : "offline"}`,
    `  app (${services.app.url}): ${services.app.reachable ? "up" : "offline"}`,
    `  env: stripe=${String(productionEnv.stripeSecretKeyConfigured)} r2=${String(productionEnv.r2BucketConfigured)} cf=${String(productionEnv.cloudflareAccountIdConfigured && productionEnv.cloudflareApiTokenConfigured)}`,
  ];

  return {
    exitCode: ok ? 0 : 1,
    payload,
    text: `${lines.join("\n")}\n`,
  };
}
