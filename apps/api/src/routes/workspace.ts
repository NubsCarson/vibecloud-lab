import {
  asApprovalId,
  asOrgId,
  asProjectId,
  asReviewToken,
  asThreadId,
  asUserId,
  createReviewPinRequestSchema,
  MCP_ALLOWED_ACTIONS,
  MCP_BROWSER_ONLY_ACTIONS,
  mcpRpcRequestSchema,
  reviewVerdictRequestSchema,
  type AgentAccountId,
  type AgentVendor,
  type AgentWay,
  type ApprovalItem,
  type ApprovalKind,
  type ApprovalStatus,
  type ChatMessage,
  type ChatMessageCard,
  type ChatThread,
  type ClientReviewBundle,
  type ConnectedAgent,
  type DesignVersion,
  type DesignVersionId,
  type GoalId,
  type PinId,
  type PrdSection,
  type PrdStory,
  type PrdSyncState,
  type ReviewPin,
  type ReviewPinState,
  type ReviewReply,
  type Role,
  type RunningActivityItem,
  type SectionId,
  type SwarmGoal,
  type SwarmGoalPhase,
  type ThreadStage,
} from "@repo/contracts";
import type {
  ApprovalRecord,
  ChatMessageRecord,
  ChatThreadRecord,
  ConnectedAgentRecord,
  DesignVersionRecord,
  PrdSectionRecord,
  ProjectRecord,
  ReviewPinRecord,
  SwarmGoalRecord,
  VibeCloudRepositories,
} from "@repo/db";
import {
  APPROVAL_EXPIRY_MS,
  applyClientReviewVerdict,
  classifyThreadGroup,
  evaluateMcpAction,
  isDesignVersionApproved,
  planSwarmGoal,
  requiresPasskeyApproval,
  runMergeAllReady,
  selectNextAgentAccount,
  settleApproval,
  transitionThreadConflict,
} from "@repo/domain";
import { z } from "zod";
import {
  createOpaqueToken,
  hashOpaqueToken,
  jsonResponse,
  readJsonBody,
  requireAuth,
  requireOrgPermission,
  type AuthenticatedContext,
  type RealtimeHub,
} from "../middleware/index.ts";
import { buildBillingSummary } from "./billing.ts";
import type { RouteHandler } from "./identity.ts";

export interface WorkspaceRouteDeps {
  readonly repos: VibeCloudRepositories;
  readonly hub: RealtimeHub;
  readonly appBaseUrl?: string;
}

const postChatSchema = z.object({
  body: z.string().trim().max(4000).default(""),
  mode: z.enum(["plan", "build"]).default("build"),
  threadId: z.string().min(1).optional(),
  action: z
    .enum(["message", "swarm", "rebase", "merge", "merge_all", "retry", "stop", "conflict"])
    .default("message"),
});

const patchPrdSchema = z.object({
  sectionId: z.string().min(1),
  bodyMd: z.string().min(1).max(20_000),
});

const designActionSchema = z.object({
  action: z.enum(["publish", "toggle_share", "send_to_agent", "no_change"]),
  summary: z.string().trim().max(240).optional(),
  pinId: z.string().min(1).optional(),
});

const connectAgentSchema = z.object({
  vendor: z.enum(["Claude", "Codex", "Antigravity", "Grok Build", "Muse"]),
  way: z.enum(["local", "box", "key", "metered"]),
  label: z.string().trim().min(1).max(80),
  deviceName: z.string().trim().max(80).optional(),
  keyCapCents: z.number().int().min(0).optional(),
});

const updateAgentSchema = z.object({
  failoverOrder: z.number().int().min(0).optional(),
  keyCapCents: z.number().int().min(0).optional(),
  active: z.boolean().optional(),
});

const createApprovalSchema = z.object({
  projectId: z.string().min(1),
  kind: z.enum([
    "ProductionDeploy",
    "DatabaseRestore",
    "StoreSubmission",
    "DesktopRelease",
    "Deletion",
    "EditSecrets",
    "SpendOverLimit",
    "SecondAccountSwitch",
  ]),
  title: z.string().trim().min(1).max(200),
  detail: z.string().trim().max(2000).default(""),
  cents: z.number().int().min(0).optional(),
});

const decideApprovalSchema = z.object({
  passkeyVerified: z.boolean().default(false),
});

const deviceCodeSchema = z.object({
  agentVendor: z.string().trim().max(40).optional(),
  deviceName: z.string().trim().max(80).optional(),
});

const deviceConfirmSchema = z.object({
  userCode: z.string().trim().min(4).max(32),
  agent: z.string().trim().max(40).optional(),
});

function mapThreadDto(
  record: ChatThreadRecord,
  viewerEmail: string,
  repos: VibeCloudRepositories,
): ChatThread {
  const starter = repos.users.findById(record.starterUserId);
  const ownerEmail = starter?.email ?? viewerEmail;
  const rawStage = record.stage.toLowerCase();
  const stage: ThreadStage =
    rawStage === "waiting" || rawStage === "review" || rawStage === "done" || rawStage === "stopped"
      ? rawStage
      : "working";
  const base: ChatThread = {
    id: asThreadId(record.id),
    projectId: asProjectId(record.projectId),
    goalId: record.goalId ? (record.goalId as GoalId) : null,
    title: record.title,
    branch: record.branch,
    ownerEmail,
    stage,
    group: "working",
    checksPassed: record.checksPassed,
    checksFailed: record.checksFailed,
    cantMerge: record.cantMerge,
    merged: record.merged,
    retryCount: 0,
    accountId: null,
    containerId: null,
    diffAdd: record.diffAdd,
    diffDel: record.diffDel,
    costCents: record.costCents,
    summary: record.summary,
    deployedVersion: record.merged ? "v41" : null,
    createdAt: record.createdAt,
    endedAt: stage === "done" ? record.updatedAt : null,
  };
  return { ...base, group: classifyThreadGroup(base, viewerEmail) };
}

