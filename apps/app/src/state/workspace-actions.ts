import type {
  AppBuildPlatform,
  CreateProjectRequest,
  CreateReviewPinRequest,
  ExportBundleManifest,
  ManagedBackendProvisionResult,
  Project,
  ReviewVerdictRequest,
  UpsertEnvEntryRequest,
} from "@repo/contracts";
import type { VibeCloudApiClient } from "../api/client.ts";
import type { RouteScreen } from "./routing.ts";
import { activeProjectOf, DEFAULT_PROJECT_DATA, type VibeCloudSnapshot } from "./types.ts";

export interface WorkspaceStoreAccess {
  getState(): VibeCloudSnapshot;
  setState(patch: Partial<VibeCloudSnapshot>): void;
  navigate(
    screen: RouteScreen,
    options?: { readonly sub?: string | null; readonly projectId?: string | null },
  ): void;
  refreshApprovals(): Promise<void>;
  refreshBilling(): Promise<void>;
}

function errMsg(err: unknown, fallback: string): string {
  return err instanceof Error && err.message ? err.message : fallback;
}

export async function loadProjectWorkspaceData(
  api: VibeCloudApiClient,
  store: WorkspaceStoreAccess,
  projectId: string,
): Promise<void> {
  const [chatRes, prdRes, checksRes, designRes, hostingRes, secretsRes, machinesRes, backendRes] =
    await Promise.allSettled([
      api.getProjectChat(projectId),
      api.getProjectPrd(projectId),
      api.getProjectChecks(projectId),
      api.getProjectDesign(projectId),
      api.getProjectHosting(projectId),
      api.getProjectSecrets(projectId),
      api.getProjectMachines(projectId),
      api.getProjectBackendOverview(projectId),
    ]);

  const prev = store.getState().projectData;
  const chat = chatRes.status === "fulfilled" ? chatRes.value : null;
  const design = designRes.status === "fulfilled" ? designRes.value : null;
  const hosting = hostingRes.status === "fulfilled" ? hostingRes.value : null;
  const machines = machinesRes.status === "fulfilled" ? machinesRes.value : null;
  const nextThreads = chat?.threads ?? prev.threads;
  const selectedThreadId =
    prev.selectedThreadId && nextThreads.some((t) => t.id === prev.selectedThreadId)
      ? prev.selectedThreadId
      : nextThreads[0]?.id ?? null;

  store.setState({
    projectData: {
      ...prev,
      threads: nextThreads,
      messages: chat?.messages ?? prev.messages,
      selectedThreadId,
      goal: chat ? chat.goal : prev.goal,
      running: chat?.running ?? prev.running,
      prd: prdRes.status === "fulfilled" ? prdRes.value : prev.prd,
      checks: checksRes.status === "fulfilled" ? checksRes.value : prev.checks,
      designVersions: design?.versions ?? prev.designVersions,
      designPins: design?.pins ?? prev.designPins,
      designReviewToken: design?.reviewToken ?? prev.designReviewToken,
      designShareEnabled: design?.shareEnabled ?? prev.designShareEnabled,
      designViews: design?.views ?? prev.designViews,
      deployments: hosting?.deployments ?? prev.deployments,
      domains: hosting?.domains ?? prev.domains,
      restorePoints: hosting?.restorePoints ?? prev.restorePoints,
      buildTargets: hosting?.targets ?? prev.buildTargets,
      deviceSessions: hosting?.deviceSessions ?? prev.deviceSessions,
      secrets: secretsRes.status === "fulfilled" ? secretsRes.value : prev.secrets,
      containers: machines?.containers ?? prev.containers,
      cleanupSavings: machines?.savings ?? prev.cleanupSavings,
      totalSavedCents: machines?.totalSavedCents ?? prev.totalSavedCents,
      backendOverview: backendRes.status === "fulfilled" ? backendRes.value : prev.backendOverview,
    },
  });
}

