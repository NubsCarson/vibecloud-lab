import { createHash, timingSafeEqual } from "node:crypto";
import {
  asOrgId,
  asProjectId,
  type CacheArtifactKind,
  type CacheArtifactMeta,
} from "@repo/contracts";
import type { CacheArtifactRecord, VibeCloudRepositories } from "@repo/db";
import {
  CACHE_QUOTA_BYTES,
  canReadCacheArtifact,
  priceProviderCharge,
  validateCachePut,
  type CacheWriteActor,
} from "@repo/domain";

const VALID_HASH_RE = /^[A-Za-z0-9._-]{1,128}$/;
const DAY_MS = 24 * 60 * 60 * 1000;
const VALID_KINDS = new Set<CacheArtifactKind>([
  "BuildOutput",
  "InstalledPackages",
  "PackageStore",
  "ProofResults",
  "Browsers",
  "Toolchains",
]);

export interface R2ObjectBodyLike {
  arrayBuffer(): Promise<ArrayBuffer>;
}

export interface R2HeadResultLike {
  readonly size: number;
}

export interface R2BucketLike {
  put(key: string, value: ArrayBuffer | ArrayBufferView | string): Promise<unknown>;
  get(key: string): Promise<R2ObjectBodyLike | null>;
  head(key: string): Promise<R2HeadResultLike | null>;
  delete(key: string): Promise<void>;
}

export interface CacheBlobStore {
  put(key: string, body: Uint8Array): Promise<void>;
  get(key: string): Promise<Uint8Array | null>;
  head(key: string): Promise<{ readonly size: number } | null>;
  delete(key: string): Promise<void>;
}

export interface CacheRouteDeps {
  readonly repos: VibeCloudRepositories;
  readonly blobStore: CacheBlobStore;
  readonly trustedCheckToken?: string;
  readonly maxOrgQuotaBytes?: number;
  readonly resolveOrgId?: (request: Request) => string | null;
}

interface NodeFsLike {
  mkdirSync(dir: string, opts: { readonly recursive: boolean }): void;
  existsSync(filePath: string): boolean;
  readFileSync(filePath: string): Buffer;
  writeFileSync(filePath: string, data: Uint8Array): void;
  statSync(filePath: string): { readonly size: number };
  rmSync(filePath: string, opts: { readonly force: boolean }): void;
}

interface NodePathLike {
  join(...segments: readonly string[]): string;
  dirname(filePath: string): string;
}

function loadNodeBuiltin<T>(specifier: string): T {
  const proc = process as unknown as {
    readonly getBuiltinModule?: (id: string) => unknown;
  };
  const mod = proc.getBuiltinModule?.(specifier);
  if (!mod) {
    throw new Error(`Builtin module ${specifier} unavailable in this runtime`);
  }
  return mod as T;
}

export function createR2CacheBlobStore(bucket: R2BucketLike): CacheBlobStore {
  return {
    async put(key: string, body: Uint8Array): Promise<void> {
      await bucket.put(key, body);
    },
    async get(key: string): Promise<Uint8Array | null> {
      const obj = await bucket.get(key);
      if (!obj) {
        return null;
      }
      return new Uint8Array(await obj.arrayBuffer());
    },
    async head(key: string): Promise<{ readonly size: number } | null> {
      const info = await bucket.head(key);
      return info ? { size: info.size } : null;
    },
    async delete(key: string): Promise<void> {
      await bucket.delete(key);
    },
  };
}

export function createMemoryCacheBlobStore(): CacheBlobStore {
  const blobs = new Map<string, Uint8Array>();
  return {
    put(key: string, body: Uint8Array): Promise<void> {
      blobs.set(key, new Uint8Array(body));
      return Promise.resolve();
    },
    get(key: string): Promise<Uint8Array | null> {
      const hit = blobs.get(key);
      return Promise.resolve(hit ? new Uint8Array(hit) : null);
    },
    head(key: string): Promise<{ readonly size: number } | null> {
      const hit = blobs.get(key);
      return Promise.resolve(hit ? { size: hit.byteLength } : null);
    },
    delete(key: string): Promise<void> {
      blobs.delete(key);
      return Promise.resolve();
    },
  };
}

