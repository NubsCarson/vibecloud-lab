import {
  asDealKeyCode,
  asOrgId,
  asProjectId,
  asUserId,
  createInviteRequestSchema,
  issueDealKeyRequestSchema,
  updateMemberRoleRequestSchema,
  type ActivityCategory,
  type ActivityEntry,
  type ActivityId,
  type ApprovalKind,
  type CleanupSaving,
  type ContainerInstance,
  type ContainerPhase,
  type ContainerSize,
  type DealKey,
  type DealKeyKind,
  type DealKeyStatus,
  type ExtendedRole,
  type Invite,
  type InviteId,
  type InviteStatus,
  type Member,
  type MemberId,
  type NotificationChannel,
  type NotificationPrefs,
  type PairedNotificationChannel,
  type Role,
  type SessionInfo,
  type StaffOrgRow,
} from "@repo/contracts";
import type {
  ActivityLogRecord,
  CleanupEventRecord,
  ContainerRecord,
  DealKeyRecord,
  NotificationPrefsRecord,
  OrgInviteRecord,
  OrgRecord,
  VibeCloudRepositories,
} from "@repo/db";
import {
  ALWAYS_PASSKEY_APPROVAL_KINDS,
  buildMemberRemovalCleanupPlan,
  computeBuilderPlanFeeCents,
  DEFAULT_PASSKEY_APPROVAL_KINDS,
  evaluateInviteAcceptance,
  evaluateMemberRoleChange,
  evaluateSupportViewAccess,
  INVITE_TTL_MS,
  isRoleSeated,
  reapIdleContainers,
  sortStaffOrgsLowestMarginFirst,
} from "@repo/domain";
import { z } from "zod";
import {
  jsonResponse,
  mapOrgDto,
  mapPasskeyDto,
  readJsonBody,
  requireAuth,
  requireOrgPermission,
  requireStaffAccess,
  type AuthenticatedContext,
  type RealtimeHub,
} from "../middleware/index.ts";

export interface IdentityRouteDeps {
  readonly repos: VibeCloudRepositories;
  readonly hub: RealtimeHub;
}

export interface RouteHandler {
  handle(request: Request, session: AuthenticatedContext | null): Promise<Response | null>;
}

const renameOrgSchema = z.object({
  name: z.string().trim().min(1).max(80),
});

const adminOrgActionSchema = z.object({
  orgId: z.string().trim().min(1),
  reason: z.string().trim().max(400).optional(),
});

const updatePrefsSchema = z.object({
  quietHoursEnabled: z.boolean().optional(),
  quietHoursStart: z.string().trim().min(4).max(8).optional(),
  quietHoursEnd: z.string().trim().min(4).max(8).optional(),
  urgentKinds: z.array(z.string()).optional(),
  passkeyKinds: z.array(z.string()).optional(),
  spendApprovalThresholdCents: z.number().int().min(0).optional(),
  channels: z
    .array(
      z.object({
        channel: z.enum(["Push", "Telegram", "Email"]),
        paired: z.boolean(),
        targetAddress: z.string().nullable(),
      }),
    )
    .optional(),
  pairChannel: z
    .object({
      channel: z.enum(["Push", "Telegram", "Email"]),
      targetAddress: z.string().trim().min(1).max(160),
    })
    .optional(),
});

export function mapDealKeyDto(record: DealKeyRecord): DealKey {
  const kind: DealKeyKind = record.kind === "Unlimited" ? "Unlimited" : "Percent";
  const rawStatus = record.status.toLowerCase();
  const status: DealKeyStatus =
    rawStatus === "revoked"
      ? "Revoked"
      : rawStatus === "expired"
        ? "Expired"
        : rawStatus === "exhausted" || record.usesLeft <= 0
          ? "Exhausted"
          : "Active";
  return {
    code: asDealKeyCode(record.code),
    kind,
    percent: record.percent,
    allowanceCents: record.allowanceCents,
    label: record.label,
    usesLeft: record.usesLeft,
    maxUses: record.maxUses,
    status,
    expiresAt: record.expiresAt,
    issuedBy: record.issuedBy,
    createdAt: record.createdAt,
  };
}