function createProjectLifecycleActions(api: VibeCloudApiClient, store: WorkspaceStoreAccess) {
  const selectProject = async (
    projectId: string,
    screen?: RouteScreen,
    sub?: string | null,
  ): Promise<void> => {
    store.setState({ activeProjectId: projectId, projectData: DEFAULT_PROJECT_DATA });
    if (screen) {
      store.navigate(screen, { projectId, sub: sub ?? null });
    }
    await loadProjectWorkspaceData(api, store, projectId);
  };

  return {
    selectProject,
    createProject: async (input: CreateProjectRequest): Promise<Project | null> => {
      store.setState({ busy: true, errorAlert: null });
      try {
        const project = await api.createProject(input);
        const projects = await api.listProjects();
        store.setState({
          projects,
          activeProjectId: project.id,
          homePrompt: "",
          busy: false,
          toast: `${project.name} created`,
        });
        store.navigate("chat", { projectId: project.id });
        await loadProjectWorkspaceData(api, store, project.id);
        return project;
      } catch (err) {
        store.setState({ busy: false, errorAlert: errMsg(err, "Could not create project") });
        return null;
      }
    },
    deleteProject: async (projectId: string): Promise<void> => {
      store.setState({ busy: true, errorAlert: null });
      try {
        await api.deleteProject(projectId);
        const [projects, deletedProjects] = await Promise.all([
          api.listProjects(),
          api.listDeletedProjects().catch(() => [] as readonly Project[]),
        ]);
        store.setState({
          projects,
          deletedProjects,
          activeProjectId: projects[0]?.id ?? null,
          busy: false,
          toast: "Project moved to Deleted (kept 30 days)",
        });
        store.navigate("projects");
      } catch (err) {
        store.setState({ busy: false, errorAlert: errMsg(err, "Could not delete project") });
      }
    },
    restoreProject: async (projectId: string): Promise<void> => {
      store.setState({ busy: true, errorAlert: null });
      try {
        const restored = await api.restoreProject(projectId);
        const [projects, deletedProjects] = await Promise.all([
          api.listProjects(),
          api.listDeletedProjects().catch(() => [] as readonly Project[]),
        ]);
        store.setState({
          projects,
          deletedProjects,
          activeProjectId: restored.id,
          busy: false,
          toast: `Restored ${restored.name}`,
        });
      } catch (err) {
        store.setState({ busy: false, errorAlert: errMsg(err, "Could not restore project") });
      }
    },
    updateProject: async (
      projectId: string,
      patch: {
        readonly name?: string;
        readonly autoMerge?: boolean;
        readonly maxParallel?: number;
        readonly mirroredRepo?: string | null;
      },
    ): Promise<void> => {
      store.setState({ busy: true, errorAlert: null });
      try {
        const updated = await api.updateProject(projectId, patch);
        const projects = store
          .getState()
          .projects.map((p) => (p.id === updated.id ? updated : p));
        store.setState({ projects, busy: false, toast: "Project settings saved" });
      } catch (err) {
        store.setState({ busy: false, errorAlert: errMsg(err, "Could not update project") });
      }
    },
    upsertProjectSecret: async (input: UpsertEnvEntryRequest): Promise<void> => {
      const project = activeProjectOf(store.getState());
      if (!project) return;
      store.setState({ busy: true, errorAlert: null });
      try {
        await api.upsertProjectSecret(project.id, input);
        const secrets = await api.getProjectSecrets(project.id);
        store.setState({
          projectData: { ...store.getState().projectData, secrets },
          busy: false,
          toast: `Saved encrypted secret ${input.name} (${input.env})`,
        });
      } catch (err) {
        store.setState({ busy: false, errorAlert: errMsg(err, "Could not save secret") });
      }
    },
    deleteProjectSecret: async (name: string, env: "preview" | "production"): Promise<void> => {
      const project = activeProjectOf(store.getState());
      if (!project) return;
      store.setState({ busy: true, errorAlert: null });
      try {
        await api.deleteProjectSecret(project.id, name, env);
        const secrets = await api.getProjectSecrets(project.id);
        store.setState({
          projectData: { ...store.getState().projectData, secrets },
          busy: false,
          toast: `Removed ${name} from ${env}`,
        });
      } catch (err) {
        store.setState({ busy: false, errorAlert: errMsg(err, "Could not delete secret") });
      }
    },
    reapContainers: async (explicitProjectId?: string): Promise<void> => {
      const projectId = explicitProjectId ?? activeProjectOf(store.getState())?.id;
      if (!projectId) return;
      store.setState({ busy: true, errorAlert: null });
      try {
        const machines = await api.reapProjectContainers(projectId);
        store.setState({
          projectData: {
            ...store.getState().projectData,
            containers: machines.containers,
            cleanupSavings: machines.savings,
            totalSavedCents: machines.totalSavedCents,
          },
          busy: false,
          toast: "Idle containers hibernated and savings logged",
        });
      } catch (err) {
        store.setState({ busy: false, errorAlert: errMsg(err, "Container sweep failed") });
      }
    },
  };
}