function mapMessageDto(record: ChatMessageRecord): ChatMessage {
  const sender =
    record.senderKind === "me" || record.senderKind === "system" ? record.senderKind : "agent";
  return {
    id: record.id,
    projectId: asProjectId(record.projectId),
    threadId: asThreadId(record.threadId),
    sender,
    mode: "build",
    body: record.body,
    card: (record.card as ChatMessageCard | null) ?? null,
    createdAt: record.createdAt,
  };
}

function mapGoalDto(record: SwarmGoalRecord, maxParallel: number): SwarmGoal {
  const rawPhase = record.phase.toLowerCase();
  const phase: SwarmGoalPhase =
    rawPhase === "draft"
      ? "Draft"
      : rawPhase === "paused"
        ? "Paused"
        : rawPhase === "done"
          ? "Done"
          : rawPhase === "stopped"
            ? "Stopped"
            : "Active";
  const threadIds = record.tasks
    .map((task) => (typeof task.threadId === "string" ? asThreadId(task.threadId) : null))
    .filter((id): id is ReturnType<typeof asThreadId> => id !== null);
  return {
    id: record.id as GoalId,
    projectId: asProjectId(record.projectId),
    text: record.goalText,
    phase,
    limit: maxParallel,
    doneCount: record.doneCount,
    totalCount: record.totalCount,
    threadIds,
    createdAt: record.createdAt,
  };
}

function buildChatResponse(
  project: ProjectRecord,
  viewerEmail: string,
  repos: VibeCloudRepositories,
) {
  const threads = repos.chatThreads
    .listByProjectId(project.id)
    .map((item) => mapThreadDto(item, viewerEmail, repos));
  const messages = repos.chatMessages.listByProjectId(project.id, 100).map(mapMessageDto);
  const activeGoal = repos.swarmGoals.getActiveByProjectId(project.id);
  const goal = activeGoal ? mapGoalDto(activeGoal, project.maxParallel) : null;
  const running: readonly RunningActivityItem[] = threads
    .filter((t) => t.stage === "working")
    .map((t) => ({
      id: `run_${t.id}`,
      projectId: asProjectId(project.id),
      threadId: t.id,
      parentId: null,
      kind: "agent",
      label: t.title,
      whereLabel: t.branch,
      state: "run",
      secs: Math.max(10, Math.floor((Date.now() - t.createdAt) / 1000)),
    }));
  return { threads, messages, goal, running };
}

function mapPrdSectionDto(record: PrdSectionRecord): PrdSection {
  const syncState: PrdSyncState =
    record.syncState === "PrdAhead" ||
    record.syncState === "SpecAhead" ||
    record.syncState === "BothMoved"
      ? record.syncState
      : "InStep";
  return {
    id: record.id as SectionId,
    projectId: asProjectId(record.projectId),
    slug: record.slug,
    title: record.title,
    bodyMd: record.bodyMd,
    version: 1,
    syncState,
    stories: record.stories as unknown as readonly PrdStory[],
  };
}

function mapPinDto(record: ReviewPinRecord): ReviewPin {
  const state: ReviewPinState =
    record.state === "sent_to_agent" ||
    record.state === "resolved" ||
    record.state === "no_change"
      ? record.state
      : "open";
  const replies: readonly ReviewReply[] = record.replies.map((item, idx) => ({
    id: typeof item.id === "string" ? item.id : `rep_${String(idx)}`,
    authorName: typeof item.authorName === "string" ? item.authorName : "Reviewer",
    body: typeof item.body === "string" ? item.body : "",
    createdAt: typeof item.createdAt === "number" ? item.createdAt : record.createdAt,
  }));
  return {
    id: record.id as PinId,
    projectId: asProjectId(record.projectId),
    versionNum: record.versionNum,
    num: record.pinNumber,
    reviewerName: record.authorName,
    panel: record.screenName,
    x: record.pinX,
    y: record.pinY,
    body: record.body,
    state,
    threadId: record.threadId ? asThreadId(record.threadId) : null,
    fixedInVersion: state === "resolved" ? record.versionNum : null,
    replies,
    createdAt: record.createdAt,
  };
}

function mapDesignVersionDto(
  record: DesignVersionRecord,
  pins: readonly ReviewPin[],
): DesignVersion {
  const versionPins = pins.filter((pin) => pin.versionNum === record.versionNum);
  const openPinCount = versionPins.filter(
    (pin) => pin.state === "open" || pin.state === "sent_to_agent",
  ).length;
  const approvedBy =
    record.verdict === "approved" && record.verdictBy ? [record.verdictBy] : [];
  const changesRequestedBy =
    record.verdict === "changes" && record.verdictBy ? [record.verdictBy] : [];
  const firstScreen = record.screens[0];
  const previewHtml =
    typeof firstScreen?.html === "string"
      ? firstScreen.html
      : `<section><h2>${record.summary}</h2></section>`;
  const approved = isDesignVersionApproved({
    approvedBy,
    changesRequestedBy,
    pins,
    versionNum: record.versionNum,
  });
  return {
    id: record.id as DesignVersionId,
    projectId: asProjectId(record.projectId),
    versionNum: record.versionNum,
    summary: record.summary,
    previewHtml,
    approved,
    approvedBy,
    changesRequestedBy,
    openPinCount,
    createdAt: record.createdAt,
  };
}

