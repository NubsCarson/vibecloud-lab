import {
  PERMISSION_VALUES,
  UNKNOWN_PASSKEY_ERROR,
  type ActivityEntry,
  type ExtendedRole,
  type InviteStatus,
  type OrgId,
  type OrgPhase,
  type Permission,
  type Role,
  type StaffOrgRow,
  type ThreadId,
  type UserId,
} from "@repo/contracts";
import * as specIdentity from "../../../gen/identity.ts";

export const MAGIC_LINK_TTL_MINUTES = specIdentity.linkLifeMinutes;
export const MAGIC_LINK_TTL_MS = specIdentity.linkLifeMinutes * 60 * 1000;
export const INVITE_TTL_DAYS = specIdentity.inviteLifeDays;
export const INVITE_TTL_MS = specIdentity.inviteLifeDays * 24 * 60 * 60 * 1000;
export const ORG_RETENTION_DAYS = specIdentity.retentionDays;
export const ACTIVITY_RETENTION_MONTHS = 12;

export function may(role: ExtendedRole, permission: Permission): boolean {
  return specIdentity.may(role, permission);
}

export function isOpenWhileSuspended(permission: Permission): boolean {
  return specIdentity.openWhileSuspended(permission);
}

export function mayInOrg(
  role: ExtendedRole,
  permission: Permission,
  suspended: boolean,
): boolean {
  if (!specIdentity.may(role, permission)) {
    return false;
  }
  return !suspended || specIdentity.openWhileSuspended(permission);
}

export function permissionsForRole(
  role: ExtendedRole,
  suspended = false,
): readonly Permission[] {
  return PERMISSION_VALUES.filter((permission) => mayInOrg(role, permission, suspended));
}

export function isRoleSeated(role: ExtendedRole): boolean {
  return specIdentity.seated(role);
}

export function isBuilderRole(role: ExtendedRole): boolean {
  return specIdentity.builds(role);
}

export function canAppointRole(actorRole: ExtendedRole, targetRole: ExtendedRole): boolean {
  return specIdentity.appoints(actorRole, targetRole);
}

export interface PasskeySignInDecision {
  readonly ok: boolean;
  readonly error: string | null;
}

export function evaluatePasskeySignIn(accountExists: boolean): PasskeySignInDecision {
  const probeOrg: specIdentity.Org = {
    ...specIdentity.initial,
    hasAccount: accountExists,
    passkeys: accountExists ? 1 : 0,
  };
  if (specIdentity.canSignIn(probeOrg, "Passkey")) {
    return { ok: true, error: null };
  }
  return { ok: false, error: UNKNOWN_PASSKEY_ERROR };
}

export interface MagicLinkCheckInput {
  readonly createdAt: number;
  readonly usedAt: number | null;
  readonly invalidated: boolean;
  readonly now: number;
}

export interface MagicLinkDecision {
  readonly valid: boolean;
  readonly reason: "ok" | "used" | "invalidated" | "expired";
}

export function evaluateMagicLink(input: MagicLinkCheckInput): MagicLinkDecision {
  if (input.usedAt !== null) {
    return { valid: false, reason: "used" };
  }
  if (input.invalidated) {
    return { valid: false, reason: "invalidated" };
  }
  const elapsedMinutes = Math.floor(Math.max(0, input.now - input.createdAt) / 60_000);
  const probeOrg: specIdentity.Org = {
    ...specIdentity.initial,
    linkSent: true,
    linkMinutes: elapsedMinutes,
  };
  if (!specIdentity.canSignInByLink(probeOrg)) {
    return { valid: false, reason: "expired" };
  }
  return { valid: true, reason: "ok" };
}

export interface InviteAcceptanceInput {
  readonly inviteEmail: string;
  readonly userEmail: string;
  readonly status: InviteStatus;
  readonly createdAt: number;
  readonly expiresAt: number;
  readonly orgPhase: OrgPhase;
  readonly orgSuspended: boolean;
  readonly now: number;
}

export interface InviteAcceptanceDecision {
  readonly ok: boolean;
  readonly reason:
    | "ok"
    | "org_unavailable"
    | "invite_not_pending"
    | "invite_expired"
    | "email_mismatch";
}

export function evaluateInviteAcceptance(
  input: InviteAcceptanceInput,
): InviteAcceptanceDecision {
  if (input.orgPhase !== "Active" || input.orgSuspended) {
    return { ok: false, reason: "org_unavailable" };
  }
  if (input.status !== "pending") {
    return { ok: false, reason: "invite_not_pending" };
  }
  const elapsedDays = Math.floor(Math.max(0, input.now - input.createdAt) / 86_400_000);
  if (input.now >= input.expiresAt || elapsedDays >= INVITE_TTL_DAYS) {
    return { ok: false, reason: "invite_expired" };
  }
  const normalizedInvite = input.inviteEmail.trim().toLowerCase();
  const normalizedUser = input.userEmail.trim().toLowerCase();
  const emailMatches = normalizedInvite === normalizedUser;
  const probeOrg: specIdentity.Org = {
    ...specIdentity.initial,
    hasAccount: true,
    devices: 1,
    watched: "Invited",
    invitedAs: "Developer",
    inviteDays: elapsedDays,
    inviteForMe: emailMatches,
    phase: input.orgPhase,
    suspended: input.orgSuspended,
  };
  if (!specIdentity.canAcceptInvite(probeOrg, "Invited")) {
    return { ok: false, reason: "email_mismatch" };
  }
  return { ok: true, reason: "ok" };
}

