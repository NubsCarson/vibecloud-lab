import { z } from "zod";
import type { ActivityId, InviteId, MemberId, OrgId, UserId } from "./ids.ts";

export const ROLE_VALUES = ["Owner", "Admin", "Developer", "Billing", "Reviewer"] as const;
export const roleSchema = z.enum(ROLE_VALUES);
export type Role = z.infer<typeof roleSchema>;

export const EXTENDED_ROLE_VALUES = [
  "Owner",
  "Admin",
  "Developer",
  "Billing",
  "Reviewer",
  "Invited",
  "Outsider",
  "Removed",
  "Staff",
] as const;
export const extendedRoleSchema = z.enum(EXTENDED_ROLE_VALUES);
export type ExtendedRole = z.infer<typeof extendedRoleSchema>;

export const PERMISSION_VALUES = [
  "DeleteOrganization",
  "ManageMembers",
  "ManageSecrets",
  "ManageDomains",
  "ApproveProduction",
  "DeleteProject",
  "Build",
  "Preview",
  "RequestProduction",
  "SeeUsage",
  "ManageCards",
  "SeeInvoices",
  "SetCaps",
  "Comment",
  "ReadRecord",
  "RenameOrganization",
  "Clone",
] as const;
export const permissionSchema = z.enum(PERMISSION_VALUES);
export type Permission = z.infer<typeof permissionSchema>;

export const AUTH_DOOR_VALUES = ["Passkey", "GitHub", "Google", "Apple", "MagicLink"] as const;
export const authDoorSchema = z.enum(AUTH_DOOR_VALUES);
export type AuthDoor = z.infer<typeof authDoorSchema>;

export const ORG_PHASE_VALUES = ["Active", "Deleted", "Purged"] as const;
export const orgPhaseSchema = z.enum(ORG_PHASE_VALUES);
export type OrgPhase = z.infer<typeof orgPhaseSchema>;

export const INVITE_STATUS_VALUES = ["pending", "accepted", "expired", "canceled"] as const;
export const inviteStatusSchema = z.enum(INVITE_STATUS_VALUES);
export type InviteStatus = z.infer<typeof inviteStatusSchema>;

export const ACTIVITY_CATEGORY_VALUES = [
  "auth",
  "team",
  "billing",
  "deploy",
  "staff",
  "security",
  "project",
] as const;
export const activityCategorySchema = z.enum(ACTIVITY_CATEGORY_VALUES);
export type ActivityCategory = z.infer<typeof activityCategorySchema>;

export const UNKNOWN_PASSKEY_ERROR =
  "No account uses this passkey. Use GitHub, Google, Apple or email";

export interface User {
  readonly id: UserId;
  readonly email: string;
  readonly name: string;
  readonly isStaff: boolean;
  readonly trialClaimed: boolean;
  readonly deletedAt: number | null;
  readonly createdAt: number;
}

export interface PasskeyRecord {
  readonly id: string;
  readonly userId: UserId;
  readonly label: string;
  readonly credId: string;
  readonly createdAt: number;
}

export interface SessionInfo {
  readonly id: string;
  readonly userId: UserId;
  readonly deviceLabel: string;
  readonly expiresAt: number;
  readonly current: boolean;
}

export interface Org {
  readonly id: OrgId;
  readonly slug: string;
  readonly name: string;
  readonly phase: OrgPhase;
  readonly suspended: boolean;
  readonly daysDeleted: number;
  readonly planName: string;
  readonly builderSeats: number;
  readonly createdAt: number;
}

export interface Member {
  readonly id: MemberId;
  readonly orgId: OrgId;
  readonly userId: UserId;
  readonly email: string;
  readonly name: string;
  readonly role: Role;
  readonly seated: boolean;
  readonly passkeyCount: number;
  readonly joinedAt: number;
}

export interface Invite {
  readonly id: InviteId;
  readonly orgId: OrgId;
  readonly email: string;
  readonly role: Exclude<Role, "Reviewer">;
  readonly inviterId: UserId;
  readonly status: InviteStatus;
  readonly expiresAt: number;
  readonly createdAt: number;
}

export interface ActivityEntry {
  readonly id: ActivityId;
  readonly orgId: OrgId;
  readonly category: ActivityCategory;
  readonly actorName: string;
  readonly actorRole: ExtendedRole;
  readonly channel: string;
  readonly summary: string;
  readonly metadata: Readonly<Record<string, unknown>>;
  readonly createdAt: number;
}

export interface StaffOrgRow {
  readonly orgId: OrgId;
  readonly name: string;
  readonly slug: string;
  readonly planName: string;
  readonly builderSeats: number;
  readonly phase: OrgPhase;
  readonly suspended: boolean;
  readonly balanceCents: number;
  readonly providerCents: number;
  readonly revenueCents: number;
  readonly marginCents: number;
  readonly marginPercent: number;
  readonly activeDealKeyCode: string | null;
  readonly createdAt: number;
}

export interface AuthMeResponse {
  readonly authenticated: boolean;
  readonly user: User | null;
  readonly activeOrg: Org | null;
  readonly orgs: readonly Org[];
  readonly role: Role | null;
  readonly permissions: readonly Permission[];
  readonly passkeys: readonly PasskeyRecord[];
  readonly supportViewOrgId: OrgId | null;
  readonly isDemo: boolean;
}

export const magicLinkRequestSchema = z.object({
  email: z.string().trim().email(),
});
export type MagicLinkRequest = z.infer<typeof magicLinkRequestSchema>;

export const demoRoleSwitchSchema = z.object({
  role: z.enum(["Owner", "Admin", "Developer", "Billing", "Staff"]),
});
export type DemoRoleSwitchRequest = z.infer<typeof demoRoleSwitchSchema>;

export const createInviteRequestSchema = z.object({
  email: z.string().trim().email(),
  role: z.enum(["Owner", "Admin", "Developer", "Billing"]),
});
export type CreateInviteRequest = z.infer<typeof createInviteRequestSchema>;

export const updateMemberRoleRequestSchema = z.object({
  role: z.enum(["Owner", "Admin", "Developer", "Billing"]),
});
export type UpdateMemberRoleRequest = z.infer<typeof updateMemberRoleRequestSchema>;
