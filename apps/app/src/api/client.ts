import type {
  ActivityEntry,
  AgentVendor,
  AgentWay,
  AppBuildPlatform,
  AppBuildTarget,
  ApprovalItem,
  ApprovalKind,
  AuthMeResponse,
  BillingSummary,
  ChatMessage,
  ChatThread,
  CheckRun,
  CleanupSaving,
  ClientReviewBundle,
  ConnectedAgent,
  ContainerInstance,
  CreateInviteRequest,
  CreateProjectRequest,
  CreateReviewPinRequest,
  CustomDomain,
  DbRestorePoint,
  DealKey,
  Deployment,
  DesignVersion,
  DeviceSession,
  ExportBundleManifest,
  HealthResponse,
  Invite,
  IssueDealKeyRequest,
  ManagedBackendOverview,
  ManagedBackendProvisionResult,
  Member,
  NotificationChannel,
  NotificationPrefs,
  Org,
  PasskeyRecord,
  PrdSection,
  Project,
  ProjectEnvEntry,
  PromoteProductionRequest,
  ReviewPin,
  ReviewVerdictRequest,
  RollbackProductionRequest,
  RunningActivityItem,
  SessionInfo,
  StaffOrgRow,
  SwarmGoal,
  TopUpRequest,
  UpdateAutoTopUpRequest,
  UpdateBillingCapRequest,
  UpsertEnvEntryRequest,
} from "@repo/contracts";
import { requestJson, unwrapArray, unwrapObject } from "./http.ts";

export { ApiHttpError } from "./http.ts";

export interface OrgDetailsResponse {
  readonly org: Org;
  readonly members: readonly Member[];
  readonly invites: readonly Invite[];
  readonly activity: readonly ActivityEntry[];
}

export interface ProjectChatResponse {
  readonly threads: readonly ChatThread[];
  readonly messages: readonly ChatMessage[];
  readonly goal: SwarmGoal | null;
  readonly running: readonly RunningActivityItem[];
}

export interface ProjectDesignResponse {
  readonly versions: readonly DesignVersion[];
  readonly pins: readonly ReviewPin[];
  readonly reviewToken: string;
  readonly shareEnabled: boolean;
  readonly views: number;
}

export interface ProjectHostingResponse {
  readonly deployments: readonly Deployment[];
  readonly domains: readonly CustomDomain[];
  readonly restorePoints: readonly DbRestorePoint[];
  readonly targets: readonly AppBuildTarget[];
  readonly deviceSessions: readonly DeviceSession[];
}

export interface ProjectMachinesResponse {
  readonly containers: readonly ContainerInstance[];
  readonly savings: readonly CleanupSaving[];
  readonly totalSavedCents: number;
}

export interface AdminOverviewResponse {
  readonly orgs: readonly StaffOrgRow[];
  readonly dealKeys: readonly DealKey[];
  readonly cleanup: readonly CleanupSaving[];
}

export interface PrefsResponse {
  readonly prefs: NotificationPrefs;
  readonly passkeys: readonly PasskeyRecord[];
  readonly sessions: readonly SessionInfo[];
}