function buildDesignResponse(projectId: string, repos: VibeCloudRepositories) {
  const pins = repos.reviewPins.listByProjectId(projectId).map(mapPinDto);
  const versions = repos.designVersions
    .listByProjectId(projectId)
    .map((ver) => mapDesignVersionDto(ver, pins));
  let link = repos.reviewLinks.getByProjectId(projectId);
  if (!link) {
    link = repos.reviewLinks.upsert({
      projectId,
      token: `${projectId.slice(0, 8)}-${createOpaqueToken(4).toLowerCase()}`,
      enabled: true,
      externalViews: 0,
    });
  }
  return {
    versions,
    pins,
    reviewToken: link.token,
    shareEnabled: link.enabled,
    views: link.externalViews,
  };
}

function buildClientReviewBundle(
  token: string,
  repos: VibeCloudRepositories,
): ClientReviewBundle | null {
  const link = repos.reviewLinks.findByToken(token);
  if (!link || !link.enabled) {
    return null;
  }
  if (link.expiresAt !== null && Date.now() >= link.expiresAt) {
    return null;
  }
  const project = repos.projects.findById(link.projectId);
  if (!project) {
    return null;
  }
  const pins = repos.reviewPins.listByProjectId(project.id).map(mapPinDto);
  const versions = repos.designVersions
    .listByProjectId(project.id)
    .map((ver) => mapDesignVersionDto(ver, pins));
  const currentVersion =
    versions[0] ??
    ({
      id: `dsv_default_${project.id}` as DesignVersionId,
      projectId: asProjectId(project.id),
      versionNum: 1,
      summary: "Initial prototype",
      previewHtml: `<section><h2>${project.name}</h2></section>`,
      approved: false,
      approvedBy: [],
      changesRequestedBy: [],
      openPinCount: 0,
      createdAt: project.createdAt,
    } satisfies DesignVersion);

  return {
    token: asReviewToken(link.token),
    projectId: asProjectId(project.id),
    projectName: project.name,
    clientName: project.clientName ?? "Client Review",
    currentVersion,
    versions,
    pins: pins.filter((pin) => pin.versionNum === currentVersion.versionNum),
    views: link.externalViews,
    newSinceLastVisit:
      versions.length > 1
        ? [`Updated to v${String(currentVersion.versionNum)}: ${currentVersion.summary}`]
        : [],
    approved: currentVersion.approved,
    expiresAt: link.expiresAt,
  };
}

function mapAgentDto(record: ConnectedAgentRecord, repos: VibeCloudRepositories): ConnectedAgent {
  const owner = repos.users.findById(record.userId);
  const vendor: AgentVendor =
    record.vendor === "Codex" ||
    record.vendor === "Antigravity" ||
    record.vendor === "Grok Build" ||
    record.vendor === "Muse"
      ? record.vendor
      : "Claude";
  const way: AgentWay =
    record.way === "box" || record.way === "key" || record.way === "metered"
      ? record.way
      : "local";
  return {
    id: record.id as AgentAccountId,
    userId: asUserId(record.userId),
    orgId: asOrgId(record.orgId),
    vendor,
    way,
    label: record.label,
    deviceName: record.deviceName ?? "Cloud container",
    ownerEmail: owner?.email ?? "owner@vibecloud.example",
    keyLast4: record.keyLast4,
    keySpendCents: record.keySpendCents,
    keyCapCents: record.keyCapCents ?? 0,
    failoverOrder: record.sortOrder,
    windows:
      way === "local" || way === "box"
        ? [{ name: "5 hours", usedRatio: record.windowUsedPct / 100, resetsMin: 120 }]
        : [],
    active: record.status !== "disabled",
  };
}

function mapApprovalDto(record: ApprovalRecord): ApprovalItem {
  return {
    id: asApprovalId(record.id),
    orgId: asOrgId(record.orgId),
    projectId: record.projectId ? asProjectId(record.projectId) : null,
    threadId: record.threadId ? asThreadId(record.threadId) : null,
    kind: record.kind as ApprovalKind,
    title: record.title,
    detail: record.detail,
    cents: record.cents,
    requiresPasskey: record.requiresPasskey,
    status: (record.spent ? "spent" : record.status) as ApprovalStatus,
    targetRoles: record.targetRoles as readonly Role[],
    passkeyVerified: record.status === "approved" || record.spent,
    settledBy: record.settledBy,
    expiresAt: record.expiresAt,
    createdAt: record.createdAt,
  };
}