export function mapCleanupDto(record: CleanupEventRecord): CleanupSaving {
  return {
    id: record.id,
    orgId: asOrgId(record.orgId),
    projectId: asProjectId(record.projectId ?? "org"),
    containerId: (record.containerId ?? record.id) as CleanupSaving["containerId"],
    ownerEmail: record.resourceLabel,
    reason: record.reason,
    savedSecs: Math.max(600, record.savedCents * 60),
    savedCents: record.savedCents,
    cleanedAt: record.reapedAt,
  };
}

function mapActivityDto(record: ActivityLogRecord): ActivityEntry {
  const validCategories: readonly ActivityCategory[] = [
    "auth",
    "team",
    "billing",
    "deploy",
    "staff",
    "security",
    "project",
  ];
  const category = validCategories.includes(record.category as ActivityCategory)
    ? (record.category as ActivityCategory)
    : "project";
  return {
    id: record.id as ActivityId,
    orgId: asOrgId(record.orgId),
    category,
    actorName: record.actorName,
    actorRole: record.actorRole as ExtendedRole,
    channel: record.channel,
    summary: record.summary,
    metadata: record.metadata,
    createdAt: record.createdAt,
  };
}

function mapMemberDto(
  orgId: string,
  memberId: string,
  userId: string,
  role: string,
  joinedAt: number,
  repos: VibeCloudRepositories,
): Member {
  const user = repos.users.findById(userId);
  const passkeys = repos.passkeys.listByUserId(userId);
  const typedRole: Role =
    role === "Owner" ||
    role === "Admin" ||
    role === "Developer" ||
    role === "Billing" ||
    role === "Reviewer"
      ? role
      : "Developer";
  return {
    id: memberId as MemberId,
    orgId: asOrgId(orgId),
    userId: asUserId(userId),
    email: user?.email ?? "unknown@vibecloud.example",
    name: user?.name ?? "Member",
    role: typedRole,
    seated: isRoleSeated(typedRole),
    passkeyCount: passkeys.length,
    joinedAt,
  };
}

function mapInviteDto(record: OrgInviteRecord): Invite {
  const role: Exclude<Role, "Reviewer"> =
    record.role === "Owner" ||
    record.role === "Admin" ||
    record.role === "Billing"
      ? record.role
      : "Developer";
  const status: InviteStatus =
    record.status === "accepted" ||
    record.status === "expired" ||
    record.status === "canceled"
      ? record.status
      : "pending";
  return {
    id: record.id as InviteId,
    orgId: asOrgId(record.orgId),
    email: record.email,
    role,
    inviterId: asUserId(record.inviterUserId),
    status,
    expiresAt: record.expiresAt,
    createdAt: record.createdAt,
  };
}

function mapPrefsDto(userId: string, record: NotificationPrefsRecord | undefined): NotificationPrefs {
  const defaultChannels: readonly PairedNotificationChannel[] = [
    { channel: "Push", paired: false, targetAddress: null },
    { channel: "Telegram", paired: false, targetAddress: null },
    { channel: "Email", paired: false, targetAddress: null },
  ];
  const channels: readonly PairedNotificationChannel[] = record
    ? record.channels.map((item) => {
        const channel: NotificationChannel =
          item.channel === "Telegram" || item.channel === "Email" ? item.channel : "Push";
        return {
          channel,
          paired: Boolean(item.paired),
          targetAddress: typeof item.targetAddress === "string" ? item.targetAddress : null,
        };
      })
    : defaultChannels;

  const matrix = record?.askFirstMatrix ?? {};
  const enabledFromMatrix = Object.entries(matrix)
    .filter(([, enabled]) => enabled)
    .map(([kind]) => kind as ApprovalKind);
  const passkeyKinds = [
    ...new Set([
      ...ALWAYS_PASSKEY_APPROVAL_KINDS,
      ...(enabledFromMatrix.length > 0 ? enabledFromMatrix : DEFAULT_PASSKEY_APPROVAL_KINDS),
    ]),
  ];

  return {
    userId: asUserId(userId),
    channels,
    quietHoursEnabled: record?.quietHoursEnabled ?? false,
    quietHoursStart: record?.quietStart ?? "22:00",
    quietHoursEnd: record?.quietEnd ?? "07:00",
    urgentKinds: (record?.urgentKinds ?? ALWAYS_PASSKEY_APPROVAL_KINDS) as readonly ApprovalKind[],
    passkeyKinds,
    spendApprovalThresholdCents: 500,
  };
}