export interface VibeCloudApiClient {
  getHealth(): Promise<HealthResponse | null>;
  getAuthMe(): Promise<AuthMeResponse>;
  startDemoSession(): Promise<AuthMeResponse>;
  switchDemoRole(role: "Owner" | "Admin" | "Developer" | "Billing" | "Staff"): Promise<AuthMeResponse>;
  sendMagicLink(email: string): Promise<{ readonly sent: boolean; readonly token?: string }>;
  verifyMagicLink(token: string): Promise<AuthMeResponse>;
  verifyPasskey(credId?: string): Promise<AuthMeResponse>;
  registerPasskey(label: string): Promise<PasskeyRecord>;
  logout(): Promise<void>;
  confirmDeviceCode(userCode: string, agent?: AgentVendor): Promise<{ readonly ok: boolean; readonly message: string }>;
  getOrgDetails(options?: { readonly includeActivity?: boolean }): Promise<OrgDetailsResponse>;
  inviteMember(input: CreateInviteRequest): Promise<Invite>;
  updateMemberRole(userId: string, role: CreateInviteRequest["role"]): Promise<Member>;
  removeMember(userId: string): Promise<{ readonly stoppedContainers: number; readonly revokedSessions: number }>;
  getPrefs(): Promise<PrefsResponse>;
  updatePrefs(patch: Partial<NotificationPrefs>): Promise<NotificationPrefs>;
  pairChannel(channel: NotificationChannel, targetAddress: string): Promise<NotificationPrefs>;
  getBillingSummary(): Promise<BillingSummary>;
  topUpWallet(input: TopUpRequest): Promise<BillingSummary>;
  updateAutoTopUp(input: UpdateAutoTopUpRequest): Promise<BillingSummary>;
  updateBillingCap(input: UpdateBillingCapRequest): Promise<BillingSummary>;
  refundPaidBalance(): Promise<BillingSummary>;
  redeemDealKey(code: string): Promise<BillingSummary>;
  removeDealKey(): Promise<BillingSummary>;
  listProjects(): Promise<readonly Project[]>;
  listDeletedProjects(): Promise<readonly Project[]>;
  createProject(input: CreateProjectRequest): Promise<Project>;
  deleteProject(projectId: string): Promise<void>;
  restoreProject(projectId: string): Promise<Project>;
  updateProject(projectId: string, patch: { readonly name?: string; readonly autoMerge?: boolean; readonly maxParallel?: number; readonly mirroredRepo?: string | null }): Promise<Project>;
  getProjectSecrets(projectId: string): Promise<readonly ProjectEnvEntry[]>;
  upsertProjectSecret(projectId: string, input: UpsertEnvEntryRequest): Promise<ProjectEnvEntry>;
  deleteProjectSecret(projectId: string, name: string, env: "preview" | "production"): Promise<void>;
  getProjectMachines(projectId: string): Promise<ProjectMachinesResponse>;
  reapProjectContainers(projectId: string): Promise<ProjectMachinesResponse>;
  getProjectChat(projectId: string): Promise<ProjectChatResponse>;
  postProjectChat(projectId: string, input: { readonly body: string; readonly mode: "plan" | "build"; readonly threadId?: string; readonly action?: "message" | "swarm" | "rebase" | "merge" | "merge_all" | "retry" | "stop" }): Promise<ProjectChatResponse>;
  getProjectPrd(projectId: string): Promise<readonly PrdSection[]>;
  updatePrdSection(projectId: string, sectionId: string, bodyMd: string): Promise<readonly PrdSection[]>;
  getProjectChecks(projectId: string): Promise<readonly CheckRun[]>;
  runProjectChecks(projectId: string, input?: { readonly threadId?: string; readonly trustedMain?: boolean }): Promise<CheckRun>;
  getProjectDesign(projectId: string): Promise<ProjectDesignResponse>;
  actProjectDesign(projectId: string, input: { readonly action: "publish" | "toggle_share" | "send_to_agent" | "no_change"; readonly summary?: string; readonly pinId?: string }): Promise<ProjectDesignResponse>;
  getClientReview(token: string): Promise<ClientReviewBundle>;
  postClientReviewPin(token: string, input: CreateReviewPinRequest): Promise<ClientReviewBundle>;
  postClientReviewVerdict(token: string, input: ReviewVerdictRequest): Promise<ClientReviewBundle>;
  getProjectHosting(projectId: string): Promise<ProjectHostingResponse>;
  getProjectBackendOverview(projectId: string): Promise<ManagedBackendOverview>;
  provisionProjectBackend(projectId: string): Promise<ManagedBackendProvisionResult>;
  deployPreview(projectId: string, threadId?: string): Promise<Deployment>;
  promoteProduction(projectId: string, input: PromoteProductionRequest): Promise<{ readonly deployment: Deployment; readonly approvalSpent: boolean }>;
  rollbackProduction(projectId: string, input: RollbackProductionRequest): Promise<Deployment>;
  triggerAppBuild(projectId: string, input: { readonly platform: AppBuildPlatform; readonly action: "build" | "submit" | "toggle_checklist" | "device_session"; readonly checklistItemId?: string; readonly passkeyVerified?: boolean }): Promise<ProjectHostingResponse>;
  exportProjectBundle(projectId: string): Promise<ExportBundleManifest>;
  listAgents(): Promise<readonly ConnectedAgent[]>;
  connectAgent(input: { readonly vendor: AgentVendor; readonly way: AgentWay; readonly label: string; readonly deviceName?: string; readonly keyCapCents?: number }): Promise<readonly ConnectedAgent[]>;
  updateAgent(agentId: string, patch: { readonly failoverOrder?: number; readonly keyCapCents?: number; readonly active?: boolean }): Promise<readonly ConnectedAgent[]>;
  disconnectAgent(agentId: string): Promise<readonly ConnectedAgent[]>;
  listApprovals(): Promise<readonly ApprovalItem[]>;
  requestApproval(input: { readonly projectId: string; readonly kind: ApprovalKind; readonly title: string; readonly detail: string; readonly cents?: number }): Promise<ApprovalItem>;
  decideApproval(approvalId: string, decision: "approve" | "reject", passkeyVerified: boolean): Promise<ApprovalItem>;
  getAdminOverview(): Promise<AdminOverviewResponse>;
  suspendOrg(orgId: string, reason?: string): Promise<StaffOrgRow>;
  reinstateOrg(orgId: string): Promise<StaffOrgRow>;
  enterSupportView(orgId: string): Promise<{ readonly ok: boolean; readonly orgId: string }>;
  issueDealKey(input: IssueDealKeyRequest): Promise<DealKey>;
  revokeDealKey(code: string): Promise<DealKey>;
  reapGlobalCleanup(): Promise<readonly CleanupSaving[]>;
}