function createChatPrdDesignActions(api: VibeCloudApiClient, store: WorkspaceStoreAccess) {
  return {
    selectThread: (threadId: string | null) => {
      store.setState({
        projectData: { ...store.getState().projectData, selectedThreadId: threadId },
      });
    },
    sendChatAction: async (input: {
      readonly body: string;
      readonly mode: "plan" | "build";
      readonly threadId?: string;
      readonly action?: "message" | "swarm" | "rebase" | "merge" | "merge_all" | "retry" | "stop";
    }): Promise<void> => {
      const project = activeProjectOf(store.getState());
      if (!project) return;
      store.setState({ busy: true, errorAlert: null });
      try {
        const chat = await api.postProjectChat(project.id, input);
        const cur = store.getState().projectData;
        store.setState({
          projectData: {
            ...cur,
            threads: chat.threads,
            messages: chat.messages,
            goal: chat.goal,
            running: chat.running,
            selectedThreadId: cur.selectedThreadId ?? chat.threads[0]?.id ?? null,
          },
          busy: false,
          toast:
            input.action === "rebase"
              ? "Thread rebased on main"
              : input.action === "merge" || input.action === "merge_all"
                ? "Merged ready thread(s)"
                : input.action === "swarm"
                  ? "Swarm goal started"
                  : null,
        });
      } catch (err) {
        store.setState({ busy: false, errorAlert: errMsg(err, "Chat action failed") });
      }
    },
    updatePrdSection: async (sectionId: string, bodyMd: string): Promise<void> => {
      const project = activeProjectOf(store.getState());
      if (!project) return;
      store.setState({ busy: true, errorAlert: null });
      try {
        const prd = await api.updatePrdSection(project.id, sectionId, bodyMd);
        store.setState({
          projectData: { ...store.getState().projectData, prd },
          busy: false,
          toast: "PRD section updated (linked stories marked for review)",
        });
      } catch (err) {
        store.setState({ busy: false, errorAlert: errMsg(err, "Could not save PRD section") });
      }
    },
    runChecks: async (input?: { readonly threadId?: string; readonly trustedMain?: boolean }): Promise<void> => {
      const project = activeProjectOf(store.getState());
      if (!project) return;
      store.setState({ busy: true, errorAlert: null });
      try {
        const run = await api.runProjectChecks(project.id, input);
        const checks = await api.getProjectChecks(project.id);
        store.setState({
          projectData: { ...store.getState().projectData, checks },
          busy: false,
          toast:
            run.status === "passed"
              ? `All 10 checks passed (${run.reusedCount} reused)`
              : `Check run ${run.status}`,
        });
        await store.refreshBilling();
      } catch (err) {
        store.setState({ busy: false, errorAlert: errMsg(err, "Could not start checks") });
      }
    },
    actDesign: async (input: {
      readonly action: "publish" | "toggle_share" | "send_to_agent" | "no_change";
      readonly summary?: string;
      readonly pinId?: string;
    }): Promise<void> => {
      const project = activeProjectOf(store.getState());
      if (!project) return;
      store.setState({ busy: true, errorAlert: null });
      try {
        const design = await api.actProjectDesign(project.id, input);
        store.setState({
          projectData: {
            ...store.getState().projectData,
            designVersions: design.versions,
            designPins: design.pins,
            designReviewToken: design.reviewToken,
            designShareEnabled: design.shareEnabled,
            designViews: design.views,
          },
          busy: false,
          toast:
            input.action === "publish"
              ? "Published new prototype version"
              : input.action === "send_to_agent"
                ? "Sent client comment to an agent thread"
                : "Design review updated",
        });
      } catch (err) {
        store.setState({ busy: false, errorAlert: errMsg(err, "Design action failed") });
      }
    },
    loadClientReview: async (token: string): Promise<void> => {
      store.setState({ busy: true, errorAlert: null });
      try {
        const bundle = await api.getClientReview(token);
        store.setState({ clientReview: bundle, busy: false });
      } catch (err) {
        store.setState({
          clientReview: null,
          busy: false,
          errorAlert: errMsg(err, "This review link has ended"),
        });
      }
    },
    postClientPin: async (token: string, input: CreateReviewPinRequest): Promise<void> => {
      store.setState({ busy: true, errorAlert: null });
      try {
        const bundle = await api.postClientReviewPin(token, input);
        store.setState({ clientReview: bundle, busy: false, toast: "Comment posted" });
      } catch (err) {
        store.setState({ busy: false, errorAlert: errMsg(err, "Could not post comment") });
      }
    },
    postClientVerdict: async (token: string, input: ReviewVerdictRequest): Promise<void> => {
      store.setState({ busy: true, errorAlert: null });
      try {
        const bundle = await api.postClientReviewVerdict(token, input);
        store.setState({
          clientReview: bundle,
          busy: false,
          toast:
            input.verdict === "approve"
              ? `You approved v${bundle.currentVersion.versionNum}`
              : "You asked for changes",
        });
      } catch (err) {
        store.setState({ busy: false, errorAlert: errMsg(err, "Could not record verdict") });
      }
    },
  };
}