export function buildStaffOrgRow(org: OrgRecord, repos: VibeCloudRepositories): StaffOrgRow {
  const dto = mapOrgDto(org, repos);
  const wallet = repos.wallets.getByOrgId(org.id);
  const dealKeyRec = wallet?.activeDealKeyCode
    ? repos.dealKeys.findByCode(wallet.activeDealKeyCode)
    : undefined;
  const dealKey = dealKeyRec ? mapDealKeyDto(dealKeyRec) : null;
  const planFee = computeBuilderPlanFeeCents(dto.builderSeats, dealKey);
  const spent = wallet?.spentCents ?? 0;
  const markup = wallet?.markupSpentCents ?? 0;
  const providerCents = Math.max(0, spent - markup);
  const revenueCents =
    dto.planName === "Trial" ? 0 : planFee.totalPlanCents + spent;
  const marginCents = revenueCents - providerCents;
  const marginPercent =
    revenueCents > 0
      ? Math.round((marginCents / revenueCents) * 100)
      : providerCents > 0
        ? -100
        : 0;
  return {
    orgId: dto.id,
    name: dto.name,
    slug: dto.slug,
    planName: dto.planName,
    builderSeats: dto.builderSeats,
    phase: dto.phase,
    suspended: dto.suspended,
    balanceCents: wallet?.balanceCents ?? 0,
    providerCents,
    revenueCents,
    marginCents,
    marginPercent,
    activeDealKeyCode: wallet?.activeDealKeyCode ?? null,
    createdAt: dto.createdAt,
  };
}

function toContainerDomain(record: ContainerRecord, repos: VibeCloudRepositories): ContainerInstance {
  const owner = record.ownerUserId ? repos.users.findById(record.ownerUserId) : undefined;
  const size: ContainerSize = record.size === "8vcpu_16gb" ? "8vcpu_16gb" : "4vcpu_8gb";
  const phase: ContainerPhase =
    record.phase === "Cold" ||
    record.phase === "Provisioning" ||
    record.phase === "Busy" ||
    record.phase === "Hibernated" ||
    record.phase === "Destroyed"
      ? record.phase
      : "Ready";
  return {
    id: record.id as ContainerInstance["id"],
    projectId: asProjectId(record.projectId),
    threadId: record.threadId ? (record.threadId as ContainerInstance["threadId"]) : null,
    ownerEmail: owner?.email ?? "system@vibecloud.example",
    size,
    phase,
    isSpare: record.isSpare,
    restored: true,
    idleSecs: record.idleSeconds,
    asleepSecs: phase === "Hibernated" ? 3600 : 0,
    billedSecs: record.billedSeconds,
    chargedSecs: record.billedSeconds,
    savedSecs: record.savedCents * 60,
    lastUsedAt: record.lastUsedAt,
    createdAt: record.createdAt,
  };
}