function createAuthOrgBillingApi(fetchFn: typeof fetch) {
  return {
    getHealth: async (): Promise<HealthResponse | null> => {
      try {
        return await requestJson<HealthResponse>(fetchFn, "/api/health");
      } catch {
        return null;
      }
    },
    getAuthMe: () => requestJson<AuthMeResponse>(fetchFn, "/api/auth/me"),
    startDemoSession: () => requestJson<AuthMeResponse>(fetchFn, "/api/auth/demo", { method: "POST" }),
    switchDemoRole: (role: "Owner" | "Admin" | "Developer" | "Billing" | "Staff") =>
      requestJson<AuthMeResponse>(fetchFn, "/api/auth/demo/role", {
        method: "POST",
        body: JSON.stringify({ role }),
      }),
    sendMagicLink: (email: string) =>
      requestJson<{ readonly sent: boolean; readonly token?: string }>(fetchFn, "/api/auth/magic-link", {
        method: "POST",
        body: JSON.stringify({ email }),
      }),
    verifyMagicLink: (token: string) =>
      requestJson<AuthMeResponse>(fetchFn, "/api/auth/magic-link/verify", {
        method: "POST",
        body: JSON.stringify({ token }),
      }),
    verifyPasskey: (credId?: string) =>
      requestJson<AuthMeResponse>(fetchFn, "/api/auth/passkey/verify", {
        method: "POST",
        body: JSON.stringify(credId ? { credId } : {}),
      }),
    registerPasskey: async (label: string) => {
      const data = await requestJson<unknown>(fetchFn, "/api/auth/passkey/register", {
        method: "POST",
        body: JSON.stringify({ label }),
      });
      return unwrapObject<PasskeyRecord>(data, "passkey");
    },
    logout: () => requestJson<void>(fetchFn, "/api/auth/logout", { method: "POST" }),
    confirmDeviceCode: (userCode: string, agent?: AgentVendor) =>
      requestJson<{ readonly ok: boolean; readonly message: string }>(fetchFn, "/api/device/confirm", {
        method: "POST",
        body: JSON.stringify({ userCode, ...(agent ? { agent } : {}) }),
      }),
    getOrgDetails: async (options?: { readonly includeActivity?: boolean }): Promise<OrgDetailsResponse> => {
      const includeActivity = options?.includeActivity !== false;
      const [orgRaw, membersRaw, activityRaw] = await Promise.all([
        requestJson<unknown>(fetchFn, "/api/org"),
        requestJson<unknown>(fetchFn, "/api/org/members"),
        includeActivity
          ? requestJson<unknown>(fetchFn, "/api/org/activity")
          : Promise.resolve({ activity: [] }),
      ]);
      return {
        org: unwrapObject<Org>(orgRaw, "org"),
        members: unwrapArray<Member>(membersRaw, "members"),
        invites: unwrapArray<Invite>(membersRaw, "invites"),
        activity: unwrapArray<ActivityEntry>(activityRaw, "activity"),
      };
    },
    inviteMember: async (input: CreateInviteRequest) => {
      const data = await requestJson<unknown>(fetchFn, "/api/org/invites", {
        method: "POST",
        body: JSON.stringify(input),
      });
      return unwrapObject<Invite>(data, "invite");
    },
    updateMemberRole: async (userId: string, role: CreateInviteRequest["role"]) => {
      const data = await requestJson<unknown>(fetchFn, `/api/org/members/${encodeURIComponent(userId)}`, {
        method: "PATCH",
        body: JSON.stringify({ role }),
      });
      return unwrapObject<Member>(data, "member");
    },
    removeMember: (userId: string) =>
      requestJson<{ readonly stoppedContainers: number; readonly revokedSessions: number }>(
        fetchFn,
        `/api/org/members/${encodeURIComponent(userId)}`,
        { method: "DELETE" },
      ),
    getPrefs: () => requestJson<PrefsResponse>(fetchFn, "/api/prefs"),
    updatePrefs: async (patch: Partial<NotificationPrefs>) => {
      const data = await requestJson<unknown>(fetchFn, "/api/prefs", {
        method: "PATCH",
        body: JSON.stringify(patch),
      });
      return unwrapObject<NotificationPrefs>(data, "prefs");
    },
    pairChannel: async (channel: NotificationChannel, targetAddress: string) => {
      const data = await requestJson<unknown>(fetchFn, "/api/prefs", {
        method: "PATCH",
        body: JSON.stringify({ pairChannel: { channel, targetAddress } }),
      });
      return unwrapObject<NotificationPrefs>(data, "prefs");
    },
    getBillingSummary: () => requestJson<BillingSummary>(fetchFn, "/api/billing/summary"),
    topUpWallet: (input: TopUpRequest) =>
      requestJson<BillingSummary>(fetchFn, "/api/billing/topup", {
        method: "POST",
        body: JSON.stringify(input),
      }),
    updateAutoTopUp: (input: UpdateAutoTopUpRequest) =>
      requestJson<BillingSummary>(fetchFn, "/api/billing/auto-topup", {
        method: "POST",
        body: JSON.stringify(input),
      }),
    updateBillingCap: (input: UpdateBillingCapRequest) =>
      requestJson<BillingSummary>(fetchFn, "/api/billing/cap", {
        method: "POST",
        body: JSON.stringify(input),
      }),
    refundPaidBalance: () =>
      requestJson<BillingSummary>(fetchFn, "/api/billing/refund", { method: "POST" }),
    redeemDealKey: (code: string) =>
      requestJson<BillingSummary>(fetchFn, "/api/billing/deal-key/redeem", {
        method: "POST",
        body: JSON.stringify({ code }),
      }),
    removeDealKey: () =>
      requestJson<BillingSummary>(fetchFn, "/api/billing/deal-key/redeem", {
        method: "DELETE",
      }),
  };
}