export function createLocalFsCacheBlobStore(rootDir: string): CacheBlobStore {
  const fsMod = loadNodeBuiltin<NodeFsLike>("node:fs");
  const pathMod = loadNodeBuiltin<NodePathLike>("node:path");
  const resolveFilePath = (key: string): string => {
    const safe = key.replace(/[^A-Za-z0-9._/-]/g, "_").replace(/\.\./g, "_");
    return pathMod.join(rootDir, safe);
  };
  return {
    put(key: string, body: Uint8Array): Promise<void> {
      const filePath = resolveFilePath(key);
      fsMod.mkdirSync(pathMod.dirname(filePath), { recursive: true });
      fsMod.writeFileSync(filePath, body);
      return Promise.resolve();
    },
    get(key: string): Promise<Uint8Array | null> {
      const filePath = resolveFilePath(key);
      if (!fsMod.existsSync(filePath)) {
        return Promise.resolve(null);
      }
      return Promise.resolve(new Uint8Array(fsMod.readFileSync(filePath)));
    },
    head(key: string): Promise<{ readonly size: number } | null> {
      const filePath = resolveFilePath(key);
      if (!fsMod.existsSync(filePath)) {
        return Promise.resolve(null);
      }
      return Promise.resolve({ size: fsMod.statSync(filePath).size });
    },
    delete(key: string): Promise<void> {
      fsMod.rmSync(resolveFilePath(key), { force: true });
      return Promise.resolve();
    },
  };
}

function cacheJson(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
    },
  });
}

function parseArtifactKind(raw: string | null): CacheArtifactKind {
  if (!raw) {
    return "BuildOutput";
  }
  const trimmed = raw.trim();
  if (trimmed === "proof" || trimmed === "ProofResults") {
    return "ProofResults";
  }
  return VALID_KINDS.has(trimmed as CacheArtifactKind)
    ? (trimmed as CacheArtifactKind)
    : "BuildOutput";
}