async function handlePublicReviewRoutes(
  deps: WorkspaceRouteDeps,
  request: Request,
  url: URL,
  method: string,
  session: AuthenticatedContext | null,
): Promise<Response | null> {
  const publicReviewMatch = /^\/api\/review\/([^/]+)(?:\/(pins|verdict))?$/.exec(url.pathname);
  if (!publicReviewMatch) {
    return null;
  }
  const token = decodeURIComponent(publicReviewMatch[1] ?? "");
  const sub = publicReviewMatch[2];
  const link = deps.repos.reviewLinks.findByToken(token);
  if (!link || !link.enabled) {
    return jsonResponse({ error: "Review link not found or disabled" }, 404);
  }
  if (method === "GET" && !sub) {
    if (!session) {
      deps.repos.reviewLinks.incrementExternalViews(token);
    }
    const bundle = buildClientReviewBundle(token, deps.repos);
    if (!bundle) {
      return jsonResponse({ error: "Review link unavailable" }, 404);
    }
    return jsonResponse(bundle, 200);
  }
  if (method === "POST" && sub === "pins") {
    const raw = await readJsonBody(request);
    const parsed = createReviewPinRequestSchema.safeParse(raw);
    if (!parsed.success) {
      return jsonResponse({ error: "Reviewer name, panel, coordinates, and comment are required" }, 400);
    }
    const latestVer = deps.repos.designVersions.getLatestByProjectId(link.projectId);
    const versionNum = latestVer?.versionNum ?? 1;
    deps.repos.reviewPins.create({
      projectId: link.projectId,
      versionNum,
      authorName: parsed.data.reviewerName,
      authorEmail: parsed.data.reviewerEmail ?? null,
      screenName: parsed.data.panel,
      pinX: parsed.data.x,
      pinY: parsed.data.y,
      body: parsed.data.body,
    });
    deps.repos.reviewLinks.upsert({
      projectId: link.projectId,
      token: link.token,
      enabled: link.enabled,
      lastVisitorName: parsed.data.reviewerName,
    });
    deps.hub.publish({
      type: "review_updated",
      projectId: asProjectId(link.projectId),
      versionNum,
    });
    return jsonResponse(buildClientReviewBundle(token, deps.repos), 201);
  }
  if (method === "POST" && sub === "verdict") {
    const raw = await readJsonBody(request);
    const parsed = reviewVerdictRequestSchema.safeParse(raw);
    if (!parsed.success) {
      return jsonResponse({ error: "Reviewer name and verdict (approve|changes) are required" }, 400);
    }
    const bundle = buildClientReviewBundle(token, deps.repos);
    if (!bundle) {
      return jsonResponse({ error: "Review link unavailable" }, 404);
    }
    const nextVersion = applyClientReviewVerdict({
      version: bundle.currentVersion,
      pins: bundle.pins,
      reviewerName: parsed.data.reviewerName,
      verdict: parsed.data.verdict,
    });
    deps.repos.designVersions.updateVerdict(
      link.projectId,
      nextVersion.versionNum,
      parsed.data.verdict === "approve" ? "approved" : "changes",
      parsed.data.reviewerName,
    );
    deps.hub.publish({
      type: "review_updated",
      projectId: asProjectId(link.projectId),
      versionNum: nextVersion.versionNum,
    });
    return jsonResponse(buildClientReviewBundle(token, deps.repos), 200);
  }
  return null;
}

async function handleChatRoutes(
  deps: WorkspaceRouteDeps,
  request: Request,
  url: URL,
  method: string,
  session: AuthenticatedContext | null,
): Promise<Response | null> {
  const chatMatch = /^\/api\/projects\/([^/]+)\/chat$/.exec(url.pathname);
  if (!chatMatch) {
    return null;
  }
  const authErr = requireAuth(session);
  if (authErr || !session || !session.activeOrg) {
    return authErr ?? jsonResponse({ error: "No active org" }, 400);
  }
  const projectId = decodeURIComponent(chatMatch[1] ?? "");
  const project = deps.repos.projects.findById(projectId);
  if (!project || project.orgId !== session.activeOrg.id) {
    return jsonResponse({ error: "Project not found" }, 404);
  }
  if (method === "GET") {
    return jsonResponse(buildChatResponse(project, session.user.email, deps.repos), 200);
  }
  if (method === "POST") {
    const permErr = requireOrgPermission(session, "Build");
    if (permErr) {
      return permErr;
    }
    const raw = await readJsonBody(request);
    const parsed = postChatSchema.safeParse(raw ?? {});
    if (!parsed.success) {
      return jsonResponse({ error: "Invalid chat action payload" }, 400);
    }
    const { action, body, threadId } = parsed.data;
    if (action === "merge_all") {
      const currentThreads = deps.repos.chatThreads
        .listByProjectId(project.id)
        .map((item) => mapThreadDto(item, session.user.email, deps.repos));
      const wallet = deps.repos.wallets.getByOrgId(session.activeOrg.id);
      const merged = runMergeAllReady({
        threads: currentThreads,
        paused: wallet?.buildsPaused ?? false,
        mirrored: project.mirroredGithubRepo !== null,
      });
      if (!merged.ok) {
        return jsonResponse({ error: merged.error ?? "Merge all ready blocked" }, 400);
      }
      for (const tid of merged.mergedIds) {
        deps.repos.chatThreads.update(tid, { stage: "done", merged: true, cantMerge: false });
      }
      return jsonResponse(buildChatResponse(project, session.user.email, deps.repos), 200);
    }
    if ((action === "conflict" || action === "rebase") && threadId) {
      const rec = deps.repos.chatThreads.findById(threadId);
      if (!rec || rec.projectId !== project.id) {
        return jsonResponse({ error: "Thread not found" }, 404);
      }
      const transitioned = transitionThreadConflict({
        thread: mapThreadDto(rec, session.user.email, deps.repos),
        action: action === "conflict" ? "mark_conflict" : "rebase",
      });
      if (!transitioned.ok) {
        return jsonResponse({ error: transitioned.error ?? "Transition not permitted" }, 400);
      }
      deps.repos.chatThreads.update(rec.id, {
        stage: transitioned.thread.stage,
        cantMerge: transitioned.thread.cantMerge,
        checksPassed: transitioned.thread.checksPassed,
      });
      return jsonResponse(buildChatResponse(project, session.user.email, deps.repos), 200);
    }
    if (action === "merge" && threadId) {
      deps.repos.chatThreads.update(threadId, { stage: "done", merged: true, cantMerge: false });
      return jsonResponse(buildChatResponse(project, session.user.email, deps.repos), 200);
    }
    if (action === "stop" && threadId) {
      deps.repos.chatThreads.update(threadId, { stage: "stopped" });
      return jsonResponse(buildChatResponse(project, session.user.email, deps.repos), 200);
    }
    if (action === "swarm" || body.startsWith("/goal") || body.startsWith("/swarm")) {
      const goalText = body.replace(/^\/(?:goal|swarm)\s*/i, "").trim() || "Ship milestone";
      const existingGoal = deps.repos.swarmGoals.getActiveByProjectId(project.id);
      const plan = planSwarmGoal({
        goalText,
        taskCount: 3,
        limit: project.maxParallel,
        existingOpenGoal: existingGoal ? mapGoalDto(existingGoal, project.maxParallel) : null,
      });
      if (!plan.ok && existingGoal) {
        deps.repos.swarmGoals.update(existingGoal.id, { phase: "stopped" });
      }
      const newThread = deps.repos.chatThreads.create({
        projectId: project.id,
        starterUserId: session.user.id,
        title: goalText.slice(0, 64),
        branch: `goal-${String(Date.now()).slice(-4)}`,
        stage: "working",
        summary: goalText,
      });
      deps.repos.swarmGoals.create({
        projectId: project.id,
        goalText,
        tasks: [{ threadId: newThread.id, title: newThread.title, done: false }],
        doneCount: 0,
        totalCount: 1,
      });
      deps.repos.chatMessages.append({
        projectId: project.id,
        threadId: newThread.id,
        senderKind: "me",
        senderName: session.user.name,
        body: body || `/goal ${goalText}`,
      });
      return jsonResponse(buildChatResponse(project, session.user.email, deps.repos), 201);
    }

    const targetThreadId =
      threadId ??
      deps.repos.chatThreads.listByProjectId(project.id)[0]?.id ??
      deps.repos.chatThreads.create({
        projectId: project.id,
        starterUserId: session.user.id,
        title: body.slice(0, 60) || "New thread",
        branch: `thread-${String(Date.now()).slice(-4)}`,
        stage: "working",
        summary: body,
      }).id;
    deps.repos.chatMessages.append({
      projectId: project.id,
      threadId: targetThreadId,
      senderKind: "me",
      senderName: session.user.name,
      body: body || "Continue",
    });
    return jsonResponse(buildChatResponse(project, session.user.email, deps.repos), 200);
  }
  return null;
}