async function handleOrgCrudAndInvites(
  deps: IdentityRouteDeps,
  request: Request,
  url: URL,
  method: string,
  session: AuthenticatedContext | null,
): Promise<Response | null> {
  if (url.pathname === "/api/orgs" && method === "GET") {
    const authErr = requireAuth(session);
    if (authErr || !session) {
      return authErr;
    }
    return jsonResponse({ orgs: session.orgs }, 200);
  }

  if (url.pathname === "/api/org" && method === "GET") {
    const authErr = requireAuth(session);
    if (authErr || !session || !session.activeOrg) {
      return authErr ?? jsonResponse({ error: "No active organization" }, 404);
    }
    return jsonResponse({ org: session.activeOrg }, 200);
  }

  if (url.pathname === "/api/org" && method === "PATCH") {
    const permErr = requireOrgPermission(session, "RenameOrganization");
    if (permErr || !session || !session.activeOrg) {
      return permErr;
    }
    const raw = await readJsonBody(request);
    const parsed = renameOrgSchema.safeParse(raw);
    if (!parsed.success) {
      return jsonResponse({ error: "Organization name is required" }, 400);
    }
    const updated = deps.repos.orgs.update(session.activeOrg.id, { name: parsed.data.name });
    if (!updated) {
      return jsonResponse({ error: "Organization not found" }, 404);
    }
    deps.repos.activityLog.append({
      orgId: updated.id,
      category: "team",
      actorUserId: session.user.id,
      actorName: session.user.name,
      actorRole: session.effectiveRole,
      summary: `Renamed organization to ${updated.name}`,
    });
    return jsonResponse({ org: mapOrgDto(updated, deps.repos) }, 200);
  }

  if (url.pathname === "/api/org/members" && method === "GET") {
    const authErr = requireAuth(session);
    if (authErr || !session || !session.activeOrg) {
      return authErr ?? jsonResponse({ error: "No active organization" }, 404);
    }
    const orgId = session.activeOrg.id;
    const members = deps.repos.orgMembers
      .listByOrgId(orgId)
      .map((item) => mapMemberDto(item.orgId, item.id, item.userId, item.role, item.createdAt, deps.repos));
    const invites = deps.repos.orgInvites.listByOrgId(orgId).map(mapInviteDto);
    return jsonResponse({ members, invites }, 200);
  }

  if (url.pathname === "/api/org/invites" && method === "GET") {
    const authErr = requireAuth(session);
    if (authErr || !session || !session.activeOrg) {
      return authErr ?? jsonResponse({ error: "No active organization" }, 404);
    }
    const invites = deps.repos.orgInvites.listByOrgId(session.activeOrg.id).map(mapInviteDto);
    return jsonResponse({ invites }, 200);
  }

  if (url.pathname === "/api/org/invites" && method === "POST") {
    const permErr = requireOrgPermission(session, "ManageMembers");
    if (permErr || !session || !session.activeOrg) {
      return permErr;
    }
    const raw = await readJsonBody(request);
    const parsed = createInviteRequestSchema.safeParse(raw);
    if (!parsed.success) {
      return jsonResponse({ error: "Valid email and role are required" }, 400);
    }
    if (parsed.data.role === "Owner" && session.effectiveRole !== "Owner") {
      return jsonResponse({ error: "Only an Owner may invite another Owner." }, 403);
    }
    const created = deps.repos.orgInvites.create({
      orgId: session.activeOrg.id,
      email: parsed.data.email,
      role: parsed.data.role,
      inviterUserId: session.user.id,
      expiresAt: Date.now() + INVITE_TTL_MS,
    });
    deps.repos.activityLog.append({
      orgId: session.activeOrg.id,
      category: "team",
      actorUserId: session.user.id,
      actorName: session.user.name,
      actorRole: session.effectiveRole,
      summary: `Invited ${created.email} as ${created.role}`,
    });
    return jsonResponse({ invite: mapInviteDto(created) }, 201);
  }

  const acceptInviteMatch = /^\/api\/invites\/([^/]+)\/accept$/.exec(url.pathname);
  if (acceptInviteMatch && method === "POST") {
    const authErr = requireAuth(session);
    if (authErr || !session) {
      return authErr;
    }
    const inviteId = decodeURIComponent(acceptInviteMatch[1] ?? "");
    const invite = deps.repos.orgInvites.findById(inviteId);
    if (!invite) {
      return jsonResponse({ error: "Invite not found" }, 404);
    }
    const org = deps.repos.orgs.findById(invite.orgId);
    if (!org) {
      return jsonResponse({ error: "Organization not found" }, 404);
    }
    const decision = evaluateInviteAcceptance({
      inviteEmail: invite.email,
      userEmail: session.user.email,
      status: invite.status as InviteStatus,
      createdAt: invite.createdAt,
      expiresAt: invite.expiresAt,
      orgPhase: org.phase as "Active" | "Deleted" | "Purged",
      orgSuspended: org.suspended,
      now: Date.now(),
    });
    if (!decision.ok) {
      return jsonResponse({ code: decision.reason, error: `Cannot accept invite: ${decision.reason}` }, 400);
    }
    deps.repos.orgInvites.updateStatus(invite.id, "accepted");
    const membership = deps.repos.orgMembers.upsert({
      orgId: invite.orgId,
      userId: session.user.id,
      role: invite.role,
    });
    return jsonResponse(
      {
        ok: true,
        member: mapMemberDto(
          membership.orgId,
          membership.id,
          membership.userId,
          membership.role,
          membership.createdAt,
          deps.repos,
        ),
      },
      200,
    );
  }

  return null;
}

