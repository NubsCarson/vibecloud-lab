import {
  BILLING_CONSTANTS,
  type AppBuildPlatform,
  type AppBuildTarget,
  type ApprovalItem,
  type ApprovalKind,
  type CheckEvidenceKind,
  type CheckRun,
  type CheckRunId,
  type CheckStage,
  type CheckStageKey,
  type ExtendedRole,
  type NotificationPrefs,
  type ProjectId,
  type ThreadId,
} from "@repo/contracts";
import * as specApprovals from "../../../gen/approvals.ts";
import * as specBuilds from "../../../gen/builds.ts";
import * as specChecks from "../../../gen/checks.ts";
import * as specHosting from "../../../gen/hosting.ts";
import { may } from "./identity.ts";

export interface CheckStageDefinition {
  readonly index: number;
  readonly key: CheckStageKey;
  readonly specStage: specChecks.Stage;
  readonly label: string;
}

export const CHECK_STAGE_DEFINITIONS: readonly CheckStageDefinition[] = [
  { index: 0, key: "setup", specStage: "Restore", label: "Set up" },
  { index: 1, key: "generate", specStage: "Generate", label: "Generate" },
  { index: 2, key: "model", specStage: "Model", label: "Model" },
  { index: 3, key: "simulate", specStage: "Simulate", label: "Simulate" },
  { index: 4, key: "replay", specStage: "Replay", label: "Replay" },
  { index: 5, key: "types", specStage: "Types", label: "Types" },
  { index: 6, key: "proofs", specStage: "Proofs", label: "Proofs" },
  { index: 7, key: "tests", specStage: "Tests", label: "Tests" },
  { index: 8, key: "clickthrough", specStage: "Exploration", label: "Click-through" },
  { index: 9, key: "preview", specStage: "Preview", label: "Deploy preview" },
];

export const CHECK_STAGE_COUNT = specChecks.stageCount;
export const APPROVAL_EXPIRY_HOURS = specApprovals.expiry;
export const APPROVAL_EXPIRY_MS = specApprovals.expiry * 60 * 60 * 1000;
export const PAIRING_CODE_TTL_MINUTES = specApprovals.codeLife;

export const ALWAYS_PASSKEY_APPROVAL_KINDS: readonly ApprovalKind[] = [
  "ProductionDeploy",
  "DatabaseRestore",
  "StoreSubmission",
];

export const DEFAULT_PASSKEY_APPROVAL_KINDS: readonly ApprovalKind[] = [
  "ProductionDeploy",
  "DatabaseRestore",
  "StoreSubmission",
  "DesktopRelease",
  "Deletion",
  "EditSecrets",
];

export interface CheckStagePlan {
  readonly durationSecs?: number;
  readonly cached?: boolean;
  readonly trustedCache?: boolean;
  readonly failEvidence?: string;
}

export interface ExecuteCheckPipelineInput {
  readonly id: CheckRunId;
  readonly projectId: ProjectId;
  readonly threadId: ThreadId | null;
  readonly trigger: "push" | "merge" | "manual";
  readonly commitSha: string;
  readonly trustedMain: boolean;
  readonly stagePlans?: Readonly<Partial<Record<CheckStageKey, CheckStagePlan>>>;
  readonly now: number;
}

function mapEvidenceKind(specEvidence: specChecks.Evidence): CheckEvidenceKind {
  if (specEvidence === "NoEvidence") {
    return "None";
  }
  return specEvidence;
}