async function handlePrdAndDesignRoutes(
  deps: WorkspaceRouteDeps,
  request: Request,
  url: URL,
  method: string,
  session: AuthenticatedContext | null,
): Promise<Response | null> {
  const prdMatch = /^\/api\/projects\/([^/]+)\/prd$/.exec(url.pathname);
  if (prdMatch) {
    const authErr = requireAuth(session);
    if (authErr || !session || !session.activeOrg) {
      return authErr ?? jsonResponse({ error: "No active org" }, 400);
    }
    const projectId = decodeURIComponent(prdMatch[1] ?? "");
    const project = deps.repos.projects.findById(projectId);
    if (!project || project.orgId !== session.activeOrg.id) {
      return jsonResponse({ error: "Project not found" }, 404);
    }
    if (method === "GET") {
      const sections = deps.repos.prdSections.listByProjectId(project.id).map(mapPrdSectionDto);
      return jsonResponse({ sections }, 200);
    }
    if (method === "PATCH") {
      const permErr = requireOrgPermission(session, "Build");
      if (permErr) {
        return permErr;
      }
      const raw = await readJsonBody(request);
      const parsed = patchPrdSchema.safeParse(raw);
      if (!parsed.success) {
        return jsonResponse({ error: "sectionId and bodyMd are required" }, 400);
      }
      const existing = deps.repos.prdSections.findById(parsed.data.sectionId);
      if (!existing || existing.projectId !== project.id) {
        return jsonResponse({ error: "PRD section not found" }, 404);
      }
      deps.repos.prdSections.upsert({
        id: existing.id,
        projectId: project.id,
        slug: existing.slug,
        title: existing.title,
        bodyMd: parsed.data.bodyMd,
        syncState: existing.stories.length > 0 ? "PrdAhead" : "InStep",
        stories: existing.stories,
        sortOrder: existing.sortOrder,
      });
      const sections = deps.repos.prdSections.listByProjectId(project.id).map(mapPrdSectionDto);
      return jsonResponse({ sections }, 200);
    }
  }

  const designMatch = /^\/api\/projects\/([^/]+)\/design$/.exec(url.pathname);
  if (designMatch) {
    const authErr = requireAuth(session);
    if (authErr || !session || !session.activeOrg) {
      return authErr ?? jsonResponse({ error: "No active org" }, 400);
    }
    const projectId = decodeURIComponent(designMatch[1] ?? "");
    const project = deps.repos.projects.findById(projectId);
    if (!project || project.orgId !== session.activeOrg.id) {
      return jsonResponse({ error: "Project not found" }, 404);
    }
    if (method === "GET") {
      return jsonResponse(buildDesignResponse(project.id, deps.repos), 200);
    }
    if (method === "POST") {
      const permErr = requireOrgPermission(session, "Build");
      if (permErr) {
        return permErr;
      }
      const raw = await readJsonBody(request);
      const parsed = designActionSchema.safeParse(raw);
      if (!parsed.success) {
        return jsonResponse({ error: "Invalid design action payload" }, 400);
      }
      if (parsed.data.action === "publish") {
        const latest = deps.repos.designVersions.getLatestByProjectId(project.id);
        const nextNum = (latest?.versionNum ?? 0) + 1;
        deps.repos.designVersions.create({
          projectId: project.id,
          versionNum: nextNum,
          summary: parsed.data.summary || `Prototype v${String(nextNum)}`,
          screens: [{ name: "main", html: `<section><h2>${project.name} v${String(nextNum)}</h2></section>` }],
        });
      } else if (parsed.data.action === "toggle_share") {
        const cur = deps.repos.reviewLinks.getByProjectId(project.id);
        deps.repos.reviewLinks.upsert({
          projectId: project.id,
          token: cur?.token ?? `${project.slug}-${createOpaqueToken(4).toLowerCase()}`,
          enabled: !(cur?.enabled ?? true),
        });
      } else if (parsed.data.action === "send_to_agent" && parsed.data.pinId) {
        const pin = deps.repos.reviewPins.findById(parsed.data.pinId);
        if (pin) {
          const thr = deps.repos.chatThreads.create({
            projectId: project.id,
            starterUserId: session.user.id,
            title: `Fix review pin #${String(pin.pinNumber)}`,
            branch: `pin-${String(pin.pinNumber)}`,
            stage: "working",
            summary: pin.body,
          });
          deps.repos.reviewPins.updateState(pin.id, { state: "sent_to_agent", threadId: thr.id });
        }
      } else if (parsed.data.action === "no_change" && parsed.data.pinId) {
        deps.repos.reviewPins.updateState(parsed.data.pinId, { state: "no_change" });
      }
      return jsonResponse(buildDesignResponse(project.id, deps.repos), 200);
    }
  }

  return null;
}

