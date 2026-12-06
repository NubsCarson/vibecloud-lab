import type {
  CacheArtifactKind,
  CacheArtifactMeta,
  CleanupSaving,
  ContainerInstance,
  ContainerSize,
  OrgId,
} from "@repo/contracts";
import * as specCache from "../../../gen/cache.ts";
import * as specContainers from "../../../gen/containers.ts";
import * as specPool from "../../../gen/containers__pool.ts";
import { priceProviderCharge } from "./billing.ts";

export const CONTAINER_IDLE_LIMIT_SECS = specContainers.idleLimit;
export const CONTAINER_RETENTION_SECS = specContainers.retention;
export const UNOWNED_PROVIDER_SWEEP_HOURS = specContainers.unownedSweepHours;

export const CONTAINER_PROVIDER_MILLICENTS_PER_HOUR: Readonly<Record<ContainerSize, number>> = {
  "4vcpu_8gb": 3600,
  "8vcpu_16gb": 7200,
};

export const CACHE_QUOTA_GB = specCache.quotaGb;
export const CACHE_QUOTA_BYTES = specCache.quotaGb * 1024 * 1024 * 1024;
export const CACHE_SHORT_TTL_DAYS = specCache.shortLife;
export const CACHE_LONG_TTL_DAYS = specCache.longLife;

export type CacheWriteActor = specCache.Actor;

export function containerHourlyCostCents(size: ContainerSize): {
  readonly providerCents: number;
  readonly markupCents: number;
  readonly totalCents: number;
} {
  const providerCents = Math.max(1, Math.round(CONTAINER_PROVIDER_MILLICENTS_PER_HOUR[size] / 1000));
  const priced = priceProviderCharge(providerCents, "Building");
  return {
    providerCents: priced.providerCents,
    markupCents: priced.markupCents,
    totalCents: priced.totalCents,
  };
}

export function estimateContainerSavingsCents(size: ContainerSize, savedSecs: number): number {
  const hours = Math.max(0, savedSecs) / 3600;
  const providerMillicents = CONTAINER_PROVIDER_MILLICENTS_PER_HOUR[size] * hours;
  const providerCents = Math.max(1, Math.round(providerMillicents / 1000));
  return priceProviderCharge(providerCents, "Building").totalCents;
}

export interface ReapIdleContainersInput {
  readonly orgId: OrgId;
  readonly containers: readonly ContainerInstance[];
  readonly now: number;
  readonly idleLimitSecs?: number;
  readonly retentionSecs?: number;
}

export interface ReapIdleContainersResult {
  readonly containers: readonly ContainerInstance[];
  readonly hibernatedIds: readonly string[];
  readonly destroyedIds: readonly string[];
  readonly savings: readonly CleanupSaving[];
}

export function reapIdleContainers(input: ReapIdleContainersInput): ReapIdleContainersResult {
  const idleLimit = input.idleLimitSecs ?? CONTAINER_IDLE_LIMIT_SECS;
  const retention = input.retentionSecs ?? CONTAINER_RETENTION_SECS;
  const updated: ContainerInstance[] = [];
  const hibernatedIds: string[] = [];
  const destroyedIds: string[] = [];
  const savings: CleanupSaving[] = [];

  for (const container of input.containers) {
    const elapsedIdleSecs = Math.max(
      container.idleSecs,
      Math.floor(Math.max(0, input.now - container.lastUsedAt) / 1000),
    );
    const probe: specContainers.Container = {
      ...specContainers.initial,
      phase: container.phase,
      restored: container.restored,
      idle: elapsedIdleSecs,
      asleep: container.asleepSecs,
      billed: container.billedSecs,
      charged: container.chargedSecs,
      saved: container.savedSecs,
      spare: container.isSpare,
    };

    if (
      container.phase === "Ready" &&
      elapsedIdleSecs >= idleLimit &&
      specContainers.canSleepIdle({ ...probe, idle: Math.max(elapsedIdleSecs, specContainers.idleLimit) })
    ) {
      const savedSecs = 3600;
      const savedCents = estimateContainerSavingsCents(container.size, savedSecs);
      hibernatedIds.push(container.id);
      updated.push({
        ...container,
        phase: "Hibernated",
        idleSecs: elapsedIdleSecs,
        savedSecs: container.savedSecs + savedSecs,
      });
      savings.push({
        id: `clean_${container.id}_${String(input.now)}`,
        orgId: input.orgId,
        projectId: container.projectId,
        containerId: container.id,
        ownerEmail: container.ownerEmail,
        reason: `Idle for ${String(Math.floor(elapsedIdleSecs / 60))}m — hibernated by sweeper`,
        savedSecs,
        savedCents,
        cleanedAt: input.now,
      });
      continue;
    }

    if (
      container.phase === "Hibernated" &&
      container.asleepSecs >= retention &&
      specContainers.canSweep({ ...probe, asleep: Math.max(container.asleepSecs, specContainers.retention) })
    ) {
      destroyedIds.push(container.id);
      updated.push({
        ...container,
        phase: "Destroyed",
      });
      continue;
    }

    updated.push({
      ...container,
      idleSecs: container.phase === "Ready" ? elapsedIdleSecs : container.idleSecs,
    });
  }

  return {
    containers: updated,
    hibernatedIds,
    destroyedIds,
    savings,
  };
}