export function executeCheckPipeline(input: ExecuteCheckPipelineInput): CheckRun {
  const trigger: specChecks.Trigger = input.trigger === "merge" ? "Merge" : "Push";
  let runState = specChecks.arrive(specChecks.initial, trigger);
  const stages: CheckStage[] = [];
  let failed = false;
  let evidenceKind: CheckEvidenceKind = "None";
  let evidenceText: string | null = null;

  for (const def of CHECK_STAGE_DEFINITIONS) {
    if (failed) {
      stages.push({
        index: def.index,
        key: def.key,
        label: def.label,
        status: "cut",
        durationSecs: 0,
        reused: false,
        evidence: null,
      });
      continue;
    }

    const plan = input.stagePlans?.[def.key];
    const trustedCache = Boolean(plan?.trustedCache);
    const wantsReuse = Boolean(plan?.cached);
    const trustGateAllows =
      !input.trustedMain || !specChecks.trustSensitive(def.specStage) || trustedCache;

    if (wantsReuse && trustGateAllows && specChecks.canReuseStage(runState, trustedCache || !input.trustedMain)) {
      runState = specChecks.reuseStage(runState, trustedCache || !input.trustedMain);
      stages.push({
        index: def.index,
        key: def.key,
        label: def.label,
        status: "reused",
        durationSecs: 0,
        reused: true,
        evidence: null,
      });
      continue;
    }

    const durationSecs = Math.max(1, Math.trunc(plan?.durationSecs ?? 4));
    if (plan?.failEvidence) {
      runState = specChecks.failStage(runState, durationSecs);
      failed = true;
      evidenceKind = mapEvidenceKind(specChecks.carries(def.specStage));
      evidenceText = plan.failEvidence;
      stages.push({
        index: def.index,
        key: def.key,
        label: def.label,
        status: "fail",
        durationSecs,
        reused: false,
        evidence: plan.failEvidence,
      });
      continue;
    }

    runState = specChecks.runStage(runState, durationSecs);
    stages.push({
      index: def.index,
      key: def.key,
      label: def.label,
      status: "ok",
      durationSecs,
      reused: false,
      evidence: null,
    });
  }

  const costCents = Math.max(0, Math.round((runState.billed * 8.64) / 3600));
  return {
    id: input.id,
    projectId: input.projectId,
    threadId: input.threadId,
    trigger: input.trigger,
    commitSha: input.commitSha,
    trustedMain: input.trustedMain,
    status: failed ? "failed" : "passed",
    stages,
    reusedCount: runState.reused,
    billedSecs: runState.billed,
    costCents,
    evidenceKind,
    evidenceText,
    createdAt: input.now,
    finishedAt: input.now + runState.billed * 1000,
  };
}

export interface PromoteProductionInput {
  readonly currentProdVersion: number;
  readonly currentDbSnapshotId: string;
  readonly candidateVersion: number;
  readonly candidateChecksPassed: boolean;
  readonly approval: ApprovalItem | null;
  readonly actorRole: ExtendedRole;
  readonly passkeyVerified: boolean;
  readonly simulateFail?: boolean;
  readonly mergeConflict?: boolean;
  readonly now: number;
}

export interface PromoteProductionResult {
  readonly ok: boolean;
  readonly prodVersion: number;
  readonly dbSnapshotId: string;
  readonly approvalSpent: boolean;
  readonly updatedApproval: ApprovalItem | null;
  readonly threadCantMerge: boolean;
  readonly failedReason: string | null;
}