function createShipActions(api: VibeCloudApiClient, store: WorkspaceStoreAccess) {
  return {
    deployPreview: async (threadId?: string): Promise<void> => {
      const project = activeProjectOf(store.getState());
      if (!project) return;
      store.setState({ busy: true, errorAlert: null });
      try {
        await api.deployPreview(project.id, threadId);
        const hosting = await api.getProjectHosting(project.id);
        store.setState({
          projectData: {
            ...store.getState().projectData,
            deployments: hosting.deployments,
          },
          busy: false,
          toast: "Preview deployed",
        });
      } catch (err) {
        store.setState({ busy: false, errorAlert: errMsg(err, "Preview deploy failed") });
      }
    },
    promoteProduction: async (input: {
      readonly threadId?: string;
      readonly approvalId: string;
      readonly passkeyVerified: boolean;
      readonly simulateFail?: boolean;
    }): Promise<void> => {
      const project = activeProjectOf(store.getState());
      if (!project) return;
      store.setState({ busy: true, errorAlert: null });
      try {
        const res = await api.promoteProduction(project.id, input);
        const hosting = await api.getProjectHosting(project.id);
        await store.refreshApprovals();
        store.setState({
          projectData: {
            ...store.getState().projectData,
            deployments: hosting.deployments,
            restorePoints: hosting.restorePoints,
          },
          busy: false,
          toast:
            res.deployment.status === "failed"
              ? "Production deploy failed — live production and database left untouched (approval spent)"
              : `Production v${res.deployment.version} is live`,
        });
      } catch (err) {
        await store.refreshApprovals();
        store.setState({ busy: false, errorAlert: errMsg(err, "Production promotion failed") });
      }
    },
    rollbackProduction: async (targetVersion: number): Promise<void> => {
      const project = activeProjectOf(store.getState());
      if (!project) return;
      store.setState({ busy: true, errorAlert: null });
      try {
        await api.rollbackProduction(project.id, { targetVersion });
        const hosting = await api.getProjectHosting(project.id);
        store.setState({
          projectData: { ...store.getState().projectData, deployments: hosting.deployments },
          busy: false,
          toast: `Rolled back web app to v${targetVersion} (database untouched)`,
        });
      } catch (err) {
        store.setState({ busy: false, errorAlert: errMsg(err, "Rollback failed") });
      }
    },
    triggerAppBuild: async (input: {
      readonly platform: AppBuildPlatform;
      readonly action: "build" | "submit" | "toggle_checklist" | "device_session";
      readonly checklistItemId?: string;
      readonly passkeyVerified?: boolean;
    }): Promise<void> => {
      const project = activeProjectOf(store.getState());
      if (!project) return;
      store.setState({ busy: true, errorAlert: null });
      try {
        const hosting = await api.triggerAppBuild(project.id, input);
        store.setState({
          projectData: {
            ...store.getState().projectData,
            buildTargets: hosting.targets,
            deviceSessions: hosting.deviceSessions,
          },
          busy: false,
          toast: `Updated ${input.platform} target`,
        });
      } catch (err) {
        store.setState({ busy: false, errorAlert: errMsg(err, "App build action failed") });
      }
    },
    exportProjectBundle: async (explicitProjectId?: string): Promise<ExportBundleManifest | null> => {
      const projectId = explicitProjectId ?? activeProjectOf(store.getState())?.id;
      if (!projectId) return null;
      store.setState({ busy: true, errorAlert: null });
      try {
        const bundle = await api.exportProjectBundle(projectId);
        store.setState({
          projectData: { ...store.getState().projectData, lastExport: bundle },
          busy: false,
          toast: `Export ready (${bundle.files.length} files, secrets omitted)`,
        });
        return bundle;
      } catch (err) {
        store.setState({ busy: false, errorAlert: errMsg(err, "Export failed") });
        return null;
      }
    },
    provisionProjectBackend: async (
      explicitProjectId?: string,
    ): Promise<ManagedBackendProvisionResult | null> => {
      const projectId = explicitProjectId ?? activeProjectOf(store.getState())?.id;
      if (!projectId) return null;
      store.setState({ busy: true, errorAlert: null });
      try {
        const provisioned = await api.provisionProjectBackend(projectId);
        const overview = await api.getProjectBackendOverview(projectId).catch(() => null);
        const prev = store.getState().projectData;
        store.setState({
          projectData: {
            ...prev,
            ...(overview ? { backendOverview: overview } : {}),
            lastProvisionedBackend: provisioned,
          },
          busy: false,
          toast: "Managed backend provisioned (VibeDB, VibeAuth, R2, VibeAI, VibeBilling)",
        });
        return provisioned;
      } catch (err) {
        store.setState({ busy: false, errorAlert: errMsg(err, "Backend provisioning failed") });
        return null;
      }
    },
  };
}

export function createWorkspaceActions(api: VibeCloudApiClient, store: WorkspaceStoreAccess) {
  return {
    ...createProjectLifecycleActions(api, store),
    ...createChatPrdDesignActions(api, store),
    ...createShipActions(api, store),
  };
}
