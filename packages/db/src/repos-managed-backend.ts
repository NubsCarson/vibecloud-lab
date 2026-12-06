import type { DbStore } from "./store.ts";

export interface ProjectBackendConfigRecord {
  readonly projectId: string;
  readonly orgId: string;
  readonly appKeyHash: string;
  readonly appKeyEnc: string;
  readonly keyHint: string;
  readonly jwtSigningEnc: string;
  readonly createdAt: number;
  readonly updatedAt: number;
}

export interface VibeDbRowRecord {
  readonly id: string;
  readonly projectId: string;
  readonly tableName: string;
  readonly data: Readonly<Record<string, unknown>>;
  readonly createdAt: number;
  readonly updatedAt: number;
}

export interface VibeDbTableStatRecord {
  readonly tableName: string;
  readonly rowCount: number;
  readonly updatedAt: number;
}

export interface VibeStorageObjectRecord {
  readonly id: string;
  readonly projectId: string;
  readonly objectKey: string;
  readonly storageKey: string;
  readonly contentType: string;
  readonly bytes: number;
  readonly sha256: string;
  readonly createdAt: number;
  readonly updatedAt: number;
}

export interface VibeAuthUserRecord {
  readonly id: string;
  readonly projectId: string;
  readonly email: string;
  readonly name: string;
  readonly passwordHash: string;
  readonly createdAt: number;
  readonly updatedAt: number;
}

export interface VibeAiRequestRecord {
  readonly id: string;
  readonly orgId: string;
  readonly projectId: string;
  readonly meter: string;
  readonly provider: string;
  readonly model: string;
  readonly promptTokens: number;
  readonly completionTokens: number;
  readonly providerCents: number;
  readonly markupCents: number;
  readonly totalCents: number;
  readonly createdAt: number;
}

export interface VibeAiUsageAggregate {
  readonly requestCount: number;
  readonly ownKeyRequests: number;
  readonly promptTokens: number;
  readonly completionTokens: number;
  readonly providerCents: number;
  readonly markupCents: number;
  readonly totalCents: number;
}

export interface VibeBillingPlanRecord {
  readonly id: string;
  readonly projectId: string;
  readonly slug: string;
  readonly name: string;
  readonly amountCents: number;
  readonly interval: "month" | "one_time";
  readonly createdAt: number;
}

export interface VibeBillingEntitlementRecord {
  readonly id: string;
  readonly projectId: string;
  readonly email: string;
  readonly planSlug: string;
  readonly planName: string;
  readonly status: "active" | "pending" | "canceled";
  readonly amountCents: number;
  readonly interval: "month" | "one_time";
  readonly checkoutSessionId: string | null;
  readonly createdAt: number;
}

interface ConfigRow extends Record<string, unknown> {
  readonly project_id: string;
  readonly org_id: string;
  readonly app_key_hash: string;
  readonly app_key_enc: string;
  readonly key_hint: string;
  readonly jwt_signing_enc: string;
  readonly created_at: number;
  readonly updated_at: number;
}

interface DbRowSql extends Record<string, unknown> {
  readonly id: string;
  readonly project_id: string;
  readonly table_name: string;
  readonly data_json: string;
  readonly created_at: number;
  readonly updated_at: number;
}

interface TableStatRow extends Record<string, unknown> {
  readonly table_name: string;
  readonly row_count: number;
  readonly updated_at: number;
}

interface StorageRow extends Record<string, unknown> {
  readonly id: string;
  readonly project_id: string;
  readonly object_key: string;
  readonly storage_key: string;
  readonly content_type: string;
  readonly bytes: number;
  readonly sha256: string;
  readonly created_at: number;
  readonly updated_at: number;
}

interface AuthUserRow extends Record<string, unknown> {
  readonly id: string;
  readonly project_id: string;
  readonly email: string;
  readonly name: string;
  readonly password_hash: string;
  readonly created_at: number;
  readonly updated_at: number;
}

interface AiAggRow extends Record<string, unknown> {
  readonly request_count: number;
  readonly own_key_requests: number | null;
  readonly prompt_tokens: number | null;
  readonly completion_tokens: number | null;
  readonly provider_cents: number | null;
  readonly markup_cents: number | null;
  readonly total_cents: number | null;
}