export function promoteToProduction(input: PromoteProductionInput): PromoteProductionResult {
  if (!may(input.actorRole, "ApproveProduction")) {
    return {
      ok: false,
      prodVersion: input.currentProdVersion,
      dbSnapshotId: input.currentDbSnapshotId,
      approvalSpent: false,
      updatedApproval: input.approval,
      threadCantMerge: false,
      failedReason: "Only Owner or Admin members may promote to production.",
    };
  }
  if (!input.candidateChecksPassed) {
    return {
      ok: false,
      prodVersion: input.currentProdVersion,
      dbSnapshotId: input.currentDbSnapshotId,
      approvalSpent: false,
      updatedApproval: input.approval,
      threadCantMerge: false,
      failedReason: "All 10 check stages must pass before promoting to production.",
    };
  }
  if (!input.passkeyVerified) {
    return {
      ok: false,
      prodVersion: input.currentProdVersion,
      dbSnapshotId: input.currentDbSnapshotId,
      approvalSpent: false,
      updatedApproval: input.approval,
      threadCantMerge: false,
      failedReason: "Production promotion requires passkey verification.",
    };
  }
  if (
    !input.approval ||
    input.approval.kind !== "ProductionDeploy" ||
    input.approval.status === "spent" ||
    input.approval.status === "rejected" ||
    input.approval.status === "expired" ||
    input.now >= input.approval.expiresAt
  ) {
    return {
      ok: false,
      prodVersion: input.currentProdVersion,
      dbSnapshotId: input.currentDbSnapshotId,
      approvalSpent: false,
      updatedApproval: input.approval,
      threadCantMerge: false,
      failedReason: "A fresh, unspent production approval is required.",
    };
  }

  const branch = 0;
  const candidate = Math.max(1, input.candidateVersion);
  const currentProd = Math.max(0, input.currentProdVersion);
  let hostState: specHosting.App = {
    ...specHosting.initial,
    pushed: candidate,
    newest: { [branch]: candidate },
    checked: { [branch]: candidate },
    passed: [candidate],
    production: currentProd,
    shipped: currentProd > 0 ? [currentProd] : [],
    requests: [
      {
        branch,
        version: candidate,
        given: true,
        approver: input.actorRole as specHosting.Role,
      },
    ],
  };

  const spentApproval: ApprovalItem = {
    ...input.approval,
    status: "spent",
    passkeyVerified: true,
  };

  if (input.mergeConflict) {
    hostState = specHosting.failMerge(hostState, branch);
    return {
      ok: false,
      prodVersion: hostState.production,
      dbSnapshotId: input.currentDbSnapshotId,
      approvalSpent: !specHosting.isGiven(hostState, branch),
      updatedApproval: spentApproval,
      threadCantMerge: true,
      failedReason:
        "Merge conflict on main — production and database were left untouched, and the approval was spent.",
    };
  }

  if (input.simulateFail) {
    hostState = specHosting.failPromote(hostState, branch);
    return {
      ok: false,
      prodVersion: hostState.production,
      dbSnapshotId: input.currentDbSnapshotId,
      approvalSpent: !specHosting.isGiven(hostState, branch),
      updatedApproval: spentApproval,
      threadCantMerge: false,
      failedReason:
        "Production deploy failed — live version and database remain untouched, and the approval was spent.",
    };
  }

  hostState = specHosting.promote(hostState, branch);
  return {
    ok: true,
    prodVersion: hostState.production,
    dbSnapshotId: input.currentDbSnapshotId,
    approvalSpent: !specHosting.isGiven(hostState, branch),
    updatedApproval: spentApproval,
    threadCantMerge: false,
    failedReason: null,
  };
}

export interface RollbackProductionResult {
  readonly ok: boolean;
  readonly prodVersion: number;
  readonly dbSnapshotId: string;
  readonly dbUntouched: true;
  readonly error: string | null;
}

export function rollbackProduction(input: {
  readonly currentProdVersion: number;
  readonly currentDbSnapshotId: string;
  readonly targetVersion: number;
  readonly shippedVersions: readonly number[];
  readonly actorRole: ExtendedRole;
}): RollbackProductionResult {
  if (!may(input.actorRole, "ApproveProduction")) {
    return {
      ok: false,
      prodVersion: input.currentProdVersion,
      dbSnapshotId: input.currentDbSnapshotId,
      dbUntouched: true,
      error: "Only Owner or Admin members may roll back production.",
    };
  }
  if (
    !input.shippedVersions.includes(input.targetVersion) ||
    input.targetVersion === input.currentProdVersion
  ) {
    return {
      ok: false,
      prodVersion: input.currentProdVersion,
      dbSnapshotId: input.currentDbSnapshotId,
      dbUntouched: true,
      error: "Target rollback version must be a previously shipped release.",
    };
  }
  const probe: specHosting.App = {
    ...specHosting.initial,
    production: input.currentProdVersion,
    shipped: [...input.shippedVersions],
  };
  const next = specHosting.rollBack(probe, input.targetVersion, input.actorRole as specHosting.Role);
  return {
    ok: true,
    prodVersion: next.production,
    dbSnapshotId: input.currentDbSnapshotId,
    dbUntouched: true,
    error: null,
  };
}

