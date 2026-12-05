import {
  MCP_ALLOWED_ACTIONS,
  MCP_BROWSER_ONLY_ACTIONS,
  type ChatThread,
  type ConnectedAgent,
  type DesignVersion,
  type ExportBundleManifest,
  type ExtendedRole,
  type McpAction,
  type McpActionResult,
  type OrgId,
  type PrdSection,
  type PrdSyncState,
  type ProjectId,
  type ReviewPin,
  type SwarmGoal,
  type ThreadGroup,
} from "@repo/contracts";
import * as specAgents from "../../../gen/agents.ts";
import * as specChat from "../../../gen/chat.ts";
import * as specHandoff from "../../../gen/handoff.ts";
import * as specPrd from "../../../gen/prd.ts";
import type * as specProjects from "../../../gen/projects.ts";
import * as specReview from "../../../gen/review.ts";
import * as specSwarm from "../../../gen/swarm.ts";
import { may } from "./identity.ts";

export const SWARM_DEFAULT_LIMIT = specSwarm.defaultLimit;
export const SWARM_MAX_LIMIT = specSwarm.maxLimit;
export const QUIET_LAPTOP_HANDOFF_MINUTES = 2;

export function classifyThreadGroup(thread: ChatThread, viewerEmail: string): ThreadGroup {
  if (thread.stage === "done" || thread.merged) {
    return "done";
  }
  if (thread.stage === "working") {
    return "working";
  }
  const sameOwner = thread.ownerEmail.trim().toLowerCase() === viewerEmail.trim().toLowerCase();
  if (thread.stage === "waiting" && !sameOwner) {
    return "waiting_on_others";
  }
  return "needs_you";
}

export function transitionThreadConflict(input: {
  readonly thread: ChatThread;
  readonly action: "mark_conflict" | "rebase";
}): { readonly ok: boolean; readonly thread: ChatThread; readonly error: string | null } {
  const probe: specChat.Thread = {
    ...specChat.readyThread,
    stage: input.thread.stage === "review" ? "Review" : "Working",
    checksPassed: input.thread.checksPassed,
    cantMerge: input.thread.cantMerge,
    merged: input.thread.merged,
  };

  if (input.action === "mark_conflict") {
    if (!specChat.canConflictWithMain(probe, "Person")) {
      return {
        ok: false,
        thread: input.thread,
        error: "Only a checked thread ready for review can enter Can't merge.",
      };
    }
    const next = specChat.conflictWithMain(probe, "Person");
    return {
      ok: true,
      thread: {
        ...input.thread,
        cantMerge: next.cantMerge,
        stage: "review",
      },
      error: null,
    };
  }

  if (!specChat.canRebase(probe, "Person")) {
    return {
      ok: false,
      thread: input.thread,
      error: "Thread is not currently in Can't merge state.",
    };
  }
  const next = specChat.rebase(probe, "Person");
  return {
    ok: true,
    thread: {
      ...input.thread,
      cantMerge: next.cantMerge,
      checksPassed: next.checksPassed,
      stage: "working",
    },
    error: null,
  };
}

export interface PlanSwarmGoalDecision {
  readonly ok: boolean;
  readonly needsGoalChoice: boolean;
  readonly promptOptions: readonly [string, string] | null;
  readonly clampedLimit: number;
  readonly startNowCount: number;
  readonly queuedCount: number;
  readonly error: string | null;
}

export function planSwarmGoal(input: {
  readonly goalText: string;
  readonly taskCount: number;
  readonly limit?: number;
  readonly existingOpenGoal: SwarmGoal | null;
}): PlanSwarmGoalDecision {
  const requestedLimit = Math.trunc(input.limit ?? SWARM_DEFAULT_LIMIT);
  const clampedLimit = Math.max(1, Math.min(SWARM_MAX_LIMIT, requestedLimit));

  if (input.existingOpenGoal && input.existingOpenGoal.phase === "Active") {
    return {
      ok: false,
      needsGoalChoice: true,
      promptOptions: [
        `Add to ${input.existingOpenGoal.text}`,
        `Stop ${input.existingOpenGoal.text} and start this`,
      ],
      clampedLimit,
      startNowCount: 0,
      queuedCount: 0,
      error: "Only one open goal is allowed per project at a time.",
    };
  }

  const safeTasks = Math.max(1, Math.trunc(input.taskCount));
  const startable = Math.min(safeTasks, clampedLimit);
  if (!specSwarm.canPlanGoal(specSwarm.initial, safeTasks, startable, clampedLimit)) {
    return {
      ok: false,
      needsGoalChoice: false,
      promptOptions: null,
      clampedLimit,
      startNowCount: 0,
      queuedCount: 0,
      error: "Goal parameters violate swarm bounds.",
    };
  }
  const planned = specSwarm.planGoal(specSwarm.initial, safeTasks, startable, clampedLimit);
  const dispatched = specSwarm.canDispatch(planned) ? specSwarm.dispatch(planned) : planned;
  return {
    ok: true,
    needsGoalChoice: false,
    promptOptions: null,
    clampedLimit: dispatched.limit,
    startNowCount: dispatched.running,
    queuedCount: dispatched.ready + dispatched.blocked,
    error: null,
  };
}

