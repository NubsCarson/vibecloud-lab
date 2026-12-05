import { z } from "zod";
import type { CheckRunId, ContainerId, DeploymentId, OrgId, ProjectId, ThreadId } from "./ids.ts";

export const PROJECT_PHASE_VALUES = [
  "Absent",
  "Provisioning",
  "Active",
  "Deleted",
  "Purged",
] as const;
export const projectPhaseSchema = z.enum(PROJECT_PHASE_VALUES);
export type ProjectPhase = z.infer<typeof projectPhaseSchema>;

export const PROJECT_ORIGIN_VALUES = ["Named", "Prompted", "Imported"] as const;
export const projectOriginSchema = z.enum(PROJECT_ORIGIN_VALUES);
export type ProjectOrigin = z.infer<typeof projectOriginSchema>;

export const SPINE_TONE_VALUES = ["ok", "run", "wait", "fail", "off"] as const;
export const spineToneSchema = z.enum(SPINE_TONE_VALUES);
export type SpineTone = z.infer<typeof spineToneSchema>;

export const CONTAINER_SIZE_VALUES = ["4vcpu_8gb", "8vcpu_16gb"] as const;
export const containerSizeSchema = z.enum(CONTAINER_SIZE_VALUES);
export type ContainerSize = z.infer<typeof containerSizeSchema>;

export const CONTAINER_PHASE_VALUES = [
  "Cold",
  "Provisioning",
  "Ready",
  "Busy",
  "Hibernated",
  "Destroyed",
] as const;
export const containerPhaseSchema = z.enum(CONTAINER_PHASE_VALUES);
export type ContainerPhase = z.infer<typeof containerPhaseSchema>;

export const CACHE_ARTIFACT_KIND_VALUES = [
  "BuildOutput",
  "InstalledPackages",
  "PackageStore",
  "ProofResults",
  "Browsers",
  "Toolchains",
] as const;
export const cacheArtifactKindSchema = z.enum(CACHE_ARTIFACT_KIND_VALUES);
export type CacheArtifactKind = z.infer<typeof cacheArtifactKindSchema>;

export const CHECK_STAGE_KEY_VALUES = [
  "setup",
  "generate",
  "model",
  "simulate",
  "replay",
  "types",
  "proofs",
  "tests",
  "clickthrough",
  "preview",
] as const;
export const checkStageKeySchema = z.enum(CHECK_STAGE_KEY_VALUES);
export type CheckStageKey = z.infer<typeof checkStageKeySchema>;

export const CHECK_STAGE_STATUS_VALUES = ["ok", "run", "fail", "cut", "reused"] as const;
export const checkStageStatusSchema = z.enum(CHECK_STAGE_STATUS_VALUES);
export type CheckStageStatus = z.infer<typeof checkStageStatusSchema>;

export const CHECK_EVIDENCE_KIND_VALUES = [
  "None",
  "TraceAndBrokenRule",
  "UnprovedRule",
  "FailingTest",
  "ErrorOutput",
] as const;
export const checkEvidenceKindSchema = z.enum(CHECK_EVIDENCE_KIND_VALUES);
export type CheckEvidenceKind = z.infer<typeof checkEvidenceKindSchema>;

export const DEPLOYMENT_ENV_VALUES = ["preview", "production"] as const;
export const deploymentEnvSchema = z.enum(DEPLOYMENT_ENV_VALUES);
export type DeploymentEnv = z.infer<typeof deploymentEnvSchema>;

export const DEPLOYMENT_STATUS_VALUES = [
  "queued",
  "deploying",
  "live",
  "failed",
  "rolled_back",
] as const;
export const deploymentStatusSchema = z.enum(DEPLOYMENT_STATUS_VALUES);
export type DeploymentStatus = z.infer<typeof deploymentStatusSchema>;

export const APP_BUILD_PLATFORM_VALUES = [
  "web",
  "pwa",
  "ios",
  "android",
  "macos",
  "windows",
] as const;
export const appBuildPlatformSchema = z.enum(APP_BUILD_PLATFORM_VALUES);
export type AppBuildPlatform = z.infer<typeof appBuildPlatformSchema>;

export const APP_BUILD_STATE_VALUES = [
  "idle",
  "queued",
  "building",
  "signing",
  "ready",
  "submitted",
  "released",
  "failed",
] as const;
export const appBuildStateSchema = z.enum(APP_BUILD_STATE_VALUES);
export type AppBuildState = z.infer<typeof appBuildStateSchema>;

export interface ProjectSpineItem {
  readonly tone: SpineTone;
  readonly label: string;
}

export interface ProjectSpine {
  readonly chat: ProjectSpineItem;
  readonly prd: ProjectSpineItem;
  readonly design: ProjectSpineItem;
  readonly ship: ProjectSpineItem;
}

export interface Project {
  readonly id: ProjectId;
  readonly orgId: OrgId;
  readonly slug: string;
  readonly short: string;
  readonly name: string;
  readonly clientName: string;
  readonly phase: ProjectPhase;
  readonly provisionedParts: number;
  readonly origin: ProjectOrigin;
  readonly autoMerge: boolean;
  readonly maxParallel: number;
  readonly mirroredRepo: string | null;
  readonly projectCapCents: number;
  readonly projectSpentCents: number;
  readonly url: string;
  readonly targets: readonly AppBuildPlatform[];
  readonly runningCount: number;
  readonly waitingCount: number;
  readonly spine: ProjectSpine;
  readonly deletedAt: number | null;
  readonly daysLeft: number | null;
  readonly createdAt: number;
}

