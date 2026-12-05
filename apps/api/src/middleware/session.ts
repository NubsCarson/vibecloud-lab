import {
  asOrgId,
  asUserId,
  type AuthMeResponse,
  type ExtendedRole,
  type Org,
  type OrgId,
  type OrgPhase,
  type PasskeyRecord,
  type Permission,
  type Role,
  type User,
} from "@repo/contracts";
import type {
  OrgRecord,
  PasskeyRecord as DbPasskeyRecord,
  UserRecord,
  VibeCloudRepositories,
} from "@repo/db";
import { isBuilderRole, mayInOrg, permissionsForRole } from "@repo/domain";
import { extractSessionCookie, hashOpaqueToken, jsonResponse } from "./security.ts";

export interface AuthenticatedContext {
  readonly sessionId: string;
  readonly user: User;
  readonly org: Org | null;
  readonly activeOrg: Org | null;
  readonly orgs: readonly Org[];
  readonly role: Role | null;
  readonly effectiveRole: ExtendedRole;
  readonly isStaff: boolean;
  readonly isDemo: boolean;
  readonly supportViewOrgId: OrgId | null;
  readonly permissions: readonly Permission[];
  readonly passkeys: readonly PasskeyRecord[];
}

export function mapUserDto(record: UserRecord): User {
  return {
    id: asUserId(record.id),
    email: record.email,
    name: record.name,
    isStaff: record.isStaff,
    trialClaimed: record.trialClaimed,
    deletedAt: record.deletedAt,
    createdAt: record.createdAt,
  };
}

export function mapPasskeyDto(record: DbPasskeyRecord): PasskeyRecord {
  return {
    id: record.id,
    userId: asUserId(record.userId),
    label: record.label,
    credId: record.credentialId,
    createdAt: record.createdAt,
  };
}

export function mapOrgDto(record: OrgRecord, repos: VibeCloudRepositories): Org {
  const members = repos.orgMembers.listByOrgId(record.id);
  const wallet = repos.wallets.getByOrgId(record.id);
  const builderSeats = members.filter((member) => isBuilderRole(member.role as ExtendedRole)).length;
  const dealKey = wallet?.activeDealKeyCode
    ? repos.dealKeys.findByCode(wallet.activeDealKeyCode)
    : undefined;
  const planName = dealKey
    ? `Key: ${dealKey.label}`
    : wallet && wallet.trialGranted && wallet.buildersCount === 0
      ? "Trial"
      : "Builder";
  const phase: OrgPhase =
    record.phase === "Deleted" || record.phase === "Purged" ? record.phase : "Active";
  return {
    id: asOrgId(record.id),
    slug: record.slug,
    name: record.name,
    phase,
    suspended: record.suspended,
    daysDeleted: record.daysDeleted,
    planName,
    builderSeats: Math.max(builderSeats, wallet?.buildersCount ?? 0),
    createdAt: record.createdAt,
  };
}

function normalizeRole(raw: string | null | undefined): Role | null {
  if (
    raw === "Owner" ||
    raw === "Admin" ||
    raw === "Developer" ||
    raw === "Billing" ||
    raw === "Reviewer"
  ) {
    return raw;
  }
  return null;
}

export function buildAuthMeResponse(ctx: AuthenticatedContext | null): AuthMeResponse {
  if (!ctx) {
    return {
      authenticated: false,
      user: null,
      activeOrg: null,
      orgs: [],
      role: null,
      permissions: [],
      passkeys: [],
      supportViewOrgId: null,
      isDemo: false,
    };
  }
  return {
    authenticated: true,
    user: ctx.user,
    activeOrg: ctx.activeOrg,
    orgs: ctx.orgs,
    role: ctx.role,
    permissions: ctx.permissions,
    passkeys: ctx.passkeys,
    supportViewOrgId: ctx.supportViewOrgId,
    isDemo: ctx.isDemo,
  };
}

export function resolveSessionContext(
  request: Request,
  repos: VibeCloudRepositories,
  now = Date.now(),
): AuthenticatedContext | null {
  const rawToken = extractSessionCookie(request);
  if (!rawToken) {
    return null;
  }
  const tokenHash = hashOpaqueToken(rawToken);
  const session = repos.sessions.findActiveById(tokenHash, now);
  if (session) {
    return hydrateSessionContext(
      session.id,
      session.userId,
      session.orgId,
      session.roleOverride,
      repos,
    );
  }
  const deviceSession = repos.deviceSessions.findByTokenHash(tokenHash);
  if (deviceSession && deviceSession.userId && deviceSession.expiresAt > now) {
    return hydrateSessionContext(
      deviceSession.id,
      deviceSession.userId,
      deviceSession.orgId,
      null,
      repos,
    );
  }
  return null;
}

