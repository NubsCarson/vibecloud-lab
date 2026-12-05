import { randomUUID } from "node:crypto";
import type { DbStore } from "./store.ts";

export interface ChatThreadRecord {
  readonly id: string;
  readonly projectId: string;
  readonly goalId: string | null;
  readonly starterUserId: string;
  readonly title: string;
  readonly branch: string;
  readonly stage: string;
  readonly need: string | null;
  readonly checksPassed: boolean;
  readonly checksFailed: boolean;
  readonly cantMerge: boolean;
  readonly merged: boolean;
  readonly driverAgent: string;
  readonly diffAdd: number;
  readonly diffDel: number;
  readonly costCents: number;
  readonly summary: string;
  readonly createdAt: number;
  readonly updatedAt: number;
}

export interface ChatMessageRecord {
  readonly id: string;
  readonly projectId: string;
  readonly threadId: string;
  readonly senderKind: string;
  readonly senderName: string;
  readonly body: string;
  readonly card: Readonly<Record<string, unknown>> | null;
  readonly createdAt: number;
}

export interface SwarmGoalRecord {
  readonly id: string;
  readonly projectId: string;
  readonly goalText: string;
  readonly phase: string;
  readonly tasks: readonly Record<string, unknown>[];
  readonly doneCount: number;
  readonly totalCount: number;
  readonly createdAt: number;
  readonly updatedAt: number;
}

export interface PrdSectionRecord {
  readonly id: string;
  readonly projectId: string;
  readonly slug: string;
  readonly title: string;
  readonly bodyMd: string;
  readonly syncState: string;
  readonly stories: readonly Record<string, unknown>[];
  readonly sortOrder: number;
  readonly updatedAt: number;
}

export interface DesignVersionRecord {
  readonly id: string;
  readonly projectId: string;
  readonly versionNum: number;
  readonly summary: string;
  readonly screens: readonly Record<string, unknown>[];
  readonly verdict: string;
  readonly verdictBy: string | null;
  readonly createdAt: number;
}

export interface ReviewLinkRecord {
  readonly projectId: string;
  readonly token: string;
  readonly enabled: boolean;
  readonly externalViews: number;
  readonly lastVisitorName: string | null;
  readonly expiresAt: number | null;
  readonly createdAt: number;
}

export interface ReviewPinRecord {
  readonly id: string;
  readonly projectId: string;
  readonly versionNum: number;
  readonly pinNumber: number;
  readonly authorName: string;
  readonly authorEmail: string | null;
  readonly screenName: string;
  readonly pinX: number;
  readonly pinY: number;
  readonly body: string;
  readonly state: string;
  readonly threadId: string | null;
  readonly replies: readonly Record<string, unknown>[];
  readonly createdAt: number;
}

export interface ConnectedAgentRecord {
  readonly id: string;
  readonly userId: string;
  readonly orgId: string;
  readonly vendor: string;
  readonly way: string;
  readonly label: string;
  readonly deviceName: string | null;
  readonly keyLast4: string | null;
  readonly keyEnc: string | null;
  readonly keySpendCents: number;
  readonly keyCapCents: number | null;
  readonly windowUsedPct: number;
  readonly windowResetsAt: string | null;
  readonly sortOrder: number;
  readonly status: string;
  readonly createdAt: number;
}

export interface ApprovalRecord {
  readonly id: string;
  readonly orgId: string;
  readonly projectId: string | null;
  readonly threadId: string | null;
  readonly kind: string;
  readonly title: string;
  readonly detail: string;
  readonly cents: number;
  readonly requiresPasskey: boolean;
  readonly status: string;
  readonly spent: boolean;
  readonly targetRoles: readonly string[];
  readonly raisedBy: string;
  readonly settledBy: string | null;
  readonly settledChannel: string | null;
  readonly expiresAt: number;
  readonly createdAt: number;
}

export interface DeviceSessionRecord {
  readonly id: string;
  readonly userId: string | null;
  readonly orgId: string | null;
  readonly deviceCode: string | null;
  readonly userCode: string | null;
  readonly agentVendor: string | null;
  readonly deviceName: string;
  readonly platform: string;
  readonly status: string;
  readonly tokenHash: string | null;
  readonly expiresAt: number;
  readonly lastSeenAt: number;
  readonly createdAt: number;
}

export interface NotificationPrefsRecord {
  readonly userId: string;
  readonly channels: readonly Record<string, unknown>[];
  readonly quietHoursEnabled: boolean;
  readonly quietStart: string;
  readonly quietEnd: string;
  readonly urgentKinds: readonly string[];
  readonly askFirstMatrix: Readonly<Record<string, boolean>>;
  readonly updatedAt: number;
}

interface ChatThreadRow extends Record<string, unknown> {
  readonly id: string;
  readonly project_id: string;
  readonly goal_id: string | null;
  readonly starter_user_id: string;
  readonly title: string;
  readonly branch: string;
  readonly stage: string;
  readonly need: string | null;
  readonly checks_passed: number;
  readonly checks_failed: number;
  readonly cant_merge: number;
  readonly merged: number;
  readonly driver_agent: string;
  readonly diff_add: number;
  readonly diff_del: number;
  readonly cost_cents: number;
  readonly summary: string;
  readonly created_at: number;
  readonly updated_at: number;
}