export interface ProjectEnvEntry {
  readonly id: string;
  readonly projectId: ProjectId;
  readonly env: DeploymentEnv;
  readonly name: string;
  readonly maskedHint: string;
  readonly updatedAt: number;
}

export interface ContainerInstance {
  readonly id: ContainerId;
  readonly projectId: ProjectId;
  readonly threadId: ThreadId | null;
  readonly ownerEmail: string;
  readonly size: ContainerSize;
  readonly phase: ContainerPhase;
  readonly isSpare: boolean;
  readonly restored: boolean;
  readonly idleSecs: number;
  readonly asleepSecs: number;
  readonly billedSecs: number;
  readonly chargedSecs: number;
  readonly savedSecs: number;
  readonly lastUsedAt: number;
  readonly createdAt: number;
}

export interface CleanupSaving {
  readonly id: string;
  readonly orgId: OrgId;
  readonly projectId: ProjectId;
  readonly containerId: ContainerId;
  readonly ownerEmail: string;
  readonly reason: string;
  readonly savedSecs: number;
  readonly savedCents: number;
  readonly cleanedAt: number;
}

export interface CacheArtifactMeta {
  readonly hash: string;
  readonly orgId: OrgId;
  readonly projectId: ProjectId | null;
  readonly kind: CacheArtifactKind;
  readonly trusted: boolean;
  readonly digestSha256: string;
  readonly bytes: number;
  readonly hits: number;
  readonly lastUsedAt: number;
  readonly expiresAt: number;
}

export interface CheckStage {
  readonly index: number;
  readonly key: CheckStageKey;
  readonly label: string;
  readonly status: CheckStageStatus;
  readonly durationSecs: number;
  readonly reused: boolean;
  readonly evidence: string | null;
}

export interface CheckRun {
  readonly id: CheckRunId;
  readonly projectId: ProjectId;
  readonly threadId: ThreadId | null;
  readonly trigger: "push" | "merge" | "manual";
  readonly commitSha: string;
  readonly trustedMain: boolean;
  readonly status: "running" | "passed" | "failed" | "canceled";
  readonly stages: readonly CheckStage[];
  readonly reusedCount: number;
  readonly billedSecs: number;
  readonly costCents: number;
  readonly evidenceKind: CheckEvidenceKind;
  readonly evidenceText: string | null;
  readonly createdAt: number;
  readonly finishedAt: number | null;
}

export interface Deployment {
  readonly id: DeploymentId;
  readonly projectId: ProjectId;
  readonly threadId: ThreadId | null;
  readonly branch: string;
  readonly env: DeploymentEnv;
  readonly status: DeploymentStatus;
  readonly version: number;
  readonly liveUrl: string;
  readonly approvedBy: string | null;
  readonly approvalId: string | null;
  readonly failedReason: string | null;
  readonly dbSnapshotId: string | null;
  readonly createdAt: number;
}

export interface CustomDomain {
  readonly id: string;
  readonly projectId: ProjectId;
  readonly hostname: string;
  readonly status: "AwaitingRecord" | "Serving" | "RenewalDue";
  readonly cnameTarget: string;
  readonly monthlyProviderCents: number;
  readonly monthlyMarkupCents: number;
}

export interface DbRestorePoint {
  readonly id: string;
  readonly projectId: ProjectId;
  readonly label: string;
  readonly restoredCopyId: string | null;
  readonly createdAt: number;
}

export interface AppBuildChecklistItem {
  readonly id: string;
  readonly label: string;
  readonly done: boolean;
}

export interface AppBuildTarget {
  readonly platform: AppBuildPlatform;
  readonly enabled: boolean;
  readonly checklist: readonly AppBuildChecklistItem[];
  readonly checklistRemaining: number;
  readonly hasSigningKey: boolean;
  readonly shipsUnsigned: boolean;
  readonly state: AppBuildState;
  readonly buildNumber: number;
  readonly releasedVersion: string | null;
  readonly rejectionReason: string | null;
  readonly downloadUrl: string | null;
}

export interface ExportBundleFile {
  readonly path: string;
  readonly content: string;
}

export interface ExportBundleManifest {
  readonly projectId: ProjectId;
  readonly projectSlug: string;
  readonly hasRepository: boolean;
  readonly hasDataDump: boolean;
  readonly hasDeployFile: boolean;
  readonly hasEnvExampleOnly: boolean;
  readonly hasReadme: boolean;
  readonly files: readonly ExportBundleFile[];
  readonly generatedAt: number;
}

export const createProjectRequestSchema = z.object({
  name: z.string().trim().min(1).max(80),
  clientName: z.string().trim().max(80).optional(),
  prompt: z.string().trim().max(4000).optional(),
  origin: projectOriginSchema.optional(),
  targets: z.array(appBuildPlatformSchema).optional(),
});
export type CreateProjectRequest = z.infer<typeof createProjectRequestSchema>;

export const promoteProductionRequestSchema = z.object({
  threadId: z.string().min(1).optional(),
  approvalId: z.string().min(1),
  passkeyVerified: z.boolean(),
  simulateFail: z.boolean().optional(),
});
export type PromoteProductionRequest = z.infer<typeof promoteProductionRequestSchema>;

export const rollbackProductionRequestSchema = z.object({
  targetVersion: z.number().int().positive(),
});
export type RollbackProductionRequest = z.infer<typeof rollbackProductionRequestSchema>;

export const upsertEnvEntryRequestSchema = z.object({
  env: deploymentEnvSchema,
  name: z.string().trim().min(1).max(128).regex(/^[A-Z][A-Z0-9_]*$/),
  value: z.string().min(1).max(16384),
});
export type UpsertEnvEntryRequest = z.infer<typeof upsertEnvEntryRequestSchema>;
