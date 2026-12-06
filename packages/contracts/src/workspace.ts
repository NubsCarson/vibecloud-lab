import { z } from "zod";
import type {
  AgentAccountId,
  ApprovalId,
  DesignVersionId,
  DeviceSessionId,
  GoalId,
  OrgId,
  PinId,
  ProjectId,
  ReviewToken,
  SectionId,
  StoryId,
  ThreadId,
  UserId,
} from "./ids.ts";
import type { Role } from "./identity.ts";
import type { AppBuildPlatform } from "./projects.ts";

export const THREAD_STAGE_VALUES = ["working", "waiting", "review", "done", "stopped"] as const;
export const threadStageSchema = z.enum(THREAD_STAGE_VALUES);
export type ThreadStage = z.infer<typeof threadStageSchema>;

export const THREAD_GROUP_VALUES = [
  "needs_you",
  "working",
  "waiting_on_others",
  "done",
] as const;
export const threadGroupSchema = z.enum(THREAD_GROUP_VALUES);
export type ThreadGroup = z.infer<typeof threadGroupSchema>;

export const SWARM_GOAL_PHASE_VALUES = ["Draft", "Active", "Paused", "Done", "Stopped"] as const;
export const swarmGoalPhaseSchema = z.enum(SWARM_GOAL_PHASE_VALUES);
export type SwarmGoalPhase = z.infer<typeof swarmGoalPhaseSchema>;

export const PRD_SYNC_STATE_VALUES = ["InStep", "PrdAhead", "SpecAhead", "BothMoved"] as const;
export const prdSyncStateSchema = z.enum(PRD_SYNC_STATE_VALUES);
export type PrdSyncState = z.infer<typeof prdSyncStateSchema>;

export const PRD_RULE_STATUS_VALUES = ["Proved", "Tested", "Failing", "NotChecked"] as const;
export const prdRuleStatusSchema = z.enum(PRD_RULE_STATUS_VALUES);
export type PrdRuleStatus = z.infer<typeof prdRuleStatusSchema>;

export const REVIEW_PIN_STATE_VALUES = [
  "open",
  "sent_to_agent",
  "resolved",
  "no_change",
] as const;
export const reviewPinStateSchema = z.enum(REVIEW_PIN_STATE_VALUES);
export type ReviewPinState = z.infer<typeof reviewPinStateSchema>;

export const AGENT_VENDOR_VALUES = [
  "Claude",
  "Codex",
  "Antigravity",
  "Grok Build",
  "Muse",
] as const;
export const agentVendorSchema = z.enum(AGENT_VENDOR_VALUES);
export type AgentVendor = z.infer<typeof agentVendorSchema>;

export const AGENT_WAY_VALUES = ["local", "box", "key", "metered"] as const;
export const agentWaySchema = z.enum(AGENT_WAY_VALUES);
export type AgentWay = z.infer<typeof agentWaySchema>;

export const APPROVAL_KIND_VALUES = [
  "ProductionDeploy",
  "DatabaseRestore",
  "StoreSubmission",
  "DesktopRelease",
  "Deletion",
  "EditSecrets",
  "SpendOverLimit",
  "SecondAccountSwitch",
] as const;
export const approvalKindSchema = z.enum(APPROVAL_KIND_VALUES);
export type ApprovalKind = z.infer<typeof approvalKindSchema>;

export const APPROVAL_STATUS_VALUES = [
  "pending",
  "approved",
  "rejected",
  "expired",
  "spent",
] as const;
export const approvalStatusSchema = z.enum(APPROVAL_STATUS_VALUES);
export type ApprovalStatus = z.infer<typeof approvalStatusSchema>;

export const NOTIFICATION_CHANNEL_VALUES = ["Push", "Telegram", "Email"] as const;
export const notificationChannelSchema = z.enum(NOTIFICATION_CHANNEL_VALUES);
export type NotificationChannel = z.infer<typeof notificationChannelSchema>;

export const MCP_ALLOWED_ACTIONS = [
  "CreateProject",
  "EditPrd",
  "StartThread",
  "StopThread",
  "ReadChecks",
  "OpenPreview",
  "AskForProduction",
  "ReadUsage",
] as const;
export const mcpAllowedActionSchema = z.enum(MCP_ALLOWED_ACTIONS);
export type McpAllowedAction = z.infer<typeof mcpAllowedActionSchema>;

export const MCP_BROWSER_ONLY_ACTIONS = [
  "Approve",
  "Pay",
  "ChangeKey",
  "ChangeMember",
  "ChangeSetting",
  "StoreBuild",
  "SubmitForReview",
  "DeviceSession",
] as const;
export const mcpBrowserOnlyActionSchema = z.enum(MCP_BROWSER_ONLY_ACTIONS);
export type McpBrowserOnlyAction = z.infer<typeof mcpBrowserOnlyActionSchema>;