interface ChatMessageRow extends Record<string, unknown> {
  readonly id: string;
  readonly project_id: string;
  readonly thread_id: string;
  readonly sender_kind: string;
  readonly sender_name: string;
  readonly body: string;
  readonly card_json: string | null;
  readonly created_at: number;
}

interface SwarmGoalRow extends Record<string, unknown> {
  readonly id: string;
  readonly project_id: string;
  readonly goal_text: string;
  readonly phase: string;
  readonly tasks_json: string;
  readonly done_count: number;
  readonly total_count: number;
  readonly created_at: number;
  readonly updated_at: number;
}

interface PrdSectionRow extends Record<string, unknown> {
  readonly id: string;
  readonly project_id: string;
  readonly slug: string;
  readonly title: string;
  readonly body_md: string;
  readonly sync_state: string;
  readonly stories_json: string;
  readonly sort_order: number;
  readonly updated_at: number;
}

interface DesignVersionRow extends Record<string, unknown> {
  readonly id: string;
  readonly project_id: string;
  readonly version_num: number;
  readonly summary: string;
  readonly screens_json: string;
  readonly verdict: string;
  readonly verdict_by: string | null;
  readonly created_at: number;
}

interface ReviewLinkRow extends Record<string, unknown> {
  readonly project_id: string;
  readonly token: string;
  readonly enabled: number;
  readonly external_views: number;
  readonly last_visitor_name: string | null;
  readonly expires_at: number | null;
  readonly created_at: number;
}

interface ReviewPinRow extends Record<string, unknown> {
  readonly id: string;
  readonly project_id: string;
  readonly version_num: number;
  readonly pin_number: number;
  readonly author_name: string;
  readonly author_email: string | null;
  readonly screen_name: string;
  readonly pin_x: number;
  readonly pin_y: number;
  readonly body: string;
  readonly state: string;
  readonly thread_id: string | null;
  readonly replies_json: string;
  readonly created_at: number;
}

interface ConnectedAgentRow extends Record<string, unknown> {
  readonly id: string;
  readonly user_id: string;
  readonly org_id: string;
  readonly vendor: string;
  readonly way: string;
  readonly label: string;
  readonly device_name: string | null;
  readonly key_last4: string | null;
  readonly key_enc: string | null;
  readonly key_spend_cents: number;
  readonly key_cap_cents: number | null;
  readonly window_used_pct: number;
  readonly window_resets_at: string | null;
  readonly sort_order: number;
  readonly status: string;
  readonly created_at: number;
}

interface ApprovalRow extends Record<string, unknown> {
  readonly id: string;
  readonly org_id: string;
  readonly project_id: string | null;
  readonly thread_id: string | null;
  readonly kind: string;
  readonly title: string;
  readonly detail: string;
  readonly cents: number;
  readonly requires_passkey: number;
  readonly status: string;
  readonly spent: number;
  readonly target_roles_json: string;
  readonly raised_by: string;
  readonly settled_by: string | null;
  readonly settled_channel: string | null;
  readonly expires_at: number;
  readonly created_at: number;
}

interface DeviceSessionRow extends Record<string, unknown> {
  readonly id: string;
  readonly user_id: string | null;
  readonly org_id: string | null;
  readonly device_code: string | null;
  readonly user_code: string | null;
  readonly agent_vendor: string | null;
  readonly device_name: string;
  readonly platform: string;
  readonly status: string;
  readonly token_hash: string | null;
  readonly expires_at: number;
  readonly last_seen_at: number;
  readonly created_at: number;
}

interface NotificationPrefsRow extends Record<string, unknown> {
  readonly user_id: string;
  readonly channels_json: string;
  readonly quiet_hours_enabled: number;
  readonly quiet_start: string;
  readonly quiet_end: string;
  readonly urgent_kinds_json: string;
  readonly ask_first_matrix_json: string;
  readonly updated_at: number;
}