function hydrateSessionContext(
  sessionId: string,
  userId: string,
  preferredOrgId: string | null,
  roleOverride: string | null,
  repos: VibeCloudRepositories,
): AuthenticatedContext | null {
  const userRecord = repos.users.findById(userId);
  if (!userRecord || userRecord.deletedAt !== null) {
    return null;
  }
  const orgRecords = repos.orgs.listForUser(userRecord.id);
  const orgs = orgRecords.map((org) => mapOrgDto(org, repos));

  let activeOrgRecord = preferredOrgId ? repos.orgs.findById(preferredOrgId) : undefined;
  if (!activeOrgRecord) {
    activeOrgRecord = orgRecords[0];
  }

  let supportViewOrgId: OrgId | null = null;
  let effectiveOverride = roleOverride;
  if (roleOverride?.startsWith("SupportView:")) {
    const targetOrgId = roleOverride.slice("SupportView:".length);
    const supportOrg = repos.orgs.findById(targetOrgId);
    if (supportOrg && userRecord.isStaff) {
      supportViewOrgId = asOrgId(supportOrg.id);
      activeOrgRecord = supportOrg;
      effectiveOverride = "Staff";
    }
  }

  const activeOrg = activeOrgRecord ? mapOrgDto(activeOrgRecord, repos) : null;
  const membership = activeOrgRecord
    ? repos.orgMembers.findByOrgAndUser(activeOrgRecord.id, userRecord.id)
    : undefined;
  const baseRole = normalizeRole(membership?.role) ?? (userRecord.isStaff ? "Owner" : null);
  const isStaffOverride = effectiveOverride === "Staff";
  const overrideRole = normalizeRole(effectiveOverride);
  const role: Role | null = isStaffOverride ? (baseRole ?? "Owner") : (overrideRole ?? baseRole);
  const effectiveRole: ExtendedRole = isStaffOverride ? "Staff" : (role ?? "Outsider");
  const isStaff = isStaffOverride
    ? true
    : overrideRole !== null
      ? false
      : userRecord.isStaff;
  const suspended = activeOrg?.suspended ?? false;
  const permissions: readonly Permission[] =
    effectiveRole === "Staff"
      ? ["ReadRecord", "SeeUsage", "SeeInvoices"]
      : permissionsForRole(effectiveRole, suspended);
  const passkeys = repos.passkeys.listByUserId(userRecord.id).map(mapPasskeyDto);
  const isDemo =
    userRecord.email.endsWith("@tidewater.example") ||
    activeOrg?.slug === "tidewater";

  return {
    sessionId,
    user: { ...mapUserDto(userRecord), isStaff },
    org: activeOrg,
    activeOrg,
    orgs,
    role,
    effectiveRole,
    isStaff,
    isDemo,
    supportViewOrgId,
    permissions,
    passkeys,
  };
}

export function requireAuth(ctx: AuthenticatedContext | null): Response | null {
  if (!ctx) {
    return jsonResponse({ code: "UNAUTHORIZED", error: "Authentication required" }, 401);
  }
  return null;
}

export function requireOrgPermission(
  ctx: AuthenticatedContext | null,
  permission: Permission,
): Response | null {
  if (!ctx) {
    return jsonResponse({ code: "UNAUTHORIZED", error: "Authentication required" }, 401);
  }
  if (!ctx.activeOrg) {
    return jsonResponse({ code: "NO_ACTIVE_ORG", error: "No active organization selected" }, 400);
  }
  if (ctx.supportViewOrgId !== null) {
    const readOnlyAllowed =
      permission === "ReadRecord" || permission === "SeeUsage" || permission === "SeeInvoices";
    if (!readOnlyAllowed) {
      return jsonResponse(
        {
          code: "SUPPORT_VIEW_READ_ONLY",
          error: "Support View is strictly read-only.",
        },
        403,
      );
    }
    return null;
  }
  if (!mayInOrg(ctx.effectiveRole, permission, ctx.activeOrg.suspended)) {
    return jsonResponse(
      {
        code: ctx.activeOrg.suspended ? "ORG_SUSPENDED" : "FORBIDDEN",
        error: ctx.activeOrg.suspended
          ? `Action ${permission} is unavailable while the organization is suspended.`
          : `Role ${ctx.effectiveRole} does not have permission ${permission}.`,
        requiredPermission: permission,
        role: ctx.effectiveRole,
      },
      403,
    );
  }
  return null;
}

export function requireStaffAccess(ctx: AuthenticatedContext | null): Response | null {
  if (!ctx) {
    return jsonResponse({ code: "UNAUTHORIZED", error: "Authentication required" }, 401);
  }
  if (!ctx.isStaff) {
    return jsonResponse(
      { code: "FORBIDDEN", error: "VibeCloud Staff access is required." },
      403,
    );
  }
  return null;
}