export type McpAction = McpAllowedAction | McpBrowserOnlyAction;

export interface ChatThread {
  readonly id: ThreadId;
  readonly projectId: ProjectId;
  readonly goalId: GoalId | null;
  readonly title: string;
  readonly branch: string;
  readonly ownerEmail: string;
  readonly stage: ThreadStage;
  readonly group: ThreadGroup;
  readonly checksPassed: boolean;
  readonly checksFailed: boolean;
  readonly cantMerge: boolean;
  readonly merged: boolean;
  readonly retryCount: number;
  readonly accountId: AgentAccountId | null;
  readonly containerId: string | null;
  readonly diffAdd: number;
  readonly diffDel: number;
  readonly costCents: number;
  readonly summary: string;
  readonly deployedVersion: string | null;
  readonly createdAt: number;
  readonly endedAt: number | null;
}

export interface ChatMessageCard {
  readonly kind: "review" | "limit" | "check_failed" | "conflict" | "approval" | "plan";
  readonly threadId?: ThreadId;
  readonly accountId?: AgentAccountId;
  readonly label?: string;
}

export interface ChatMessage {
  readonly id: string;
  readonly projectId: ProjectId;
  readonly threadId: ThreadId;
  readonly sender: "me" | "agent" | "system";
  readonly mode: "plan" | "build";
  readonly body: string;
  readonly card: ChatMessageCard | null;
  readonly createdAt: number;
}

export interface SwarmGoal {
  readonly id: GoalId;
  readonly projectId: ProjectId;
  readonly text: string;
  readonly phase: SwarmGoalPhase;
  readonly limit: number;
  readonly doneCount: number;
  readonly totalCount: number;
  readonly threadIds: readonly ThreadId[];
  readonly createdAt: number;
}

export interface RunningActivityItem {
  readonly id: string;
  readonly projectId: ProjectId;
  readonly threadId: ThreadId;
  readonly parentId: string | null;
  readonly kind: "agent" | "subagent" | "command";
  readonly label: string;
  readonly whereLabel: string;
  readonly state: "run" | "wait" | "ok" | "fail";
  readonly secs: number;
}

export interface PrdRule {
  readonly id: string;
  readonly storyId: StoryId;
  readonly heading: string;
  readonly quintSource: string;
  readonly status: PrdRuleStatus;
  readonly checking: boolean;
}

export interface PrdStory {
  readonly id: StoryId;
  readonly projectId: ProjectId;
  readonly sectionId: SectionId;
  readonly title: string;
  readonly bodyMd: string;
  readonly syncState: PrdSyncState;
  readonly prdVersionAtLink: number;
  readonly specVersion: number;
  readonly rules: readonly PrdRule[];
}

export interface PrdSection {
  readonly id: SectionId;
  readonly projectId: ProjectId;
  readonly slug: string;
  readonly title: string;
  readonly bodyMd: string;
  readonly version: number;
  readonly syncState: PrdSyncState;
  readonly stories: readonly PrdStory[];
}

export interface DesignVersion {
  readonly id: DesignVersionId;
  readonly projectId: ProjectId;
  readonly versionNum: number;
  readonly summary: string;
  readonly previewHtml: string;
  readonly approved: boolean;
  readonly approvedBy: readonly string[];
  readonly changesRequestedBy: readonly string[];
  readonly openPinCount: number;
  readonly createdAt: number;
}

export interface ReviewReply {
  readonly id: string;
  readonly authorName: string;
  readonly body: string;
  readonly createdAt: number;
}

export interface ReviewPin {
  readonly id: PinId;
  readonly projectId: ProjectId;
  readonly versionNum: number;
  readonly num: number;
  readonly reviewerName: string;
  readonly panel: string;
  readonly x: number;
  readonly y: number;
  readonly body: string;
  readonly state: ReviewPinState;
  readonly threadId: ThreadId | null;
  readonly fixedInVersion: number | null;
  readonly replies: readonly ReviewReply[];
  readonly createdAt: number;
}

export interface ClientReviewBundle {
  readonly token: ReviewToken;
  readonly projectId: ProjectId;
  readonly projectName: string;
  readonly clientName: string;
  readonly currentVersion: DesignVersion;
  readonly versions: readonly DesignVersion[];
  readonly pins: readonly ReviewPin[];
  readonly views: number;
  readonly newSinceLastVisit: readonly string[];
  readonly approved: boolean;
  readonly expiresAt: number | null;
}