export function evaluateWarmSparePool(input: {
  readonly currentSpares: number;
  readonly projectStopped: boolean;
  readonly quietSecs: number;
}): { readonly targetSpares: number; readonly action: "warm" | "sleep_spare" | "keep" } {
  const probe: specPool.Pool = {
    ...specPool.initial,
    spares: Math.max(0, Math.min(1, input.currentSpares)),
    quiet: Math.max(0, input.quietSecs),
    stopped: input.projectStopped,
  };
  if (input.projectStopped && probe.spares > 0) {
    return { targetSpares: 0, action: "sleep_spare" };
  }
  if (specPool.canWarm(probe)) {
    return { targetSpares: 1, action: "warm" };
  }
  if (specPool.canSleepSpare(probe)) {
    return { targetSpares: 0, action: "sleep_spare" };
  }
  return { targetSpares: probe.spares, action: "keep" };
}

export function cacheTtlDaysForKind(kind: CacheArtifactKind): number {
  return specCache.limitOf(kind);
}

export function isSharedCacheKind(kind: CacheArtifactKind): boolean {
  return specCache.shareable(kind);
}

export interface ValidateCachePutInput {
  readonly hash: string;
  readonly declaredDigestSha256: string;
  readonly actualDigestSha256: string;
  readonly bytes: number;
  readonly kind: CacheArtifactKind;
  readonly actor: CacheWriteActor;
  readonly existingOrgArtifacts: readonly CacheArtifactMeta[];
  readonly quotaBytes?: number;
}

export interface ValidateCachePutDecision {
  readonly ok: boolean;
  readonly trusted: boolean;
  readonly ttlDays: number;
  readonly sharedPublic: boolean;
  readonly evictedHashes: readonly string[];
  readonly error: string | null;
}

export function validateCachePut(input: ValidateCachePutInput): ValidateCachePutDecision {
  const quotaBytes = input.quotaBytes ?? CACHE_QUOTA_BYTES;
  const ttlDays = cacheTtlDaysForKind(input.kind);
  const sharedPublic = isSharedCacheKind(input.kind);
  const trusted = specCache.trusted(input.kind, input.actor);

  if (!specCache.mayWrite(input.kind, input.actor)) {
    return {
      ok: false,
      trusted: false,
      ttlDays,
      sharedPublic,
      evictedHashes: [],
      error: `Actor ${input.actor} is not permitted to write ${input.kind} cache artifacts.`,
    };
  }

  const digestValid =
    input.declaredDigestSha256.length > 0 &&
    input.declaredDigestSha256.toLowerCase() === input.actualDigestSha256.toLowerCase();
  if (!digestValid || !specCache.intact(1, 1)) {
    return {
      ok: false,
      trusted: false,
      ttlDays,
      sharedPublic,
      evictedHashes: [],
      error: "Cache artifact SHA-256 digest mismatch.",
    };
  }

  if (input.bytes < 0 || (!sharedPublic && input.bytes > quotaBytes)) {
    return {
      ok: false,
      trusted: false,
      ttlDays,
      sharedPublic,
      evictedHashes: [],
      error: `Artifact exceeds the ${String(CACHE_QUOTA_GB)} GB organization cache quota.`,
    };
  }

  if (sharedPublic) {
    return {
      ok: true,
      trusted,
      ttlDays,
      sharedPublic: true,
      evictedHashes: [],
      error: null,
    };
  }

  const orgOwned = input.existingOrgArtifacts
    .filter((entry) => !isSharedCacheKind(entry.kind) && entry.hash !== input.hash)
    .sort((left, right) => left.lastUsedAt - right.lastUsedAt);

  let usedBytes = orgOwned.reduce((sum, entry) => sum + entry.bytes, 0);
  const evictedHashes: string[] = [];

  for (const entry of orgOwned) {
    if (usedBytes + input.bytes <= quotaBytes) {
      break;
    }
    evictedHashes.push(entry.hash);
    usedBytes -= entry.bytes;
  }

  return {
    ok: true,
    trusted,
    ttlDays,
    sharedPublic: false,
    evictedHashes,
    error: null,
  };
}

export interface CacheReadDecision {
  readonly allowed: boolean;
  readonly reason: "ok" | "tenant_mismatch" | "expired" | "untrusted_proof_for_main";
}

export function canReadCacheArtifact(input: {
  readonly artifact: CacheArtifactMeta;
  readonly requesterOrgId: OrgId;
  readonly isMainCheck: boolean;
  readonly now: number;
}): CacheReadDecision {
  const shared = isSharedCacheKind(input.artifact.kind);
  if (!shared && input.artifact.orgId !== input.requesterOrgId) {
    return { allowed: false, reason: "tenant_mismatch" };
  }
  if (input.now >= input.artifact.expiresAt) {
    return { allowed: false, reason: "expired" };
  }
  if (
    input.isMainCheck &&
    input.artifact.kind === "ProofResults" &&
    !input.artifact.trusted
  ) {
    return { allowed: false, reason: "untrusted_proof_for_main" };
  }
  return { allowed: true, reason: "ok" };
}