export function runMergeAllReady(input: {
  readonly threads: readonly ChatThread[];
  readonly conflictThreadIds?: ReadonlySet<string>;
  readonly paused: boolean;
  readonly mirrored: boolean;
}): {
  readonly ok: boolean;
  readonly mergedIds: readonly string[];
  readonly stoppedOnConflictId: string | null;
  readonly threads: readonly ChatThread[];
  readonly error: string | null;
} {
  if (input.paused) {
    return {
      ok: false,
      mergedIds: [],
      stoppedOnConflictId: null,
      threads: input.threads,
      error: "Merge all ready is disabled while builds are paused.",
    };
  }
  if (input.mirrored) {
    return {
      ok: false,
      mergedIds: [],
      stoppedOnConflictId: null,
      threads: input.threads,
      error: "Merge all ready is disabled while mirrored to GitHub.",
    };
  }

  const eligible = input.threads
    .filter((thread) => thread.stage === "review" && thread.checksPassed && !thread.cantMerge && !thread.merged)
    .sort((left, right) => left.createdAt - right.createdAt);

  const mergedSet = new Set<string>();
  let stoppedOnConflictId: string | null = null;

  for (const candidate of eligible) {
    if (input.conflictThreadIds?.has(candidate.id)) {
      stoppedOnConflictId = candidate.id;
      break;
    }
    mergedSet.add(candidate.id);
  }

  const updatedThreads = input.threads.map((thread) => {
    if (mergedSet.has(thread.id)) {
      return { ...thread, merged: true, stage: "done" as const, group: "done" as const };
    }
    if (thread.id === stoppedOnConflictId) {
      return { ...thread, cantMerge: true, stage: "review" as const };
    }
    return thread;
  });

  return {
    ok: true,
    mergedIds: [...mergedSet],
    stoppedOnConflictId,
    threads: updatedThreads,
    error: null,
  };
}

export function computePrdSyncState(input: {
  readonly sectionVersion: number;
  readonly prdVersionAtLink: number;
  readonly specVersion: number;
  readonly specVersionAtLink: number;
}): PrdSyncState {
  const storyId = 1;
  const section: specPrd.Section = {
    written: true,
    prdVersion: Math.max(1, input.sectionVersion),
    stories: [storyId],
    toStories: [storyId],
    toSection: [storyId],
    versions: {
      [storyId]: {
        specVersion: Math.max(1, input.specVersion),
        prdAt: Math.max(1, input.prdVersionAtLink),
        specAt: Math.max(1, input.specVersionAtLink),
        readAt: Math.max(1, input.prdVersionAtLink),
      },
    },
  };
  return specPrd.standing(section, storyId);
}

export function summarizePrdRules(sections: readonly PrdSection[]): {
  readonly failing: number;
  readonly proved: number;
  readonly tested: number;
  readonly notChecked: number;
  readonly total: number;
  readonly headerSummary: string;
} {
  let failing = 0;
  let proved = 0;
  let tested = 0;
  let notChecked = 0;
  for (const section of sections) {
    for (const story of section.stories) {
      for (const rule of story.rules) {
        if (rule.status === "Failing") {
          failing += 1;
        } else if (rule.status === "Proved") {
          proved += 1;
        } else if (rule.status === "Tested") {
          tested += 1;
        } else {
          notChecked += 1;
        }
      }
    }
  }
  const total = failing + proved + tested + notChecked;
  const headerSummary =
    failing > 0
      ? `${String(failing)} failing · ${String(proved)} of ${String(total)} proved`
      : `${String(proved)} of ${String(total)} proved`;
  return { failing, proved, tested, notChecked, total, headerSummary };
}

