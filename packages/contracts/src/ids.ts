import { z } from "zod";

export type OrgId = string & { readonly __brand: "OrgId" };
export type ProjectId = string & { readonly __brand: "ProjectId" };
export type ThreadId = string & { readonly __brand: "ThreadId" };
export type UserId = string & { readonly __brand: "UserId" };
export type MemberId = string & { readonly __brand: "MemberId" };
export type InviteId = string & { readonly __brand: "InviteId" };
export type InvoiceId = string & { readonly __brand: "InvoiceId" };
export type ContainerId = string & { readonly __brand: "ContainerId" };
export type CheckRunId = string & { readonly __brand: "CheckRunId" };
export type DeploymentId = string & { readonly __brand: "DeploymentId" };
export type GoalId = string & { readonly __brand: "GoalId" };
export type SectionId = string & { readonly __brand: "SectionId" };
export type StoryId = string & { readonly __brand: "StoryId" };
export type DesignVersionId = string & { readonly __brand: "DesignVersionId" };
export type ReviewToken = string & { readonly __brand: "ReviewToken" };
export type PinId = string & { readonly __brand: "PinId" };
export type AgentAccountId = string & { readonly __brand: "AgentAccountId" };
export type ApprovalId = string & { readonly __brand: "ApprovalId" };
export type DeviceSessionId = string & { readonly __brand: "DeviceSessionId" };
export type ActivityId = string & { readonly __brand: "ActivityId" };
export type DealKeyCode = string & { readonly __brand: "DealKeyCode" };

export const orgIdSchema = z.string().min(1).transform((value) => value as OrgId);
export const projectIdSchema = z.string().min(1).transform((value) => value as ProjectId);
export const threadIdSchema = z.string().min(1).transform((value) => value as ThreadId);
export const userIdSchema = z.string().min(1).transform((value) => value as UserId);
export const reviewTokenSchema = z.string().min(1).transform((value) => value as ReviewToken);
export const approvalIdSchema = z.string().min(1).transform((value) => value as ApprovalId);
export const dealKeyCodeSchema = z.string().trim().min(1).transform((value) => value as DealKeyCode);

export function asOrgId(value: string): OrgId {
  return value as OrgId;
}

export function asProjectId(value: string): ProjectId {
  return value as ProjectId;
}

export function asThreadId(value: string): ThreadId {
  return value as ThreadId;
}

export function asUserId(value: string): UserId {
  return value as UserId;
}

export function asReviewToken(value: string): ReviewToken {
  return value as ReviewToken;
}

export function asApprovalId(value: string): ApprovalId {
  return value as ApprovalId;
}

export function asDealKeyCode(value: string): DealKeyCode {
  return value as DealKeyCode;
}

export const VIBECLOUD_API_PORT = 4326;
export const VIBECLOUD_APP_PORT = 5174;

export const healthResponseSchema = z.object({
  ok: z.literal(true),
  service: z.literal("vibecloud-api"),
  version: z.string().min(1),
  port: z.number().int().positive(),
});

export type HealthResponse = z.infer<typeof healthResponseSchema>;