export function requiresPasskeyApproval(input: {
  readonly kind: ApprovalKind;
  readonly cents?: number;
  readonly prefs?: NotificationPrefs | null;
}): boolean {
  if (ALWAYS_PASSKEY_APPROVAL_KINDS.includes(input.kind)) {
    return true;
  }
  const threshold =
    input.prefs?.spendApprovalThresholdCents ?? BILLING_CONSTANTS.SPEND_APPROVAL_THRESHOLD_CENTS;
  if (input.kind === "SpendOverLimit" && (input.cents ?? 0) > threshold) {
    return true;
  }
  const configured = input.prefs?.passkeyKinds ?? DEFAULT_PASSKEY_APPROVAL_KINDS;
  return configured.includes(input.kind);
}

export function settleApproval(input: {
  readonly approval: ApprovalItem;
  readonly actorRole: ExtendedRole;
  readonly actorName: string;
  readonly passkeyVerified: boolean;
  readonly decision: "approve" | "reject";
  readonly now: number;
}): { readonly ok: boolean; readonly approval: ApprovalItem; readonly error: string | null } {
  if (input.approval.status !== "pending") {
    return {
      ok: false,
      approval: input.approval,
      error: `Approval is already ${input.approval.status}.`,
    };
  }
  if (input.now >= input.approval.expiresAt) {
    return {
      ok: false,
      approval: { ...input.approval, status: "expired" },
      error: "Approval request has expired after 24 hours.",
    };
  }
  if (!input.approval.targetRoles.includes(input.actorRole as ApprovalItem["targetRoles"][number])) {
    return {
      ok: false,
      approval: input.approval,
      error: "Your role is not eligible to settle this approval.",
    };
  }
  if (input.decision === "approve" && input.approval.requiresPasskey && !input.passkeyVerified) {
    return {
      ok: false,
      approval: input.approval,
      error: "Passkey verification is required to approve this action.",
    };
  }
  return {
    ok: true,
    approval: {
      ...input.approval,
      status: input.decision === "approve" ? "approved" : "rejected",
      passkeyVerified: input.decision === "approve" ? input.passkeyVerified : false,
      settledBy: input.actorName,
    },
    error: null,
  };
}

function toSpecPlatform(platform: AppBuildPlatform): specBuilds.Platform {
  if (platform === "ios") {
    return "Ios";
  }
  if (platform === "android") {
    return "Android";
  }
  if (platform === "macos") {
    return "MacOs";
  }
  if (platform === "windows") {
    return "Windows";
  }
  if (platform === "pwa") {
    return "WebApp";
  }
  return "Web";
}

export function checklistItemCountForPlatform(platform: AppBuildPlatform): number {
  return specBuilds.itemsFor(toSpecPlatform(platform));
}

export function canStartAppBuild(target: AppBuildTarget): {
  readonly ok: boolean;
  readonly reason: string | null;
} {
  const probe: specBuilds.StoreTarget = {
    ...specBuilds.initial,
    platform: toSpecPlatform(target.platform),
    added: target.enabled,
    todo: target.checklistRemaining,
    hasKey: target.hasSigningKey,
    unsigned: target.shipsUnsigned,
  };
  if (!target.enabled) {
    return { ok: false, reason: `${target.platform} target is not enabled.` };
  }
  if (!specBuilds.hasWhatABuildNeeds(probe)) {
    return {
      ok: false,
      reason:
        target.checklistRemaining > 0
          ? `Complete ${String(target.checklistRemaining)} remaining checklist items first.`
          : "Add a signing key or choose Ships unsigned before building.",
    };
  }
  return { ok: true, reason: null };
}
