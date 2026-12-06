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
  Permission,
  PrdSection,
  Project,
  ProjectEnvEntry,
  ReviewPin,
  ReviewVerdictRequest,
  Role,
  RunningActivityItem,
  SessionInfo,
  StaffOrgRow,
  SwarmGoal,
  TopUpRequest,
  UpdateAutoTopUpRequest,
  UpdateBillingCapRequest,
  UpsertEnvEntryRequest,
} from "@repo/contracts";
import type { ParsedRoute, RouteScreen } from "./routing.ts";

export type ThemePreference = "system" | "light" | "dark";
export type DrawerKind = "running" | "bell" | "rail" | null;

export interface PasskeyStepUpRequest {
  readonly title: string;
  readonly detail: string;
  readonly actionLabel: string;
  readonly onConfirm: (passkeyVerified: boolean) => Promise<void>;
}

export interface ProjectWorkspaceState {
  readonly threads: readonly ChatThread[];
  readonly messages: readonly ChatMessage[];
  readonly selectedThreadId: string | null;
  readonly goal: SwarmGoal | null;
  readonly running: readonly RunningActivityItem[];
  readonly prd: readonly PrdSection[];
  readonly checks: readonly CheckRun[];
  readonly designVersions: readonly DesignVersion[];
  readonly designPins: readonly ReviewPin[];
  readonly designReviewToken: string | null;
  readonly designShareEnabled: boolean;
  readonly designViews: number;
  readonly deployments: readonly Deployment[];
  readonly domains: readonly CustomDomain[];
  readonly restorePoints: readonly DbRestorePoint[];
  readonly buildTargets: readonly AppBuildTarget[];
  readonly deviceSessions: readonly DeviceSession[];
  readonly secrets: readonly ProjectEnvEntry[];
  readonly containers: readonly ContainerInstance[];
  readonly cleanupSavings: readonly CleanupSaving[];
  readonly totalSavedCents: number;
  readonly lastExport: ExportBundleManifest | null;
  readonly backendOverview: ManagedBackendOverview | null;
  readonly lastProvisionedBackend: ManagedBackendProvisionResult | null;
}

export interface VibeCloudSnapshot {
  readonly initialized: boolean;
  readonly busy: boolean;
  readonly route: ParsedRoute;
  readonly health: HealthResponse | null;
  readonly auth: AuthMeResponse;
  readonly homePrompt: string;
  readonly projects: readonly Project[];
  readonly deletedProjects: readonly Project[];
  readonly activeProjectId: string | null;
  readonly projectData: ProjectWorkspaceState;
  readonly billing: BillingSummary | null;
  readonly org: Org | null;
  readonly members: readonly Member[];
  readonly invites: readonly Invite[];
  readonly activity: readonly ActivityEntry[];
  readonly agents: readonly ConnectedAgent[];
  readonly approvals: readonly ApprovalItem[];
  readonly prefs: NotificationPrefs | null;
  readonly sessions: readonly SessionInfo[];
  readonly adminOrgs: readonly StaffOrgRow[];
  readonly adminDealKeys: readonly DealKey[];
  readonly adminCleanup: readonly CleanupSaving[];
  readonly clientReview: ClientReviewBundle | null;
  readonly reconnecting: boolean;
  readonly activeDrawer: DrawerKind;
  readonly passkeyModal: PasskeyStepUpRequest | null;
  readonly theme: ThemePreference;
  readonly resolvedTheme: "light" | "dark";
  readonly toast: string | null;
  readonly errorAlert: string | null;
}