function createProjectAndWorkspaceApi(fetchFn: typeof fetch) {
  return {
    listProjects: async () =>
      unwrapArray<Project>(await requestJson<unknown>(fetchFn, "/api/projects"), "projects"),
    listDeletedProjects: async () =>
      unwrapArray<Project>(await requestJson<unknown>(fetchFn, "/api/projects?deleted=1"), "deleted"),
    createProject: async (input: CreateProjectRequest) =>
      unwrapObject<Project>(
        await requestJson<unknown>(fetchFn, "/api/projects", {
          method: "POST",
          body: JSON.stringify(input),
        }),
        "project",
      ),
    deleteProject: (projectId: string) =>
      requestJson<void>(fetchFn, `/api/projects/${encodeURIComponent(projectId)}`, { method: "DELETE" }),
    restoreProject: async (projectId: string) =>
      unwrapObject<Project>(
        await requestJson<unknown>(fetchFn, `/api/projects/${encodeURIComponent(projectId)}/restore`, {
          method: "POST",
        }),
        "project",
      ),
    updateProject: async (
      projectId: string,
      patch: { readonly name?: string; readonly autoMerge?: boolean; readonly maxParallel?: number; readonly mirroredRepo?: string | null },
    ) =>
      unwrapObject<Project>(
        await requestJson<unknown>(fetchFn, `/api/projects/${encodeURIComponent(projectId)}`, {
          method: "PATCH",
          body: JSON.stringify(patch),
        }),
        "project",
      ),
    getProjectSecrets: async (projectId: string) =>
      unwrapArray<ProjectEnvEntry>(
        await requestJson<unknown>(fetchFn, `/api/projects/${encodeURIComponent(projectId)}/secrets`),
        "secrets",
      ),
    upsertProjectSecret: async (projectId: string, input: UpsertEnvEntryRequest) =>
      unwrapObject<ProjectEnvEntry>(
        await requestJson<unknown>(fetchFn, `/api/projects/${encodeURIComponent(projectId)}/secrets`, {
          method: "POST",
          body: JSON.stringify(input),
        }),
        "secret",
      ),
    deleteProjectSecret: (projectId: string, name: string, env: "preview" | "production") =>
      requestJson<void>(
        fetchFn,
        `/api/projects/${encodeURIComponent(projectId)}/secrets/${encodeURIComponent(name)}?env=${env}`,
        { method: "DELETE" },
      ),
    getProjectMachines: (projectId: string) =>
      requestJson<ProjectMachinesResponse>(
        fetchFn,
        `/api/projects/${encodeURIComponent(projectId)}/containers`,
      ),
    reapProjectContainers: (projectId: string) =>
      requestJson<ProjectMachinesResponse>(
        fetchFn,
        `/api/projects/${encodeURIComponent(projectId)}/containers/reap`,
        { method: "POST" },
      ),
    getProjectChat: (projectId: string) =>
      requestJson<ProjectChatResponse>(fetchFn, `/api/projects/${encodeURIComponent(projectId)}/chat`),
    postProjectChat: (
      projectId: string,
      input: { readonly body: string; readonly mode: "plan" | "build"; readonly threadId?: string; readonly action?: "message" | "swarm" | "rebase" | "merge" | "merge_all" | "retry" | "stop" },
    ) =>
      requestJson<ProjectChatResponse>(
        fetchFn,
        `/api/projects/${encodeURIComponent(projectId)}/chat`,
        { method: "POST", body: JSON.stringify(input) },
      ),
    getProjectPrd: async (projectId: string) =>
      unwrapArray<PrdSection>(
        await requestJson<unknown>(fetchFn, `/api/projects/${encodeURIComponent(projectId)}/prd`),
        "sections",
      ),
    updatePrdSection: async (projectId: string, sectionId: string, bodyMd: string) =>
      unwrapArray<PrdSection>(
        await requestJson<unknown>(fetchFn, `/api/projects/${encodeURIComponent(projectId)}/prd`, {
          method: "PATCH",
          body: JSON.stringify({ sectionId, bodyMd }),
        }),
        "sections",
      ),
    getProjectChecks: async (projectId: string) =>
      unwrapArray<CheckRun>(
        await requestJson<unknown>(fetchFn, `/api/projects/${encodeURIComponent(projectId)}/checks`),
        "checks",
      ),
    runProjectChecks: async (projectId: string, input?: { readonly threadId?: string; readonly trustedMain?: boolean }) =>
      unwrapObject<CheckRun>(
        await requestJson<unknown>(fetchFn, `/api/projects/${encodeURIComponent(projectId)}/checks`, {
          method: "POST",
          body: JSON.stringify(input ?? {}),
        }),
        "checkRun",
      ),
    getProjectDesign: (projectId: string) =>
      requestJson<ProjectDesignResponse>(
        fetchFn,
        `/api/projects/${encodeURIComponent(projectId)}/design`,
      ),
    actProjectDesign: (
      projectId: string,
      input: { readonly action: "publish" | "toggle_share" | "send_to_agent" | "no_change"; readonly summary?: string; readonly pinId?: string },
    ) =>
      requestJson<ProjectDesignResponse>(
        fetchFn,
        `/api/projects/${encodeURIComponent(projectId)}/design`,
        { method: "POST", body: JSON.stringify(input) },
      ),
    getClientReview: (token: string) =>
      requestJson<ClientReviewBundle>(fetchFn, `/api/review/${encodeURIComponent(token)}`),
    postClientReviewPin: (token: string, input: CreateReviewPinRequest) =>
      requestJson<ClientReviewBundle>(fetchFn, `/api/review/${encodeURIComponent(token)}/pins`, {
        method: "POST",
        body: JSON.stringify(input),
      }),
    postClientReviewVerdict: (token: string, input: ReviewVerdictRequest) =>
      requestJson<ClientReviewBundle>(fetchFn, `/api/review/${encodeURIComponent(token)}/verdict`, {
        method: "POST",
        body: JSON.stringify(input),
      }),
  };
}