async function handleDeviceAndEventRoutes(
  deps: WorkspaceRouteDeps,
  request: Request,
  url: URL,
  method: string,
  session: AuthenticatedContext | null,
): Promise<Response | null> {
  if (url.pathname === "/api/events" && method === "GET") {
    const once = url.searchParams.get("once") === "1";
    return deps.hub.createSseResponse(request, session?.activeOrg?.id ?? null, once);
  }

  if (url.pathname === "/api/device/code" && method === "POST") {
    const raw = await readJsonBody(request);
    const parsed = deviceCodeSchema.safeParse(raw ?? {});
    const deviceCode = createOpaqueToken(20);
    const userCode = `VC-${createOpaqueToken(3).replace(/[^A-Z0-9]/gi, "A").slice(0, 4).toUpperCase()}-${String(Date.now()).slice(-4)}`;
    deps.repos.deviceSessions.create({
      deviceCode,
      userCode,
      agentVendor: parsed.success ? (parsed.data.agentVendor ?? "Claude") : "Claude",
      deviceName: parsed.success ? (parsed.data.deviceName ?? "Local Terminal") : "Local Terminal",
      status: "pending",
      expiresAt: Date.now() + 15 * 60 * 1000,
    });
    const base = (deps.appBaseUrl ?? "http://localhost:5174").replace(/\/+$/, "");
    return jsonResponse(
      {
        deviceCode,
        userCode,
        verificationUri: `${base}/#connect?code=${encodeURIComponent(userCode)}`,
        expiresInSeconds: 900,
      },
      201,
    );
  }

  if (url.pathname === "/api/device/poll" && method === "GET") {
    const code = url.searchParams.get("code")?.trim();
    if (!code) {
      return jsonResponse({ error: "Device code query parameter is required" }, 400);
    }
    const rec =
      deps.repos.deviceSessions.findByDeviceCode(code) ??
      deps.repos.deviceSessions.findByUserCode(code);
    if (!rec) {
      return jsonResponse({ error: "Device code not found" }, 404);
    }
    if (Date.now() >= rec.expiresAt) {
      return jsonResponse({ status: "expired" }, 410);
    }
    return jsonResponse(
      {
        status: rec.status,
        userCode: rec.userCode,
        agentVendor: rec.agentVendor,
        confirmed: rec.status === "confirmed",
      },
      200,
    );
  }

  if (url.pathname === "/api/device/confirm" && method === "POST") {
    const authErr = requireAuth(session);
    if (authErr || !session || !session.activeOrg) {
      return authErr ?? jsonResponse({ error: "No active org" }, 400);
    }
    const raw = await readJsonBody(request);
    const parsed = deviceConfirmSchema.safeParse(raw);
    if (!parsed.success) {
      return jsonResponse({ error: "userCode is required" }, 400);
    }
    const existing = deps.repos.deviceSessions.findByUserCode(parsed.data.userCode);
    const rawBearer = createOpaqueToken(24);
    const tokenHash = hashOpaqueToken(rawBearer);
    if (existing) {
      deps.repos.deviceSessions.confirm(existing.id, {
        userId: session.user.id,
        orgId: session.activeOrg.id,
        tokenHash,
      });
    } else {
      const created = deps.repos.deviceSessions.create({
        userId: session.user.id,
        orgId: session.activeOrg.id,
        userCode: parsed.data.userCode.toUpperCase(),
        agentVendor: parsed.data.agent ?? "Claude",
        deviceName: `${parsed.data.agent ?? "CLI"} device`,
        status: "confirmed",
        tokenHash,
        expiresAt: Date.now() + 86_400_000 * 30,
      });
      void created;
    }
    return jsonResponse(
      {
        ok: true,
        message: `Connected ${parsed.data.agent ?? existing?.agentVendor ?? "agent"} with code ${parsed.data.userCode.toUpperCase()}`,
        token: rawBearer,
      },
      200,
    );
  }

  return null;
}