export interface VibeCloudStore {
  readonly subscribe: (listener: () => void) => () => void;
  readonly getSnapshot: () => VibeCloudSnapshot;
  readonly hydrate: () => Promise<void>;
  readonly navigate: (
    screen: RouteScreen,
    options?: {
      readonly sub?: string | null;
      readonly token?: string | null;
      readonly projectId?: string | null;
      readonly params?: Readonly<Record<string, string>>;
    },
  ) => void;
  readonly setHomePrompt: (prompt: string) => void;
  readonly setTheme: (theme: ThemePreference) => void;
  readonly setDrawer: (drawer: DrawerKind) => void;
  readonly clearNotice: () => void;
  readonly setReconnecting: (reconnecting: boolean) => void;
  readonly openPasskeyStepUp: (req: PasskeyStepUpRequest) => void;
  readonly closePasskeyStepUp: () => void;
  readonly confirmPasskeyStepUp: () => Promise<void>;
  readonly startDemoSession: () => Promise<void>;
  readonly switchDemoRole: (role: "Owner" | "Admin" | "Developer" | "Billing" | "Staff") => Promise<void>;
  readonly sendMagicLink: (email: string) => Promise<{ readonly sent: boolean; readonly token?: string }>;
  readonly verifyMagicLink: (token: string) => Promise<void>;
  readonly signInWithPasskey: (credId?: string) => Promise<void>;
  readonly registerPasskey: (label: string) => Promise<void>;
  readonly logout: () => Promise<void>;
  readonly confirmDeviceCode: (userCode: string, agent?: AgentVendor) => Promise<{ readonly ok: boolean; readonly message: string }>;
  readonly refreshAll: () => Promise<void>;
  readonly selectProject: (projectId: string, screen?: RouteScreen, sub?: string | null) => Promise<void>;
  readonly createProject: (input: CreateProjectRequest) => Promise<Project | null>;
  readonly deleteProject: (projectId: string) => Promise<void>;
  readonly restoreProject: (projectId: string) => Promise<void>;
  readonly updateProject: (projectId: string, patch: { readonly name?: string; readonly autoMerge?: boolean; readonly maxParallel?: number; readonly mirroredRepo?: string | null }) => Promise<void>;
  readonly selectThread: (threadId: string | null) => void;
  readonly sendChatAction: (input: { readonly body: string; readonly mode: "plan" | "build"; readonly threadId?: string; readonly action?: "message" | "swarm" | "rebase" | "merge" | "merge_all" | "retry" | "stop" }) => Promise<void>;
  readonly updatePrdSection: (sectionId: string, bodyMd: string) => Promise<void>;
  readonly runChecks: (input?: { readonly threadId?: string; readonly trustedMain?: boolean }) => Promise<void>;
  readonly actDesign: (input: { readonly action: "publish" | "toggle_share" | "send_to_agent" | "no_change"; readonly summary?: string; readonly pinId?: string }) => Promise<void>;
  readonly loadClientReview: (token: string) => Promise<void>;
  readonly postClientPin: (token: string, input: CreateReviewPinRequest) => Promise<void>;
  readonly postClientVerdict: (token: string, input: ReviewVerdictRequest) => Promise<void>;
  readonly deployPreview: (threadId?: string) => Promise<void>;
  readonly promoteProduction: (input: { readonly threadId?: string; readonly approvalId: string; readonly passkeyVerified: boolean; readonly simulateFail?: boolean }) => Promise<void>;
  readonly rollbackProduction: (targetVersion: number) => Promise<void>;
  readonly triggerAppBuild: (input: { readonly platform: AppBuildPlatform; readonly action: "build" | "submit" | "toggle_checklist" | "device_session"; readonly checklistItemId?: string; readonly passkeyVerified?: boolean }) => Promise<void>;
  readonly exportProjectBundle: (projectId?: string) => Promise<ExportBundleManifest | null>;
  readonly provisionProjectBackend: (projectId?: string) => Promise<ManagedBackendProvisionResult | null>;
  readonly upsertProjectSecret: (input: UpsertEnvEntryRequest) => Promise<void>;
  readonly deleteProjectSecret: (name: string, env: "preview" | "production") => Promise<void>;
  readonly reapContainers: (projectId?: string) => Promise<void>;
  readonly refreshBilling: () => Promise<void>;
  readonly topUpWallet: (input: TopUpRequest) => Promise<void>;
  readonly updateAutoTopUp: (input: UpdateAutoTopUpRequest) => Promise<void>;
  readonly updateBillingCap: (input: UpdateBillingCapRequest) => Promise<void>;
  readonly refundPaidBalance: () => Promise<void>;
  readonly redeemDealKey: (code: string) => Promise<void>;
  readonly removeDealKey: () => Promise<void>;
  readonly refreshOrg: () => Promise<void>;
  readonly inviteMember: (input: CreateInviteRequest) => Promise<void>;
  readonly updateMemberRole: (userId: string, role: CreateInviteRequest["role"]) => Promise<void>;
  readonly removeMember: (userId: string) => Promise<void>;
  readonly refreshAgents: () => Promise<void>;
  readonly connectAgent: (input: { readonly vendor: AgentVendor; readonly way: AgentWay; readonly label: string; readonly deviceName?: string; readonly keyCapCents?: number }) => Promise<void>;
  readonly updateAgent: (agentId: string, patch: { readonly failoverOrder?: number; readonly keyCapCents?: number; readonly active?: boolean }) => Promise<void>;
  readonly disconnectAgent: (agentId: string) => Promise<void>;
  readonly refreshApprovals: () => Promise<void>;
  readonly requestApproval: (input: { readonly projectId: string; readonly kind: ApprovalKind; readonly title: string; readonly detail: string; readonly cents?: number }) => Promise<ApprovalItem | null>;
  readonly decideApproval: (approvalId: string, decision: "approve" | "reject", passkeyVerified: boolean) => Promise<void>;
  readonly refreshPrefs: () => Promise<void>;
  readonly updatePrefs: (patch: Partial<NotificationPrefs>) => Promise<void>;
  readonly pairChannel: (channel: NotificationChannel, targetAddress: string) => Promise<void>;
  readonly refreshAdmin: () => Promise<void>;
  readonly suspendOrg: (orgId: string, reason?: string) => Promise<void>;
  readonly reinstateOrg: (orgId: string) => Promise<void>;
  readonly enterSupportView: (orgId: string) => Promise<void>;
  readonly issueDealKey: (input: IssueDealKeyRequest) => Promise<void>;
  readonly revokeDealKey: (code: string) => Promise<void>;
  readonly reapGlobalCleanup: () => Promise<void>;
}