async function handleMemberMutationsAndActivity(
  deps: IdentityRouteDeps,
  request: Request,
  url: URL,
  method: string,
  session: AuthenticatedContext | null,
): Promise<Response | null> {
  const memberMatch = /^\/api\/org\/members\/([^/]+)$/.exec(url.pathname);
  if (memberMatch && (method === "PATCH" || method === "DELETE")) {
    const permErr = requireOrgPermission(session, "ManageMembers");
    if (permErr || !session || !session.activeOrg) {
      return permErr;
    }
    const orgId = session.activeOrg.id;
    const targetUserId = decodeURIComponent(memberMatch[1] ?? "");
    const targetMembership = deps.repos.orgMembers.findByOrgAndUser(orgId, targetUserId);
    if (!targetMembership) {
      return jsonResponse({ error: "Member not found" }, 404);
    }
    const targetUser = deps.repos.users.findById(targetUserId);
    const ownerCount = deps.repos.orgMembers.countOwners(orgId);

    if (method === "PATCH") {
      const raw = await readJsonBody(request);
      const parsed = updateMemberRoleRequestSchema.safeParse(raw);
      if (!parsed.success) {
        return jsonResponse({ error: "Valid role is required" }, 400);
      }
      const decision = evaluateMemberRoleChange({
        actorRole: session.effectiveRole,
        targetRole: targetMembership.role as Role,
        nextRole: parsed.data.role,
        ownerCount,
        isSelf: targetUserId === session.user.id,
        orgPhase: session.activeOrg.phase,
        orgSuspended: session.activeOrg.suspended,
      });
      if (!decision.allowed) {
        return jsonResponse({ error: decision.reason ?? "Role change not permitted" }, 403);
      }
      if (decision.requiresCleanup) {
        deps.repos.containers.stopAllForUserInOrg(orgId, targetUserId);
        deps.repos.connectedAgents.deleteForUserInOrg(targetUserId, orgId);
      }
      const updated = deps.repos.orgMembers.upsert({
        orgId,
        userId: targetUserId,
        role: parsed.data.role,
      });
      deps.repos.activityLog.append({
        orgId,
        category: "team",
        actorUserId: session.user.id,
        actorName: session.user.name,
        actorRole: session.effectiveRole,
        summary: `Changed ${targetUser?.name ?? targetUserId}'s role to ${parsed.data.role}`,
      });
      return jsonResponse(
        {
          member: mapMemberDto(
            updated.orgId,
            updated.id,
            updated.userId,
            updated.role,
            updated.createdAt,
            deps.repos,
          ),
        },
        200,
      );
    }

    const decision = evaluateMemberRoleChange({
      actorRole: session.effectiveRole,
      targetRole: targetMembership.role as Role,
      nextRole: "Removed",
      ownerCount,
      isSelf: targetUserId === session.user.id,
      orgPhase: session.activeOrg.phase,
      orgSuspended: session.activeOrg.suspended,
    });
    if (!decision.allowed) {
      return jsonResponse({ error: decision.reason ?? "Member removal not permitted" }, 403);
    }
    const userSessions = deps.repos.sessions.listActiveByUserId(targetUserId);
    const cleanupPlan = buildMemberRemovalCleanupPlan({
      userId: asUserId(targetUserId),
      email: targetUser?.email ?? "",
      activeThreadIds: [],
      activeContainerIds: deps.repos.containers
        .listByOrgId(orgId)
        .filter((ctr) => ctr.ownerUserId === targetUserId)
        .map((ctr) => ctr.id),
      activeSessionIds: userSessions.map((item) => item.id),
    });
    const stoppedContainers = deps.repos.containers.stopAllForUserInOrg(orgId, targetUserId);
    deps.repos.connectedAgents.deleteForUserInOrg(targetUserId, orgId);
    deps.repos.sessions.revokeAllForUser(targetUserId);
    deps.repos.orgMembers.remove(orgId, targetUserId);
    deps.repos.activityLog.append({
      orgId,
      category: "team",
      actorUserId: session.user.id,
      actorName: session.user.name,
      actorRole: session.effectiveRole,
      summary: `Removed ${targetUser?.name ?? targetUserId} (stopped ${String(stoppedContainers)} containers, revoked credentials)`,
      metadata: {
        handoffThreadActionLabel: cleanupPlan.handoffThreadActionLabel,
        stoppedContainers,
      },
    });
    return jsonResponse(
      {
        stoppedContainers,
        revokedSessions: userSessions.length,
        cleanupPlan,
      },
      200,
    );
  }

  if (url.pathname === "/api/org/activity" && method === "GET") {
    const permErr = requireOrgPermission(session, "ReadRecord");
    if (permErr || !session || !session.activeOrg) {
      return permErr;
    }
    const activity = deps.repos.activityLog.listByOrgId(session.activeOrg.id, 100).map(mapActivityDto);
    return jsonResponse({ activity }, 200);
  }

  return null;
}

