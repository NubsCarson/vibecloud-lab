import { randomUUID } from "node:crypto";
import type { DbStore } from "./store.ts";

export interface UserRecord {
  readonly id: string;
  readonly email: string;
  readonly name: string;
  readonly avatarUrl: string | null;
  readonly isStaff: boolean;
  readonly trialClaimed: boolean;
  readonly deletedAt: number | null;
  readonly createdAt: number;
  readonly updatedAt: number;
}

export interface SessionRecord {
  readonly id: string;
  readonly userId: string;
  readonly orgId: string | null;
  readonly deviceLabel: string;
  readonly roleOverride: string | null;
  readonly expiresAt: number;
  readonly revokedAt: number | null;
  readonly createdAt: number;
}

export interface MagicLinkRecord {
  readonly tokenHash: string;
  readonly email: string;
  readonly expiresAt: number;
  readonly usedAt: number | null;
  readonly invalidatedAt: number | null;
  readonly createdAt: number;
}

export interface PasskeyRecord {
  readonly id: string;
  readonly userId: string;
  readonly label: string;
  readonly credentialId: string;
  readonly publicKeyB64: string;
  readonly counter: number;
  readonly createdAt: number;
  readonly lastUsedAt: number | null;
}

export interface OrgRecord {
  readonly id: string;
  readonly slug: string;
  readonly name: string;
  readonly phase: string;
  readonly suspended: boolean;
  readonly daysDeleted: number;
  readonly createdAt: number;
  readonly updatedAt: number;
}

export interface OrgMemberRecord {
  readonly id: string;
  readonly orgId: string;
  readonly userId: string;
  readonly role: string;
  readonly createdAt: number;
}

export interface OrgInviteRecord {
  readonly id: string;
  readonly orgId: string;
  readonly email: string;
  readonly role: string;
  readonly inviterUserId: string;
  readonly status: string;
  readonly expiresAt: number;
  readonly createdAt: number;
}

export interface ActivityLogRecord {
  readonly id: string;
  readonly orgId: string;
  readonly category: string;
  readonly actorUserId: string | null;
  readonly actorName: string;
  readonly actorRole: string;
  readonly channel: string;
  readonly summary: string;
  readonly metadata: Readonly<Record<string, unknown>>;
  readonly createdAt: number;
}

interface UserRow extends Record<string, unknown> {
  readonly id: string;
  readonly email: string;
  readonly name: string;
  readonly avatar_url: string | null;
  readonly is_staff: number;
  readonly trial_claimed: number;
  readonly deleted_at: number | null;
  readonly created_at: number;
  readonly updated_at: number;
}

interface SessionRow extends Record<string, unknown> {
  readonly id: string;
  readonly user_id: string;
  readonly org_id: string | null;
  readonly device_label: string;
  readonly role_override: string | null;
  readonly expires_at: number;
  readonly revoked_at: number | null;
  readonly created_at: number;
}

interface MagicLinkRow extends Record<string, unknown> {
  readonly token_hash: string;
  readonly email: string;
  readonly expires_at: number;
  readonly used_at: number | null;
  readonly invalidated_at: number | null;
  readonly created_at: number;
}

interface PasskeyRow extends Record<string, unknown> {
  readonly id: string;
  readonly user_id: string;
  readonly label: string;
  readonly credential_id: string;
  readonly public_key_b64: string;
  readonly counter: number;
  readonly created_at: number;
  readonly last_used_at: number | null;
}

interface OrgRow extends Record<string, unknown> {
  readonly id: string;
  readonly slug: string;
  readonly name: string;
  readonly phase: string;
  readonly suspended: number;
  readonly days_deleted: number;
  readonly created_at: number;
  readonly updated_at: number;
}

interface OrgMemberRow extends Record<string, unknown> {
  readonly id: string;
  readonly org_id: string;
  readonly user_id: string;
  readonly role: string;
  readonly created_at: number;
}

interface OrgInviteRow extends Record<string, unknown> {
  readonly id: string;
  readonly org_id: string;
  readonly email: string;
  readonly role: string;
  readonly inviter_user_id: string;
  readonly status: string;
  readonly expires_at: number;
  readonly created_at: number;
}

interface ActivityLogRow extends Record<string, unknown> {
  readonly id: string;
  readonly org_id: string;
  readonly category: string;
  readonly actor_user_id: string | null;
  readonly actor_name: string;
  readonly actor_role: string;
  readonly channel: string;
  readonly summary: string;
  readonly metadata_json: string;
  readonly created_at: number;
}