async function handleAgentsAndApprovalsRoutes(
  deps: WorkspaceRouteDeps,
  request: Request,
  url: URL,
  method: string,
  session: AuthenticatedContext | null,
): Promise<Response | null> {
  const agentsMatch = /^\/api\/agents(?:\/([^/]+))?$/.exec(url.pathname);
  if (agentsMatch) {
    const authErr = requireAuth(session);
    if (authErr || !session || !session.activeOrg) {
      return authErr ?? jsonResponse({ error: "No active org" }, 400);
    }
    const activeOrgId = session.activeOrg.id;
    const agentId = agentsMatch[1] ? decodeURIComponent(agentsMatch[1]) : null;
    const listAgents = () =>
      deps.repos.connectedAgents
        .listByUserAndOrg(session.user.id, activeOrgId)
        .map((item) => mapAgentDto(item, deps.repos));

    if (method === "GET" && !agentId) {
      const agents = listAgents();
      const failover = selectNextAgentAccount({
        accounts: agents,
        currentAccountId: agents[0]?.id ?? null,
      });
      return jsonResponse({ agents, failover }, 200);
    }
    if (method === "POST" && !agentId) {
      const raw = await readJsonBody(request);
      const parsed = connectAgentSchema.safeParse(raw);
      if (!parsed.success) {
        return jsonResponse({ error: "Invalid agent connection payload" }, 400);
      }
      const existing = listAgents();
      deps.repos.connectedAgents.create({
        userId: session.user.id,
        orgId: activeOrgId,
        vendor: parsed.data.vendor,
        way: parsed.data.way,
        label: parsed.data.label,
        deviceName: parsed.data.deviceName ?? "Local device",
        keyCapCents: parsed.data.keyCapCents ?? null,
        sortOrder: existing.length,
      });
      return jsonResponse({ agents: listAgents() }, 201);
    }
    if (method === "PATCH" && agentId) {
      const raw = await readJsonBody(request);
      const parsed = updateAgentSchema.safeParse(raw ?? {});
      if (!parsed.success) {
        return jsonResponse({ error: "Invalid agent update payload" }, 400);
      }
      if (parsed.data.failoverOrder !== undefined) {
        const current = listAgents().map((item) => item.id);
        const without = current.filter((id) => id !== agentId);
        const clamped = Math.max(0, Math.min(without.length, parsed.data.failoverOrder));
        without.splice(clamped, 0, agentId as AgentAccountId);
        deps.repos.connectedAgents.reorder(session.user.id, activeOrgId, without);
      }
      return jsonResponse({ agents: listAgents() }, 200);
    }
    if (method === "DELETE" && agentId) {
      deps.repos.connectedAgents.deleteById(agentId, session.user.id);
      return jsonResponse({ agents: listAgents() }, 200);
    }
  }

  const approvalsMatch = /^\/api\/approvals(?:\/([^/]+)\/(approve|reject))?$/.exec(url.pathname);
  if (approvalsMatch) {
    const authErr = requireAuth(session);
    if (authErr || !session || !session.activeOrg) {
      return authErr ?? jsonResponse({ error: "No active org" }, 400);
    }
    const approvalId = approvalsMatch[1] ? decodeURIComponent(approvalsMatch[1]) : null;
    const decisionWord = approvalsMatch[2] as "approve" | "reject" | undefined;

    if (method === "GET" && !approvalId) {
      const all = deps.repos.approvals.listByOrgId(session.activeOrg.id).map(mapApprovalDto);
      const visible = all.filter(
        (item) =>
          session.isStaff ||
          (session.role !== null && item.targetRoles.includes(session.role)),
      );
      return jsonResponse({ approvals: visible }, 200);
    }
    if (method === "POST" && !approvalId) {
      const raw = await readJsonBody(request);
      const parsed = createApprovalSchema.safeParse(raw);
      if (!parsed.success) {
        return jsonResponse({ error: "Invalid approval request payload" }, 400);
      }
      const needsPasskey = requiresPasskeyApproval({
        kind: parsed.data.kind,
        cents: parsed.data.cents,
      });
      const targetRoles: readonly Role[] =
        parsed.data.kind === "SpendOverLimit" ? ["Owner", "Billing"] : ["Owner", "Admin"];
      const created = deps.repos.approvals.create({
        orgId: session.activeOrg.id,
        projectId: parsed.data.projectId,
        kind: parsed.data.kind,
        title: parsed.data.title,
        detail: parsed.data.detail,
        cents: parsed.data.cents ?? 0,
        requiresPasskey: needsPasskey,
        targetRoles,
        raisedBy: session.user.name,
        expiresAt: Date.now() + APPROVAL_EXPIRY_MS,
      });
      const dto = mapApprovalDto(created);
      deps.hub.publish({ type: "approval_updated", orgId: asOrgId(session.activeOrg.id), approval: dto });
      return jsonResponse({ approval: dto }, 201);
    }
    if (method === "POST" && approvalId && decisionWord) {
      const rec = deps.repos.approvals.findById(approvalId);
      if (!rec || rec.orgId !== session.activeOrg.id) {
        return jsonResponse({ error: "Approval not found" }, 404);
      }
      const raw = await readJsonBody(request);
      const parsed = decideApprovalSchema.safeParse(raw ?? {});
      const passkeyVerified = parsed.success ? parsed.data.passkeyVerified : false;
      const settled = settleApproval({
        approval: mapApprovalDto(rec),
        actorRole: session.effectiveRole,
        actorName: session.user.name,
        passkeyVerified,
        decision: decisionWord,
        now: Date.now(),
      });
      if (!settled.ok) {
        return jsonResponse({ error: settled.error ?? "Unable to settle approval" }, 403);
      }
      const updated = deps.repos.approvals.settle(rec.id, {
        status: settled.approval.status,
        settledBy: session.user.name,
        settledChannel: "web",
      });
      const dto = mapApprovalDto(updated ?? rec);
      deps.hub.publish({ type: "approval_updated", orgId: asOrgId(session.activeOrg.id), approval: dto });
      return jsonResponse({ approval: dto }, 200);
    }
  }

  return null;
}