async function handlePrefsRoutes(
  deps: IdentityRouteDeps,
  request: Request,
  url: URL,
  method: string,
  session: AuthenticatedContext | null,
): Promise<Response | null> {
  if (url.pathname === "/api/prefs" && method === "GET") {
    const authErr = requireAuth(session);
    if (authErr || !session) {
      return authErr;
    }
    const prefsRec = deps.repos.notificationPrefs.getByUserId(session.user.id);
    const passkeys = deps.repos.passkeys.listByUserId(session.user.id).map(mapPasskeyDto);
    const sessions: readonly SessionInfo[] = deps.repos.sessions
      .listActiveByUserId(session.user.id)
      .map((item) => ({
        id: item.id,
        userId: asUserId(item.userId),
        deviceLabel: item.deviceLabel,
        expiresAt: item.expiresAt,
        current: item.id === session.sessionId,
      }));
    return jsonResponse(
      {
        prefs: mapPrefsDto(session.user.id, prefsRec),
        passkeys,
        sessions,
      },
      200,
    );
  }

  if (url.pathname === "/api/prefs" && method === "PATCH") {
    const authErr = requireAuth(session);
    if (authErr || !session) {
      return authErr;
    }
    const raw = await readJsonBody(request);
    const parsed = updatePrefsSchema.safeParse(raw ?? {});
    if (!parsed.success) {
      return jsonResponse({ error: "Invalid preferences payload" }, 400);
    }
    const current = mapPrefsDto(
      session.user.id,
      deps.repos.notificationPrefs.getByUserId(session.user.id),
    );
    let nextChannels = parsed.data.channels ?? current.channels;
    if (parsed.data.pairChannel) {
      const pair = parsed.data.pairChannel;
      nextChannels = current.channels.map((item) =>
        item.channel === pair.channel
          ? { channel: item.channel, paired: true, targetAddress: pair.targetAddress }
          : item,
      );
    }
    const nextPasskeyKinds = [
      ...new Set([
        ...ALWAYS_PASSKEY_APPROVAL_KINDS,
        ...((parsed.data.passkeyKinds as ApprovalKind[] | undefined) ?? current.passkeyKinds),
      ]),
    ];
    const askFirstMatrix: Record<string, boolean> = {};
    for (const kind of nextPasskeyKinds) {
      askFirstMatrix[kind] = true;
    }
    const saved = deps.repos.notificationPrefs.upsert({
      userId: session.user.id,
      channels: nextChannels.map((item) => ({ ...item })),
      quietHoursEnabled: parsed.data.quietHoursEnabled ?? current.quietHoursEnabled,
      quietStart: parsed.data.quietHoursStart ?? current.quietHoursStart,
      quietEnd: parsed.data.quietHoursEnd ?? current.quietHoursEnd,
      urgentKinds: parsed.data.urgentKinds ?? [...current.urgentKinds],
      askFirstMatrix,
    });
    return jsonResponse({ prefs: mapPrefsDto(session.user.id, saved) }, 200);
  }

  return null;
}