function mapUser(row: UserRow): UserRecord {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    avatarUrl: row.avatar_url,
    isStaff: row.is_staff === 1,
    trialClaimed: row.trial_claimed === 1,
    deletedAt: row.deleted_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapSession(row: SessionRow): SessionRecord {
  return {
    id: row.id,
    userId: row.user_id,
    orgId: row.org_id,
    deviceLabel: row.device_label,
    roleOverride: row.role_override,
    expiresAt: row.expires_at,
    revokedAt: row.revoked_at,
    createdAt: row.created_at,
  };
}

function mapMagicLink(row: MagicLinkRow): MagicLinkRecord {
  return {
    tokenHash: row.token_hash,
    email: row.email,
    expiresAt: row.expires_at,
    usedAt: row.used_at,
    invalidatedAt: row.invalidated_at,
    createdAt: row.created_at,
  };
}

function mapPasskey(row: PasskeyRow): PasskeyRecord {
  return {
    id: row.id,
    userId: row.user_id,
    label: row.label,
    credentialId: row.credential_id,
    publicKeyB64: row.public_key_b64,
    counter: row.counter,
    createdAt: row.created_at,
    lastUsedAt: row.last_used_at,
  };
}

function mapOrg(row: OrgRow): OrgRecord {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    phase: row.phase,
    suspended: row.suspended === 1,
    daysDeleted: row.days_deleted,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapOrgMember(row: OrgMemberRow): OrgMemberRecord {
  return {
    id: row.id,
    orgId: row.org_id,
    userId: row.user_id,
    role: row.role,
    createdAt: row.created_at,
  };
}

function mapOrgInvite(row: OrgInviteRow): OrgInviteRecord {
  return {
    id: row.id,
    orgId: row.org_id,
    email: row.email,
    role: row.role,
    inviterUserId: row.inviter_user_id,
    status: row.status,
    expiresAt: row.expires_at,
    createdAt: row.created_at,
  };
}

function mapActivity(row: ActivityLogRow): ActivityLogRecord {
  return {
    id: row.id,
    orgId: row.org_id,
    category: row.category,
    actorUserId: row.actor_user_id,
    actorName: row.actor_name,
    actorRole: row.actor_role,
    channel: row.channel,
    summary: row.summary,
    metadata: JSON.parse(row.metadata_json) as Readonly<Record<string, unknown>>,
    createdAt: row.created_at,
  };
}

function createUsersAndAuthRepos(db: DbStore) {
  const users = {
    findById(id: string): UserRecord | undefined {
      const row = db.queryOne<UserRow>("SELECT * FROM users WHERE id = ?", [id]);
      return row ? mapUser(row) : undefined;
    },
    findByEmail(email: string): UserRecord | undefined {
      const row = db.queryOne<UserRow>("SELECT * FROM users WHERE LOWER(email) = LOWER(?)", [email]);
      return row ? mapUser(row) : undefined;
    },
    listAll(): readonly UserRecord[] {
      return db.query<UserRow>("SELECT * FROM users ORDER BY created_at DESC").map(mapUser);
    },
    upsert(input: {
      readonly id?: string;
      readonly email: string;
      readonly name: string;
      readonly avatarUrl?: string | null;
      readonly isStaff?: boolean;
      readonly trialClaimed?: boolean;
    }): UserRecord {
      const now = Date.now();
      const existing = users.findByEmail(input.email);
      if (existing) {
        db.execute(
          `UPDATE users SET name = ?, avatar_url = ?, is_staff = ?, trial_claimed = ?, deleted_at = NULL, updated_at = ? WHERE id = ?`,
          [
            input.name,
            input.avatarUrl !== undefined ? input.avatarUrl : existing.avatarUrl,
            input.isStaff !== undefined ? (input.isStaff ? 1 : 0) : existing.isStaff ? 1 : 0,
            input.trialClaimed !== undefined
              ? input.trialClaimed
                ? 1
                : 0
              : existing.trialClaimed
                ? 1
                : 0,
            now,
            existing.id,
          ],
        );
        return users.findById(existing.id)!;
      }
      const id = input.id ?? `usr_${randomUUID()}`;
      db.execute(
        `INSERT INTO users (id, email, name, avatar_url, is_staff, trial_claimed, deleted_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, NULL, ?, ?)`,
        [
          id,
          input.email.toLowerCase(),
          input.name,
          input.avatarUrl ?? null,
          input.isStaff ? 1 : 0,
          input.trialClaimed ? 1 : 0,
          now,
          now,
        ],
      );
      return users.findById(id)!;
    },
    markTrialClaimed(userId: string): void {
      db.execute("UPDATE users SET trial_claimed = 1, updated_at = ? WHERE id = ?", [
        Date.now(),
        userId,
      ]);
    },
    softDelete(userId: string): void {
      const now = Date.now();
      db.execute("UPDATE users SET deleted_at = ?, updated_at = ? WHERE id = ?", [
        now,
        now,
        userId,
      ]);
    },
  };

  const sessions = {
    create(input: {
      readonly id: string;
      readonly userId: string;
      readonly orgId?: string | null;
      readonly deviceLabel?: string;
      readonly roleOverride?: string | null;
      readonly expiresAt: number;
    }): SessionRecord {
      const createdAt = Date.now();
      db.execute(
        `INSERT INTO sessions (id, user_id, org_id, device_label, role_override, expires_at, revoked_at, created_at)
         VALUES (?, ?, ?, ?, ?, ?, NULL, ?)`,
        [
          input.id,
          input.userId,
          input.orgId ?? null,
          input.deviceLabel ?? "Web browser",
          input.roleOverride ?? null,
          input.expiresAt,
          createdAt,
        ],
      );
      return {
        id: input.id,
        userId: input.userId,
        orgId: input.orgId ?? null,
        deviceLabel: input.deviceLabel ?? "Web browser",
        roleOverride: input.roleOverride ?? null,
        expiresAt: input.expiresAt,
        revokedAt: null,
        createdAt,
      };
    },
    findActiveById(id: string, now = Date.now()): SessionRecord | undefined {
      const row = db.queryOne<SessionRow>(
        "SELECT * FROM sessions WHERE id = ? AND revoked_at IS NULL AND expires_at > ?",
        [id, now],
      );
      return row ? mapSession(row) : undefined;
    },
    listActiveByUserId(userId: string, now = Date.now()): readonly SessionRecord[] {
      return db
        .query<SessionRow>(
          "SELECT * FROM sessions WHERE user_id = ? AND revoked_at IS NULL AND expires_at > ? ORDER BY created_at DESC",
          [userId, now],
        )
        .map(mapSession);
    },
    setRoleOverride(sessionId: string, roleOverride: string | null, orgId?: string | null): void {
      if (orgId !== undefined) {
        db.execute("UPDATE sessions SET role_override = ?, org_id = ? WHERE id = ?", [
          roleOverride,
          orgId,
          sessionId,
        ]);
        return;
      }
      db.execute("UPDATE sessions SET role_override = ? WHERE id = ?", [roleOverride, sessionId]);
    },
    revokeById(id: string, now = Date.now()): void {
      db.execute("UPDATE sessions SET revoked_at = ? WHERE id = ?", [now, id]);
    },
    revokeAllForUser(userId: string, now = Date.now()): void {
      db.execute("UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL", [
        now,
        userId,
      ]);
    },
    revokeOtherSessions(userId: string, keepSessionId: string, now = Date.now()): number {
      return db.execute(
        "UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND id != ? AND revoked_at IS NULL",
        [now, userId, keepSessionId],
      ).changes;
    },
  };

  const magicLinks = {
    create(input: {
      readonly tokenHash: string;
      readonly email: string;
      readonly expiresAt: number;
    }): MagicLinkRecord {
      const now = Date.now();
      const email = input.email.toLowerCase();
      return db.transaction(() => {
        db.execute(
          "UPDATE magic_links SET invalidated_at = ? WHERE LOWER(email) = LOWER(?) AND used_at IS NULL AND invalidated_at IS NULL",
          [now, email],
        );
        db.execute(
          `INSERT INTO magic_links (token_hash, email, expires_at, used_at, invalidated_at, created_at)
           VALUES (?, ?, ?, NULL, NULL, ?)`,
          [input.tokenHash, email, input.expiresAt, now],
        );
        return {
          tokenHash: input.tokenHash,
          email,
          expiresAt: input.expiresAt,
          usedAt: null,
          invalidatedAt: null,
          createdAt: now,
        };
      });
    },
    findValidByHash(tokenHash: string, now = Date.now()): MagicLinkRecord | undefined {
      const row = db.queryOne<MagicLinkRow>(
        `SELECT * FROM magic_links
         WHERE token_hash = ? AND used_at IS NULL AND invalidated_at IS NULL AND expires_at > ?`,
        [tokenHash, now],
      );
      return row ? mapMagicLink(row) : undefined;
    },
    markUsed(tokenHash: string, now = Date.now()): boolean {
      const res = db.execute(
        "UPDATE magic_links SET used_at = ? WHERE token_hash = ? AND used_at IS NULL AND invalidated_at IS NULL",
        [now, tokenHash],
      );
      return res.changes > 0;
    },
  };

  const passkeys = {
    listByUserId(userId: string): readonly PasskeyRecord[] {
      return db
        .query<PasskeyRow>("SELECT * FROM passkeys WHERE user_id = ? ORDER BY created_at DESC", [
          userId,
        ])
        .map(mapPasskey);
    },
    findByCredentialId(credentialId: string): PasskeyRecord | undefined {
      const row = db.queryOne<PasskeyRow>("SELECT * FROM passkeys WHERE credential_id = ?", [
        credentialId,
      ]);
      return row ? mapPasskey(row) : undefined;
    },
    create(input: {
      readonly userId: string;
      readonly label: string;
      readonly credentialId: string;
      readonly publicKeyB64: string;
    }): PasskeyRecord {
      const id = `pk_${randomUUID()}`;
      const now = Date.now();
      db.execute(
        `INSERT INTO passkeys (id, user_id, label, credential_id, public_key_b64, counter, created_at, last_used_at)
         VALUES (?, ?, ?, ?, ?, 0, ?, NULL)`,
        [id, input.userId, input.label, input.credentialId, input.publicKeyB64, now],
      );
      return passkeys.findByCredentialId(input.credentialId)!;
    },
    touchCounter(passkeyId: string, nextCounter: number): void {
      db.execute("UPDATE passkeys SET counter = ?, last_used_at = ? WHERE id = ?", [
        nextCounter,
        Date.now(),
        passkeyId,
      ]);
    },
    deleteByIdForUser(passkeyId: string, userId: string): boolean {
      return (
        db.execute("DELETE FROM passkeys WHERE id = ? AND user_id = ?", [passkeyId, userId])
          .changes > 0
      );
    },
  };

  return { users, sessions, magicLinks, passkeys };
}

function createOrgsAndActivityRepos(db: DbStore) {
  const orgs = {
    findById(id: string): OrgRecord | undefined {
      const row = db.queryOne<OrgRow>("SELECT * FROM orgs WHERE id = ?", [id]);
      return row ? mapOrg(row) : undefined;
    },
    findBySlug(slug: string): OrgRecord | undefined {
      const row = db.queryOne<OrgRow>("SELECT * FROM orgs WHERE slug = ?", [slug]);
      return row ? mapOrg(row) : undefined;
    },
    listAll(): readonly OrgRecord[] {
      return db.query<OrgRow>("SELECT * FROM orgs ORDER BY created_at DESC").map(mapOrg);
    },
    listForUser(userId: string): readonly OrgRecord[] {
      return db
        .query<OrgRow>(
          `SELECT o.* FROM orgs o
           INNER JOIN org_members m ON m.org_id = o.id
           WHERE m.user_id = ?
           ORDER BY o.created_at ASC`,
          [userId],
        )
        .map(mapOrg);
    },
    create(input: {
      readonly id?: string;
      readonly slug: string;
      readonly name: string;
    }): OrgRecord {
      const id = input.id ?? `org_${randomUUID()}`;
      const now = Date.now();
      db.execute(
        `INSERT INTO orgs (id, slug, name, phase, suspended, days_deleted, created_at, updated_at)
         VALUES (?, ?, ?, 'Active', 0, 0, ?, ?)`,
        [id, input.slug, input.name, now, now],
      );
      return orgs.findById(id)!;
    },
    update(
      orgId: string,
      patch: {
        readonly name?: string;
        readonly phase?: string;
        readonly suspended?: boolean;
        readonly daysDeleted?: number;
      },
    ): OrgRecord | undefined {
      const existing = orgs.findById(orgId);
      if (!existing) {
        return undefined;
      }
      db.execute(
        `UPDATE orgs SET name = ?, phase = ?, suspended = ?, days_deleted = ?, updated_at = ? WHERE id = ?`,
        [
          patch.name ?? existing.name,
          patch.phase ?? existing.phase,
          patch.suspended !== undefined ? (patch.suspended ? 1 : 0) : existing.suspended ? 1 : 0,
          patch.daysDeleted ?? existing.daysDeleted,
          Date.now(),
          orgId,
        ],
      );
      return orgs.findById(orgId);
    },
  };

  const orgMembers = {
    listByOrgId(orgId: string): readonly OrgMemberRecord[] {
      return db
        .query<OrgMemberRow>(
          "SELECT * FROM org_members WHERE org_id = ? ORDER BY created_at ASC",
          [orgId],
        )
        .map(mapOrgMember);
    },
    findByOrgAndUser(orgId: string, userId: string): OrgMemberRecord | undefined {
      const row = db.queryOne<OrgMemberRow>(
        "SELECT * FROM org_members WHERE org_id = ? AND user_id = ?",
        [orgId, userId],
      );
      return row ? mapOrgMember(row) : undefined;
    },
    countOwners(orgId: string): number {
      const row = db.queryOne<{ readonly total: number }>(
        "SELECT COUNT(*) AS total FROM org_members WHERE org_id = ? AND role = 'Owner'",
        [orgId],
      );
      return row?.total ?? 0;
    },
    upsert(input: {
      readonly orgId: string;
      readonly userId: string;
      readonly role: string;
    }): OrgMemberRecord {
      const existing = orgMembers.findByOrgAndUser(input.orgId, input.userId);
      const id = existing?.id ?? `mem_${randomUUID()}`;
      const createdAt = existing?.createdAt ?? Date.now();
      db.execute(
        `INSERT INTO org_members (id, org_id, user_id, role, created_at)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(org_id, user_id) DO UPDATE SET role = excluded.role`,
        [id, input.orgId, input.userId, input.role, createdAt],
      );
      return orgMembers.findByOrgAndUser(input.orgId, input.userId)!;
    },
    remove(orgId: string, userId: string): boolean {
      return (
        db.execute("DELETE FROM org_members WHERE org_id = ? AND user_id = ?", [orgId, userId])
          .changes > 0
      );
    },
  };

  const orgInvites = {
    listByOrgId(orgId: string): readonly OrgInviteRecord[] {
      return db
        .query<OrgInviteRow>(
          "SELECT * FROM org_invites WHERE org_id = ? ORDER BY created_at DESC",
          [orgId],
        )
        .map(mapOrgInvite);
    },
    findById(inviteId: string): OrgInviteRecord | undefined {
      const row = db.queryOne<OrgInviteRow>("SELECT * FROM org_invites WHERE id = ?", [inviteId]);
      return row ? mapOrgInvite(row) : undefined;
    },
    create(input: {
      readonly orgId: string;
      readonly email: string;
      readonly role: string;
      readonly inviterUserId: string;
      readonly expiresAt: number;
    }): OrgInviteRecord {
      const id = `inv_${randomUUID()}`;
      const now = Date.now();
      db.execute(
        `INSERT INTO org_invites (id, org_id, email, role, inviter_user_id, status, expires_at, created_at)
         VALUES (?, ?, ?, ?, ?, 'pending', ?, ?)`,
        [id, input.orgId, input.email.toLowerCase(), input.role, input.inviterUserId, input.expiresAt, now],
      );
      return orgInvites.findById(id)!;
    },
    updateStatus(inviteId: string, status: string): boolean {
      return db.execute("UPDATE org_invites SET status = ? WHERE id = ?", [status, inviteId]).changes > 0;
    },
    expirePendingForOrg(orgId: string): number {
      return db.execute(
        "UPDATE org_invites SET status = 'expired' WHERE org_id = ? AND status = 'pending'",
        [orgId],
      ).changes;
    },
  };

  const activityLog = {
    append(input: {
      readonly orgId: string;
      readonly category: string;
      readonly actorUserId?: string | null;
      readonly actorName: string;
      readonly actorRole: string;
      readonly channel?: string;
      readonly summary: string;
      readonly metadata?: Readonly<Record<string, unknown>>;
    }): ActivityLogRecord {
      const id = `act_${randomUUID()}`;
      const createdAt = Date.now();
      const channel = input.channel ?? "web";
      const metadata = input.metadata ?? {};
      db.execute(
        `INSERT INTO activity_log (
          id, org_id, category, actor_user_id, actor_name, actor_role, channel, summary, metadata_json, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          id,
          input.orgId,
          input.category,
          input.actorUserId ?? null,
          input.actorName,
          input.actorRole,
          channel,
          input.summary,
          JSON.stringify(metadata),
          createdAt,
        ],
      );
      return {
        id,
        orgId: input.orgId,
        category: input.category,
        actorUserId: input.actorUserId ?? null,
        actorName: input.actorName,
        actorRole: input.actorRole,
        channel,
        summary: input.summary,
        metadata,
        createdAt,
      };
    },
    listByOrgId(orgId: string, limit = 100): readonly ActivityLogRecord[] {
      return db
        .query<ActivityLogRow>(
          "SELECT * FROM activity_log WHERE org_id = ? ORDER BY created_at DESC LIMIT ?",
          [orgId, limit],
        )
        .map(mapActivity);
    },
  };

  return { orgs, orgMembers, orgInvites, activityLog };
}

export function createIdentityRepositories(db: DbStore) {
  return {
    ...createUsersAndAuthRepos(db),
    ...createOrgsAndActivityRepos(db),
  };
}