interface PlanRow extends Record<string, unknown> {
  readonly id: string;
  readonly project_id: string;
  readonly slug: string;
  readonly name: string;
  readonly amount_cents: number;
  readonly interval: string;
  readonly created_at: number;
}

interface EntitlementRow extends Record<string, unknown> {
  readonly id: string;
  readonly project_id: string;
  readonly email: string;
  readonly plan_slug: string;
  readonly plan_name: string;
  readonly status: string;
  readonly amount_cents: number;
  readonly interval: string;
  readonly checkout_session_id: string | null;
  readonly created_at: number;
}

function mapConfig(row: ConfigRow): ProjectBackendConfigRecord {
  return {
    projectId: row.project_id,
    orgId: row.org_id,
    appKeyHash: row.app_key_hash,
    appKeyEnc: row.app_key_enc,
    keyHint: row.key_hint,
    jwtSigningEnc: row.jwt_signing_enc,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapDbRow(row: DbRowSql): VibeDbRowRecord {
  return {
    id: row.id,
    projectId: row.project_id,
    tableName: row.table_name,
    data: JSON.parse(row.data_json) as Readonly<Record<string, unknown>>,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapStorage(row: StorageRow): VibeStorageObjectRecord {
  return {
    id: row.id,
    projectId: row.project_id,
    objectKey: row.object_key,
    storageKey: row.storage_key,
    contentType: row.content_type,
    bytes: row.bytes,
    sha256: row.sha256,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapAuthUser(row: AuthUserRow): VibeAuthUserRecord {
  return {
    id: row.id,
    projectId: row.project_id,
    email: row.email,
    name: row.name,
    passwordHash: row.password_hash,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapPlan(row: PlanRow): VibeBillingPlanRecord {
  return {
    id: row.id,
    projectId: row.project_id,
    slug: row.slug,
    name: row.name,
    amountCents: row.amount_cents,
    interval: row.interval === "one_time" ? "one_time" : "month",
    createdAt: row.created_at,
  };
}

function mapEntitlement(row: EntitlementRow): VibeBillingEntitlementRecord {
  const status: VibeBillingEntitlementRecord["status"] =
    row.status === "pending" || row.status === "canceled" ? row.status : "active";
  return {
    id: row.id,
    projectId: row.project_id,
    email: row.email,
    planSlug: row.plan_slug,
    planName: row.plan_name,
    status,
    amountCents: row.amount_cents,
    interval: row.interval === "one_time" ? "one_time" : "month",
    checkoutSessionId: row.checkout_session_id,
    createdAt: row.created_at,
  };
}

function createBackendConfigAndDbRepos(db: DbStore) {
  const backendConfigs = {
    findByProjectId(projectId: string): ProjectBackendConfigRecord | undefined {
      const row = db.queryOne<ConfigRow>(
        "SELECT * FROM project_backend_configs WHERE project_id = ?",
        [projectId],
      );
      return row ? mapConfig(row) : undefined;
    },
    findByKeyHash(appKeyHash: string): ProjectBackendConfigRecord | undefined {
      const row = db.queryOne<ConfigRow>(
        "SELECT * FROM project_backend_configs WHERE app_key_hash = ?",
        [appKeyHash],
      );
      return row ? mapConfig(row) : undefined;
    },
    createIfMissing(input: {
      readonly projectId: string;
      readonly orgId: string;
      readonly appKeyHash: string;
      readonly appKeyEnc: string;
      readonly keyHint: string;
      readonly jwtSigningEnc: string;
    }): ProjectBackendConfigRecord {
      const existing = backendConfigs.findByProjectId(input.projectId);
      if (existing) {
        return existing;
      }
      const now = Date.now();
      db.execute(
        `INSERT INTO project_backend_configs (
          project_id, org_id, app_key_hash, app_key_enc, key_hint, jwt_signing_enc, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          input.projectId,
          input.orgId,
          input.appKeyHash,
          input.appKeyEnc,
          input.keyHint,
          input.jwtSigningEnc,
          now,
          now,
        ],
      );
      return backendConfigs.findByProjectId(input.projectId)!;
    },
  };

  const vibeDb = {
    listTables(projectId: string): readonly VibeDbTableStatRecord[] {
      return db
        .query<TableStatRow>(
          `SELECT table_name, COUNT(*) AS row_count, MAX(updated_at) AS updated_at
           FROM vibe_db_rows
           WHERE project_id = ?
           GROUP BY table_name
           ORDER BY table_name ASC`,
          [projectId],
        )
        .map((row) => ({
          tableName: row.table_name,
          rowCount: Number(row.row_count ?? 0),
          updatedAt: Number(row.updated_at ?? 0),
        }));
    },
    listRows(projectId: string, tableName: string): readonly VibeDbRowRecord[] {
      return db
        .query<DbRowSql>(
          `SELECT * FROM vibe_db_rows
           WHERE project_id = ? AND table_name = ?
           ORDER BY created_at DESC, rowid DESC`,
          [projectId, tableName],
        )
        .map(mapDbRow);
    },
    findRow(projectId: string, tableName: string, rowId: string): VibeDbRowRecord | undefined {
      const row = db.queryOne<DbRowSql>(
        "SELECT * FROM vibe_db_rows WHERE project_id = ? AND table_name = ? AND id = ?",
        [projectId, tableName, rowId],
      );
      return row ? mapDbRow(row) : undefined;
    },
    insertRow(
      projectId: string,
      tableName: string,
      data: Readonly<Record<string, unknown>>,
    ): VibeDbRowRecord {
      const id = `row_${crypto.randomUUID()}`;
      const now = Date.now();
      db.execute(
        `INSERT INTO vibe_db_rows (id, project_id, table_name, data_json, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [id, projectId, tableName, JSON.stringify(data), now, now],
      );
      return { id, projectId, tableName, data, createdAt: now, updatedAt: now };
    },
    patchRow(
      projectId: string,
      tableName: string,
      rowId: string,
      patch: Readonly<Record<string, unknown>>,
    ): VibeDbRowRecord | undefined {
      const existing = vibeDb.findRow(projectId, tableName, rowId);
      if (!existing) {
        return undefined;
      }
      const merged: Readonly<Record<string, unknown>> = { ...existing.data, ...patch };
      const now = Date.now();
      db.execute(
        "UPDATE vibe_db_rows SET data_json = ?, updated_at = ? WHERE project_id = ? AND table_name = ? AND id = ?",
        [JSON.stringify(merged), now, projectId, tableName, rowId],
      );
      return { ...existing, data: merged, updatedAt: now };
    },
    deleteRow(projectId: string, tableName: string, rowId: string): boolean {
      const res = db.execute(
        "DELETE FROM vibe_db_rows WHERE project_id = ? AND table_name = ? AND id = ?",
        [projectId, tableName, rowId],
      );
      return res.changes > 0;
    },
  };

  return { backendConfigs, vibeDb };
}

function createStorageAuthAiBillingRepos(db: DbStore) {
  const vibeStorage = {
    findByKey(projectId: string, objectKey: string): VibeStorageObjectRecord | undefined {
      const row = db.queryOne<StorageRow>(
        "SELECT * FROM vibe_storage_objects WHERE project_id = ? AND object_key = ?",
        [projectId, objectKey],
      );
      return row ? mapStorage(row) : undefined;
    },
    upsert(input: {
      readonly projectId: string;
      readonly objectKey: string;
      readonly storageKey: string;
      readonly contentType: string;
      readonly bytes: number;
      readonly sha256: string;
    }): VibeStorageObjectRecord {
      const now = Date.now();
      const id = `obj_${crypto.randomUUID()}`;
      db.execute(
        `INSERT INTO vibe_storage_objects (
          id, project_id, object_key, storage_key, content_type, bytes, sha256, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(project_id, object_key) DO UPDATE SET
          storage_key = excluded.storage_key,
          content_type = excluded.content_type,
          bytes = excluded.bytes,
          sha256 = excluded.sha256,
          updated_at = excluded.updated_at`,
        [
          id,
          input.projectId,
          input.objectKey,
          input.storageKey,
          input.contentType,
          input.bytes,
          input.sha256,
          now,
          now,
        ],
      );
      return vibeStorage.findByKey(input.projectId, input.objectKey)!;
    },
    deleteByKey(projectId: string, objectKey: string): boolean {
      const res = db.execute(
        "DELETE FROM vibe_storage_objects WHERE project_id = ? AND object_key = ?",
        [projectId, objectKey],
      );
      return res.changes > 0;
    },
    statsByProject(projectId: string): { readonly count: number; readonly totalBytes: number } {
      const row = db.queryOne<{ readonly obj_count: number; readonly total_bytes: number | null }>(
        "SELECT COUNT(*) AS obj_count, COALESCE(SUM(bytes), 0) AS total_bytes FROM vibe_storage_objects WHERE project_id = ?",
        [projectId],
      );
      return {
        count: Number(row?.obj_count ?? 0),
        totalBytes: Number(row?.total_bytes ?? 0),
      };
    },
  };

  const vibeAuth = {
    findByEmail(projectId: string, email: string): VibeAuthUserRecord | undefined {
      const row = db.queryOne<AuthUserRow>(
        "SELECT * FROM vibe_auth_users WHERE project_id = ? AND LOWER(email) = LOWER(?)",
        [projectId, email.trim()],
      );
      return row ? mapAuthUser(row) : undefined;
    },
    findById(projectId: string, userId: string): VibeAuthUserRecord | undefined {
      const row = db.queryOne<AuthUserRow>(
        "SELECT * FROM vibe_auth_users WHERE project_id = ? AND id = ?",
        [projectId, userId],
      );
      return row ? mapAuthUser(row) : undefined;
    },
    createUser(input: {
      readonly projectId: string;
      readonly email: string;
      readonly name: string;
      readonly passwordHash: string;
    }): VibeAuthUserRecord {
      const id = `appusr_${crypto.randomUUID()}`;
      const now = Date.now();
      const email = input.email.trim().toLowerCase();
      db.execute(
        `INSERT INTO vibe_auth_users (id, project_id, email, name, password_hash, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [id, input.projectId, email, input.name.trim(), input.passwordHash, now, now],
      );
      return {
        id,
        projectId: input.projectId,
        email,
        name: input.name.trim(),
        passwordHash: input.passwordHash,
        createdAt: now,
        updatedAt: now,
      };
    },
    countByProject(projectId: string): number {
      const row = db.queryOne<{ readonly total: number }>(
        "SELECT COUNT(*) AS total FROM vibe_auth_users WHERE project_id = ?",
        [projectId],
      );
      return Number(row?.total ?? 0);
    },
  };

  const vibeAi = {
    recordRequest(input: Omit<VibeAiRequestRecord, "id" | "createdAt">): VibeAiRequestRecord {
      const id = `vai_${crypto.randomUUID()}`;
      const createdAt = Date.now();
      db.execute(
        `INSERT INTO vibe_ai_requests (
          id, org_id, project_id, meter, provider, model, prompt_tokens, completion_tokens,
          provider_cents, markup_cents, total_cents, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          id,
          input.orgId,
          input.projectId,
          input.meter,
          input.provider,
          input.model,
          input.promptTokens,
          input.completionTokens,
          input.providerCents,
          input.markupCents,
          input.totalCents,
          createdAt,
        ],
      );
      return { ...input, id, createdAt };
    },
    aggregateByProject(projectId: string): VibeAiUsageAggregate {
      const row = db.queryOne<AiAggRow>(
        `SELECT
          COUNT(*) AS request_count,
          SUM(CASE WHEN meter = 'OwnInference' THEN 1 ELSE 0 END) AS own_key_requests,
          COALESCE(SUM(prompt_tokens), 0) AS prompt_tokens,
          COALESCE(SUM(completion_tokens), 0) AS completion_tokens,
          COALESCE(SUM(provider_cents), 0) AS provider_cents,
          COALESCE(SUM(markup_cents), 0) AS markup_cents,
          COALESCE(SUM(total_cents), 0) AS total_cents
         FROM vibe_ai_requests
         WHERE project_id = ?`,
        [projectId],
      );
      return {
        requestCount: Number(row?.request_count ?? 0),
        ownKeyRequests: Number(row?.own_key_requests ?? 0),
        promptTokens: Number(row?.prompt_tokens ?? 0),
        completionTokens: Number(row?.completion_tokens ?? 0),
        providerCents: Number(row?.provider_cents ?? 0),
        markupCents: Number(row?.markup_cents ?? 0),
        totalCents: Number(row?.total_cents ?? 0),
      };
    },
  };

  return { vibeStorage, vibeAuth, vibeAi };
}

function createVibeBillingRepo(db: DbStore) {
  const vibeBilling = {
    upsertPlan(input: {
      readonly projectId: string;
      readonly slug: string;
      readonly name: string;
      readonly amountCents: number;
      readonly interval: "month" | "one_time";
    }): VibeBillingPlanRecord {
      const id = `vplan_${crypto.randomUUID()}`;
      const createdAt = Date.now();
      const slug = input.slug.trim().toLowerCase();
      db.execute(
        `INSERT INTO vibe_billing_plans (id, project_id, slug, name, amount_cents, interval, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(project_id, slug) DO UPDATE SET
           name = excluded.name,
           amount_cents = excluded.amount_cents,
           interval = excluded.interval`,
        [id, input.projectId, slug, input.name.trim(), input.amountCents, input.interval, createdAt],
      );
      return vibeBilling.findPlanBySlug(input.projectId, slug)!;
    },
    findPlanBySlug(projectId: string, slug: string): VibeBillingPlanRecord | undefined {
      const row = db.queryOne<PlanRow>(
        "SELECT * FROM vibe_billing_plans WHERE project_id = ? AND slug = ?",
        [projectId, slug.trim().toLowerCase()],
      );
      return row ? mapPlan(row) : undefined;
    },
    listPlans(projectId: string): readonly VibeBillingPlanRecord[] {
      return db
        .query<PlanRow>(
          "SELECT * FROM vibe_billing_plans WHERE project_id = ? ORDER BY created_at ASC",
          [projectId],
        )
        .map(mapPlan);
    },
    createEntitlement(input: {
      readonly projectId: string;
      readonly email: string;
      readonly planSlug: string;
      readonly planName: string;
      readonly status: "active" | "pending" | "canceled";
      readonly amountCents: number;
      readonly interval: "month" | "one_time";
      readonly checkoutSessionId?: string | null;
    }): VibeBillingEntitlementRecord {
      const id = `vent_${crypto.randomUUID()}`;
      const createdAt = Date.now();
      const email = input.email.trim().toLowerCase();
      db.execute(
        `INSERT INTO vibe_billing_entitlements (
          id, project_id, email, plan_slug, plan_name, status, amount_cents, interval, checkout_session_id, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          id,
          input.projectId,
          email,
          input.planSlug,
          input.planName,
          input.status,
          input.amountCents,
          input.interval,
          input.checkoutSessionId ?? null,
          createdAt,
        ],
      );
      return {
        id,
        projectId: input.projectId,
        email,
        planSlug: input.planSlug,
        planName: input.planName,
        status: input.status,
        amountCents: input.amountCents,
        interval: input.interval,
        checkoutSessionId: input.checkoutSessionId ?? null,
        createdAt,
      };
    },
    listEntitlements(projectId: string, email?: string | null): readonly VibeBillingEntitlementRecord[] {
      if (email && email.trim().length > 0) {
        return db
          .query<EntitlementRow>(
            `SELECT * FROM vibe_billing_entitlements
             WHERE project_id = ? AND LOWER(email) = LOWER(?)
             ORDER BY created_at DESC`,
            [projectId, email.trim()],
          )
          .map(mapEntitlement);
      }
      return db
        .query<EntitlementRow>(
          "SELECT * FROM vibe_billing_entitlements WHERE project_id = ? ORDER BY created_at DESC",
          [projectId],
        )
        .map(mapEntitlement);
    },
  };

  return { vibeBilling };
}

export function createManagedBackendRepositories(db: DbStore) {
  return {
    ...createBackendConfigAndDbRepos(db),
    ...createStorageAuthAiBillingRepos(db),
    ...createVibeBillingRepo(db),
  };
}