async function handleAdminRoutes(
  deps: IdentityRouteDeps,
  request: Request,
  url: URL,
  method: string,
  session: AuthenticatedContext | null,
): Promise<Response | null> {
  if (url.pathname.startsWith("/api/admin/")) {
    const staffErr = requireStaffAccess(session);
    if (staffErr || !session) {
      return staffErr;
    }

    if (url.pathname === "/api/admin/orgs" && method === "GET") {
      const rows = deps.repos.orgs
        .listAll()
        .map((org) => buildStaffOrgRow(org, deps.repos));
      return jsonResponse({ orgs: sortStaffOrgsLowestMarginFirst(rows) }, 200);
    }

    if (url.pathname === "/api/admin/suspend" && method === "POST") {
      const raw = await readJsonBody(request);
      const parsed = adminOrgActionSchema.safeParse(raw);
      if (!parsed.success) {
        return jsonResponse({ error: "orgId is required" }, 400);
      }
      const updated = deps.repos.orgs.update(parsed.data.orgId, { suspended: true });
      if (!updated) {
        return jsonResponse({ error: "Organization not found" }, 404);
      }
      const stopped = deps.repos.containers.stopAllForOrg(updated.id);
      deps.repos.activityLog.append({
        orgId: updated.id,
        category: "staff",
        actorUserId: session.user.id,
        actorName: session.user.name,
        actorRole: "Staff",
        channel: "staff-console",
        summary: `Suspended organization (${String(stopped)} containers stopped)${parsed.data.reason ? `: ${parsed.data.reason}` : ""}`,
      });
      deps.hub.publish({ type: "org_status_changed", orgId: asOrgId(updated.id), suspended: true });
      return jsonResponse({ org: buildStaffOrgRow(updated, deps.repos) }, 200);
    }

    if (url.pathname === "/api/admin/reinstate" && method === "POST") {
      const raw = await readJsonBody(request);
      const parsed = adminOrgActionSchema.safeParse(raw);
      if (!parsed.success) {
        return jsonResponse({ error: "orgId is required" }, 400);
      }
      const updated = deps.repos.orgs.update(parsed.data.orgId, { suspended: false });
      if (!updated) {
        return jsonResponse({ error: "Organization not found" }, 404);
      }
      deps.repos.activityLog.append({
        orgId: updated.id,
        category: "staff",
        actorUserId: session.user.id,
        actorName: session.user.name,
        actorRole: "Staff",
        channel: "staff-console",
        summary: "Reinstated organization",
      });
      deps.hub.publish({ type: "org_status_changed", orgId: asOrgId(updated.id), suspended: false });
      return jsonResponse({ org: buildStaffOrgRow(updated, deps.repos) }, 200);
    }

    if (url.pathname === "/api/admin/support-view" && method === "POST") {
      const raw = await readJsonBody(request);
      const parsed = adminOrgActionSchema.safeParse(raw);
      if (!parsed.success) {
        return jsonResponse({ error: "orgId is required" }, 400);
      }
      const targetOrg = deps.repos.orgs.findById(parsed.data.orgId);
      if (!targetOrg) {
        return jsonResponse({ error: "Organization not found" }, 404);
      }
      const decision = evaluateSupportViewAccess({
        isStaff: session.isStaff,
        staffName: session.user.name,
        orgId: asOrgId(targetOrg.id),
      });
      if (!decision.allowed || !decision.auditEntry) {
        return jsonResponse({ error: "Support View access denied" }, 403);
      }
      deps.repos.sessions.setRoleOverride(
        session.sessionId,
        `SupportView:${targetOrg.id}`,
        targetOrg.id,
      );
      const entry = deps.repos.activityLog.append({
        orgId: targetOrg.id,
        category: decision.auditEntry.category,
        actorUserId: session.user.id,
        actorName: decision.auditEntry.actorName,
        actorRole: decision.auditEntry.actorRole,
        channel: decision.auditEntry.channel,
        summary: decision.auditEntry.summary,
        metadata: decision.auditEntry.metadata,
      });
      deps.hub.publish({
        type: "activity_logged",
        orgId: asOrgId(targetOrg.id),
        summary: entry.summary,
      });
      return jsonResponse(
        {
          ok: true,
          orgId: targetOrg.id,
          readOnly: true,
          activityEntry: mapActivityDto(entry),
        },
        200,
      );
    }

    if (url.pathname === "/api/admin/keys" && method === "GET") {
      const dealKeys = deps.repos.dealKeys.listAll().map(mapDealKeyDto);
      return jsonResponse({ dealKeys }, 200);
    }

    if (url.pathname === "/api/admin/keys" && method === "POST") {
      const raw = await readJsonBody(request);
      const parsed = issueDealKeyRequestSchema.safeParse(raw);
      if (!parsed.success) {
        return jsonResponse({ error: "Invalid deal key payload" }, 400);
      }
      const created = deps.repos.dealKeys.create({
        code: parsed.data.code,
        kind: parsed.data.kind,
        percent: parsed.data.percent,
        allowanceCents: parsed.data.allowanceCents,
        label: parsed.data.label,
        maxUses: parsed.data.maxUses,
        expiresAt: parsed.data.expiresAt,
        issuedBy: session.user.name,
      });
      return jsonResponse({ dealKey: mapDealKeyDto(created) }, 201);
    }

    const revokeKeyMatch = /^\/api\/admin\/keys\/([^/]+)\/revoke$/.exec(url.pathname);
    if (revokeKeyMatch && method === "POST") {
      const code = decodeURIComponent(revokeKeyMatch[1] ?? "");
      const revoked = deps.repos.dealKeys.revoke(code);
      if (!revoked) {
        return jsonResponse({ error: `Deal key ${code} not found` }, 404);
      }
      return jsonResponse({ dealKey: mapDealKeyDto(revoked) }, 200);
    }

    if (url.pathname === "/api/admin/cleanup" && method === "GET") {
      const cleanup = deps.repos.cleanupEvents.listAll(100).map(mapCleanupDto);
      return jsonResponse({ cleanup }, 200);
    }

    if (url.pathname === "/api/admin/cleanup" && method === "POST") {
      const now = Date.now();
      const orgs = deps.repos.orgs.listAll();
      for (const org of orgs) {
        const domainContainers = deps.repos.containers
          .listByOrgId(org.id)
          .map((item) => toContainerDomain(item, deps.repos));
        const reaped = reapIdleContainers({
          orgId: asOrgId(org.id),
          containers: domainContainers,
          now,
        });
        for (const id of reaped.hibernatedIds) {
          const saving = reaped.savings.find((item) => item.containerId === id);
          deps.repos.containers.updatePhase(id, {
            phase: "Hibernated",
            savedCents: saving?.savedCents ?? 15,
          });
          if (saving) {
            deps.repos.cleanupEvents.record({
              orgId: org.id,
              projectId: saving.projectId,
              containerId: saving.containerId,
              resourceLabel: `${saving.containerId} (${saving.ownerEmail})`,
              reason: saving.reason,
              savedCents: saving.savedCents,
            });
          }
        }
      }
      const cleanup = deps.repos.cleanupEvents.listAll(100).map(mapCleanupDto);
      return jsonResponse({ cleanup }, 200);
    }
  }

  return null;
}

export function createIdentityRoutes(deps: IdentityRouteDeps): RouteHandler {
  return {
    async handle(request: Request, session: AuthenticatedContext | null): Promise<Response | null> {
      const url = new URL(request.url);
      const method = request.method.toUpperCase();
      const orgRes = await handleOrgCrudAndInvites(deps, request, url, method, session);
      if (orgRes) {
        return orgRes;
      }
      const memberRes = await handleMemberMutationsAndActivity(deps, request, url, method, session);
      if (memberRes) {
        return memberRes;
      }
      const prefsRes = await handlePrefsRoutes(deps, request, url, method, session);
      if (prefsRes) {
        return prefsRes;
      }
      return await handleAdminRoutes(deps, request, url, method, session);
    },
  };
}
