import { randomUUID } from "node:crypto";
import type { DbStore } from "./store.ts";

export interface ProjectRecord {
  readonly id: string;
  readonly orgId: string;
  readonly slug: string;
  readonly name: string;
  readonly clientName: string | null;
  readonly phase: string;
  readonly fromPrompt: string | null;
  readonly repoUrl: string;
  readonly previewUrl: string | null;
  readonly productionUrl: string | null;
  readonly productionVersion: number;
  readonly autoMerge: boolean;
  readonly maxParallel: number;
  readonly mirroredGithubRepo: string | null;
  readonly projectCapCents: number | null;
  readonly projectSpentCents: number;
  readonly dbEngine: string;
  readonly customDomains: readonly Record<string, unknown>[];
  readonly restorePoints: readonly Record<string, unknown>[];
  readonly deletedAt: number | null;
  readonly createdAt: number;
  readonly updatedAt: number;
}

export interface ProjectEnvVarRecord {
  readonly id: string;
  readonly projectId: string;
  readonly envKind: string;
  readonly name: string;
  readonly valueEnc: string;
  readonly updatedBy: string;
  readonly updatedAt: number;
}

export interface ContainerRecord {
  readonly id: string;
  readonly orgId: string;
  readonly projectId: string;
  readonly threadId: string | null;
  readonly ownerUserId: string | null;
  readonly size: string;
  readonly role: string;
  readonly phase: string;
  readonly isSpare: boolean;
  readonly idleSeconds: number;
  readonly billedSeconds: number;
  readonly savedCents: number;
  readonly lastUsedAt: number;
  readonly createdAt: number;
}

export interface CleanupEventRecord {
  readonly id: string;
  readonly orgId: string;
  readonly projectId: string | null;
  readonly containerId: string | null;
  readonly resourceLabel: string;
  readonly reason: string;
  readonly savedCents: number;
  readonly reapedAt: number;
}

export interface CacheArtifactRecord {
  readonly id: string;
  readonly orgId: string;
  readonly projectId: string | null;
  readonly hash: string;
  readonly kind: string;
  readonly trusted: boolean;
  readonly digestSha256: string;
  readonly bytes: number;
  readonly storageKey: string;
  readonly durationMs: number;
  readonly hits: number;
  readonly lastUsedAt: number;
  readonly expiresAt: number;
  readonly createdAt: number;
}

export interface CheckRunRecord {
  readonly id: string;
  readonly projectId: string;
  readonly threadId: string | null;
  readonly triggerKind: string;
  readonly commitSha: string;
  readonly status: string;
  readonly trustedMain: boolean;
  readonly reusedStages: number;
  readonly billedSeconds: number;
  readonly evidenceKind: string | null;
  readonly evidenceText: string | null;
  readonly stages: readonly Record<string, unknown>[];
  readonly createdAt: number;
  readonly finishedAt: number | null;
}

export interface DeploymentRecord {
  readonly id: string;
  readonly projectId: string;
  readonly threadId: string | null;
  readonly envKind: string;
  readonly versionNum: number;
  readonly status: string;
  readonly liveUrl: string | null;
  readonly approvedBy: string | null;
  readonly approvalId: string | null;
  readonly failedReason: string | null;
  readonly createdAt: number;
}

export interface AppBuildRecord {
  readonly id: string;
  readonly projectId: string;
  readonly target: string;
  readonly status: string;
  readonly buildNumber: number;
  readonly checklist: readonly Record<string, unknown>[];
  readonly unsigned: boolean;
  readonly downloadUrl: string | null;
  readonly submissionStatus: string | null;
  readonly updatedAt: number;
}

interface ProjectRow extends Record<string, unknown> {
  readonly id: string;
  readonly org_id: string;
  readonly slug: string;
  readonly name: string;
  readonly client_name: string | null;
  readonly phase: string;
  readonly from_prompt: string | null;
  readonly repo_url: string;
  readonly preview_url: string | null;
  readonly production_url: string | null;
  readonly production_version: number;
  readonly auto_merge: number;
  readonly max_parallel: number;
  readonly mirrored_github_repo: string | null;
  readonly project_cap_cents: number | null;
  readonly project_spent_cents: number;
  readonly db_engine: string;
  readonly custom_domains_json: string;
  readonly restore_points_json: string;
  readonly deleted_at: number | null;
  readonly created_at: number;
  readonly updated_at: number;
}