export interface AgentLimitWindow {
  readonly name: string;
  readonly usedRatio: number;
  readonly resetsMin: number;
}

export interface ConnectedAgent {
  readonly id: AgentAccountId;
  readonly userId: UserId;
  readonly orgId: OrgId;
  readonly vendor: AgentVendor;
  readonly way: AgentWay;
  readonly label: string;
  readonly deviceName: string;
  readonly ownerEmail: string;
  readonly keyLast4: string | null;
  readonly keySpendCents: number;
  readonly keyCapCents: number;
  readonly failoverOrder: number;
  readonly windows: readonly AgentLimitWindow[];
  readonly active: boolean;
}

export interface ApprovalItem {
  readonly id: ApprovalId;
  readonly orgId: OrgId;
  readonly projectId: ProjectId | null;
  readonly threadId: ThreadId | null;
  readonly kind: ApprovalKind;
  readonly title: string;
  readonly detail: string;
  readonly cents: number;
  readonly requiresPasskey: boolean;
  readonly status: ApprovalStatus;
  readonly targetRoles: readonly Role[];
  readonly passkeyVerified: boolean;
  readonly settledBy: string | null;
  readonly expiresAt: number;
  readonly createdAt: number;
}

export interface DeviceSession {
  readonly id: DeviceSessionId;
  readonly projectId: ProjectId;
  readonly platform: AppBuildPlatform;
  readonly deviceKind: "ios_simulator" | "android_emulator" | "browser" | "desktop";
  readonly state: "active" | "idle" | "closed";
  readonly idleSecs: number;
  readonly billedSecs: number;
  readonly recordingUrl: string | null;
  readonly startedAt: number;
  readonly endedAt: number | null;
}

export interface PairedNotificationChannel {
  readonly channel: NotificationChannel;
  readonly paired: boolean;
  readonly targetAddress: string | null;
}

export interface NotificationPrefs {
  readonly userId: UserId;
  readonly channels: readonly PairedNotificationChannel[];
  readonly quietHoursEnabled: boolean;
  readonly quietHoursStart: string;
  readonly quietHoursEnd: string;
  readonly urgentKinds: readonly ApprovalKind[];
  readonly passkeyKinds: readonly ApprovalKind[];
  readonly spendApprovalThresholdCents: number;
}

export interface McpActionResult {
  readonly ok: boolean;
  readonly action: string;
  readonly allowed: boolean;
  readonly browserOnly: boolean;
  readonly browserUrl: string | null;
  readonly message: string;
  readonly data: unknown;
}

export type RealtimeEvent =
  | { readonly type: "heartbeat"; readonly ts: number }
  | { readonly type: "thread_updated"; readonly projectId: ProjectId; readonly thread: ChatThread }
  | { readonly type: "check_updated"; readonly projectId: ProjectId; readonly checkRunId: string; readonly status: string }
  | { readonly type: "deployment_updated"; readonly projectId: ProjectId; readonly deploymentId: string; readonly status: string }
  | { readonly type: "billing_updated"; readonly orgId: OrgId; readonly balanceCents: number; readonly buildsPaused: boolean }
  | { readonly type: "approval_updated"; readonly orgId: OrgId; readonly approval: ApprovalItem }
  | { readonly type: "container_updated"; readonly projectId: ProjectId; readonly containerId: string; readonly phase: string }
  | { readonly type: "review_updated"; readonly projectId: ProjectId; readonly versionNum: number }
  | { readonly type: "activity_logged"; readonly orgId: OrgId; readonly summary: string }
  | { readonly type: "org_status_changed"; readonly orgId: OrgId; readonly suspended: boolean };

export const createReviewPinRequestSchema = z.object({
  reviewerName: z.string().trim().min(1).max(80),
  reviewerEmail: z.string().trim().email().optional(),
  panel: z.string().trim().min(1).max(80),
  x: z.number().min(0).max(100),
  y: z.number().min(0).max(100),
  body: z.string().trim().min(1).max(2000),
});
export type CreateReviewPinRequest = z.infer<typeof createReviewPinRequestSchema>;

export const reviewVerdictRequestSchema = z.object({
  reviewerName: z.string().trim().min(1).max(80),
  verdict: z.enum(["approve", "changes"]),
  note: z.string().trim().max(2000).optional(),
});
export type ReviewVerdictRequest = z.infer<typeof reviewVerdictRequestSchema>;

export const mcpRpcRequestSchema = z.object({
  jsonrpc: z.literal("2.0"),
  id: z.union([z.string(), z.number()]),
  method: z.string().min(1),
  params: z.record(z.string(), z.unknown()).optional(),
});
export type McpRpcRequest = z.infer<typeof mcpRpcRequestSchema>;