export interface MemberRoleChangeInput {
  readonly actorRole: ExtendedRole;
  readonly targetRole: Role;
  readonly nextRole: Role | "Removed";
  readonly ownerCount: number;
  readonly isSelf: boolean;
  readonly orgPhase: OrgPhase;
  readonly orgSuspended: boolean;
}

export interface MemberRoleChangeDecision {
  readonly allowed: boolean;
  readonly requiresCleanup: boolean;
  readonly reason: string | null;
}

export function evaluateMemberRoleChange(
  input: MemberRoleChangeInput,
): MemberRoleChangeDecision {
  if (input.orgPhase !== "Active" || input.orgSuspended) {
    return {
      allowed: false,
      requiresCleanup: false,
      reason: "Organization changes are blocked while suspended or closed.",
    };
  }
  if (input.targetRole === "Owner" && input.nextRole !== "Owner" && input.ownerCount <= 1) {
    return {
      allowed: false,
      requiresCleanup: false,
      reason: "An open organization must keep at least one Owner.",
    };
  }
  const probeOrg: specIdentity.Org = {
    ...specIdentity.initial,
    owners: Math.max(1, input.ownerCount),
    admins: input.targetRole === "Admin" ? 1 : 0,
    developers: input.targetRole === "Developer" ? 1 : 0,
    billers: input.targetRole === "Billing" ? 1 : 0,
    watched: input.targetRole,
    phase: input.orgPhase,
    suspended: input.orgSuspended,
  };

  if (input.nextRole === "Removed") {
    const canAct = input.isSelf
      ? specIdentity.canLeave(probeOrg)
      : specIdentity.canRemove(probeOrg, input.actorRole);
    if (!canAct) {
      return {
        allowed: false,
        requiresCleanup: false,
        reason: "You do not have permission to remove this member.",
      };
    }
    return { allowed: true, requiresCleanup: true, reason: null };
  }

  if (input.nextRole === input.targetRole) {
    return { allowed: true, requiresCleanup: false, reason: null };
  }

  const canChange = specIdentity.canChangeRole(probeOrg, input.nextRole, input.actorRole);
  if (!canChange) {
    return {
      allowed: false,
      requiresCleanup: false,
      reason: "You do not have permission to assign that role.",
    };
  }

  const losesBuilderSeat = isBuilderRole(input.targetRole) && !isBuilderRole(input.nextRole);
  return {
    allowed: true,
    requiresCleanup: losesBuilderSeat,
    reason: null,
  };
}

export interface MemberRemovalCleanupInput {
  readonly userId: UserId;
  readonly email: string;
  readonly activeThreadIds: readonly ThreadId[];
  readonly activeContainerIds: readonly string[];
  readonly activeSessionIds: readonly string[];
}

export interface MemberRemovalCleanupPlan {
  readonly userId: UserId;
  readonly email: string;
  readonly stopTurnThreadIds: readonly ThreadId[];
  readonly killSessionIds: readonly string[];
  readonly killContainerIds: readonly string[];
  readonly wipeCloudBoxLogins: true;
  readonly wipeOrgApiKeys: true;
  readonly revokeGitCredentials: true;
  readonly expireOpenApprovalRequests: true;
  readonly handoffThreadActionLabel: "Continue on my account";
}

export function buildMemberRemovalCleanupPlan(
  input: MemberRemovalCleanupInput,
): MemberRemovalCleanupPlan {
  return {
    userId: input.userId,
    email: input.email,
    stopTurnThreadIds: [...input.activeThreadIds],
    killSessionIds: [...input.activeSessionIds],
    killContainerIds: [...input.activeContainerIds],
    wipeCloudBoxLogins: true,
    wipeOrgApiKeys: true,
    revokeGitCredentials: true,
    expireOpenApprovalRequests: true,
    handoffThreadActionLabel: "Continue on my account",
  };
}

export interface SupportViewDecision {
  readonly allowed: boolean;
  readonly readOnly: true;
  readonly auditEntry: Omit<ActivityEntry, "id" | "createdAt"> | null;
}

export function evaluateSupportViewAccess(input: {
  readonly isStaff: boolean;
  readonly staffName: string;
  readonly orgId: OrgId;
}): SupportViewDecision {
  const actorRole: ExtendedRole = input.isStaff ? "Staff" : "Outsider";
  const allowed = specIdentity.canOpenSupportView(specIdentity.initial, actorRole);
  if (!allowed) {
    return { allowed: false, readOnly: true, auditEntry: null };
  }
  return {
    allowed: true,
    readOnly: true,
    auditEntry: {
      orgId: input.orgId,
      category: "staff",
      actorName: input.staffName,
      actorRole: "Staff",
      channel: "staff-console",
      summary: `${input.staffName} opened read-only Support View`,
      metadata: { readOnly: true },
    },
  };
}

export function sortStaffOrgsLowestMarginFirst(
  orgs: readonly StaffOrgRow[],
): readonly StaffOrgRow[] {
  return [...orgs].sort((left, right) => {
    if (left.marginPercent !== right.marginPercent) {
      return left.marginPercent - right.marginPercent;
    }
    if (left.marginCents !== right.marginCents) {
      return left.marginCents - right.marginCents;
    }
    return left.name.localeCompare(right.name);
  });
}
