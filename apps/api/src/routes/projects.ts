import {
  asApprovalId,
  asOrgId,
  asProjectId,
  asThreadId,
  BILLING_CONSTANTS,
  createProjectRequestSchema,
  promoteProductionRequestSchema,
  rollbackProductionRequestSchema,
  upsertEnvEntryRequestSchema,
  type AppBuildChecklistItem,
  type AppBuildPlatform,
  type AppBuildState,
  type AppBuildTarget,
  type ApprovalItem,
  type ApprovalKind,
  type ApprovalStatus,
  type CheckEvidenceKind,
  type CheckRun,
  type CheckRunId,
  type CheckStage,
  type ContainerInstance,
  type ContainerPhase,
  type ContainerSize,
  type CustomDomain,
  type DbRestorePoint,
  type Deployment,
  type DeploymentEnv,
  type DeploymentStatus,
  type DeviceSession,
  type Project,
  type ProjectEnvEntry,
  type ProjectPhase,
  type Role,
} from "@repo/contracts";
import type {
  AppBuildRecord,
  ApprovalRecord,
  CheckRunRecord,
  ContainerRecord,
  DeploymentRecord,
  OrgFieldCipher,
  ProjectEnvVarRecord,
  ProjectRecord,
  VibeCloudRepositories,
} from "@repo/db";
import {
  canStartAppBuild,
  checklistItemCountForPlatform,
  executeCheckPipeline,
  priceProviderCharge,
  promoteToProduction,
  reapIdleContainers,
  rollbackProduction,
  verifyExportBundleManifest,
} from "@repo/domain";
import { z } from "zod";
import {
  SandboxContainerExecutor,
  SandboxTenantDeployExecutor,
  type ContainerExecutor,
  type TenantDeployExecutor,
} from "../adapters/index.ts";
import {
  jsonResponse,
  readJsonBody,
  requireAuth,
  requireOrgPermission,
  type AuthenticatedContext,
  type RealtimeHub,
} from "../middleware/index.ts";
import { buildProjectExportBundle } from "./export-bundle.ts";
import { mapCleanupDto, type RouteHandler } from "./identity.ts";

export interface ProjectsRouteDeps {
  readonly repos: VibeCloudRepositories;
  readonly cipher: OrgFieldCipher;
  readonly hub: RealtimeHub;
  readonly containerExecutor?: ContainerExecutor;
  readonly tenantDeployExecutor?: TenantDeployExecutor;
}

interface ResolvedProjectsRouteDeps extends ProjectsRouteDeps {
  readonly containerExecutor: ContainerExecutor;
  readonly tenantDeployExecutor: TenantDeployExecutor;
}

const patchProjectSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  autoMerge: z.boolean().optional(),
  maxParallel: z.number().int().min(1).max(16).optional(),
  mirroredRepo: z.string().trim().nullable().optional(),
});

const runChecksSchema = z.object({
  threadId: z.string().min(1).optional(),
  trustedMain: z.boolean().optional(),
  failStage: z
    .enum([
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
    ])
    .optional(),
});

const previewDeploySchema = z.object({
  threadId: z.string().min(1).optional(),
});

const buildActionSchema = z.object({
  platform: z.enum(["web", "pwa", "ios", "android", "macos", "windows"]),
  action: z.enum(["build", "submit", "toggle_checklist", "device_session"]),
  checklistItemId: z.string().min(1).optional(),
  passkeyVerified: z.boolean().optional(),
});

const addDomainSchema = z.object({
  hostname: z.string().trim().min(3).max(200),
});

export function mapProjectDto(record: ProjectRecord, repos: VibeCloudRepositories): Project {
  const threads = repos.chatThreads.listByProjectId(record.id);
  const runningCount = threads.filter((t) => t.stage === "working").length;
  const waitingCount = threads.filter((t) => t.stage === "waiting" || t.stage === "review").length;
  const builds = repos.appBuilds.listByProjectId(record.id);
  const targets: readonly AppBuildPlatform[] =
    builds.length > 0
      ? builds.map((b) => b.target as AppBuildPlatform)
      : ["web", "pwa"];
  const pins = repos.reviewPins.listByProjectId(record.id);
  const openPins = pins.filter((p) => p.state === "open").length;
  const prdSections = repos.prdSections.listByProjectId(record.id);
  const outOfDatePrd = prdSections.some((s) => s.syncState !== "InStep");
  const latestCheck = repos.checkRuns.listByProjectId(record.id, 1)[0];
  const phase: ProjectPhase =
    record.phase === "Deleted" || record.phase === "Purged" || record.phase === "Provisioning"
      ? record.phase
      : "Active";
  const daysLeft =
    record.deletedAt !== null
      ? Math.max(0, 30 - Math.floor((Date.now() - record.deletedAt) / 86_400_000))
      : null;

  return {
    id: asProjectId(record.id),
    orgId: asOrgId(record.orgId),
    slug: record.slug,
    short: record.slug.slice(0, 2).toLowerCase(),
    name: record.name,
    clientName: record.clientName ?? "Team",
    phase,
    provisionedParts: 4,
    origin: record.fromPrompt ? "Prompted" : "Named",
    autoMerge: record.autoMerge,
    maxParallel: record.maxParallel,
    mirroredRepo: record.mirroredGithubRepo,
    projectCapCents: record.projectCapCents ?? BILLING_CONSTANTS.DEFAULT_MONTHLY_CAP_CENTS,
    projectSpentCents: record.projectSpentCents,
    url: record.productionUrl ?? record.previewUrl ?? `${record.slug}.vibecloud.example`,
    targets,
    runningCount,
    waitingCount,
    spine: {
      chat:
        waitingCount > 0
          ? { tone: "wait", label: `${String(waitingCount)} waiting` }
          : runningCount > 0
            ? { tone: "run", label: `${String(runningCount)} running` }
            : { tone: "ok", label: "Ready" },
      prd: outOfDatePrd
        ? { tone: "wait", label: "Story out of date" }
        : { tone: "ok", label: "In step" },
      design:
        openPins > 0
          ? { tone: "wait", label: `${String(openPins)} open comment` }
          : { tone: "ok", label: "Approved" },
      ship:
        latestCheck?.status === "failed"
          ? { tone: "fail", label: "Checks failed" }
          : record.productionVersion > 0
            ? { tone: "ok", label: `v${String(record.productionVersion)} live` }
            : { tone: "off", label: "Preview only" },
    },
    deletedAt: record.deletedAt,
    daysLeft,
    createdAt: record.createdAt,
  };
}