export interface ScreenProps {
  readonly snapshot: VibeCloudSnapshot;
  readonly store: VibeCloudStore;
}

export const DEFAULT_AUTH: AuthMeResponse = {
  authenticated: false,
  user: null,
  activeOrg: null,
  orgs: [],
  role: null,
  permissions: [],
  passkeys: [],
  supportViewOrgId: null,
  isDemo: false,
};

export const DEFAULT_PROJECT_DATA: ProjectWorkspaceState = {
  threads: [],
  messages: [],
  selectedThreadId: null,
  goal: null,
  running: [],
  prd: [],
  checks: [],
  designVersions: [],
  designPins: [],
  designReviewToken: null,
  designShareEnabled: true,
  designViews: 0,
  deployments: [],
  domains: [],
  restorePoints: [],
  buildTargets: [],
  deviceSessions: [],
  secrets: [],
  containers: [],
  cleanupSavings: [],
  totalSavedCents: 0,
  lastExport: null,
  backendOverview: null,
  lastProvisionedBackend: null,
};

const ROLE_DEFAULT_PERMS: Readonly<Record<Role, readonly Permission[]>> = {
  Owner: [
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
  ],
  Admin: [
    "ManageMembers",
    "ManageSecrets",
    "ManageDomains",
    "ApproveProduction",
    "DeleteProject",
    "Build",
    "Preview",
    "RequestProduction",
    "SeeUsage",
    "SeeInvoices",
    "Comment",
    "ReadRecord",
    "Clone",
  ],
  Developer: ["Build", "Preview", "RequestProduction", "Comment", "Clone"],
  Billing: ["SeeUsage", "ManageCards", "SeeInvoices", "SetCaps", "Clone"],
  Reviewer: ["Comment"],
};

export function mayPermission(snapshot: VibeCloudSnapshot, permission: Permission): boolean {
  const { auth } = snapshot;
  if (!auth.authenticated || !auth.role) return false;
  if (auth.permissions.length > 0) {
    return auth.permissions.includes(permission);
  }
  return ROLE_DEFAULT_PERMS[auth.role].includes(permission);
}

export function resolveProjectId(
  projects: readonly Project[],
  candidate: string | null | undefined,
): string | null {
  if (!candidate) return null;
  const match = projects.find((p) => p.id === candidate || p.slug === candidate);
  return match?.id ?? null;
}

export function activeProjectOf(snapshot: VibeCloudSnapshot): Project | null {
  if (snapshot.projects.length === 0) return null;
  const candidate = snapshot.activeProjectId ?? snapshot.route.projectId;
  if (candidate) {
    const match = snapshot.projects.find((p) => p.id === candidate || p.slug === candidate);
    if (match) return match;
  }
  return snapshot.projects[0] ?? null;
}