function safeTokenEquals(provided: string | null, expected: string | undefined): boolean {
  if (!provided || !expected) {
    return false;
  }
  const a = Buffer.from(provided, "utf8");
  const b = Buffer.from(expected, "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}

function toMeta(record: CacheArtifactRecord): CacheArtifactMeta {
  return {
    hash: record.hash,
    orgId: asOrgId(record.orgId),
    projectId: record.projectId ? asProjectId(record.projectId) : null,
    kind: parseArtifactKind(record.kind),
    trusted: record.trusted,
    digestSha256: record.digestSha256,
    bytes: record.bytes,
    lastUsedAt: record.lastUsedAt,
    expiresAt: record.expiresAt,
    hits: record.hits,
  };
}

function resolveRequestOrgId(request: Request, deps: CacheRouteDeps): string | null {
  if (deps.resolveOrgId) {
    const resolved = deps.resolveOrgId(request);
    if (resolved) {
      return resolved;
    }
  }
  const url = new URL(request.url);
  const teamParam = url.searchParams.get("teamId") ?? url.searchParams.get("slug");
  if (teamParam) {
    const byId = deps.repos.orgs.findById(teamParam);
    if (byId) {
      return byId.id;
    }
    const bySlug = deps.repos.orgs.findBySlug(teamParam);
    if (bySlug) {
      return bySlug.id;
    }
  }
  const authHeader = request.headers.get("authorization") ?? "";
  if (authHeader.toLowerCase().startsWith("bearer ")) {
    const token = authHeader.slice(7).trim();
    if (token) {
      const tokenHash = createHash("sha256").update(token, "utf8").digest("hex");
      const device = deps.repos.deviceSessions.findByTokenHash(tokenHash);
      if (device?.orgId) {
        return device.orgId;
      }
      const bySlug = deps.repos.orgs.findBySlug(token);
      if (bySlug) {
        return bySlug.id;
      }
    }
  }
  return deps.repos.orgs.listAll()[0]?.id ?? null;
}

function recordCacheMillicentsCharge(
  repos: VibeCloudRepositories,
  orgId: string,
  bytes: number,
  category: "CacheStorage" | "CacheEgress",
  hash: string,
): void {
  const wallet = repos.wallets.getByOrgId(orgId);
  if (!wallet) {
    return;
  }
  const accruedDelta = Math.max(1, Math.ceil(bytes / 1024));
  const prior = wallet.carriedMillicents.Building ?? 0;
  const totalMilli = prior + accruedDelta;
  const wholeProviderCents = Math.floor(totalMilli / 1000);
  const remainderMilli = totalMilli % 1000;
  const nextCarried = { ...wallet.carriedMillicents, Building: remainderMilli };

  if (wholeProviderCents <= 0) {
    repos.wallets.patch(orgId, { carriedMillicents: nextCarried });
    return;
  }

  const priced = priceProviderCharge(wholeProviderCents, "Building");
  const nowIso = new Date().toISOString();
  repos.billingLedger.append({
    orgId,
    dayIso: nowIso.slice(0, 10),
    monthIso: nowIso.slice(0, 7),
    entryKind: "usage",
    meter: "Building",
    category,
    providerCents: priced.providerCents,
    markupCents: priced.markupCents,
    totalCents: priced.totalCents,
    quantityLabel: `${String(Math.max(1, Math.round(bytes / 1024)))} KB (${hash.slice(0, 8)})`,
  });
  repos.wallets.patch(orgId, {
    carriedMillicents: nextCarried,
    spentCents: wallet.spentCents + priced.totalCents,
    markupSpentCents: wallet.markupSpentCents + priced.markupCents,
    balanceCents: Math.max(0, wallet.balanceCents - priced.totalCents),
  });
}

async function handleArtifactPut(
  request: Request,
  orgId: string,
  hash: string,
  deps: CacheRouteDeps,
): Promise<Response> {
  const body = new Uint8Array(await request.arrayBuffer());
  const actualSha256 = createHash("sha256").update(body).digest("hex");
  const declaredSha256 =
    request.headers.get("x-artifact-sha256")?.trim() ||
    request.headers.get("x-vibecloud-digest")?.trim() ||
    actualSha256;
  const kind = parseArtifactKind(request.headers.get("x-vibecloud-artifact-kind"));
  const trustedTokenOk = safeTokenEquals(
    request.headers.get("x-vibecloud-trusted-token")?.trim() ?? null,
    deps.trustedCheckToken,
  );
  const wantsTrusted =
    request.headers.get("x-vibecloud-require-trusted")?.trim().toLowerCase() === "true";

  if (kind === "ProofResults" && wantsTrusted && !trustedTokenOk) {
    return cacheJson(
      { error: "Only trusted main runs may write trusted ProofResults" },
      403,
    );
  }

  const actor: CacheWriteActor = trustedTokenOk ? "TrustedRun" : "Run";
  const existingArtifacts = deps.repos.cacheArtifacts.listByOrgId(orgId).map(toMeta);
  const maxQuota = deps.maxOrgQuotaBytes ?? CACHE_QUOTA_BYTES;
  const decision = validateCachePut({
    hash,
    declaredDigestSha256: declaredSha256,
    actualDigestSha256: actualSha256,
    bytes: body.byteLength,
    kind,
    actor,
    existingOrgArtifacts: existingArtifacts,
    quotaBytes: maxQuota,
  });

  if (!decision.ok) {
    const status = decision.error?.includes("quota")
      ? 413
      : decision.error?.includes("not permitted")
        ? 403
        : 400;
    return cacheJson({ error: decision.error ?? "Cache write refused" }, status);
  }

  const evicted = deps.repos.cacheArtifacts.evictLruToFit(orgId, maxQuota, body.byteLength);
  for (const dropped of evicted) {
    await deps.blobStore.delete(dropped.storageKey);
  }

  const storageKey = `${orgId}/${hash}`;
  await deps.blobStore.put(storageKey, body);
  const durationHeader = Number(request.headers.get("x-artifact-duration") ?? "0");
  const durationMs = Number.isFinite(durationHeader) && durationHeader >= 0 ? Math.round(durationHeader) : 0;
  const expiresAt = Date.now() + decision.ttlDays * DAY_MS;

  const saved = deps.repos.cacheArtifacts.upsert({
    orgId,
    projectId: request.headers.get("x-vibecloud-project-id")?.trim() || null,
    hash,
    kind,
    trusted: decision.trusted,
    digestSha256: actualSha256,
    bytes: body.byteLength,
    storageKey,
    durationMs,
    expiresAt,
  });
  recordCacheMillicentsCharge(deps.repos, orgId, body.byteLength, "CacheStorage", hash);

  return cacheJson(
    {
      urls: [`/v8/artifacts/${encodeURIComponent(hash)}`],
      hash: saved.hash,
      digestSha256: saved.digestSha256,
      bytes: saved.bytes,
      kind: saved.kind,
      trusted: saved.trusted,
      evictedCount: evicted.length,
    },
    200,
  );
}

async function handleArtifactRead(
  request: Request,
  orgId: string,
  hash: string,
  headOnly: boolean,
  deps: CacheRouteDeps,
): Promise<Response> {
  const entry = deps.repos.cacheArtifacts.findByOrgAndHash(orgId, hash);
  if (!entry) {
    return cacheJson({ error: "Artifact not found" }, 404);
  }
  const url = new URL(request.url);
  const isMainCheck =
    url.searchParams.get("trustedOnly") === "1" ||
    request.headers.get("x-vibecloud-require-trusted")?.trim().toLowerCase() === "true";
  const readDecision = canReadCacheArtifact({
    artifact: toMeta(entry),
    requesterOrgId: asOrgId(orgId),
    isMainCheck,
    now: Date.now(),
  });
  if (!readDecision.allowed) {
    const status = readDecision.reason === "untrusted_proof_for_main" ? 403 : 404;
    return cacheJson({ error: "Artifact unavailable", reason: readDecision.reason }, status);
  }

  const headers = new Headers({
    "content-type": "application/octet-stream",
    "content-length": String(entry.bytes),
    "x-artifact-duration": String(entry.durationMs),
    "x-artifact-tag": entry.digestSha256,
    "x-vibecloud-trusted": entry.trusted ? "true" : "false",
    "x-vibecloud-kind": entry.kind,
    "x-content-type-options": "nosniff",
  });

  if (headOnly) {
    const head = await deps.blobStore.head(entry.storageKey);
    if (!head) {
      return cacheJson({ error: "Artifact blob missing" }, 404);
    }
    return new Response(null, { status: 200, headers });
  }

  const bytes = await deps.blobStore.get(entry.storageKey);
  if (!bytes) {
    return cacheJson({ error: "Artifact blob missing" }, 404);
  }
  const actualSha256 = createHash("sha256").update(bytes).digest("hex");
  if (actualSha256 !== entry.digestSha256) {
    return cacheJson({ error: "Stored artifact failed SHA-256 verification" }, 500);
  }
  deps.repos.cacheArtifacts.touchHit(orgId, hash);
  recordCacheMillicentsCharge(deps.repos, orgId, bytes.byteLength, "CacheEgress", hash);
  return new Response(new Uint8Array(bytes), { status: 200, headers });
}

export function createCacheRoutes(deps: CacheRouteDeps) {
  return {
    async handle(request: Request): Promise<Response | null> {
      const url = new URL(request.url);
      if (!url.pathname.startsWith("/v8/artifacts")) {
        return null;
      }
      const method = request.method.toUpperCase();
      const orgId = resolveRequestOrgId(request, deps);
      if (!orgId) {
        return cacheJson({ error: "Organization context required for remote cache" }, 401);
      }

      if (url.pathname === "/v8/artifacts/status" && method === "GET") {
        const artifacts = deps.repos.cacheArtifacts.listByOrgId(orgId);
        const usedBytes = deps.repos.cacheArtifacts.totalBytesByOrg(orgId);
        return cacheJson(
          {
            status: "enabled",
            orgId,
            usedBytes,
            maxOrgQuotaBytes: deps.maxOrgQuotaBytes ?? CACHE_QUOTA_BYTES,
            artifactCount: artifacts.length,
          },
          200,
        );
      }

      if (url.pathname === "/v8/artifacts/events" && method === "POST") {
        const raw: unknown = await request.json().catch(() => []);
        const count = Array.isArray(raw) ? raw.length : 0;
        return cacheJson({ ok: true, recorded: count }, 200);
      }

      if (url.pathname === "/v8/artifacts" && method === "POST") {
        const raw = (await request.json().catch(() => null)) as {
          readonly hashes?: readonly string[];
        } | null;
        const hashes = Array.isArray(raw?.hashes) ? raw.hashes : [];
        const isMainCheck =
          request.headers.get("x-vibecloud-require-trusted")?.trim().toLowerCase() === "true";
        const now = Date.now();
        const found: Record<string, { readonly size: number; readonly taskDurationMs: number; readonly tag: string }> = {};
        for (const hash of hashes) {
          if (typeof hash !== "string" || !VALID_HASH_RE.test(hash)) {
            continue;
          }
          const entry = deps.repos.cacheArtifacts.findByOrgAndHash(orgId, hash);
          if (!entry) {
            continue;
          }
          const readOk = canReadCacheArtifact({
            artifact: toMeta(entry),
            requesterOrgId: asOrgId(orgId),
            isMainCheck,
            now,
          });
          if (readOk.allowed) {
            found[hash] = {
              size: entry.bytes,
              taskDurationMs: entry.durationMs,
              tag: entry.digestSha256,
            };
          }
        }
        return cacheJson(found, 200);
      }

      const itemMatch = /^\/v8\/artifacts\/([^/]+)$/.exec(url.pathname);
      if (itemMatch) {
        const hash = decodeURIComponent(itemMatch[1] ?? "");
        if (!VALID_HASH_RE.test(hash)) {
          return cacheJson({ error: "Invalid artifact hash" }, 400);
        }
        if (method === "PUT") {
          return await handleArtifactPut(request, orgId, hash, deps);
        }
        if (method === "HEAD") {
          return await handleArtifactRead(request, orgId, hash, true, deps);
        }
        if (method === "GET") {
          return await handleArtifactRead(request, orgId, hash, false, deps);
        }
        return cacheJson({ error: "Method not allowed" }, 405);
      }

      return cacheJson({ error: "Not found" }, 404);
    },
  };
}