function mapEnvEntryDto(record: ProjectEnvVarRecord): ProjectEnvEntry {
  const env: DeploymentEnv = record.envKind === "production" ? "production" : "preview";
  return {
    id: record.id,
    projectId: asProjectId(record.projectId),
    env,
    name: record.name,
    maskedHint: "•••••• (encrypted)",
    updatedAt: record.updatedAt,
  };
}

function mapContainerDto(record: ContainerRecord, repos: VibeCloudRepositories): ContainerInstance {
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
    threadId: record.threadId ? asThreadId(record.threadId) : null,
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

function mapCheckRunDto(record: CheckRunRecord): CheckRun {
  const stages = record.stages as unknown as readonly CheckStage[];
  const status =
    record.status === "running" ||
    record.status === "failed" ||
    record.status === "canceled" ||
    record.status === "cancelled"
      ? record.status === "cancelled"
        ? "canceled"
        : record.status
      : "passed";
  return {
    id: record.id as CheckRunId,
    projectId: asProjectId(record.projectId),
    threadId: record.threadId ? asThreadId(record.threadId) : null,
    trigger:
      record.triggerKind === "merge" || record.triggerKind === "manual"
        ? record.triggerKind
        : "push",
    commitSha: record.commitSha,
    trustedMain: record.trustedMain,
    status,
    stages,
    reusedCount: record.reusedStages,
    billedSecs: record.billedSeconds,
    costCents: Math.max(0, Math.round((record.billedSeconds * 8.64) / 3600)),
    evidenceKind: (record.evidenceKind ?? "None") as CheckEvidenceKind,
    evidenceText: record.evidenceText,
    createdAt: record.createdAt,
    finishedAt: record.finishedAt,
  };
}

function mapDeploymentDto(record: DeploymentRecord): Deployment {
  const env: DeploymentEnv = record.envKind === "production" ? "production" : "preview";
  const status: DeploymentStatus =
    record.status === "queued" ||
    record.status === "deploying" ||
    record.status === "failed" ||
    record.status === "rolled_back"
      ? record.status
      : "live";
  return {
    id: record.id as Deployment["id"],
    projectId: asProjectId(record.projectId),
    threadId: record.threadId ? asThreadId(record.threadId) : null,
    branch: env === "production" ? "main" : "preview",
    env,
    status,
    version: record.versionNum,
    liveUrl: record.liveUrl ?? `https://${record.projectId}.vibecloud.example`,
    approvedBy: record.approvedBy,
    approvalId: record.approvalId,
    failedReason: record.failedReason,
    dbSnapshotId: `snap_v${String(record.versionNum)}`,
    createdAt: record.createdAt,
  };
}

function mapAppBuildDto(record: AppBuildRecord): AppBuildTarget {
  const checklist = record.checklist.map((item, idx) => ({
    id: typeof item.id === "string" ? item.id : `${record.target}_${String(idx)}`,
    label: typeof item.label === "string" ? item.label : "Requirement",
    done: Boolean(item.done),
  }));
  const remaining = checklist.filter((item) => !item.done).length;
  const state: AppBuildState =
    record.status === "queued" ||
    record.status === "building" ||
    record.status === "signing" ||
    record.status === "ready" ||
    record.status === "submitted" ||
    record.status === "released" ||
    record.status === "failed"
      ? record.status
      : "idle";
  return {
    platform: record.target as AppBuildPlatform,
    enabled: true,
    checklist,
    checklistRemaining: remaining,
    hasSigningKey: remaining === 0 || record.target === "web" || record.target === "pwa",
    shipsUnsigned: record.unsigned,
    state,
    buildNumber: record.buildNumber,
    releasedVersion: record.buildNumber > 0 ? `1.0.${String(record.buildNumber)}` : null,
    rejectionReason: null,
    downloadUrl: record.downloadUrl,
  };
}

function mapApprovalToDomain(record: ApprovalRecord): ApprovalItem {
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

function buildHostingResponse(
  project: ProjectRecord,
  repos: VibeCloudRepositories,
  userId: string,
) {
  const deployments = repos.deployments.listByProjectId(project.id).map(mapDeploymentDto);
  const domains = project.customDomains as unknown as readonly CustomDomain[];
  const restorePoints = project.restorePoints as unknown as readonly DbRestorePoint[];
  const targets = repos.appBuilds.listByProjectId(project.id).map(mapAppBuildDto);
  const deviceSessions: readonly DeviceSession[] = repos.deviceSessions
    .listByUserId(userId)
    .filter((item) => item.platform === "ios_simulator" || item.platform === "android_emulator")
    .map((item) => ({
      id: item.id as DeviceSession["id"],
      projectId: asProjectId(project.id),
      platform: item.platform === "ios_simulator" ? "ios" : "android",
      deviceKind: item.platform === "ios_simulator" ? "ios_simulator" : "android_emulator",
      state: item.status === "revoked" ? "closed" : "active",
      idleSecs: 0,
      billedSecs: 60,
      recordingUrl: `https://recordings.vibecloud.example/${item.id}.mp4`,
      startedAt: item.createdAt,
      endedAt: item.status === "revoked" ? item.lastSeenAt : null,
    }));
  return { deployments, domains, restorePoints, targets, deviceSessions };
}

function buildMachinesResponse(orgId: string, projectId: string, repos: VibeCloudRepositories) {
  const containers = repos.containers
    .listByProjectId(projectId)
    .map((item) => mapContainerDto(item, repos));
  const savings = repos.cleanupEvents
    .listByOrgId(orgId, 50)
    .filter((item) => item.projectId === null || item.projectId === projectId)
    .map(mapCleanupDto);
  const totalSavedCents = savings.reduce((sum, item) => sum + item.savedCents, 0);
  return { containers, savings, totalSavedCents };
}

async function handleProjectCrudAndSecrets(
  deps: ProjectsRouteDeps,
  request: Request,
  url: URL,
  method: string,
  session: AuthenticatedContext | null,
): Promise<Response | null> {
  if (url.pathname === "/api/projects" && method === "GET") {
    const authErr = requireAuth(session);
    if (authErr || !session || !session.activeOrg) {
      return authErr ?? jsonResponse({ projects: [], deleted: [] }, 200);
    }
    const all = deps.repos.projects.listByOrgId(session.activeOrg.id);
    if (url.searchParams.get("deleted") === "1") {
      const deleted = all
        .filter((item) => item.deletedAt !== null)
        .map((item) => mapProjectDto(item, deps.repos));
      return jsonResponse({ deleted }, 200);
    }
    const projects = all
      .filter((item) => item.deletedAt === null)
      .map((item) => mapProjectDto(item, deps.repos));
    return jsonResponse({ projects }, 200);
  }

  if (url.pathname === "/api/projects" && method === "POST") {
    const permErr = requireOrgPermission(session, "Build");
    if (permErr || !session || !session.activeOrg) {
      return permErr;
    }
    const raw = await readJsonBody(request);
    const parsed = createProjectRequestSchema.safeParse(raw);
    if (!parsed.success) {
      return jsonResponse({ error: "Project name is required" }, 400);
    }
    const slug = parsed.data.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40) || `project-${String(Date.now()).slice(-4)}`;
    const uniqueSlug = deps.repos.projects.findBySlug(session.activeOrg.id, slug)
      ? `${slug}-${String(Date.now()).slice(-4)}`
      : slug;
    const project = deps.repos.projects.create({
      orgId: session.activeOrg.id,
      slug: uniqueSlug,
      name: parsed.data.name,
      clientName: parsed.data.clientName ?? null,
      fromPrompt: parsed.data.prompt ?? null,
      repoUrl: `https://git.vibecloud.example/${session.activeOrg.slug}/${uniqueSlug}.git`,
      previewUrl: `https://main.${uniqueSlug}.preview.vibecloud.example`,
    });
    const platforms: readonly AppBuildPlatform[] = parsed.data.targets ?? ["web", "pwa"];
    for (const target of platforms) {
      const count = checklistItemCountForPlatform(target);
      const checklist: AppBuildChecklistItem[] = Array.from({ length: count }, (_, idx) => ({
        id: `${target}_${String(idx + 1)}`,
        label: `${target.toUpperCase()} store requirement ${String(idx + 1)}`,
        done: false,
      }));
      deps.repos.appBuilds.upsert({
        projectId: project.id,
        target,
        status: "idle",
        buildNumber: 0,
        checklist: checklist.map((item) => ({ ...item })),
        unsigned: false,
      });
    }
    if (parsed.data.prompt) {
      deps.repos.prdSections.upsert({
        projectId: project.id,
        slug: "overview",
        title: "What this is",
        bodyMd: parsed.data.prompt,
        syncState: "InStep",
        stories: [
          {
            id: `sty_${project.id}_1`,
            projectId: project.id,
            sectionId: "overview",
            title: `Core flow for ${project.name}`,
            bodyMd: parsed.data.prompt,
            syncState: "InStep",
            prdVersionAtLink: 1,
            specVersion: 1,
            rules: [],
          },
        ],
        sortOrder: 0,
      });
    }
    deps.repos.activityLog.append({
      orgId: session.activeOrg.id,
      category: "project",
      actorUserId: session.user.id,
      actorName: session.user.name,
      actorRole: session.effectiveRole,
      summary: `Created project ${project.name}`,
    });
    return jsonResponse({ project: mapProjectDto(project, deps.repos) }, 201);
  }

  const projectRootMatch = /^\/api\/projects\/([^/]+)$/.exec(url.pathname);
  if (projectRootMatch) {
    const authErr = requireAuth(session);
    if (authErr || !session || !session.activeOrg) {
      return authErr ?? jsonResponse({ error: "No active org" }, 400);
    }
    const projectId = decodeURIComponent(projectRootMatch[1] ?? "");
    const project = deps.repos.projects.findById(projectId);
    if (!project || project.orgId !== session.activeOrg.id) {
      return jsonResponse({ error: "Project not found" }, 404);
    }
    if (method === "GET") {
      return jsonResponse({ project: mapProjectDto(project, deps.repos) }, 200);
    }
    if (method === "PATCH") {
      const permErr = requireOrgPermission(session, "Build");
      if (permErr) {
        return permErr;
      }
      const raw = await readJsonBody(request);
      const parsed = patchProjectSchema.safeParse(raw ?? {});
      if (!parsed.success) {
        return jsonResponse({ error: "Invalid project update payload" }, 400);
      }
      const updated = deps.repos.projects.update(project.id, {
        ...(parsed.data.name ? { name: parsed.data.name } : {}),
        ...(parsed.data.autoMerge !== undefined ? { autoMerge: parsed.data.autoMerge } : {}),
        ...(parsed.data.maxParallel !== undefined ? { maxParallel: parsed.data.maxParallel } : {}),
        ...(parsed.data.mirroredRepo !== undefined
          ? { mirroredGithubRepo: parsed.data.mirroredRepo }
          : {}),
      });
      return jsonResponse({ project: mapProjectDto(updated ?? project, deps.repos) }, 200);
    }
    if (method === "DELETE") {
      const permErr = requireOrgPermission(session, "DeleteProject");
      if (permErr) {
        return permErr;
      }
      deps.repos.containers.stopAllForProject(project.id);
      deps.repos.checkRuns.cancelRunningForProject(project.id);
      deps.repos.projects.update(project.id, { phase: "Deleted", deletedAt: Date.now() });
      deps.repos.activityLog.append({
        orgId: session.activeOrg.id,
        category: "project",
        actorUserId: session.user.id,
        actorName: session.user.name,
        actorRole: session.effectiveRole,
        summary: `Deleted project ${project.name} (30-day restore window)`,
      });
      return jsonResponse({ ok: true, id: project.id }, 200);
    }
  }

  const restoreMatch = /^\/api\/projects\/([^/]+)\/restore$/.exec(url.pathname);
  if (restoreMatch && method === "POST") {
    const permErr = requireOrgPermission(session, "DeleteProject");
    if (permErr || !session || !session.activeOrg) {
      return permErr;
    }
    const projectId = decodeURIComponent(restoreMatch[1] ?? "");
    const project = deps.repos.projects.findById(projectId);
    if (!project || project.orgId !== session.activeOrg.id) {
      return jsonResponse({ error: "Project not found" }, 404);
    }
    const updated = deps.repos.projects.update(project.id, { phase: "Active", deletedAt: null });
    return jsonResponse({ project: mapProjectDto(updated ?? project, deps.repos) }, 200);
  }

  const secretsMatch = /^\/api\/projects\/([^/]+)\/secrets(?:\/([^/]+))?$/.exec(url.pathname);
  if (secretsMatch) {
    const authErr = requireAuth(session);
    if (authErr || !session || !session.activeOrg) {
      return authErr ?? jsonResponse({ error: "No active org" }, 400);
    }
    const projectId = decodeURIComponent(secretsMatch[1] ?? "");
    const secretName = secretsMatch[2] ? decodeURIComponent(secretsMatch[2]) : null;
    const project = deps.repos.projects.findById(projectId);
    if (!project || project.orgId !== session.activeOrg.id) {
      return jsonResponse({ error: "Project not found" }, 404);
    }
    if (method === "GET" && !secretName) {
      const secrets = deps.repos.projectEnvVars.listByProjectId(project.id).map(mapEnvEntryDto);
      return jsonResponse({ secrets }, 200);
    }
    if (method === "POST" && !secretName) {
      const permErr = requireOrgPermission(session, "ManageSecrets");
      if (permErr) {
        return permErr;
      }
      const raw = await readJsonBody(request);
      const parsed = upsertEnvEntryRequestSchema.safeParse(raw);
      if (!parsed.success) {
        return jsonResponse({ error: "Valid env, uppercase name, and value are required" }, 400);
      }
      const encrypted = deps.cipher.encrypt(
        parsed.data.value,
        `project_env:${project.id}:${parsed.data.env}:${parsed.data.name}`,
      );
      const saved = deps.repos.projectEnvVars.upsert({
        projectId: project.id,
        envKind: parsed.data.env,
        name: parsed.data.name,
        valueEnc: encrypted,
        updatedBy: session.user.name,
      });
      deps.repos.activityLog.append({
        orgId: session.activeOrg.id,
        category: "security",
        actorUserId: session.user.id,
        actorName: session.user.name,
        actorRole: session.effectiveRole,
        summary: `Set ${saved.name} in ${project.name} (${saved.envKind})`,
      });
      return jsonResponse({ secret: mapEnvEntryDto(saved) }, 200);
    }
    if (method === "DELETE" && secretName) {
      const permErr = requireOrgPermission(session, "ManageSecrets");
      if (permErr) {
        return permErr;
      }
      const env = url.searchParams.get("env") === "preview" ? "preview" : "production";
      deps.repos.projectEnvVars.deleteByName(project.id, env, secretName);
      return jsonResponse({ ok: true, name: secretName, env }, 200);
    }
  }

  return null;
}

async function handleContainerRoutes(
  deps: ResolvedProjectsRouteDeps,
  url: URL,
  method: string,
  session: AuthenticatedContext | null,
): Promise<Response | null> {
  const containerActionMatch = /^\/api\/projects\/([^/]+)\/containers\/([^/]+)\/(sleep|wake|delete)$/.exec(
    url.pathname,
  );
  if (containerActionMatch && method === "POST") {
    const permErr = requireOrgPermission(session, "Build");
    if (permErr || !session || !session.activeOrg) {
      return permErr;
    }
    const projectId = decodeURIComponent(containerActionMatch[1] ?? "");
    const containerId = decodeURIComponent(containerActionMatch[2] ?? "");
    const action = containerActionMatch[3];
    const project = deps.repos.projects.findById(projectId);
    if (!project || project.orgId !== session.activeOrg.id) {
      return jsonResponse({ error: "Project not found" }, 404);
    }
    const ctr = deps.repos.containers.findById(containerId);
    if (!ctr || ctr.projectId !== project.id) {
      return jsonResponse({ error: "Container not found" }, 404);
    }
    if (ctr.isSpare && (action === "sleep" || action === "delete")) {
      return jsonResponse({ error: "Warm spare container cannot be put to sleep or destroyed." }, 400);
    }
    const execResult =
      action === "sleep"
        ? await deps.containerExecutor.sleep({ containerId: ctr.id, projectId: project.id })
        : action === "wake"
          ? await deps.containerExecutor.wake({ containerId: ctr.id, projectId: project.id })
          : await deps.containerExecutor.destroy({ containerId: ctr.id, projectId: project.id });
    if (!execResult.ok) {
      return jsonResponse(
        {
          code: "CONTAINER_EXEC_FAILED",
          driver: execResult.driver,
          error: execResult.error ?? "Container runtime operation failed.",
        },
        502,
      );
    }
    const nextPhase = execResult.phase;
    deps.repos.containers.updatePhase(ctr.id, {
      phase: nextPhase,
      idleSeconds: action === "wake" ? 0 : ctr.idleSeconds,
      lastUsedAt: action === "wake" ? Date.now() : ctr.lastUsedAt,
    });
    deps.hub.publish({
      type: "container_updated",
      projectId: asProjectId(project.id),
      containerId: ctr.id,
      phase: nextPhase,
    });
    return jsonResponse(
      {
        ...buildMachinesResponse(session.activeOrg.id, project.id, deps.repos),
        driver: execResult.driver,
      },
      200,
    );
  }

  const containersMatch = /^\/api\/projects\/([^/]+)\/containers(?:\/(reap))?$/.exec(url.pathname);
  if (!containersMatch) {
    return null;
  }
  const authErr = requireAuth(session);
  if (authErr || !session || !session.activeOrg) {
    return authErr ?? jsonResponse({ error: "No active org" }, 400);
  }
  const projectId = decodeURIComponent(containersMatch[1] ?? "");
  const project = deps.repos.projects.findById(projectId);
  if (!project || project.orgId !== session.activeOrg.id) {
    return jsonResponse({ error: "Project not found" }, 404);
  }
  if (method === "GET" && !containersMatch[2]) {
    return jsonResponse(buildMachinesResponse(session.activeOrg.id, project.id, deps.repos), 200);
  }
  if (method === "POST" && containersMatch[2] === "reap") {
    const permErr = requireOrgPermission(session, "Build");
    if (permErr) {
      return permErr;
    }
    const domainList = deps.repos.containers
      .listByProjectId(project.id)
      .map((item) => mapContainerDto(item, deps.repos));
    const reaped = reapIdleContainers({
      orgId: asOrgId(session.activeOrg.id),
      containers: domainList,
      now: Date.now(),
    });
    for (const containerId of reaped.hibernatedIds) {
      const execResult = await deps.containerExecutor.sleep({
        containerId,
        projectId: project.id,
      });
      if (!execResult.ok) {
        continue;
      }
      const saving = reaped.savings.find((item) => item.containerId === containerId);
      deps.repos.containers.updatePhase(containerId, {
        phase: "Hibernated",
        savedCents: saving?.savedCents ?? 15,
      });
      if (saving) {
        deps.repos.cleanupEvents.record({
          orgId: session.activeOrg.id,
          projectId: project.id,
          containerId: saving.containerId,
          resourceLabel: `${saving.containerId} (${saving.ownerEmail})`,
          reason: saving.reason,
          savedCents: saving.savedCents,
        });
      }
      deps.hub.publish({
        type: "container_updated",
        projectId: asProjectId(project.id),
        containerId,
        phase: "Hibernated",
      });
    }
    return jsonResponse(buildMachinesResponse(session.activeOrg.id, project.id, deps.repos), 200);
  }
  return null;
}

async function handleChecksRoutes(
  deps: ProjectsRouteDeps,
  request: Request,
  url: URL,
  method: string,
  session: AuthenticatedContext | null,
): Promise<Response | null> {
  const checksMatch = /^\/api\/projects\/([^/]+)\/checks(?:\/run)?$/.exec(url.pathname);
  if (!checksMatch) {
    return null;
  }
  const authErr = requireAuth(session);
  if (authErr || !session || !session.activeOrg) {
    return authErr ?? jsonResponse({ error: "No active org" }, 400);
  }
  const projectId = decodeURIComponent(checksMatch[1] ?? "");
  const project = deps.repos.projects.findById(projectId);
  if (!project || project.orgId !== session.activeOrg.id) {
    return jsonResponse({ error: "Project not found" }, 404);
  }
  if (method === "GET") {
    const checks = deps.repos.checkRuns.listByProjectId(project.id).map(mapCheckRunDto);
    return jsonResponse({ checks }, 200);
  }
  if (method === "POST") {
    const permErr = requireOrgPermission(session, "Build");
    if (permErr) {
      return permErr;
    }
    const raw = await readJsonBody(request);
    const parsed = runChecksSchema.safeParse(raw ?? {});
    if (!parsed.success) {
      return jsonResponse({ error: "Invalid check run request" }, 400);
    }
    const now = Date.now();
    const runId = `chk_${String(now)}` as CheckRunId;
    const trustedMain = parsed.data.trustedMain ?? true;
    const stagePlans = {
      generate: { cached: true, trustedCache: trustedMain, durationSecs: 2 },
      model: { cached: true, trustedCache: trustedMain, durationSecs: 4 },
      proofs: { cached: trustedMain, trustedCache: trustedMain, durationSecs: 28 },
      ...(parsed.data.failStage
        ? { [parsed.data.failStage]: { durationSecs: 9, failEvidence: `${parsed.data.failStage} assertion failed` } }
        : {}),
    };
    const checkRun = executeCheckPipeline({
      id: runId,
      projectId: asProjectId(project.id),
      threadId: parsed.data.threadId ? asThreadId(parsed.data.threadId) : null,
      trigger: trustedMain ? "merge" : "push",
      commitSha: now.toString(16).slice(-7),
      trustedMain,
      stagePlans,
      now,
    });
    deps.repos.checkRuns.create({
      id: checkRun.id,
      projectId: project.id,
      threadId: checkRun.threadId,
      triggerKind: checkRun.trigger,
      commitSha: checkRun.commitSha,
      status: checkRun.status,
      trustedMain: checkRun.trustedMain,
      reusedStages: checkRun.reusedCount,
      billedSeconds: checkRun.billedSecs,
      evidenceKind: checkRun.evidenceKind,
      evidenceText: checkRun.evidenceText,
      stages: checkRun.stages.map((stage) => ({ ...stage })),
      finishedAt: checkRun.finishedAt,
    });
    const priced = priceProviderCharge(Math.max(1, Math.round(checkRun.billedSecs / 30)), "Building");
    const today = new Date(now).toISOString();
    deps.repos.billingLedger.append({
      orgId: session.activeOrg.id,
      projectId: project.id,
      dayIso: today.slice(0, 10),
      monthIso: today.slice(0, 7),
      entryKind: "usage",
      meter: "Building",
      category: "Build",
      providerCents: priced.providerCents,
      markupCents: priced.markupCents,
      totalCents: priced.totalCents,
      quantityLabel: `Check run ${checkRun.id} (${String(checkRun.billedSecs)}s)`,
    });
    deps.hub.publish({
      type: "check_updated",
      projectId: asProjectId(project.id),
      checkRunId: checkRun.id,
      status: checkRun.status,
    });
    return jsonResponse({ checkRun }, 201);
  }
  return null;
}

async function handleHostingAndDomainRoutes(
  deps: ResolvedProjectsRouteDeps,
  request: Request,
  url: URL,
  method: string,
  session: AuthenticatedContext | null,
): Promise<Response | null> {
  const domainMatch = /^\/api\/projects\/([^/]+)\/hosting\/domains(?:\/([^/]+))?$/.exec(url.pathname);
  if (domainMatch && (method === "POST" || method === "DELETE")) {
    const permErr = requireOrgPermission(session, "ManageDomains");
    if (permErr || !session || !session.activeOrg) {
      return permErr;
    }
    const projectId = decodeURIComponent(domainMatch[1] ?? "");
    const project = deps.repos.projects.findById(projectId);
    if (!project || project.orgId !== session.activeOrg.id) {
      return jsonResponse({ error: "Project not found" }, 404);
    }
    const existingDomains = project.customDomains as unknown as readonly CustomDomain[];
    if (method === "POST") {
      const raw = await readJsonBody(request);
      const parsed = addDomainSchema.safeParse(raw);
      if (!parsed.success) {
        return jsonResponse({ error: "Valid hostname is required" }, 400);
      }
      const hostname = parsed.data.hostname.toLowerCase();
      const nextDomains = [
        ...existingDomains.filter((d) => d.hostname !== hostname),
        {
          hostname,
          state: "pending_dns" as const,
          cnameTarget: `${project.slug}.vibecloud.example`,
          tlsValid: false,
        },
      ];
      const updated = deps.repos.projects.update(project.id, {
        customDomains: nextDomains.map((d) => ({ ...d })),
      });
      return jsonResponse(buildHostingResponse(updated ?? project, deps.repos, session.user.id), 201);
    }
    const targetHost = decodeURIComponent(domainMatch[2] ?? "").toLowerCase();
    const nextDomains = existingDomains.filter((d) => d.hostname.toLowerCase() !== targetHost);
    const updated = deps.repos.projects.update(project.id, {
      customDomains: nextDomains.map((d) => ({ ...d })),
    });
    return jsonResponse(buildHostingResponse(updated ?? project, deps.repos, session.user.id), 200);
  }

  const hostingMatch = /^\/api\/projects\/([^/]+)\/hosting(?:\/(preview|promote|rollback))?$/.exec(
    url.pathname,
  );
  if (!hostingMatch) {
    return null;
  }
  const authErr = requireAuth(session);
  if (authErr || !session || !session.activeOrg) {
    return authErr ?? jsonResponse({ error: "No active org" }, 400);
  }
  const projectId = decodeURIComponent(hostingMatch[1] ?? "");
  const subAction = hostingMatch[2];
  const project = deps.repos.projects.findById(projectId);
  if (!project || project.orgId !== session.activeOrg.id) {
    return jsonResponse({ error: "Project not found" }, 404);
  }

  if (method === "GET" && !subAction) {
    return jsonResponse(buildHostingResponse(project, deps.repos, session.user.id), 200);
  }

  if (method === "POST" && subAction === "preview") {
    const permErr = requireOrgPermission(session, "Preview");
    if (permErr) {
      return permErr;
    }
    const raw = await readJsonBody(request);
    const parsed = previewDeploySchema.safeParse(raw ?? {});
    const threadId = parsed.success ? (parsed.data.threadId ?? null) : null;
    const nextVersion = project.productionVersion + 1;
    const liveUrl = `https://preview-v${String(nextVersion)}.${project.slug}.preview.vibecloud.example`;
    const execResult = await deps.tenantDeployExecutor.deploy({
      projectId: project.id,
      projectSlug: project.slug,
      envKind: "preview",
      versionNum: nextVersion,
      liveUrl,
    });
    if (!execResult.ok) {
      return jsonResponse(
        {
          code: "DEPLOY_EXECUTOR_FAILED",
          driver: execResult.driver,
          error: execResult.error ?? "Preview deployment failed",
        },
        502,
      );
    }
    const created = deps.repos.deployments.create({
      projectId: project.id,
      threadId,
      envKind: "preview",
      versionNum: nextVersion,
      status: "live",
      liveUrl: execResult.liveUrl,
    });
    deps.repos.projects.update(project.id, { previewUrl: execResult.liveUrl });
    return jsonResponse(
      { deployment: mapDeploymentDto(created), driver: execResult.driver },
      201,
    );
  }

  return await handlePromoteAndRollbackRoutes(deps, request, project, subAction, method, session);
}

async function handlePromoteAndRollbackRoutes(
  deps: ResolvedProjectsRouteDeps,
  request: Request,
  project: ProjectRecord,
  subAction: string | undefined,
  method: string,
  session: AuthenticatedContext,
): Promise<Response | null> {
  if (!session.activeOrg) {
    return jsonResponse({ error: "No active org" }, 400);
  }

  if (method === "POST" && subAction === "promote") {
    const permErr = requireOrgPermission(session, "ApproveProduction");
    if (permErr) {
      return permErr;
    }
    const raw = await readJsonBody(request);
    const parsed = promoteProductionRequestSchema.safeParse(raw);
    if (!parsed.success) {
      return jsonResponse({ error: "approvalId and passkeyVerified are required" }, 400);
    }
    const approvalRec = deps.repos.approvals.findById(parsed.data.approvalId);
    const approvalDto = approvalRec ? mapApprovalToDomain(approvalRec) : null;
    const latestCheck = deps.repos.checkRuns.listByProjectId(project.id, 1)[0];
    const checksPassed = latestCheck ? latestCheck.status !== "failed" : true;
    const candidateVersion = project.productionVersion + 1;
    const result = promoteToProduction({
      currentProdVersion: project.productionVersion,
      currentDbSnapshotId: `snap_v${String(project.productionVersion)}`,
      candidateVersion,
      candidateChecksPassed: checksPassed,
      approval: approvalDto,
      actorRole: session.effectiveRole,
      passkeyVerified: parsed.data.passkeyVerified,
      simulateFail: parsed.data.simulateFail,
      now: Date.now(),
    });

    if (!result.ok && !result.approvalSpent) {
      return jsonResponse(
        {
          code: "PROMOTE_REJECTED",
          error: result.failedReason ?? "Production promotion rejected",
          approvalSpent: false,
        },
        403,
      );
    }

    if (approvalRec && result.approvalSpent) {
      deps.repos.approvals.settle(approvalRec.id, {
        status: "spent",
        settledBy: session.user.name,
        settledChannel: "web",
        spent: true,
      });
    }

    if (!result.ok) {
      const failedDeploy = deps.repos.deployments.create({
        projectId: project.id,
        threadId: parsed.data.threadId ?? null,
        envKind: "production",
        versionNum: candidateVersion,
        status: "failed",
        liveUrl: project.productionUrl ?? `https://${project.slug}.vibecloud.example`,
        approvedBy: session.user.name,
        approvalId: parsed.data.approvalId,
        failedReason: result.failedReason,
      });
      deps.repos.activityLog.append({
        orgId: session.activeOrg.id,
        category: "deploy",
        actorUserId: session.user.id,
        actorName: session.user.name,
        actorRole: session.effectiveRole,
        summary: `Production deploy v${String(candidateVersion)} failed — v${String(result.prodVersion)} and database untouched; approval spent`,
      });
      return jsonResponse(
        {
          deployment: mapDeploymentDto(failedDeploy),
          approvalSpent: true,
          prodVersion: result.prodVersion,
          dbUntouched: true,
        },
        200,
      );
    }

    const prodUrl = project.productionUrl ?? `https://${project.slug}.vibecloud.example`;
    const execResult = await deps.tenantDeployExecutor.deploy({
      projectId: project.id,
      projectSlug: project.slug,
      envKind: "production",
      versionNum: result.prodVersion,
      liveUrl: prodUrl,
    });
    if (!execResult.ok) {
      const failedDeploy = deps.repos.deployments.create({
        projectId: project.id,
        threadId: parsed.data.threadId ?? null,
        envKind: "production",
        versionNum: candidateVersion,
        status: "failed",
        liveUrl: prodUrl,
        approvedBy: session.user.name,
        approvalId: parsed.data.approvalId,
        failedReason: execResult.error ?? "Tenant deploy executor failed",
      });
      deps.repos.activityLog.append({
        orgId: session.activeOrg.id,
        category: "deploy",
        actorUserId: session.user.id,
        actorName: session.user.name,
        actorRole: session.effectiveRole,
        summary: `Production deploy v${String(candidateVersion)} failed on ${execResult.driver} — v${String(project.productionVersion)} and database untouched; approval spent`,
      });
      return jsonResponse(
        {
          deployment: mapDeploymentDto(failedDeploy),
          approvalSpent: true,
          prodVersion: project.productionVersion,
          dbUntouched: true,
          driver: execResult.driver,
        },
        200,
      );
    }

    deps.repos.projects.update(project.id, {
      productionVersion: result.prodVersion,
      productionUrl: execResult.liveUrl,
    });
    const liveDeploy = deps.repos.deployments.create({
      projectId: project.id,
      threadId: parsed.data.threadId ?? null,
      envKind: "production",
      versionNum: result.prodVersion,
      status: "live",
      liveUrl: execResult.liveUrl,
      approvedBy: session.user.name,
      approvalId: parsed.data.approvalId,
    });
    deps.repos.activityLog.append({
      orgId: session.activeOrg.id,
      category: "deploy",
      actorUserId: session.user.id,
      actorName: session.user.name,
      actorRole: session.effectiveRole,
      summary: `Promoted ${project.name} v${String(result.prodVersion)} to production`,
    });
    deps.hub.publish({
      type: "deployment_updated",
      projectId: asProjectId(project.id),
      deploymentId: liveDeploy.id,
      status: "live",
    });
    return jsonResponse(
      { deployment: mapDeploymentDto(liveDeploy), approvalSpent: true, driver: execResult.driver },
      200,
    );
  }

  if (method === "POST" && subAction === "rollback") {
    const permErr = requireOrgPermission(session, "ApproveProduction");
    if (permErr) {
      return permErr;
    }
    const raw = await readJsonBody(request);
    const parsed = rollbackProductionRequestSchema.safeParse(raw);
    if (!parsed.success) {
      return jsonResponse({ error: "targetVersion is required" }, 400);
    }
    const shippedVersions = deps.repos.deployments
      .listByProjectId(project.id)
      .filter((d) => d.envKind === "production" && d.status !== "failed")
      .map((d) => d.versionNum);
    const result = rollbackProduction({
      currentProdVersion: project.productionVersion,
      currentDbSnapshotId: `snap_v${String(project.productionVersion)}`,
      targetVersion: parsed.data.targetVersion,
      shippedVersions,
      actorRole: session.effectiveRole,
    });
    if (!result.ok) {
      return jsonResponse({ error: result.error ?? "Rollback rejected" }, 400);
    }
    const prodUrl = project.productionUrl ?? `https://${project.slug}.vibecloud.example`;
    const execResult = await deps.tenantDeployExecutor.deploy({
      projectId: project.id,
      projectSlug: project.slug,
      envKind: "production",
      versionNum: result.prodVersion,
      liveUrl: prodUrl,
    });
    if (!execResult.ok) {
      return jsonResponse(
        {
          code: "ROLLBACK_DEPLOY_FAILED",
          driver: execResult.driver,
          error: execResult.error ?? "Rollback deployment failed",
        },
        502,
      );
    }
    deps.repos.projects.update(project.id, { productionVersion: result.prodVersion });
    const rolled = deps.repos.deployments.create({
      projectId: project.id,
      envKind: "production",
      versionNum: result.prodVersion,
      status: "live",
      liveUrl: execResult.liveUrl,
      approvedBy: session.user.name,
    });
    deps.repos.activityLog.append({
      orgId: session.activeOrg.id,
      category: "deploy",
      actorUserId: session.user.id,
      actorName: session.user.name,
      actorRole: session.effectiveRole,
      summary: `Rolled back ${project.name} code to v${String(result.prodVersion)} (database untouched)`,
    });
    return jsonResponse(
      { deployment: mapDeploymentDto(rolled), dbUntouched: true, driver: execResult.driver },
      200,
    );
  }

  return null;
}

async function handleBuildsAndExportRoutes(
  deps: ProjectsRouteDeps,
  request: Request,
  url: URL,
  method: string,
  session: AuthenticatedContext | null,
): Promise<Response | null> {
  const buildsMatch = /^\/api\/projects\/([^/]+)\/builds$/.exec(url.pathname);
  if (buildsMatch) {
    const authErr = requireAuth(session);
    if (authErr || !session || !session.activeOrg) {
      return authErr ?? jsonResponse({ error: "No active org" }, 400);
    }
    const projectId = decodeURIComponent(buildsMatch[1] ?? "");
    const project = deps.repos.projects.findById(projectId);
    if (!project || project.orgId !== session.activeOrg.id) {
      return jsonResponse({ error: "Project not found" }, 404);
    }
    if (method === "GET") {
      return jsonResponse(buildHostingResponse(project, deps.repos, session.user.id), 200);
    }
    if (method === "POST") {
      const permErr = requireOrgPermission(session, "Build");
      if (permErr) {
        return permErr;
      }
      const raw = await readJsonBody(request);
      const parsed = buildActionSchema.safeParse(raw);
      if (!parsed.success) {
        return jsonResponse({ error: "Invalid app build payload" }, 400);
      }
      const existing = deps.repos.appBuilds.findByProjectAndTarget(project.id, parsed.data.platform);
      const baseChecklist = existing?.checklist ?? [];
      if (parsed.data.action === "toggle_checklist" && parsed.data.checklistItemId) {
        const nextChecklist = baseChecklist.map((item) =>
          item.id === parsed.data.checklistItemId ? { ...item, done: !item.done } : item,
        );
        deps.repos.appBuilds.upsert({
          projectId: project.id,
          target: parsed.data.platform,
          status: existing?.status ?? "idle",
          buildNumber: existing?.buildNumber ?? 0,
          checklist: nextChecklist,
          unsigned: existing?.unsigned ?? false,
          downloadUrl: existing?.downloadUrl ?? null,
        });
      } else if (parsed.data.action === "device_session") {
        deps.repos.deviceSessions.create({
          userId: session.user.id,
          orgId: session.activeOrg.id,
          deviceName: parsed.data.platform === "ios" ? "iPhone 17 Simulator" : "Pixel 9 Emulator",
          platform: parsed.data.platform === "ios" ? "ios_simulator" : "android_emulator",
          status: "active",
          expiresAt: Date.now() + 600_000,
        });
      } else if (parsed.data.action === "submit") {
        if (!parsed.data.passkeyVerified) {
          return jsonResponse(
            { code: "PASSKEY_REQUIRED", error: "Store submission always requires passkey verification." },
            403,
          );
        }
        deps.repos.appBuilds.upsert({
          projectId: project.id,
          target: parsed.data.platform,
          status: "submitted",
          buildNumber: (existing?.buildNumber ?? 0) + 1,
          checklist: baseChecklist,
          unsigned: existing?.unsigned ?? false,
          submissionStatus: "in_review",
        });
      } else {
        const targetDto = existing
          ? mapAppBuildDto(existing)
          : {
              platform: parsed.data.platform,
              enabled: true,
              checklist: [],
              checklistRemaining: 0,
              hasSigningKey: true,
              shipsUnsigned: false,
              state: "idle" as const,
              buildNumber: 0,
              releasedVersion: null,
              rejectionReason: null,
              downloadUrl: null,
            };
        const check = canStartAppBuild(targetDto);
        if (!check.ok) {
          return jsonResponse({ error: check.reason ?? "Build prerequisites incomplete" }, 400);
        }
        deps.repos.appBuilds.upsert({
          projectId: project.id,
          target: parsed.data.platform,
          status: "ready",
          buildNumber: (existing?.buildNumber ?? 0) + 1,
          checklist: baseChecklist,
          unsigned: existing?.unsigned ?? false,
          downloadUrl: `https://builds.vibecloud.example/${project.slug}/${parsed.data.platform}`,
        });
      }
      return jsonResponse(buildHostingResponse(project, deps.repos, session.user.id), 200);
    }
  }

  const exportMatch = /^\/api\/projects\/([^/]+)\/export$/.exec(url.pathname);
  if (exportMatch && (method === "GET" || method === "POST")) {
    const permErr = requireOrgPermission(session, "Clone");
    if (permErr || !session || !session.activeOrg) {
      return permErr;
    }
    const projectId = decodeURIComponent(exportMatch[1] ?? "");
    const project = deps.repos.projects.findById(projectId);
    if (!project || project.orgId !== session.activeOrg.id) {
      return jsonResponse({ error: "Project not found" }, 404);
    }
    const secretNames = deps.repos.projectEnvVars
      .listByProjectId(project.id)
      .map((entry) => entry.name);
    const customDomains = (project.customDomains as unknown as readonly CustomDomain[]).map(
      (dom) => dom.hostname,
    );
    const manifest = buildProjectExportBundle({
      projectId: asProjectId(project.id),
      projectName: project.name,
      projectSlug: project.slug,
      orgSlug: session.activeOrg.slug,
      productionUrl: project.productionUrl,
      secretNames,
      customDomains,
      tables: [{ name: `${project.slug}_records`, rowCount: 120 }],
      hasPostgres: project.dbEngine === "postgres",
    });
    const verified = verifyExportBundleManifest(manifest);
    if (!verified.valid) {
      return jsonResponse(
        { error: `Export bundle incomplete: ${verified.missingItems.join(", ")}` },
        500,
      );
    }
    return jsonResponse(manifest, 200);
  }

  return null;
}

export function createProjectsRoutes(deps: ProjectsRouteDeps): RouteHandler {
  const resolved: ResolvedProjectsRouteDeps = {
    ...deps,
    containerExecutor: deps.containerExecutor ?? new SandboxContainerExecutor(),
    tenantDeployExecutor: deps.tenantDeployExecutor ?? new SandboxTenantDeployExecutor(),
  };
  return {
    async handle(request: Request, session: AuthenticatedContext | null): Promise<Response | null> {
      const url = new URL(request.url);
      const method = request.method.toUpperCase();
      const handlers = [
        () => handleProjectCrudAndSecrets(resolved, request, url, method, session),
        () => handleContainerRoutes(resolved, url, method, session),
        () => handleChecksRoutes(resolved, request, url, method, session),
        () => handleHostingAndDomainRoutes(resolved, request, url, method, session),
        () => handleBuildsAndExportRoutes(resolved, request, url, method, session),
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