export function isDesignVersionApproved(input: {
  readonly approvedBy: readonly string[];
  readonly changesRequestedBy: readonly string[];
  readonly pins: readonly ReviewPin[];
  readonly versionNum: number;
}): boolean {
  const versionPins = input.pins.filter((pin) => pin.versionNum === input.versionNum);
  const openCount = versionPins.filter((pin) => pin.state === "open").length;
  const sentCount = versionPins.filter((pin) => pin.state === "sent_to_agent").length;
  const probe: specReview.Review = {
    ...specReview.initial,
    version: Math.max(1, input.versionNum),
    linkOn: true,
    openComments: openCount,
    sentComments: sentCount,
    approvedBy: input.approvedBy.map((_, index) => index + 1),
    changesBy: input.changesRequestedBy.map((_, index) => index + 100),
  };
  return specReview.approved(probe);
}

export function applyClientReviewVerdict(input: {
  readonly version: DesignVersion;
  readonly pins: readonly ReviewPin[];
  readonly reviewerName: string;
  readonly verdict: "approve" | "changes";
}): DesignVersion {
  const name = input.reviewerName.trim();
  const approvedBy = new Set(input.version.approvedBy);
  const changesRequestedBy = new Set(input.version.changesRequestedBy);
  if (input.verdict === "approve") {
    changesRequestedBy.delete(name);
    approvedBy.add(name);
  } else {
    approvedBy.delete(name);
    changesRequestedBy.add(name);
  }
  const nextApprovedBy = [...approvedBy];
  const nextChangesBy = [...changesRequestedBy];
  return {
    ...input.version,
    approvedBy: nextApprovedBy,
    changesRequestedBy: nextChangesBy,
    approved: isDesignVersionApproved({
      approvedBy: nextApprovedBy,
      changesRequestedBy: nextChangesBy,
      pins: input.pins,
      versionNum: input.version.versionNum,
    }),
  };
}

export function isAgentAccountAtLimit(account: ConnectedAgent): boolean {
  const windowExhausted = account.windows.some((window) => window.usedRatio * 100 >= specAgents.windowFull);
  if (windowExhausted) {
    return true;
  }
  if (account.way === "key" && account.keyCapCents > 0 && account.keySpendCents >= account.keyCapCents) {
    return true;
  }
  return false;
}

export interface AgentFailoverDecision {
  readonly selectedAccount: ConnectedAgent | null;
  readonly needsSecondAccountConsent: boolean;
  readonly candidateSecondAccount: ConnectedAgent | null;
  readonly reason: string;
}

export function selectNextAgentAccount(input: {
  readonly accounts: readonly ConnectedAgent[];
  readonly currentAccountId: string | null;
  readonly sameVendorSecondAccountConsent?: boolean;
}): AgentFailoverDecision {
  const ordered = [...input.accounts]
    .filter((account) => account.active)
    .sort((left, right) => left.failoverOrder - right.failoverOrder);
  const current = ordered.find((account) => account.id === input.currentAccountId) ?? null;

  if (current && !isAgentAccountAtLimit(current)) {
    return {
      selectedAccount: current,
      needsSecondAccountConsent: false,
      candidateSecondAccount: null,
      reason: "Current account has room remaining.",
    };
  }

  for (const candidate of ordered) {
    if (candidate.id === current?.id || isAgentAccountAtLimit(candidate)) {
      continue;
    }
    const isSecondSameVendorSub =
      current !== null &&
      candidate.vendor === current.vendor &&
      (candidate.way === "local" || candidate.way === "box") &&
      (current.way === "local" || current.way === "box");

    if (isSecondSameVendorSub && !input.sameVendorSecondAccountConsent) {
      return {
        selectedAccount: null,
        needsSecondAccountConsent: true,
        candidateSecondAccount: candidate,
        reason: `Ask before moving to a second ${candidate.vendor} subscription account.`,
      };
    }

    return {
      selectedAccount: candidate,
      needsSecondAccountConsent: false,
      candidateSecondAccount: null,
      reason: current
        ? `Moved from ${current.label} to ${candidate.label}.`
        : `Selected ${candidate.label}.`,
    };
  }

  return {
    selectedAccount: null,
    needsSecondAccountConsent: false,
    candidateSecondAccount: null,
    reason: "All connected agent accounts are at their limit.",
  };
}