interface ProjectEnvRow extends Record<string, unknown> {
  readonly id: string;
  readonly project_id: string;
  readonly env_kind: string;
  readonly name: string;
  readonly value_enc: string;
  readonly updated_by: string;
  readonly updated_at: number;
}

interface ContainerRow extends Record<string, unknown> {
  readonly id: string;
  readonly org_id: string;
  readonly project_id: string;
  readonly thread_id: string | null;
  readonly owner_user_id: string | null;
  readonly size: string;
  readonly role: string;
  readonly phase: string;
  readonly is_spare: number;
  readonly idle_seconds: number;
  readonly billed_seconds: number;
  readonly saved_cents: number;
  readonly last_used_at: number;
  readonly created_at: number;
}

interface CleanupRow extends Record<string, unknown> {
  readonly id: string;
  readonly org_id: string;
  readonly project_id: string | null;
  readonly container_id: string | null;
  readonly resource_label: string;
  readonly reason: string;
  readonly saved_cents: number;
  readonly reaped_at: number;
}

interface CacheArtifactRow extends Record<string, unknown> {
  readonly id: string;
  readonly org_id: string;
  readonly project_id: string | null;
  readonly hash: string;
  readonly kind: string;
  readonly trusted: number;
  readonly digest_sha256: string;
  readonly bytes: number;
  readonly storage_key: string;
  readonly duration_ms: number;
  readonly hits: number;
  readonly last_used_at: number;
  readonly expires_at: number;
  readonly created_at: number;
}

interface CheckRunRow extends Record<string, unknown> {
  readonly id: string;
  readonly project_id: string;
  readonly thread_id: string | null;
  readonly trigger_kind: string;
  readonly commit_sha: string;
  readonly status: string;
  readonly trusted_main: number;
  readonly reused_stages: number;
  readonly billed_seconds: number;
  readonly evidence_kind: string | null;
  readonly evidence_text: string | null;
  readonly stages_json: string;
  readonly created_at: number;
  readonly finished_at: number | null;
}

interface DeploymentRow extends Record<string, unknown> {
  readonly id: string;
  readonly project_id: string;
  readonly thread_id: string | null;
  readonly env_kind: string;
  readonly version_num: number;
  readonly status: string;
  readonly live_url: string | null;
  readonly approved_by: string | null;
  readonly approval_id: string | null;
  readonly failed_reason: string | null;
  readonly created_at: number;
}

interface AppBuildRow extends Record<string, unknown> {
  readonly id: string;
  readonly project_id: string;
  readonly target: string;
  readonly status: string;
  readonly build_number: number;
  readonly checklist_json: string;
  readonly unsigned: number;
  readonly download_url: string | null;
  readonly submission_status: string | null;
  readonly updated_at: number;
}