async function handleMcpRoute(
  deps: WorkspaceRouteDeps,
  request: Request,
  url: URL,
  method: string,
  session: AuthenticatedContext | null,
): Promise<Response | null> {
  if (url.pathname !== "/api/mcp" || method !== "POST") {
    return null;
  }
  const authErr = requireAuth(session);
  if (authErr || !session || !session.activeOrg) {
    return authErr ?? jsonResponse({ error: "No active org" }, 401);
  }
  const raw = await readJsonBody(request);
  const parsed = mcpRpcRequestSchema.safeParse(raw);
  if (!parsed.success) {
    return jsonResponse(
      { jsonrpc: "2.0", id: null, error: { code: -32600, message: "Invalid JSON-RPC 2.0 request" } },
      400,
    );
  }
  const { id, method: rpcMethod, params } = parsed.data;

  if (rpcMethod === "initialize") {
    return jsonResponse({
      jsonrpc: "2.0",
      id,
      result: {
        protocolVersion: "2025-03-26",
        serverInfo: { name: "vibecloud-mcp", version: "0.1.0" },
        capabilities: { tools: {} },
      },
    });
  }

  if (rpcMethod === "tools/list") {
    const tools = [
      ...MCP_ALLOWED_ACTIONS.map((name) => ({
        name,
        description: `VibeCloud agent action: ${name}`,
        browserOnly: false,
      })),
      ...MCP_BROWSER_ONLY_ACTIONS.map((name) => ({
        name,
        description: `Browser-only action (returns browser deep-link): ${name}`,
        browserOnly: true,
      })),
    ];
    return jsonResponse({ jsonrpc: "2.0", id, result: { tools } });
  }

  if (rpcMethod === "tools/call") {
    const action = typeof params?.name === "string" ? params.name : "";
    const args = (params?.arguments as Readonly<Record<string, unknown>> | undefined) ?? {};
    const projectIdArg =
      typeof args.projectId === "string" ? asProjectId(args.projectId) : undefined;
    const evaluation = evaluateMcpAction({
      action,
      actorRole: session.effectiveRole,
      orgId: session.activeOrg.id,
      projectId: projectIdArg,
      appBaseUrl: deps.appBaseUrl,
    });

    if (!evaluation.allowed) {
      return jsonResponse({ jsonrpc: "2.0", id, result: evaluation }, 200);
    }

    let data: unknown = evaluation.data;
    if (action === "ReadUsage") {
      data = buildBillingSummary(session.activeOrg.id, deps.repos);
    } else if (action === "ReadChecks" && projectIdArg) {
      data = { checks: deps.repos.checkRuns.listByProjectId(projectIdArg, 10) };
    } else if (action === "OpenPreview" && projectIdArg) {
      const prj = deps.repos.projects.findById(projectIdArg);
      data = { previewUrl: prj?.previewUrl ?? null };
    } else if (action === "CreateProject") {
      const name = typeof args.name === "string" && args.name.trim() ? args.name.trim() : "MCP Project";
      const slug = `${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${String(Date.now()).slice(-4)}`;
      data = deps.repos.projects.create({
        orgId: session.activeOrg.id,
        slug,
        name,
        repoUrl: `https://git.vibecloud.example/${session.activeOrg.slug}/${slug}.git`,
      });
    } else if (action === "StartThread" && projectIdArg) {
      const title = typeof args.title === "string" && args.title.trim() ? args.title.trim() : "Agent thread";
      data = deps.repos.chatThreads.create({
        projectId: projectIdArg,
        starterUserId: session.user.id,
        title,
        branch: `mcp-${String(Date.now()).slice(-4)}`,
        stage: "working",
        summary: typeof args.summary === "string" ? args.summary : title,
      });
    } else if (action === "StopThread" && typeof args.threadId === "string") {
      data = deps.repos.chatThreads.update(args.threadId, { stage: "stopped" }) ?? { stopped: false };
    } else if (action === "EditPrd" && projectIdArg && typeof args.sectionId === "string" && typeof args.bodyMd === "string") {
      const existing = deps.repos.prdSections.findById(args.sectionId);
      if (existing && existing.projectId === projectIdArg) {
        data = deps.repos.prdSections.upsert({
          id: existing.id,
          projectId: projectIdArg,
          slug: existing.slug,
          title: existing.title,
          bodyMd: args.bodyMd,
          syncState: existing.stories.length > 0 ? "PrdAhead" : "InStep",
          stories: existing.stories,
          sortOrder: existing.sortOrder,
        });
      }
    } else if (action === "AskForProduction" && projectIdArg) {
      const created = deps.repos.approvals.create({
        orgId: session.activeOrg.id,
        projectId: projectIdArg,
        kind: "ProductionDeploy",
        title: typeof args.title === "string" ? args.title : "Promote to production",
        detail: typeof args.detail === "string" ? args.detail : "Requested via MCP agent",
        cents: 0,
        requiresPasskey: true,
        targetRoles: ["Owner", "Admin"],
        raisedBy: session.user.name,
        expiresAt: Date.now() + APPROVAL_EXPIRY_MS,
      });
      data = mapApprovalDto(created);
    }

    return jsonResponse({
      jsonrpc: "2.0",
      id,
      result: { ...evaluation, data },
    });
  }

  return jsonResponse(
    { jsonrpc: "2.0", id, error: { code: -32601, message: `Method not found: ${rpcMethod}` } },
    404,
  );
}

export function createWorkspaceRoutes(deps: WorkspaceRouteDeps): RouteHandler {
  return {
    async handle(request: Request, session: AuthenticatedContext | null): Promise<Response | null> {
      const url = new URL(request.url);
      const method = request.method.toUpperCase();
      const handlers = [
        () => handlePublicReviewRoutes(deps, request, url, method, session),
        () => handleChatRoutes(deps, request, url, method, session),
        () => handlePrdAndDesignRoutes(deps, request, url, method, session),
        () => handleDeviceAndEventRoutes(deps, request, url, method, session),
        () => handleAgentsAndApprovalsRoutes(deps, request, url, method, session),
        () => handleMcpRoute(deps, request, url, method, session),
      ];
      for (const invoke of handlers) {
        const res = await invoke();
        if (res) {
          return res;
        }
      }
      return null;
    },
  };
}