function mapThread(row: ChatThreadRow): ChatThreadRecord {
  return {
    id: row.id,
    projectId: row.project_id,
    goalId: row.goal_id,
    starterUserId: row.starter_user_id,
    title: row.title,
    branch: row.branch,
    stage: row.stage,
    need: row.need,
    checksPassed: row.checks_passed === 1,
    checksFailed: row.checks_failed === 1,
    cantMerge: row.cant_merge === 1,
    merged: row.merged === 1,
    driverAgent: row.driver_agent,
    diffAdd: row.diff_add,
    diffDel: row.diff_del,
    costCents: row.cost_cents,
    summary: row.summary,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapMessage(row: ChatMessageRow): ChatMessageRecord {
  return {
    id: row.id,
    projectId: row.project_id,
    threadId: row.thread_id,
    senderKind: row.sender_kind,
    senderName: row.sender_name,
    body: row.body,
    card: row.card_json ? (JSON.parse(row.card_json) as Readonly<Record<string, unknown>>) : null,
    createdAt: row.created_at,
  };
}

function mapGoal(row: SwarmGoalRow): SwarmGoalRecord {
  return {
    id: row.id,
    projectId: row.project_id,
    goalText: row.goal_text,
    phase: row.phase,
    tasks: JSON.parse(row.tasks_json) as readonly Record<string, unknown>[],
    doneCount: row.done_count,
    totalCount: row.total_count,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapPrdSection(row: PrdSectionRow): PrdSectionRecord {
  return {
    id: row.id,
    projectId: row.project_id,
    slug: row.slug,
    title: row.title,
    bodyMd: row.body_md,
    syncState: row.sync_state,
    stories: JSON.parse(row.stories_json) as readonly Record<string, unknown>[],
    sortOrder: row.sort_order,
    updatedAt: row.updated_at,
  };
}

function mapDesignVersion(row: DesignVersionRow): DesignVersionRecord {
  return {
    id: row.id,
    projectId: row.project_id,
    versionNum: row.version_num,
    summary: row.summary,
    screens: JSON.parse(row.screens_json) as readonly Record<string, unknown>[],
    verdict: row.verdict,
    verdictBy: row.verdict_by,
    createdAt: row.created_at,
  };
}

function mapReviewLink(row: ReviewLinkRow): ReviewLinkRecord {
  return {
    projectId: row.project_id,
    token: row.token,
    enabled: row.enabled === 1,
    externalViews: row.external_views,
    lastVisitorName: row.last_visitor_name,
    expiresAt: row.expires_at,
    createdAt: row.created_at,
  };
}

function mapReviewPin(row: ReviewPinRow): ReviewPinRecord {
  return {
    id: row.id,
    projectId: row.project_id,
    versionNum: row.version_num,
    pinNumber: row.pin_number,
    authorName: row.author_name,
    authorEmail: row.author_email,
    screenName: row.screen_name,
    pinX: row.pin_x,
    pinY: row.pin_y,
    body: row.body,
    state: row.state,
    threadId: row.thread_id,
    replies: JSON.parse(row.replies_json) as readonly Record<string, unknown>[],
    createdAt: row.created_at,
  };
}

function mapAgent(row: ConnectedAgentRow): ConnectedAgentRecord {
  return {
    id: row.id,
    userId: row.user_id,
    orgId: row.org_id,
    vendor: row.vendor,
    way: row.way,
    label: row.label,
    deviceName: row.device_name,
    keyLast4: row.key_last4,
    keyEnc: row.key_enc,
    keySpendCents: row.key_spend_cents,
    keyCapCents: row.key_cap_cents,
    windowUsedPct: row.window_used_pct,
    windowResetsAt: row.window_resets_at,
    sortOrder: row.sort_order,
    status: row.status,
    createdAt: row.created_at,
  };
}

function mapApproval(row: ApprovalRow): ApprovalRecord {
  return {
    id: row.id,
    orgId: row.org_id,
    projectId: row.project_id,
    threadId: row.thread_id,
    kind: row.kind,
    title: row.title,
    detail: row.detail,
    cents: row.cents,
    requiresPasskey: row.requires_passkey === 1,
    status: row.status,
    spent: row.spent === 1,
    targetRoles: JSON.parse(row.target_roles_json) as readonly string[],
    raisedBy: row.raised_by,
    settledBy: row.settled_by,
    settledChannel: row.settled_channel,
    expiresAt: row.expires_at,
    createdAt: row.created_at,
  };
}

function mapDeviceSession(row: DeviceSessionRow): DeviceSessionRecord {
  return {
    id: row.id,
    userId: row.user_id,
    orgId: row.org_id,
    deviceCode: row.device_code,
    userCode: row.user_code,
    agentVendor: row.agent_vendor,
    deviceName: row.device_name,
    platform: row.platform,
    status: row.status,
    tokenHash: row.token_hash,
    expiresAt: row.expires_at,
    lastSeenAt: row.last_seen_at,
    createdAt: row.created_at,
  };
}

function mapNotificationPrefs(row: NotificationPrefsRow): NotificationPrefsRecord {
  return {
    userId: row.user_id,
    channels: JSON.parse(row.channels_json) as readonly Record<string, unknown>[],
    quietHoursEnabled: row.quiet_hours_enabled === 1,
    quietStart: row.quiet_start,
    quietEnd: row.quiet_end,
    urgentKinds: JSON.parse(row.urgent_kinds_json) as readonly string[],
    askFirstMatrix: JSON.parse(row.ask_first_matrix_json) as Readonly<Record<string, boolean>>,
    updatedAt: row.updated_at,
  };
}

function createChatThreadsAndMessagesRepos(db: DbStore) {
  const chatThreads = {
    listByProjectId(projectId: string): readonly ChatThreadRecord[] {
      return db
        .query<ChatThreadRow>(
          "SELECT * FROM chat_threads WHERE project_id = ? ORDER BY updated_at DESC",
          [projectId],
        )
        .map(mapThread);
    },
    findById(threadId: string): ChatThreadRecord | undefined {
      const row = db.queryOne<ChatThreadRow>("SELECT * FROM chat_threads WHERE id = ?", [threadId]);
      return row ? mapThread(row) : undefined;
    },
    create(input: {
      readonly id?: string;
      readonly projectId: string;
      readonly goalId?: string | null;
      readonly starterUserId: string;
      readonly title: string;
      readonly branch: string;
      readonly stage?: string;
      readonly need?: string | null;
      readonly checksPassed?: boolean;
      readonly checksFailed?: boolean;
      readonly cantMerge?: boolean;
      readonly merged?: boolean;
      readonly driverAgent?: string;
      readonly diffAdd?: number;
      readonly diffDel?: number;
      readonly costCents?: number;
      readonly summary?: string;
    }): ChatThreadRecord {
      const id = input.id ?? `thr_${randomUUID()}`;
      const now = Date.now();
      db.execute(
        `INSERT INTO chat_threads (
          id, project_id, goal_id, starter_user_id, title, branch, stage, need,
          checks_passed, checks_failed, cant_merge, merged, driver_agent,
          diff_add, diff_del, cost_cents, summary, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          id,
          input.projectId,
          input.goalId ?? null,
          input.starterUserId,
          input.title,
          input.branch,
          input.stage ?? "Working",
          input.need ?? null,
          input.checksPassed ? 1 : 0,
          input.checksFailed ? 1 : 0,
          input.cantMerge ? 1 : 0,
          input.merged ? 1 : 0,
          input.driverAgent ?? "Claude",
          input.diffAdd ?? 0,
          input.diffDel ?? 0,
          input.costCents ?? 0,
          input.summary ?? "",
          now,
          now,
        ],
      );
      return chatThreads.findById(id)!;
    },
    update(
      threadId: string,
      patch: Partial<
        Pick<
          ChatThreadRecord,
          | "stage"
          | "need"
          | "checksPassed"
          | "checksFailed"
          | "cantMerge"
          | "merged"
          | "driverAgent"
          | "diffAdd"
          | "diffDel"
          | "costCents"
          | "summary"
        >
      >,
    ): ChatThreadRecord | undefined {
      const cur = chatThreads.findById(threadId);
      if (!cur) {
        return undefined;
      }
      db.execute(
        `UPDATE chat_threads SET
          stage = ?, need = ?, checks_passed = ?, checks_failed = ?, cant_merge = ?,
          merged = ?, driver_agent = ?, diff_add = ?, diff_del = ?, cost_cents = ?, summary = ?, updated_at = ?
         WHERE id = ?`,
        [
          patch.stage ?? cur.stage,
          patch.need !== undefined ? patch.need : cur.need,
          (patch.checksPassed ?? cur.checksPassed) ? 1 : 0,
          (patch.checksFailed ?? cur.checksFailed) ? 1 : 0,
          (patch.cantMerge ?? cur.cantMerge) ? 1 : 0,
          (patch.merged ?? cur.merged) ? 1 : 0,
          patch.driverAgent ?? cur.driverAgent,
          patch.diffAdd ?? cur.diffAdd,
          patch.diffDel ?? cur.diffDel,
          patch.costCents ?? cur.costCents,
          patch.summary ?? cur.summary,
          Date.now(),
          threadId,
        ],
      );
      return chatThreads.findById(threadId);
    },
  };

  const chatMessages = {
    listByThreadId(threadId: string): readonly ChatMessageRecord[] {
      return db
        .query<ChatMessageRow>(
          "SELECT * FROM chat_messages WHERE thread_id = ? ORDER BY created_at ASC",
          [threadId],
        )
        .map(mapMessage);
    },
    listByProjectId(projectId: string, limit = 100): readonly ChatMessageRecord[] {
      return db
        .query<ChatMessageRow>(
          "SELECT * FROM chat_messages WHERE project_id = ? ORDER BY created_at ASC LIMIT ?",
          [projectId, limit],
        )
        .map(mapMessage);
    },
    append(input: {
      readonly projectId: string;
      readonly threadId: string;
      readonly senderKind: string;
      readonly senderName: string;
      readonly body: string;
      readonly card?: Readonly<Record<string, unknown>> | null;
    }): ChatMessageRecord {
      const id = `msg_${randomUUID()}`;
      const createdAt = Date.now();
      db.execute(
        `INSERT INTO chat_messages (id, project_id, thread_id, sender_kind, sender_name, body, card_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          id,
          input.projectId,
          input.threadId,
          input.senderKind,
          input.senderName,
          input.body,
          input.card ? JSON.stringify(input.card) : null,
          createdAt,
        ],
      );
      return {
        id,
        projectId: input.projectId,
        threadId: input.threadId,
        senderKind: input.senderKind,
        senderName: input.senderName,
        body: input.body,
        card: input.card ?? null,
        createdAt,
      };
    },
  };

  return { chatThreads, chatMessages };
}

function createGoalsPrdDesignRepos(db: DbStore) {

  const swarmGoals = {
    listByProjectId(projectId: string): readonly SwarmGoalRecord[] {
      return db
        .query<SwarmGoalRow>(
          "SELECT * FROM swarm_goals WHERE project_id = ? ORDER BY created_at DESC",
          [projectId],
        )
        .map(mapGoal);
    },
    getActiveByProjectId(projectId: string): SwarmGoalRecord | undefined {
      const row = db.queryOne<SwarmGoalRow>(
        "SELECT * FROM swarm_goals WHERE project_id = ? AND phase = 'active' ORDER BY created_at DESC LIMIT 1",
        [projectId],
      );
      return row ? mapGoal(row) : undefined;
    },
    create(input: {
      readonly id?: string;
      readonly projectId: string;
      readonly goalText: string;
      readonly tasks: readonly Record<string, unknown>[];
      readonly doneCount?: number;
      readonly totalCount?: number;
    }): SwarmGoalRecord {
      const id = input.id ?? `gol_${randomUUID()}`;
      const now = Date.now();
      db.execute(
        `INSERT INTO swarm_goals (id, project_id, goal_text, phase, tasks_json, done_count, total_count, created_at, updated_at)
         VALUES (?, ?, ?, 'active', ?, ?, ?, ?, ?)`,
        [
          id,
          input.projectId,
          input.goalText,
          JSON.stringify(input.tasks),
          input.doneCount ?? 0,
          input.totalCount ?? input.tasks.length,
          now,
          now,
        ],
      );
      const row = db.queryOne<SwarmGoalRow>("SELECT * FROM swarm_goals WHERE id = ?", [id]);
      return mapGoal(row!);
    },
    update(
      goalId: string,
      patch: {
        readonly phase?: string;
        readonly tasks?: readonly Record<string, unknown>[];
        readonly doneCount?: number;
        readonly totalCount?: number;
      },
    ): SwarmGoalRecord | undefined {
      const row = db.queryOne<SwarmGoalRow>("SELECT * FROM swarm_goals WHERE id = ?", [goalId]);
      if (!row) {
        return undefined;
      }
      const cur = mapGoal(row);
      db.execute(
        `UPDATE swarm_goals SET phase = ?, tasks_json = ?, done_count = ?, total_count = ?, updated_at = ? WHERE id = ?`,
        [
          patch.phase ?? cur.phase,
          JSON.stringify(patch.tasks ?? cur.tasks),
          patch.doneCount ?? cur.doneCount,
          patch.totalCount ?? cur.totalCount,
          Date.now(),
          goalId,
        ],
      );
      const updated = db.queryOne<SwarmGoalRow>("SELECT * FROM swarm_goals WHERE id = ?", [goalId]);
      return updated ? mapGoal(updated) : undefined;
    },
  };

  const prdSections = {
    listByProjectId(projectId: string): readonly PrdSectionRecord[] {
      return db
        .query<PrdSectionRow>(
          "SELECT * FROM prd_sections WHERE project_id = ? ORDER BY sort_order ASC",
          [projectId],
        )
        .map(mapPrdSection);
    },
    findById(sectionId: string): PrdSectionRecord | undefined {
      const row = db.queryOne<PrdSectionRow>("SELECT * FROM prd_sections WHERE id = ?", [sectionId]);
      return row ? mapPrdSection(row) : undefined;
    },
    upsert(input: {
      readonly id?: string;
      readonly projectId: string;
      readonly slug: string;
      readonly title: string;
      readonly bodyMd: string;
      readonly syncState?: string;
      readonly stories: readonly Record<string, unknown>[];
      readonly sortOrder?: number;
    }): PrdSectionRecord {
      const id = input.id ?? `prd_${randomUUID()}`;
      const now = Date.now();
      db.execute(
        `INSERT INTO prd_sections (id, project_id, slug, title, body_md, sync_state, stories_json, sort_order, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           slug = excluded.slug,
           title = excluded.title,
           body_md = excluded.body_md,
           sync_state = excluded.sync_state,
           stories_json = excluded.stories_json,
           sort_order = excluded.sort_order,
           updated_at = excluded.updated_at`,
        [
          id,
          input.projectId,
          input.slug,
          input.title,
          input.bodyMd,
          input.syncState ?? "InStep",
          JSON.stringify(input.stories),
          input.sortOrder ?? 0,
          now,
        ],
      );
      return prdSections.findById(id)!;
    },
  };

  const designVersions = {
    listByProjectId(projectId: string): readonly DesignVersionRecord[] {
      return db
        .query<DesignVersionRow>(
          "SELECT * FROM design_versions WHERE project_id = ? ORDER BY version_num DESC",
          [projectId],
        )
        .map(mapDesignVersion);
    },
    getLatestByProjectId(projectId: string): DesignVersionRecord | undefined {
      const row = db.queryOne<DesignVersionRow>(
        "SELECT * FROM design_versions WHERE project_id = ? ORDER BY version_num DESC LIMIT 1",
        [projectId],
      );
      return row ? mapDesignVersion(row) : undefined;
    },
    create(input: {
      readonly projectId: string;
      readonly versionNum: number;
      readonly summary: string;
      readonly screens: readonly Record<string, unknown>[];
      readonly verdict?: string;
      readonly verdictBy?: string | null;
    }): DesignVersionRecord {
      const id = `dsv_${randomUUID()}`;
      const now = Date.now();
      db.execute(
        `INSERT INTO design_versions (id, project_id, version_num, summary, screens_json, verdict, verdict_by, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          id,
          input.projectId,
          input.versionNum,
          input.summary,
          JSON.stringify(input.screens),
          input.verdict ?? "pending",
          input.verdictBy ?? null,
          now,
        ],
      );
      const row = db.queryOne<DesignVersionRow>("SELECT * FROM design_versions WHERE id = ?", [id]);
      return mapDesignVersion(row!);
    },
    updateVerdict(
      projectId: string,
      versionNum: number,
      verdict: string,
      verdictBy: string,
    ): DesignVersionRecord | undefined {
      db.execute(
        "UPDATE design_versions SET verdict = ?, verdict_by = ? WHERE project_id = ? AND version_num = ?",
        [verdict, verdictBy, projectId, versionNum],
      );
      const row = db.queryOne<DesignVersionRow>(
        "SELECT * FROM design_versions WHERE project_id = ? AND version_num = ?",
        [projectId, versionNum],
      );
      return row ? mapDesignVersion(row) : undefined;
    },
  };

  return { swarmGoals, prdSections, designVersions };
}

function createReviewRepos(db: DbStore) {
  const reviewLinks = {
    getByProjectId(projectId: string): ReviewLinkRecord | undefined {
      const row = db.queryOne<ReviewLinkRow>("SELECT * FROM review_links WHERE project_id = ?", [
        projectId,
      ]);
      return row ? mapReviewLink(row) : undefined;
    },
    findByToken(token: string): ReviewLinkRecord | undefined {
      const row = db.queryOne<ReviewLinkRow>("SELECT * FROM review_links WHERE token = ?", [token]);
      return row ? mapReviewLink(row) : undefined;
    },
    upsert(input: {
      readonly projectId: string;
      readonly token: string;
      readonly enabled: boolean;
      readonly externalViews?: number;
      readonly lastVisitorName?: string | null;
      readonly expiresAt?: number | null;
    }): ReviewLinkRecord {
      const existing = reviewLinks.getByProjectId(input.projectId);
      const createdAt = existing?.createdAt ?? Date.now();
      db.execute(
        `INSERT INTO review_links (project_id, token, enabled, external_views, last_visitor_name, expires_at, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(project_id) DO UPDATE SET
           token = excluded.token,
           enabled = excluded.enabled,
           external_views = excluded.external_views,
           last_visitor_name = excluded.last_visitor_name,
           expires_at = excluded.expires_at`,
        [
          input.projectId,
          input.token,
          input.enabled ? 1 : 0,
          input.externalViews ?? existing?.externalViews ?? 0,
          input.lastVisitorName !== undefined
            ? input.lastVisitorName
            : (existing?.lastVisitorName ?? null),
          input.expiresAt !== undefined ? input.expiresAt : (existing?.expiresAt ?? null),
          createdAt,
        ],
      );
      return reviewLinks.getByProjectId(input.projectId)!;
    },
    incrementExternalViews(token: string): void {
      db.execute("UPDATE review_links SET external_views = external_views + 1 WHERE token = ?", [
        token,
      ]);
    },
  };

  const reviewPins = {
    listByProjectId(projectId: string, versionNum?: number): readonly ReviewPinRecord[] {
      if (versionNum !== undefined) {
        return db
          .query<ReviewPinRow>(
            "SELECT * FROM review_pins WHERE project_id = ? AND version_num = ? ORDER BY pin_number ASC",
            [projectId, versionNum],
          )
          .map(mapReviewPin);
      }
      return db
        .query<ReviewPinRow>(
          "SELECT * FROM review_pins WHERE project_id = ? ORDER BY version_num DESC, pin_number ASC",
          [projectId],
        )
        .map(mapReviewPin);
    },
    findById(pinId: string): ReviewPinRecord | undefined {
      const row = db.queryOne<ReviewPinRow>("SELECT * FROM review_pins WHERE id = ?", [pinId]);
      return row ? mapReviewPin(row) : undefined;
    },
    create(input: {
      readonly projectId: string;
      readonly versionNum: number;
      readonly authorName: string;
      readonly authorEmail?: string | null;
      readonly screenName?: string;
      readonly pinX: number;
      readonly pinY: number;
      readonly body: string;
    }): ReviewPinRecord {
      const id = `pin_${randomUUID()}`;
      const maxRow = db.queryOne<{ readonly num: number | null }>(
        "SELECT MAX(pin_number) AS num FROM review_pins WHERE project_id = ? AND version_num = ?",
        [input.projectId, input.versionNum],
      );
      const pinNumber = (maxRow?.num ?? 0) + 1;
      const now = Date.now();
      db.execute(
        `INSERT INTO review_pins (
          id, project_id, version_num, pin_number, author_name, author_email, screen_name,
          pin_x, pin_y, body, state, thread_id, replies_json, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', NULL, '[]', ?)`,
        [
          id,
          input.projectId,
          input.versionNum,
          pinNumber,
          input.authorName,
          input.authorEmail ?? null,
          input.screenName ?? "home",
          input.pinX,
          input.pinY,
          input.body,
          now,
        ],
      );
      return reviewPins.findById(id)!;
    },
    updateState(
      pinId: string,
      patch: {
        readonly state: string;
        readonly threadId?: string | null;
        readonly replies?: readonly Record<string, unknown>[];
      },
    ): ReviewPinRecord | undefined {
      const cur = reviewPins.findById(pinId);
      if (!cur) {
        return undefined;
      }
      db.execute("UPDATE review_pins SET state = ?, thread_id = ?, replies_json = ? WHERE id = ?", [
        patch.state,
        patch.threadId !== undefined ? patch.threadId : cur.threadId,
        JSON.stringify(patch.replies ?? cur.replies),
        pinId,
      ]);
      return reviewPins.findById(pinId);
    },
  };

  return { reviewLinks, reviewPins };
}

function createAgentsAndApprovalsRepos(db: DbStore) {
  const connectedAgents = {
    listByUserAndOrg(userId: string, orgId: string): readonly ConnectedAgentRecord[] {
      return db
        .query<ConnectedAgentRow>(
          "SELECT * FROM connected_agents WHERE user_id = ? AND org_id = ? ORDER BY sort_order ASC, created_at ASC",
          [userId, orgId],
        )
        .map(mapAgent);
    },
    findById(agentId: string): ConnectedAgentRecord | undefined {
      const row = db.queryOne<ConnectedAgentRow>("SELECT * FROM connected_agents WHERE id = ?", [
        agentId,
      ]);
      return row ? mapAgent(row) : undefined;
    },
    create(input: {
      readonly userId: string;
      readonly orgId: string;
      readonly vendor: string;
      readonly way: string;
      readonly label: string;
      readonly deviceName?: string | null;
      readonly keyLast4?: string | null;
      readonly keyEnc?: string | null;
      readonly keySpendCents?: number;
      readonly keyCapCents?: number | null;
      readonly windowUsedPct?: number;
      readonly windowResetsAt?: string | null;
      readonly sortOrder?: number;
      readonly status?: string;
    }): ConnectedAgentRecord {
      const id = `agt_${randomUUID()}`;
      const now = Date.now();
      db.execute(
        `INSERT INTO connected_agents (
          id, user_id, org_id, vendor, way, label, device_name, key_last4, key_enc,
          key_spend_cents, key_cap_cents, window_used_pct, window_resets_at, sort_order, status, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          id,
          input.userId,
          input.orgId,
          input.vendor,
          input.way,
          input.label,
          input.deviceName ?? null,
          input.keyLast4 ?? null,
          input.keyEnc ?? null,
          input.keySpendCents ?? 0,
          input.keyCapCents ?? null,
          input.windowUsedPct ?? 0,
          input.windowResetsAt ?? null,
          input.sortOrder ?? 0,
          input.status ?? "ready",
          now,
        ],
      );
      return connectedAgents.findById(id)!;
    },
    reorder(userId: string, orgId: string, orderedIds: readonly string[]): void {
      db.transaction(() => {
        orderedIds.forEach((agentId, index) => {
          db.execute(
            "UPDATE connected_agents SET sort_order = ? WHERE id = ? AND user_id = ? AND org_id = ?",
            [index, agentId, userId, orgId],
          );
        });
      });
    },
    deleteById(agentId: string, userId: string): boolean {
      return (
        db.execute("DELETE FROM connected_agents WHERE id = ? AND user_id = ?", [agentId, userId])
          .changes > 0
      );
    },
    deleteForUserInOrg(userId: string, orgId: string): number {
      return db.execute("DELETE FROM connected_agents WHERE user_id = ? AND org_id = ?", [
        userId,
        orgId,
      ]).changes;
    },
  };

  const approvals = {
    listByOrgId(orgId: string): readonly ApprovalRecord[] {
      return db
        .query<ApprovalRow>(
          "SELECT * FROM approvals WHERE org_id = ? ORDER BY created_at DESC",
          [orgId],
        )
        .map(mapApproval);
    },
    findById(approvalId: string): ApprovalRecord | undefined {
      const row = db.queryOne<ApprovalRow>("SELECT * FROM approvals WHERE id = ?", [approvalId]);
      return row ? mapApproval(row) : undefined;
    },
    create(input: {
      readonly id?: string;
      readonly orgId: string;
      readonly projectId?: string | null;
      readonly threadId?: string | null;
      readonly kind: string;
      readonly title: string;
      readonly detail: string;
      readonly cents?: number;
      readonly requiresPasskey?: boolean;
      readonly targetRoles: readonly string[];
      readonly raisedBy: string;
      readonly expiresAt: number;
    }): ApprovalRecord {
      const id = input.id ?? `apr_${randomUUID()}`;
      const now = Date.now();
      db.execute(
        `INSERT INTO approvals (
          id, org_id, project_id, thread_id, kind, title, detail, cents, requires_passkey,
          status, spent, target_roles_json, raised_by, settled_by, settled_channel, expires_at, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', 0, ?, ?, NULL, NULL, ?, ?)`,
        [
          id,
          input.orgId,
          input.projectId ?? null,
          input.threadId ?? null,
          input.kind,
          input.title,
          input.detail,
          input.cents ?? 0,
          input.requiresPasskey === false ? 0 : 1,
          JSON.stringify(input.targetRoles),
          input.raisedBy,
          input.expiresAt,
          now,
        ],
      );
      return approvals.findById(id)!;
    },
    settle(
      approvalId: string,
      input: {
        readonly status: string;
        readonly settledBy: string;
        readonly settledChannel?: string;
        readonly spent?: boolean;
      },
    ): ApprovalRecord | undefined {
      const cur = approvals.findById(approvalId);
      if (!cur) {
        return undefined;
      }
      db.execute(
        "UPDATE approvals SET status = ?, settled_by = ?, settled_channel = ?, spent = ? WHERE id = ?",
        [
          input.status,
          input.settledBy,
          input.settledChannel ?? "web",
          (input.spent ?? cur.spent) ? 1 : 0,
          approvalId,
        ],
      );
      return approvals.findById(approvalId);
    },
    markSpent(approvalId: string): void {
      db.execute("UPDATE approvals SET spent = 1 WHERE id = ?", [approvalId]);
    },
  };

  return {
    connectedAgents,
    approvals,
  };
}

function createDevicesAndPrefsRepos(db: DbStore) {
  const deviceSessions = {
    listByUserId(userId: string): readonly DeviceSessionRecord[] {
      return db
        .query<DeviceSessionRow>(
          "SELECT * FROM device_sessions WHERE user_id = ? ORDER BY last_seen_at DESC",
          [userId],
        )
        .map(mapDeviceSession);
    },
    findByDeviceCode(deviceCode: string): DeviceSessionRecord | undefined {
      const row = db.queryOne<DeviceSessionRow>(
        "SELECT * FROM device_sessions WHERE device_code = ?",
        [deviceCode],
      );
      return row ? mapDeviceSession(row) : undefined;
    },
    findByUserCode(userCode: string): DeviceSessionRecord | undefined {
      const row = db.queryOne<DeviceSessionRow>(
        "SELECT * FROM device_sessions WHERE UPPER(user_code) = UPPER(?)",
        [userCode],
      );
      return row ? mapDeviceSession(row) : undefined;
    },
    findByTokenHash(tokenHash: string): DeviceSessionRecord | undefined {
      const row = db.queryOne<DeviceSessionRow>(
        "SELECT * FROM device_sessions WHERE token_hash = ? AND status = 'confirmed'",
        [tokenHash],
      );
      return row ? mapDeviceSession(row) : undefined;
    },
    create(input: {
      readonly userId?: string | null;
      readonly orgId?: string | null;
      readonly deviceCode?: string | null;
      readonly userCode?: string | null;
      readonly agentVendor?: string | null;
      readonly deviceName: string;
      readonly platform?: string;
      readonly status?: string;
      readonly tokenHash?: string | null;
      readonly expiresAt: number;
    }): DeviceSessionRecord {
      const id = `dev_${randomUUID()}`;
      const now = Date.now();
      db.execute(
        `INSERT INTO device_sessions (
          id, user_id, org_id, device_code, user_code, agent_vendor, device_name,
          platform, status, token_hash, expires_at, last_seen_at, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          id,
          input.userId ?? null,
          input.orgId ?? null,
          input.deviceCode ?? null,
          input.userCode ?? null,
          input.agentVendor ?? null,
          input.deviceName,
          input.platform ?? "macos",
          input.status ?? "pending",
          input.tokenHash ?? null,
          input.expiresAt,
          now,
          now,
        ],
      );
      const row = db.queryOne<DeviceSessionRow>("SELECT * FROM device_sessions WHERE id = ?", [id]);
      return mapDeviceSession(row!);
    },
    confirm(
      deviceId: string,
      input: {
        readonly userId: string;
        readonly orgId: string;
        readonly tokenHash: string;
      },
    ): DeviceSessionRecord | undefined {
      db.execute(
        "UPDATE device_sessions SET user_id = ?, org_id = ?, status = 'confirmed', token_hash = ?, last_seen_at = ? WHERE id = ?",
        [input.userId, input.orgId, input.tokenHash, Date.now(), deviceId],
      );
      const row = db.queryOne<DeviceSessionRow>("SELECT * FROM device_sessions WHERE id = ?", [
        deviceId,
      ]);
      return row ? mapDeviceSession(row) : undefined;
    },
    revoke(deviceId: string, userId: string): boolean {
      return (
        db.execute(
          "UPDATE device_sessions SET status = 'revoked' WHERE id = ? AND user_id = ?",
          [deviceId, userId],
        ).changes > 0
      );
    },
  };

  const notificationPrefs = {
    getByUserId(userId: string): NotificationPrefsRecord | undefined {
      const row = db.queryOne<NotificationPrefsRow>(
        "SELECT * FROM notification_prefs WHERE user_id = ?",
        [userId],
      );
      return row ? mapNotificationPrefs(row) : undefined;
    },
    upsert(input: Omit<NotificationPrefsRecord, "updatedAt">): NotificationPrefsRecord {
      const now = Date.now();
      db.execute(
        `INSERT INTO notification_prefs (
          user_id, channels_json, quiet_hours_enabled, quiet_start, quiet_end,
          urgent_kinds_json, ask_first_matrix_json, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(user_id) DO UPDATE SET
          channels_json = excluded.channels_json,
          quiet_hours_enabled = excluded.quiet_hours_enabled,
          quiet_start = excluded.quiet_start,
          quiet_end = excluded.quiet_end,
          urgent_kinds_json = excluded.urgent_kinds_json,
          ask_first_matrix_json = excluded.ask_first_matrix_json,
          updated_at = excluded.updated_at`,
        [
          input.userId,
          JSON.stringify(input.channels),
          input.quietHoursEnabled ? 1 : 0,
          input.quietStart,
          input.quietEnd,
          JSON.stringify(input.urgentKinds),
          JSON.stringify(input.askFirstMatrix),
          now,
        ],
      );
      return notificationPrefs.getByUserId(input.userId)!;
    },
  };

  return {
    deviceSessions,
    notificationPrefs,
  };
}

export function createWorkspaceRepositories(db: DbStore) {
  return {
    ...createChatThreadsAndMessagesRepos(db),
    ...createGoalsPrdDesignRepos(db),
    ...createReviewRepos(db),
    ...createAgentsAndApprovalsRepos(db),
    ...createDevicesAndPrefsRepos(db),
  };
}