export function shouldOfferCloudHandoff(input: {
  readonly idleMinutes: number;
  readonly hasLocalSession: boolean;
  readonly hasCloudFallback: boolean;
}): boolean {
  return (
    input.hasLocalSession &&
    input.hasCloudFallback &&
    input.idleMinutes >= QUIET_LAPTOP_HANDOFF_MINUTES
  );
}

const MCP_BROWSER_PATHS: Readonly<Record<(typeof MCP_BROWSER_ONLY_ACTIONS)[number], string>> = {
  Approve: "/#ship",
  Pay: "/#usage",
  ChangeKey: "/#agents",
  ChangeMember: "/#team",
  ChangeSetting: "/#settings",
  StoreBuild: "/#ship",
  SubmitForReview: "/#ship",
  DeviceSession: "/#ship",
};

function isKnownMcpAction(action: string): action is McpAction {
  return (
    (MCP_ALLOWED_ACTIONS as readonly string[]).includes(action) ||
    (MCP_BROWSER_ONLY_ACTIONS as readonly string[]).includes(action)
  );
}

export function evaluateMcpAction(input: {
  readonly action: string;
  readonly actorRole: ExtendedRole;
  readonly orgId?: OrgId;
  readonly projectId?: ProjectId;
  readonly appBaseUrl?: string;
}): McpActionResult {
  const baseUrl = (input.appBaseUrl ?? "http://localhost:5174").replace(/\/+$/, "");

  if (!isKnownMcpAction(input.action)) {
    return {
      ok: false,
      action: input.action,
      allowed: false,
      browserOnly: false,
      browserUrl: null,
      message: `Unknown MCP action: ${input.action}`,
      data: null,
    };
  }

  const specAsk: specHandoff.Ask = input.action;
  if (specHandoff.inTheBrowser(specAsk)) {
    const browserPath = MCP_BROWSER_PATHS[input.action as (typeof MCP_BROWSER_ONLY_ACTIONS)[number]];
    const browserUrl = `${baseUrl}${browserPath}`;
    return {
      ok: false,
      action: input.action,
      allowed: false,
      browserOnly: true,
      browserUrl,
      message: `${input.action} must be completed in the browser. Open ${browserUrl} to continue.`,
      data: { browserUrl },
    };
  }

  if (!specHandoff.fromTheAgent(specAsk)) {
    return {
      ok: false,
      action: input.action,
      allowed: false,
      browserOnly: true,
      browserUrl: `${baseUrl}/#projects`,
      message: `${input.action} is not available from an agent.`,
      data: null,
    };
  }

  const extraPermAllowed =
    (specAsk !== "ReadUsage" || may(input.actorRole, "SeeUsage")) &&
    (specAsk !== "AskForProduction" || may(input.actorRole, "RequestProduction"));
  if (!specHandoff.roleAllows(input.actorRole, specAsk) || !extraPermAllowed) {
    return {
      ok: false,
      action: input.action,
      allowed: false,
      browserOnly: false,
      browserUrl: null,
      message: `Role ${input.actorRole} is not permitted to perform ${input.action}.`,
      data: null,
    };
  }

  return {
    ok: true,
    action: input.action,
    allowed: true,
    browserOnly: false,
    browserUrl: null,
    message: `${input.action} is permitted.`,
    data: { orgId: input.orgId ?? null, projectId: input.projectId ?? null },
  };
}

export function verifyExportBundleManifest(manifest: ExportBundleManifest): {
  readonly valid: boolean;
  readonly missingItems: readonly string[];
} {
  const probeExport: specProjects.Export = {
    repository: manifest.hasRepository,
    data: manifest.hasDataDump,
    deployFile: manifest.hasDeployFile,
    secretNames: manifest.hasEnvExampleOnly,
    otherHosts: manifest.hasReadme,
    made: true,
  };
  const missingItems: string[] = [];
  if (!probeExport.repository) {
    missingItems.push("git repository");
  }
  if (!probeExport.data) {
    missingItems.push("production data dump");
  }
  if (!probeExport.deployFile) {
    missingItems.push("alchemy.run.ts");
  }
  if (!probeExport.secretNames) {
    missingItems.push(".env.example (names only)");
  }
  if (!probeExport.otherHosts) {
    missingItems.push("README.md");
  }
  return {
    valid: missingItems.length === 0,
    missingItems,
  };
}