function mapProject(row: ProjectRow): ProjectRecord {
  return {
    id: row.id,
    orgId: row.org_id,
    slug: row.slug,
    name: row.name,
    clientName: row.client_name,
    phase: row.phase,
    fromPrompt: row.from_prompt,
    repoUrl: row.repo_url,
    previewUrl: row.preview_url,
    productionUrl: row.production_url,
    productionVersion: row.production_version,
    autoMerge: row.auto_merge === 1,
    maxParallel: row.max_parallel,
    mirroredGithubRepo: row.mirrored_github_repo,
    projectCapCents: row.project_cap_cents,
    projectSpentCents: row.project_spent_cents,
    dbEngine: row.db_engine,
    customDomains: JSON.parse(row.custom_domains_json) as readonly Record<string, unknown>[],
    restorePoints: JSON.parse(row.restore_points_json) as readonly Record<string, unknown>[],
    deletedAt: row.deleted_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapProjectEnv(row: ProjectEnvRow): ProjectEnvVarRecord {
  return {
    id: row.id,
    projectId: row.project_id,
    envKind: row.env_kind,
    name: row.name,
    valueEnc: row.value_enc,
    updatedBy: row.updated_by,
    updatedAt: row.updated_at,
  };
}

function mapContainer(row: ContainerRow): ContainerRecord {
  return {
    id: row.id,
    orgId: row.org_id,
    projectId: row.project_id,
    threadId: row.thread_id,
    ownerUserId: row.owner_user_id,
    size: row.size,
    role: row.role,
    phase: row.phase,
    isSpare: row.is_spare === 1,
    idleSeconds: row.idle_seconds,
    billedSeconds: row.billed_seconds,
    savedCents: row.saved_cents,
    lastUsedAt: row.last_used_at,
    createdAt: row.created_at,
  };
}

function mapCleanup(row: CleanupRow): CleanupEventRecord {
  return {
    id: row.id,
    orgId: row.org_id,
    projectId: row.project_id,
    containerId: row.container_id,
    resourceLabel: row.resource_label,
    reason: row.reason,
    savedCents: row.saved_cents,
    reapedAt: row.reaped_at,
  };
}

function mapCacheArtifact(row: CacheArtifactRow): CacheArtifactRecord {
  return {
    id: row.id,
    orgId: row.org_id,
    projectId: row.project_id,
    hash: row.hash,
    kind: row.kind,
    trusted: row.trusted === 1,
    digestSha256: row.digest_sha256,
    bytes: row.bytes,
    storageKey: row.storage_key,
    durationMs: row.duration_ms,
    hits: row.hits,
    lastUsedAt: row.last_used_at,
    expiresAt: row.expires_at,
    createdAt: row.created_at,
  };
}

function mapCheckRun(row: CheckRunRow): CheckRunRecord {
  return {
    id: row.id,
    projectId: row.project_id,
    threadId: row.thread_id,
    triggerKind: row.trigger_kind,
    commitSha: row.commit_sha,
    status: row.status,
    trustedMain: row.trusted_main === 1,
    reusedStages: row.reused_stages,
    billedSeconds: row.billed_seconds,
    evidenceKind: row.evidence_kind,
    evidenceText: row.evidence_text,
    stages: JSON.parse(row.stages_json) as readonly Record<string, unknown>[],
    createdAt: row.created_at,
    finishedAt: row.finished_at,
  };
}

function mapDeployment(row: DeploymentRow): DeploymentRecord {
  return {
    id: row.id,
    projectId: row.project_id,
    threadId: row.thread_id,
    envKind: row.env_kind,
    versionNum: row.version_num,
    status: row.status,
    liveUrl: row.live_url,
    approvedBy: row.approved_by,
    approvalId: row.approval_id,
    failedReason: row.failed_reason,
    createdAt: row.created_at,
  };
}

function mapAppBuild(row: AppBuildRow): AppBuildRecord {
  return {
    id: row.id,
    projectId: row.project_id,
    target: row.target,
    status: row.status,
    buildNumber: row.build_number,
    checklist: JSON.parse(row.checklist_json) as readonly Record<string, unknown>[],
    unsigned: row.unsigned === 1,
    downloadUrl: row.download_url,
    submissionStatus: row.submission_status,
    updatedAt: row.updated_at,
  };
}

function createProjectsAndEnvRepos(db: DbStore) {
  const projects = {
    listByOrgId(orgId: string): readonly ProjectRecord[] {
      return db
        .query<ProjectRow>("SELECT * FROM projects WHERE org_id = ? ORDER BY updated_at DESC", [
          orgId,
        ])
        .map(mapProject);
    },
    findById(projectId: string): ProjectRecord | undefined {
      const row = db.queryOne<ProjectRow>("SELECT * FROM projects WHERE id = ?", [projectId]);
      return row ? mapProject(row) : undefined;
    },
    findBySlug(orgId: string, slug: string): ProjectRecord | undefined {
      const row = db.queryOne<ProjectRow>(
        "SELECT * FROM projects WHERE org_id = ? AND slug = ?",
        [orgId, slug],
      );
      return row ? mapProject(row) : undefined;
    },
    create(input: {
      readonly id?: string;
      readonly orgId: string;
      readonly slug: string;
      readonly name: string;
      readonly clientName?: string | null;
      readonly fromPrompt?: string | null;
      readonly repoUrl: string;
      readonly previewUrl?: string | null;
      readonly productionUrl?: string | null;
      readonly productionVersion?: number;
      readonly dbEngine?: string;
      readonly projectCapCents?: number | null;
    }): ProjectRecord {
      const id = input.id ?? `prj_${randomUUID()}`;
      const now = Date.now();
      db.execute(
        `INSERT INTO projects (
          id, org_id, slug, name, client_name, phase, from_prompt, repo_url, preview_url,
          production_url, production_version, auto_merge, max_parallel, mirrored_github_repo,
          project_cap_cents, project_spent_cents, db_engine, custom_domains_json, restore_points_json,
          deleted_at, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, 'Active', ?, ?, ?, ?, ?, 0, 8, NULL, ?, 0, ?, '[]', '[]', NULL, ?, ?)`,
        [
          id,
          input.orgId,
          input.slug,
          input.name,
          input.clientName ?? null,
          input.fromPrompt ?? null,
          input.repoUrl,
          input.previewUrl ?? null,
          input.productionUrl ?? null,
          input.productionVersion ?? 0,
          input.projectCapCents ?? null,
          input.dbEngine ?? "sqlite",
          now,
          now,
        ],
      );
      return projects.findById(id)!;
    },
    update(
      projectId: string,
      patch: Partial<
        Pick<
          ProjectRecord,
          | "name"
          | "clientName"
          | "phase"
          | "previewUrl"
          | "productionUrl"
          | "productionVersion"
          | "autoMerge"
          | "maxParallel"
          | "mirroredGithubRepo"
          | "projectCapCents"
          | "projectSpentCents"
          | "dbEngine"
          | "customDomains"
          | "restorePoints"
          | "deletedAt"
        >
      >,
    ): ProjectRecord | undefined {
      const cur = projects.findById(projectId);
      if (!cur) {
        return undefined;
      }
      db.execute(
        `UPDATE projects SET
          name = ?, client_name = ?, phase = ?, preview_url = ?, production_url = ?,
          production_version = ?, auto_merge = ?, max_parallel = ?, mirrored_github_repo = ?,
          project_cap_cents = ?, project_spent_cents = ?, db_engine = ?,
          custom_domains_json = ?, restore_points_json = ?, deleted_at = ?, updated_at = ?
         WHERE id = ?`,
        [
          patch.name ?? cur.name,
          patch.clientName !== undefined ? patch.clientName : cur.clientName,
          patch.phase ?? cur.phase,
          patch.previewUrl !== undefined ? patch.previewUrl : cur.previewUrl,
          patch.productionUrl !== undefined ? patch.productionUrl : cur.productionUrl,
          patch.productionVersion ?? cur.productionVersion,
          (patch.autoMerge ?? cur.autoMerge) ? 1 : 0,
          patch.maxParallel ?? cur.maxParallel,
          patch.mirroredGithubRepo !== undefined ? patch.mirroredGithubRepo : cur.mirroredGithubRepo,
          patch.projectCapCents !== undefined ? patch.projectCapCents : cur.projectCapCents,
          patch.projectSpentCents ?? cur.projectSpentCents,
          patch.dbEngine ?? cur.dbEngine,
          JSON.stringify(patch.customDomains ?? cur.customDomains),
          JSON.stringify(patch.restorePoints ?? cur.restorePoints),
          patch.deletedAt !== undefined ? patch.deletedAt : cur.deletedAt,
          Date.now(),
          projectId,
        ],
      );
      return projects.findById(projectId);
    },
  };

  const projectEnvVars = {
    listByProjectId(projectId: string): readonly ProjectEnvVarRecord[] {
      return db
        .query<ProjectEnvRow>(
          "SELECT * FROM project_secrets WHERE project_id = ? ORDER BY env_kind ASC, name ASC",
          [projectId],
        )
        .map(mapProjectEnv);
    },
    getByName(
      projectId: string,
      envKind: string,
      name: string,
    ): ProjectEnvVarRecord | undefined {
      const row = db.queryOne<ProjectEnvRow>(
        "SELECT * FROM project_secrets WHERE project_id = ? AND env_kind = ? AND name = ?",
        [projectId, envKind, name],
      );
      return row ? mapProjectEnv(row) : undefined;
    },
    upsert(input: {
      readonly projectId: string;
      readonly envKind: string;
      readonly name: string;
      readonly valueEnc: string;
      readonly updatedBy: string;
    }): ProjectEnvVarRecord {
      const existing = projectEnvVars.getByName(input.projectId, input.envKind, input.name);
      const id = existing?.id ?? `env_${randomUUID()}`;
      const now = Date.now();
      db.execute(
        `INSERT INTO project_secrets (id, project_id, env_kind, name, value_enc, updated_by, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(project_id, env_kind, name) DO UPDATE SET
           value_enc = excluded.value_enc,
           updated_by = excluded.updated_by,
           updated_at = excluded.updated_at`,
        [id, input.projectId, input.envKind, input.name, input.valueEnc, input.updatedBy, now],
      );
      return projectEnvVars.getByName(input.projectId, input.envKind, input.name)!;
    },
    deleteByName(projectId: string, envKind: string, name: string): boolean {
      return (
        db.execute(
          "DELETE FROM project_secrets WHERE project_id = ? AND env_kind = ? AND name = ?",
          [projectId, envKind, name],
        ).changes > 0
      );
    },
  };

  return { projects, projectEnvVars };
}

function createCacheArtifactsRepo(db: DbStore) {
  const cacheArtifacts = {
    findByOrgAndHash(orgId: string, hash: string): CacheArtifactRecord | undefined {
      const row = db.queryOne<CacheArtifactRow>(
        "SELECT * FROM cache_artifacts WHERE org_id = ? AND hash = ?",
        [orgId, hash],
      );
      return row ? mapCacheArtifact(row) : undefined;
    },
    listByOrgId(orgId: string): readonly CacheArtifactRecord[] {
      return db
        .query<CacheArtifactRow>(
          "SELECT * FROM cache_artifacts WHERE org_id = ? ORDER BY last_used_at DESC",
          [orgId],
        )
        .map(mapCacheArtifact);
    },
    totalBytesByOrg(orgId: string): number {
      const row = db.queryOne<{ readonly total: number | null }>(
        "SELECT SUM(bytes) AS total FROM cache_artifacts WHERE org_id = ?",
        [orgId],
      );
      return row?.total ?? 0;
    },
    upsert(input: {
      readonly orgId: string;
      readonly projectId?: string | null;
      readonly hash: string;
      readonly kind: string;
      readonly trusted: boolean;
      readonly digestSha256: string;
      readonly bytes: number;
      readonly storageKey: string;
      readonly durationMs?: number;
      readonly expiresAt: number;
    }): CacheArtifactRecord {
      const existing = cacheArtifacts.findByOrgAndHash(input.orgId, input.hash);
      const id = existing?.id ?? `cac_${randomUUID()}`;
      const now = Date.now();
      db.execute(
        `INSERT INTO cache_artifacts (
          id, org_id, project_id, hash, kind, trusted, digest_sha256, bytes,
          storage_key, duration_ms, hits, last_used_at, expires_at, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?)
        ON CONFLICT(org_id, hash) DO UPDATE SET
          kind = excluded.kind,
          trusted = MAX(cache_artifacts.trusted, excluded.trusted),
          digest_sha256 = excluded.digest_sha256,
          bytes = excluded.bytes,
          storage_key = excluded.storage_key,
          duration_ms = excluded.duration_ms,
          last_used_at = excluded.last_used_at,
          expires_at = excluded.expires_at`,
        [
          id,
          input.orgId,
          input.projectId ?? null,
          input.hash,
          input.kind,
          input.trusted ? 1 : 0,
          input.digestSha256,
          input.bytes,
          input.storageKey,
          input.durationMs ?? 0,
          now,
          input.expiresAt,
          existing?.createdAt ?? now,
        ],
      );
      return cacheArtifacts.findByOrgAndHash(input.orgId, input.hash)!;
    },
    touchHit(orgId: string, hash: string, now = Date.now()): void {
      db.execute(
        "UPDATE cache_artifacts SET hits = hits + 1, last_used_at = ? WHERE org_id = ? AND hash = ?",
        [now, orgId, hash],
      );
    },
    evictLruToFit(orgId: string, maxBytes: number, incomingBytes: number): readonly CacheArtifactRecord[] {
      const evicted: CacheArtifactRecord[] = [];
      let currentTotal = cacheArtifacts.totalBytesByOrg(orgId);
      if (currentTotal + incomingBytes <= maxBytes) {
        return evicted;
      }
      const candidates = db
        .query<CacheArtifactRow>(
          "SELECT * FROM cache_artifacts WHERE org_id = ? ORDER BY last_used_at ASC, created_at ASC",
          [orgId],
        )
        .map(mapCacheArtifact);
      for (const candidate of candidates) {
        if (currentTotal + incomingBytes <= maxBytes) {
          break;
        }
        db.execute("DELETE FROM cache_artifacts WHERE id = ?", [candidate.id]);
        currentTotal = Math.max(0, currentTotal - candidate.bytes);
        evicted.push(candidate);
      }
      return evicted;
    },
  };
  return cacheArtifacts;
}

function createContainersAndCacheRepos(db: DbStore) {
  const containers = {
    listByProjectId(projectId: string): readonly ContainerRecord[] {
      return db
        .query<ContainerRow>(
          "SELECT * FROM containers WHERE project_id = ? ORDER BY created_at DESC",
          [projectId],
        )
        .map(mapContainer);
    },
    listByOrgId(orgId: string): readonly ContainerRecord[] {
      return db
        .query<ContainerRow>("SELECT * FROM containers WHERE org_id = ? ORDER BY created_at DESC", [
          orgId,
        ])
        .map(mapContainer);
    },
    listAll(): readonly ContainerRecord[] {
      return db.query<ContainerRow>("SELECT * FROM containers ORDER BY last_used_at ASC").map(mapContainer);
    },
    findById(containerId: string): ContainerRecord | undefined {
      const row = db.queryOne<ContainerRow>("SELECT * FROM containers WHERE id = ?", [containerId]);
      return row ? mapContainer(row) : undefined;
    },
    create(input: {
      readonly id?: string;
      readonly orgId: string;
      readonly projectId: string;
      readonly threadId?: string | null;
      readonly ownerUserId?: string | null;
      readonly size?: string;
      readonly role?: string;
      readonly phase?: string;
      readonly isSpare?: boolean;
      readonly idleSeconds?: number;
      readonly billedSeconds?: number;
      readonly savedCents?: number;
      readonly lastUsedAt?: number;
    }): ContainerRecord {
      const id = input.id ?? `ctr_${randomUUID()}`;
      const now = Date.now();
      db.execute(
        `INSERT INTO containers (
          id, org_id, project_id, thread_id, owner_user_id, size, role, phase,
          is_spare, idle_seconds, billed_seconds, saved_cents, last_used_at, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          id,
          input.orgId,
          input.projectId,
          input.threadId ?? null,
          input.ownerUserId ?? null,
          input.size ?? "4vcpu-8gb",
          input.role ?? "workspace",
          input.phase ?? "Ready",
          input.isSpare ? 1 : 0,
          input.idleSeconds ?? 0,
          input.billedSeconds ?? 0,
          input.savedCents ?? 0,
          input.lastUsedAt ?? now,
          now,
        ],
      );
      return containers.findById(id)!;
    },
    updatePhase(
      containerId: string,
      patch: {
        readonly phase: string;
        readonly idleSeconds?: number;
        readonly billedSeconds?: number;
        readonly savedCents?: number;
        readonly lastUsedAt?: number;
      },
    ): ContainerRecord | undefined {
      const cur = containers.findById(containerId);
      if (!cur) {
        return undefined;
      }
      db.execute(
        `UPDATE containers SET phase = ?, idle_seconds = ?, billed_seconds = ?, saved_cents = ?, last_used_at = ?
         WHERE id = ?`,
        [
          patch.phase,
          patch.idleSeconds ?? cur.idleSeconds,
          patch.billedSeconds ?? cur.billedSeconds,
          patch.savedCents ?? cur.savedCents,
          patch.lastUsedAt ?? cur.lastUsedAt,
          containerId,
        ],
      );
      return containers.findById(containerId);
    },
    stopAllForOrg(orgId: string): number {
      return db.execute(
        "UPDATE containers SET phase = 'Hibernated' WHERE org_id = ? AND phase IN ('Ready', 'Busy', 'Provisioning')",
        [orgId],
      ).changes;
    },
    stopAllForProject(projectId: string): number {
      return db.execute(
        "UPDATE containers SET phase = 'Destroyed' WHERE project_id = ? AND phase != 'Destroyed'",
        [projectId],
      ).changes;
    },
    stopAllForUserInOrg(orgId: string, userId: string): number {
      return db.execute(
        "UPDATE containers SET phase = 'Destroyed' WHERE org_id = ? AND owner_user_id = ? AND phase != 'Destroyed'",
        [orgId, userId],
      ).changes;
    },
  };

  const cleanupEvents = {
    record(input: {
      readonly orgId: string;
      readonly projectId?: string | null;
      readonly containerId?: string | null;
      readonly resourceLabel: string;
      readonly reason: string;
      readonly savedCents: number;
    }): CleanupEventRecord {
      const id = `cln_${randomUUID()}`;
      const reapedAt = Date.now();
      db.execute(
        `INSERT INTO cleanup_events (id, org_id, project_id, container_id, resource_label, reason, saved_cents, reaped_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          id,
          input.orgId,
          input.projectId ?? null,
          input.containerId ?? null,
          input.resourceLabel,
          input.reason,
          input.savedCents,
          reapedAt,
        ],
      );
      return {
        id,
        orgId: input.orgId,
        projectId: input.projectId ?? null,
        containerId: input.containerId ?? null,
        resourceLabel: input.resourceLabel,
        reason: input.reason,
        savedCents: input.savedCents,
        reapedAt,
      };
    },
    listByOrgId(orgId: string, limit = 50): readonly CleanupEventRecord[] {
      return db
        .query<CleanupRow>(
          "SELECT * FROM cleanup_events WHERE org_id = ? ORDER BY reaped_at DESC LIMIT ?",
          [orgId, limit],
        )
        .map(mapCleanup);
    },
    listAll(limit = 100): readonly CleanupEventRecord[] {
      return db
        .query<CleanupRow>("SELECT * FROM cleanup_events ORDER BY reaped_at DESC LIMIT ?", [limit])
        .map(mapCleanup);
    },
    totalSavedCentsByOrg(orgId: string): number {
      const row = db.queryOne<{ readonly total: number | null }>(
        "SELECT SUM(saved_cents) AS total FROM cleanup_events WHERE org_id = ?",
        [orgId],
      );
      return row?.total ?? 0;
    },
  };

  return { containers, cleanupEvents, cacheArtifacts: createCacheArtifactsRepo(db) };
}

function createChecksDeployAndBuildsRepos(db: DbStore) {
  const checkRuns = {
    listByProjectId(projectId: string, limit = 30): readonly CheckRunRecord[] {
      return db
        .query<CheckRunRow>(
          "SELECT * FROM check_runs WHERE project_id = ? ORDER BY created_at DESC LIMIT ?",
          [projectId, limit],
        )
        .map(mapCheckRun);
    },
    findById(checkRunId: string): CheckRunRecord | undefined {
      const row = db.queryOne<CheckRunRow>("SELECT * FROM check_runs WHERE id = ?", [checkRunId]);
      return row ? mapCheckRun(row) : undefined;
    },
    create(input: {
      readonly id?: string;
      readonly projectId: string;
      readonly threadId?: string | null;
      readonly triggerKind: string;
      readonly commitSha: string;
      readonly status: string;
      readonly trustedMain: boolean;
      readonly reusedStages: number;
      readonly billedSeconds: number;
      readonly evidenceKind?: string | null;
      readonly evidenceText?: string | null;
      readonly stages: readonly Record<string, unknown>[];
      readonly finishedAt?: number | null;
    }): CheckRunRecord {
      const id = input.id ?? `chk_${randomUUID()}`;
      const now = Date.now();
      db.execute(
        `INSERT INTO check_runs (
          id, project_id, thread_id, trigger_kind, commit_sha, status, trusted_main,
          reused_stages, billed_seconds, evidence_kind, evidence_text, stages_json, created_at, finished_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          id,
          input.projectId,
          input.threadId ?? null,
          input.triggerKind,
          input.commitSha,
          input.status,
          input.trustedMain ? 1 : 0,
          input.reusedStages,
          input.billedSeconds,
          input.evidenceKind ?? null,
          input.evidenceText ?? null,
          JSON.stringify(input.stages),
          now,
          input.finishedAt ?? null,
        ],
      );
      return checkRuns.findById(id)!;
    },
    cancelRunningForProject(projectId: string): number {
      return db.execute(
        "UPDATE check_runs SET status = 'cancelled', finished_at = ? WHERE project_id = ? AND status = 'running'",
        [Date.now(), projectId],
      ).changes;
    },
  };

  const deployments = {
    listByProjectId(projectId: string, limit = 40): readonly DeploymentRecord[] {
      return db
        .query<DeploymentRow>(
          "SELECT * FROM deployments WHERE project_id = ? ORDER BY created_at DESC LIMIT ?",
          [projectId, limit],
        )
        .map(mapDeployment);
    },
    findById(deploymentId: string): DeploymentRecord | undefined {
      const row = db.queryOne<DeploymentRow>("SELECT * FROM deployments WHERE id = ?", [
        deploymentId,
      ]);
      return row ? mapDeployment(row) : undefined;
    },
    getLatestByEnv(projectId: string, envKind: string): DeploymentRecord | undefined {
      const row = db.queryOne<DeploymentRow>(
        "SELECT * FROM deployments WHERE project_id = ? AND env_kind = ? ORDER BY created_at DESC LIMIT 1",
        [projectId, envKind],
      );
      return row ? mapDeployment(row) : undefined;
    },
    create(input: {
      readonly id?: string;
      readonly projectId: string;
      readonly threadId?: string | null;
      readonly envKind: string;
      readonly versionNum: number;
      readonly status: string;
      readonly liveUrl?: string | null;
      readonly approvedBy?: string | null;
      readonly approvalId?: string | null;
      readonly failedReason?: string | null;
    }): DeploymentRecord {
      const id = input.id ?? `dep_${randomUUID()}`;
      const now = Date.now();
      db.execute(
        `INSERT INTO deployments (
          id, project_id, thread_id, env_kind, version_num, status, live_url, approved_by, approval_id, failed_reason, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          id,
          input.projectId,
          input.threadId ?? null,
          input.envKind,
          input.versionNum,
          input.status,
          input.liveUrl ?? null,
          input.approvedBy ?? null,
          input.approvalId ?? null,
          input.failedReason ?? null,
          now,
        ],
      );
      return deployments.findById(id)!;
    },
  };

  const appBuilds = {
    listByProjectId(projectId: string): readonly AppBuildRecord[] {
      return db
        .query<AppBuildRow>(
          "SELECT * FROM app_builds WHERE project_id = ? ORDER BY target ASC",
          [projectId],
        )
        .map(mapAppBuild);
    },
    findByProjectAndTarget(projectId: string, target: string): AppBuildRecord | undefined {
      const row = db.queryOne<AppBuildRow>(
        "SELECT * FROM app_builds WHERE project_id = ? AND target = ?",
        [projectId, target],
      );
      return row ? mapAppBuild(row) : undefined;
    },
    upsert(input: {
      readonly projectId: string;
      readonly target: string;
      readonly status: string;
      readonly buildNumber: number;
      readonly checklist: readonly Record<string, unknown>[];
      readonly unsigned: boolean;
      readonly downloadUrl?: string | null;
      readonly submissionStatus?: string | null;
    }): AppBuildRecord {
      const existing = appBuilds.findByProjectAndTarget(input.projectId, input.target);
      const id = existing?.id ?? `bld_${randomUUID()}`;
      const now = Date.now();
      db.execute(
        `INSERT INTO app_builds (
          id, project_id, target, status, build_number, checklist_json, unsigned, download_url, submission_status, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(project_id, target) DO UPDATE SET
          status = excluded.status,
          build_number = excluded.build_number,
          checklist_json = excluded.checklist_json,
          unsigned = excluded.unsigned,
          download_url = excluded.download_url,
          submission_status = excluded.submission_status,
          updated_at = excluded.updated_at`,
        [
          id,
          input.projectId,
          input.target,
          input.status,
          input.buildNumber,
          JSON.stringify(input.checklist),
          input.unsigned ? 1 : 0,
          input.downloadUrl ?? null,
          input.submissionStatus ?? null,
          now,
        ],
      );
      return appBuilds.findByProjectAndTarget(input.projectId, input.target)!;
    },
  };

  return { checkRuns, deployments, appBuilds };
}

export function createInfraRepositories(db: DbStore) {
  return {
    ...createProjectsAndEnvRepos(db),
    ...createContainersAndCacheRepos(db),
    ...createChecksDeployAndBuildsRepos(db),
  };
}