function createShipAgentsAdminApi(fetchFn: typeof fetch) {
  return {
    getProjectHosting: (projectId: string) =>
      requestJson<ProjectHostingResponse>(
        fetchFn,
        `/api/projects/${encodeURIComponent(projectId)}/hosting`,
      ),
    getProjectBackendOverview: (projectId: string) =>
      requestJson<ManagedBackendOverview>(
        fetchFn,
        `/api/projects/${encodeURIComponent(projectId)}/backend/overview`,
      ),
    provisionProjectBackend: (projectId: string) =>
      requestJson<ManagedBackendProvisionResult>(
        fetchFn,
        `/api/projects/${encodeURIComponent(projectId)}/backend/provision`,
        { method: "POST" },
      ),
    deployPreview: async (projectId: string, threadId?: string) =>
      unwrapObject<Deployment>(
        await requestJson<unknown>(
          fetchFn,
          `/api/projects/${encodeURIComponent(projectId)}/hosting/preview`,
          { method: "POST", body: JSON.stringify(threadId ? { threadId } : {}) },
        ),
        "deployment",
      ),
    promoteProduction: (projectId: string, input: PromoteProductionRequest) =>
      requestJson<{ readonly deployment: Deployment; readonly approvalSpent: boolean }>(
        fetchFn,
        `/api/projects/${encodeURIComponent(projectId)}/hosting/promote`,
        { method: "POST", body: JSON.stringify(input) },
      ),
    rollbackProduction: async (projectId: string, input: RollbackProductionRequest) =>
      unwrapObject<Deployment>(
        await requestJson<unknown>(
          fetchFn,
          `/api/projects/${encodeURIComponent(projectId)}/hosting/rollback`,
          { method: "POST", body: JSON.stringify(input) },
        ),
        "deployment",
      ),
    triggerAppBuild: (
      projectId: string,
      input: { readonly platform: AppBuildPlatform; readonly action: "build" | "submit" | "toggle_checklist" | "device_session"; readonly checklistItemId?: string; readonly passkeyVerified?: boolean },
    ) =>
      requestJson<ProjectHostingResponse>(
        fetchFn,
        `/api/projects/${encodeURIComponent(projectId)}/builds`,
        { method: "POST", body: JSON.stringify(input) },
      ),
    exportProjectBundle: (projectId: string) =>
      requestJson<ExportBundleManifest>(
        fetchFn,
        `/api/projects/${encodeURIComponent(projectId)}/export`,
        { method: "POST" },
      ),
    listAgents: async () =>
      unwrapArray<ConnectedAgent>(await requestJson<unknown>(fetchFn, "/api/agents"), "agents"),
    connectAgent: async (input: { readonly vendor: AgentVendor; readonly way: AgentWay; readonly label: string; readonly deviceName?: string; readonly keyCapCents?: number }) =>
      unwrapArray<ConnectedAgent>(
        await requestJson<unknown>(fetchFn, "/api/agents", {
          method: "POST",
          body: JSON.stringify(input),
        }),
        "agents",
      ),
    updateAgent: async (agentId: string, patch: { readonly failoverOrder?: number; readonly keyCapCents?: number; readonly active?: boolean }) =>
      unwrapArray<ConnectedAgent>(
        await requestJson<unknown>(fetchFn, `/api/agents/${encodeURIComponent(agentId)}`, {
          method: "PATCH",
          body: JSON.stringify(patch),
        }),
        "agents",
      ),
    disconnectAgent: async (agentId: string) =>
      unwrapArray<ConnectedAgent>(
        await requestJson<unknown>(fetchFn, `/api/agents/${encodeURIComponent(agentId)}`, {
          method: "DELETE",
        }),
        "agents",
      ),
    listApprovals: async () =>
      unwrapArray<ApprovalItem>(await requestJson<unknown>(fetchFn, "/api/approvals"), "approvals"),
    requestApproval: async (input: { readonly projectId: string; readonly kind: ApprovalKind; readonly title: string; readonly detail: string; readonly cents?: number }) =>
      unwrapObject<ApprovalItem>(
        await requestJson<unknown>(fetchFn, "/api/approvals", {
          method: "POST",
          body: JSON.stringify(input),
        }),
        "approval",
      ),
    decideApproval: async (approvalId: string, decision: "approve" | "reject", passkeyVerified: boolean) =>
      unwrapObject<ApprovalItem>(
        await requestJson<unknown>(
          fetchFn,
          `/api/approvals/${encodeURIComponent(approvalId)}/${decision}`,
          { method: "POST", body: JSON.stringify({ passkeyVerified }) },
        ),
        "approval",
      ),
    getAdminOverview: async (): Promise<AdminOverviewResponse> => {
      const [orgsRaw, keysRaw, cleanupRaw] = await Promise.all([
        requestJson<unknown>(fetchFn, "/api/admin/orgs"),
        requestJson<unknown>(fetchFn, "/api/admin/keys"),
        requestJson<unknown>(fetchFn, "/api/admin/cleanup"),
      ]);
      return {
        orgs: unwrapArray<StaffOrgRow>(orgsRaw, "orgs"),
        dealKeys: unwrapArray<DealKey>(keysRaw, "dealKeys"),
        cleanup: unwrapArray<CleanupSaving>(cleanupRaw, "cleanup"),
      };
    },
    suspendOrg: async (orgId: string, reason?: string) =>
      unwrapObject<StaffOrgRow>(
        await requestJson<unknown>(fetchFn, "/api/admin/suspend", {
          method: "POST",
          body: JSON.stringify({ orgId, ...(reason ? { reason } : {}) }),
        }),
        "org",
      ),
    reinstateOrg: async (orgId: string) =>
      unwrapObject<StaffOrgRow>(
        await requestJson<unknown>(fetchFn, "/api/admin/reinstate", {
          method: "POST",
          body: JSON.stringify({ orgId }),
        }),
        "org",
      ),
    enterSupportView: (orgId: string) =>
      requestJson<{ readonly ok: boolean; readonly orgId: string }>(fetchFn, "/api/admin/support-view", {
        method: "POST",
        body: JSON.stringify({ orgId }),
      }),
    issueDealKey: async (input: IssueDealKeyRequest) =>
      unwrapObject<DealKey>(
        await requestJson<unknown>(fetchFn, "/api/admin/keys", {
          method: "POST",
          body: JSON.stringify(input),
        }),
        "dealKey",
      ),
    revokeDealKey: async (code: string) =>
      unwrapObject<DealKey>(
        await requestJson<unknown>(fetchFn, `/api/admin/keys/${encodeURIComponent(code)}/revoke`, {
          method: "POST",
        }),
        "dealKey",
      ),
    reapGlobalCleanup: async () =>
      unwrapArray<CleanupSaving>(
        await requestJson<unknown>(fetchFn, "/api/admin/cleanup", { method: "POST" }),
        "cleanup",
      ),
  };
}

export function createVibeCloudApiClient(fetchFn: typeof fetch = fetch): VibeCloudApiClient {
  return {
    ...createAuthOrgBillingApi(fetchFn),
    ...createProjectAndWorkspaceApi(fetchFn),
    ...createShipAgentsAdminApi(fetchFn),
  };
}
