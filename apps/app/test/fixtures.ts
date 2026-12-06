import {
  asApprovalId,
  asDealKeyCode,
  asOrgId,
  asProjectId,
  asReviewToken,
  asThreadId,
  asUserId,
  BILLING_CONSTANTS,
  type ActivityEntry,
  type ActivityId,
  type AgentAccountId,
  type AuthMeResponse,
  type BillingSummary,
  type CleanupSaving,
  type ClientReviewBundle,
  type ConnectedAgent,
  type ContainerId,
  type ContainerInstance,
  type DealKey,
  type Deployment,
  type DeploymentId,
  type DesignVersionId,
  type Invite,
  type InviteId,
  type Member,
  type MemberId,
  type NotificationPrefs,
  type Org,
  type PasskeyRecord,
  type Permission,
  type PinId,
  type Project,
  type ProjectEnvEntry,
  type Role,
  type StaffOrgRow,
} from "@repo/contracts";
import type { VibeCloudApiClient } from "../src/api/client.ts";

const ORG_TIDEWATER = asOrgId("org_tidewater");
const ORG_KITE = asOrgId("org_kite");
const PROJ_HARBOR = asProjectId("proj_harbor");
const USER_MARA = asUserId("usr_mara");
const USER_DEV = asUserId("usr_priya");
const NOW = 1_764_700_000_000;

const PERMS_BY_ROLE: Readonly<Record<Role, readonly Permission[]>> = {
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

export interface MockApiOptions {
  readonly authenticated?: boolean;
  readonly role?: Role;
  readonly isStaff?: boolean;
}

export interface MockApiHarness {
  readonly api: VibeCloudApiClient;
  readonly getState: () => {
    readonly billing: BillingSummary;
    readonly approvals: readonly { readonly id: string; readonly status: string }[];
    readonly deployments: readonly Deployment[];
    readonly activity: readonly ActivityEntry[];
    readonly secrets: readonly ProjectEnvEntry[];
  };
}

function makeSeedData(role: Role, isStaff: boolean) {
  const org: Org = {
    id: ORG_TIDEWATER,
    slug: "tidewater",
    name: "Tidewater Studio",
    phase: "Active",
    suspended: false,
    daysDeleted: 0,
    planName: "Builder",
    builderSeats: 3,
    createdAt: NOW - 86_400_000 * 60,
  };

  const passkeys: PasskeyRecord[] = [
    {
      id: "pk_1",
      userId: USER_MARA,
      label: "MacBook Pro Touch ID",
      credId: "cred_mara_mbp",
      createdAt: NOW - 86_400_000 * 20,
    },
  ];

  const projects: Project[] = [
    {
      id: PROJ_HARBOR,
      orgId: ORG_TIDEWATER,
      slug: "harbor-booking",
      short: "hb",
      name: "Harbor Booking",
      clientName: "Port of Astoria",
      phase: "Active",
      provisionedParts: 4,
      origin: "Prompted",
      autoMerge: false,
      maxParallel: 5,
      mirroredRepo: null,
      projectCapCents: 5000,
      projectSpentCents: 1840,
      url: "book.portofastoria.example",
      targets: ["web", "ios", "android"],
      runningCount: 1,
      waitingCount: 1,
      spine: {
        chat: { tone: "run", label: "1 running" },
        prd: { tone: "ok", label: "2 proved" },
        design: { tone: "wait", label: "1 open comment" },
        ship: { tone: "ok", label: "v41 live" },
      },
      deletedAt: null,
      daysLeft: null,
      createdAt: NOW - 86_400_000 * 30,
    },
  ];

  const billing: BillingSummary = {
    orgId: ORG_TIDEWATER,
    planName: "Builder",
    builderSeats: 3,
    monthlySeatFeeCents: BILLING_CONSTANTS.BUILDER_SEAT_CENTS,
    includedPerBuilderCents: BILLING_CONSTANTS.INCLUDED_PER_BUILDER_CENTS,
    wallet: {
      orgId: ORG_TIDEWATER,
      balanceCents: 4500,
      trialGranted: true,
      trialCents: 0,
      trialExpiresAt: null,
      includedCents: 1500,
      buildersPaidFor: 3,
      planDueCents: 0,
      planDeclined: false,
      spentCents: 1840,
      providerSpentCents: 1534,
      markupSpentCents: 306,
      millicentCarryover: 0,
      buildsPaused: false,
      emptySince: null,
      prodStoppedAt: null,
      cardLast4: "4242",
      activeDealKeyCode: null,
      updatedAt: NOW,
    },
    cap: {
      orgCapCents: 5000,
      orgSpentCents: 1840,
      alertLevel: 0,
      projectCaps: [
        {
          projectId: PROJ_HARBOR,
          projectName: "Harbor Booking",
          capCents: 5000,
          spentCents: 1840,
          paused: false,
        },
      ],
    },
    autoTopUp: {
      enabled: true,
      thresholdCents: BILLING_CONSTANTS.AUTO_TOPUP_THRESHOLD_CENTS,
      amountCents: BILLING_CONSTANTS.AUTO_TOPUP_AMOUNT_CENTS,
      lastDeclinedAt: null,
      declinedCount: 0,
    },
    activeDealKey: null,
    lines: [
      {
        id: "line_machines",
        orgId: ORG_TIDEWATER,
        projectId: PROJ_HARBOR,
        projectName: "Harbor Booking",
        dayIso: "2026-12-05",
        category: "Build",
        meter: "Building",
        label: "Machines (4 vCPU, 8 GB)",
        quantityLabel: "32.0 hours",
        providerCents: 1154,
        markupCents: 230,
        totalCents: 1384,
        createdAt: NOW - 3_600_000,
      },
      {
        id: "line_hosting",
        orgId: ORG_TIDEWATER,
        projectId: PROJ_HARBOR,
        projectName: "Harbor Booking",
        dayIso: "2026-12-05",
        category: "Run",
        meter: "Production",
        label: "Hosting & SQLite Durable Objects",
        quantityLabel: "1.2M requests",
        providerCents: 380,
        markupCents: 76,
        totalCents: 456,
        createdAt: NOW - 1_800_000,
      },
      {
        id: "line_own_agent",
        orgId: ORG_TIDEWATER,
        projectId: PROJ_HARBOR,
        projectName: "Harbor Booking",
        dayIso: "2026-12-05",
        category: "Think",
        meter: "OwnInference",
        label: "Claude Max (your subscription)",
        quantityLabel: "148 turns",
        providerCents: 0,
        markupCents: 0,
        totalCents: 0,
        createdAt: NOW - 600_000,
      },
    ],
    invoices: [],
    alerts: [],
    totalProviderCents: 1534,
    totalMarkupCents: 306,
    totalYouPayCents: 1840,
  };

  const members: Member[] = [
    {
      id: "mem_1" as MemberId,
      orgId: ORG_TIDEWATER,
      userId: USER_MARA,
      email: "mara@tidewater.example",
      name: "Mara Okafor",
      role: "Owner",
      seated: true,
      passkeyCount: 1,
      joinedAt: NOW - 86_400_000 * 60,
    },
    {
      id: "mem_2" as MemberId,
      orgId: ORG_TIDEWATER,
      userId: USER_DEV,
      email: "priya@tidewater.example",
      name: "Priya Raman",
      role: "Developer",
      seated: true,
      passkeyCount: 1,
      joinedAt: NOW - 86_400_000 * 30,
    },
  ];

  const invites: Invite[] = [];
  const activity: ActivityEntry[] = [
    {
      id: "act_1" as ActivityId,
      orgId: ORG_TIDEWATER,
      category: "deploy",
      actorName: "Mara Okafor",
      actorRole: "Owner",
      channel: "web",
      summary: "Deployed v41 of Harbor Booking to production",
      metadata: {},
      createdAt: NOW - 7_200_000,
    },
  ];

  const agents: ConnectedAgent[] = [
    {
      id: "ag_1" as AgentAccountId,
      userId: USER_MARA,
      orgId: ORG_TIDEWATER,
      vendor: "Claude",
      way: "local",
      label: "Claude Max",
      deviceName: "MacBook Pro",
      ownerEmail: "mara@tidewater.example",
      keyLast4: null,
      keySpendCents: 0,
      keyCapCents: 0,
      failoverOrder: 0,
      windows: [{ name: "5-hour window", usedRatio: 0.72, resetsMin: 120 }],
      active: true,
    },
  ];

  const deployments: Deployment[] = [
    {
      id: "dep_41" as DeploymentId,
      projectId: PROJ_HARBOR,
      threadId: asThreadId("t5"),
      branch: "main",
      env: "production",
      status: "live",
      version: 41,
      liveUrl: "book.portofastoria.example",
      approvedBy: "mara@tidewater.example",
      approvalId: "apr_41",
      failedReason: null,
      dbSnapshotId: "snap_41",
      createdAt: NOW - 7_200_000,
    },
  ];

  const approvals = [
    {
      id: asApprovalId("apr_prod_42"),
      orgId: ORG_TIDEWATER,
      projectId: PROJ_HARBOR,
      threadId: null,
      kind: "ProductionDeploy" as const,
      title: "Promote Harbor Booking v42",
      detail: "Checked build ready for production",
      cents: 0,
      requiresPasskey: true,
      status: "approved" as const,
      targetRoles: ["Owner" as const, "Admin" as const],
      passkeyVerified: true,
      settledBy: "mara@tidewater.example",
      expiresAt: NOW + 86_400_000,
      createdAt: NOW - 300_000,
    },
  ];

  const adminOrgs: StaffOrgRow[] = [
    {
      orgId: ORG_TIDEWATER,
      name: "Tidewater Studio",
      slug: "tidewater",
      planName: "Builder",
      builderSeats: 3,
      phase: "Active",
      suspended: false,
      balanceCents: 4500,
      providerCents: 1534,
      revenueCents: 4784,
      marginCents: 3250,
      marginPercent: 68,
      activeDealKeyCode: null,
      createdAt: NOW - 86_400_000 * 60,
    },
    {
      orgId: ORG_KITE,
      name: "Kite Dev",
      slug: "kite-dev",
      planName: "Trial",
      builderSeats: 1,
      phase: "Active",
      suspended: false,
      balanceCents: 0,
      providerCents: 1800,
      revenueCents: 0,
      marginCents: -1800,
      marginPercent: -100,
      activeDealKeyCode: null,
      createdAt: NOW - 86_400_000 * 10,
    },
  ];

  const adminDealKeys: DealKey[] = [
    {
      code: asDealKeyCode("VC-LAUNCH-50"),
      kind: "Percent",
      percent: 50,
      allowanceCents: 0,
      label: "Launch 50%",
      usesLeft: 12,
      maxUses: 25,
      status: "Active",
      expiresAt: null,
      issuedBy: "staff@vibecloud.dev",
      createdAt: NOW - 86_400_000 * 5,
    },
  ];

  const cleanupSavings: CleanupSaving[] = [
    {
      id: "cln_1",
      orgId: ORG_TIDEWATER,
      projectId: PROJ_HARBOR,
      containerId: "hb-idle-1" as ContainerId,
      ownerEmail: "mara@tidewater.example",
      reason: "Hibernated idle container after 10m TTL",
      savedSecs: 4200,
      savedCents: 420,
      cleanedAt: NOW - 1_200_000,
    },
  ];

  const containers: ContainerInstance[] = [
    {
      id: "hb-2" as ContainerId,
      projectId: PROJ_HARBOR,
      threadId: asThreadId("t1"),
      ownerEmail: "mara@tidewater.example",
      size: "4vcpu_8gb",
      phase: "Ready",
      isSpare: false,
      restored: true,
      idleSecs: 480,
      asleepSecs: 0,
      billedSecs: 900,
      chargedSecs: 900,
      savedSecs: 0,
      lastUsedAt: NOW - 480_000,
      createdAt: NOW - 3_600_000,
    },
  ];

  const secrets: ProjectEnvEntry[] = [
    {
      id: "sec_1",
      projectId: PROJ_HARBOR,
      env: "production",
      name: "DATABASE_URL",
      maskedHint: "••••8f2a",
      updatedAt: NOW - 86_400_000,
    },
  ];

  const clientReview: ClientReviewBundle = {
    token: asReviewToken("tidewater-v4"),
    projectId: PROJ_HARBOR,
    projectName: "Harbor Booking",
    clientName: "Port of Astoria",
    currentVersion: {
      id: "dv_4" as DesignVersionId,
      projectId: PROJ_HARBOR,
      versionNum: 4,
      summary: "Berth calendar with tidal windows",
      previewHtml: "<div>Harbor v4</div>",
      approved: false,
      approvedBy: [],
      changesRequestedBy: [],
      openPinCount: 1,
      createdAt: NOW - 3_600_000,
    },
    versions: [],
    pins: [
      {
        id: "pin_1" as PinId,
        projectId: PROJ_HARBOR,
        versionNum: 4,
        num: 1,
        reviewerName: "Ines Ortega",
        panel: "canvas",
        x: 25,
        y: 38,
        body: "Show boat length beside berth",
        state: "open",
        threadId: null,
        fixedInVersion: null,
        replies: [],
        createdAt: NOW - 1_800_000,
      },
    ],
    views: 3,
    newSinceLastVisit: ["Added tide height column on arrival cards"],
    approved: false,
    expiresAt: null,
  };

  const prefs: NotificationPrefs = {
    userId: USER_MARA,
    channels: [
      { channel: "Push", paired: false, targetAddress: null },
      { channel: "Telegram", paired: false, targetAddress: null },
      { channel: "Email", paired: true, targetAddress: "mara@tidewater.example" },
    ],
    quietHoursEnabled: false,
    quietHoursStart: "22:00",
    quietHoursEnd: "08:00",
    urgentKinds: ["ProductionDeploy", "SpendOverLimit"],
    passkeyKinds: [
      "ProductionDeploy",
      "DatabaseRestore",
      "StoreSubmission",
      "DesktopRelease",
      "Deletion",
      "EditSecrets",
      "SpendOverLimit",
    ],
    spendApprovalThresholdCents: 500,
  };

  const auth: AuthMeResponse = {
    authenticated: true,
    user: {
      id: role === "Developer" ? USER_DEV : USER_MARA,
      email: role === "Developer" ? "priya@tidewater.example" : "mara@tidewater.example",
      name: role === "Developer" ? "Priya Raman" : "Mara Okafor",
      isStaff,
      trialClaimed: true,
      deletedAt: null,
      createdAt: NOW - 86_400_000 * 60,
    },
    activeOrg: org,
    orgs: [org],
    role,
    permissions: PERMS_BY_ROLE[role],
    passkeys,
    supportViewOrgId: null,
    isDemo: true,
  };

  return {
    org,
    auth,
    passkeys,
    projects,
    billing,
    members,
    invites,
    activity,
    agents,
    deployments,
    approvals,
    adminOrgs,
    adminDealKeys,
    cleanupSavings,
    containers,
    secrets,
    clientReview,
    prefs,
  };
}

export function createMockApiHarness(options: MockApiOptions = {}): MockApiHarness {
  const authenticated = options.authenticated ?? true;
  const role: Role = options.role ?? "Owner";
  const isStaff = options.isStaff ?? false;
  const state = makeSeedData(role, isStaff);
  let billing = state.billing;
  let auth: AuthMeResponse = authenticated
    ? state.auth
    : {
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
  let agents = [...state.agents];
  let deployments = [...state.deployments];
  let approvals: typeof state.approvals = [...state.approvals];
  let activity = [...state.activity];
  let secrets = [...state.secrets];
  let cleanupSavings = [...state.cleanupSavings];
  let clientReview = state.clientReview;
  let prefs = state.prefs;
  let adminOrgs = [...state.adminOrgs];
  let adminDealKeys = [...state.adminDealKeys];

  const api: VibeCloudApiClient = {
    getHealth: () =>
      Promise.resolve({ ok: true, service: "vibecloud-api", version: "0.1.0", port: 4326 }),
    getAuthMe: () => Promise.resolve(auth),
    startDemoSession: () => Promise.resolve(auth),
    switchDemoRole: (nextRole) => {
      const nextIsStaff = nextRole === "Staff";
      const mappedRole: Role = nextRole === "Staff" ? "Owner" : nextRole;
      auth = {
        ...state.auth,
        role: mappedRole,
        permissions: PERMS_BY_ROLE[mappedRole],
        user: state.auth.user ? { ...state.auth.user, isStaff: nextIsStaff } : null,
      };
      return Promise.resolve(auth);
    },
    sendMagicLink: () => Promise.resolve({ sent: true, token: "tok_test" }),
    verifyMagicLink: () => Promise.resolve(auth),
    verifyPasskey: () => Promise.resolve(auth),
    registerPasskey: (label) => {
      const pk: PasskeyRecord = {
        id: `pk_${String(state.passkeys.length + 1)}`,
        userId: USER_MARA,
        label,
        credId: `cred_${label.toLowerCase().replace(/\s+/g, "_")}`,
        createdAt: NOW,
      };
      state.passkeys.push(pk);
      return Promise.resolve(pk);
    },
    logout: () => Promise.resolve(),
    confirmDeviceCode: () => Promise.resolve({ ok: true, message: "Confirmed" }),
    getOrgDetails: () =>
      Promise.resolve({
        org: state.org,
        members: state.members,
        invites: state.invites,
        activity,
      }),
    inviteMember: (input) => {
      const inv: Invite = {
        id: `inv_${String(state.invites.length + 1)}` as InviteId,
        orgId: ORG_TIDEWATER,
        email: input.email,
        role: input.role,
        inviterId: USER_MARA,
        status: "pending",
        expiresAt: NOW + 7 * 86_400_000,
        createdAt: NOW,
      };
      state.invites.push(inv);
      return Promise.resolve(inv);
    },
    updateMemberRole: (userId, nextRole) => {
      const target = state.members.find((m) => m.userId === userId) ?? state.members[0];
      return Promise.resolve({ ...target, role: nextRole });
    },
    removeMember: () => Promise.resolve({ stoppedContainers: 1, revokedSessions: 2 }),
    getPrefs: () => Promise.resolve({ prefs, passkeys: state.passkeys, sessions: [] }),
    updatePrefs: (patch) => {
      prefs = { ...prefs, ...patch };
      return Promise.resolve(prefs);
    },
    pairChannel: (channel, targetAddress) => {
      prefs = {
        ...prefs,
        channels: prefs.channels.map((ch) =>
          ch.channel === channel ? { ...ch, paired: true, targetAddress } : ch,
        ),
      };
      return Promise.resolve(prefs);
    },
    getBillingSummary: () => Promise.resolve(billing),
    topUpWallet: (input) => {
      if (input.simulateDecline) {
        billing = {
          ...billing,
          autoTopUp: {
            ...billing.autoTopUp,
            enabled: input.isAutoTopUp ? false : billing.autoTopUp.enabled,
            lastDeclinedAt: NOW,
            declinedCount: billing.autoTopUp.declinedCount + 1,
          },
          alerts: [
            {
              id: `al_${String(billing.alerts.length + 1)}`,
              severity: "critical",
              code: "AUTO_TOPUP_DECLINED",
              message:
                "Auto top-up was declined on card ending 4242. Balance unchanged ($0 added) and auto top-up turned off. Owners and Billing notified.",
              createdAt: NOW,
            },
            ...billing.alerts,
          ],
        };
        return Promise.resolve(billing);
      }
      billing = {
        ...billing,
        wallet: {
          ...billing.wallet,
          balanceCents: billing.wallet.balanceCents + input.amountCents,
        },
      };
      return Promise.resolve(billing);
    },
    updateAutoTopUp: (input) => {
      billing = { ...billing, autoTopUp: { ...billing.autoTopUp, enabled: input.enabled } };
      return Promise.resolve(billing);
    },
    updateBillingCap: (input) => {
      billing = {
        ...billing,
        cap: { ...billing.cap, orgCapCents: input.capCents },
      };
      return Promise.resolve(billing);
    },
    refundPaidBalance: () => {
      billing = {
        ...billing,
        wallet: { ...billing.wallet, balanceCents: 0 },
        autoTopUp: { ...billing.autoTopUp, enabled: false },
      };
      return Promise.resolve(billing);
    },
    redeemDealKey: (code) => {
      const matched = adminDealKeys.find((k) => k.code.toUpperCase() === code.trim().toUpperCase()) ?? null;
      billing = { ...billing, activeDealKey: matched };
      return Promise.resolve(billing);
    },
    removeDealKey: () => {
      billing = { ...billing, activeDealKey: null };
      return Promise.resolve(billing);
    },
    listProjects: () => Promise.resolve(state.projects),
    listDeletedProjects: () => Promise.resolve([]),
    createProject: () => Promise.resolve(state.projects[0]),
    deleteProject: () => Promise.resolve(),
    restoreProject: () => Promise.resolve(state.projects[0]),
    updateProject: (_id, patch) => Promise.resolve({ ...state.projects[0], ...patch }),
    getProjectSecrets: () => Promise.resolve(secrets),
    upsertProjectSecret: (_id, input) => {
      const entry: ProjectEnvEntry = {
        id: `sec_${String(secrets.length + 1)}`,
        projectId: PROJ_HARBOR,
        env: input.env,
        name: input.name,
        maskedHint: `••••${input.value.slice(-4)}`,
        updatedAt: NOW,
      };
      secrets = [...secrets.filter((s) => !(s.name === input.name && s.env === input.env)), entry];
      return Promise.resolve(entry);
    },
    deleteProjectSecret: (_id, name, env) => {
      secrets = secrets.filter((s) => !(s.name === name && s.env === env));
      return Promise.resolve();
    },
    getProjectMachines: () =>
      Promise.resolve({
        containers: state.containers,
        savings: cleanupSavings,
        totalSavedCents: cleanupSavings.reduce((s, r) => s + r.savedCents, 0),
      }),
    reapProjectContainers: () => {
      const next: CleanupSaving = {
        id: `cln_${String(cleanupSavings.length + 1)}`,
        orgId: ORG_TIDEWATER,
        projectId: PROJ_HARBOR,
        containerId: "hb-2" as ContainerId,
        ownerEmail: "mara@tidewater.example",
        reason: "Reaped idle container manually",
        savedSecs: 1800,
        savedCents: 180,
        cleanedAt: NOW,
      };
      cleanupSavings = [next, ...cleanupSavings];
      return Promise.resolve({
        containers: state.containers.map((c) => ({ ...c, phase: "Hibernated" as const })),
        savings: cleanupSavings,
        totalSavedCents: cleanupSavings.reduce((s, r) => s + r.savedCents, 0),
      });
    },
    getProjectChat: () => Promise.resolve({ threads: [], messages: [], goal: null, running: [] }),
    postProjectChat: () => Promise.resolve({ threads: [], messages: [], goal: null, running: [] }),
    getProjectPrd: () => Promise.resolve([]),
    updatePrdSection: () => Promise.resolve([]),
    getProjectChecks: () => Promise.resolve([]),
    runProjectChecks: () => Promise.reject(new Error("unused")),
    getProjectDesign: () =>
      Promise.resolve({
        versions: [clientReview.currentVersion],
        pins: clientReview.pins,
        reviewToken: clientReview.token,
        shareEnabled: true,
        views: clientReview.views,
      }),
    actProjectDesign: () =>
      Promise.resolve({
        versions: [clientReview.currentVersion],
        pins: clientReview.pins,
        reviewToken: clientReview.token,
        shareEnabled: true,
        views: clientReview.views,
      }),
    getClientReview: () => Promise.resolve(clientReview),
    postClientReviewPin: (_token, input) => {
      const nextNum = clientReview.pins.length + 1;
      clientReview = {
        ...clientReview,
        pins: [
          ...clientReview.pins,
          {
            id: `pin_${String(nextNum)}` as PinId,
            projectId: PROJ_HARBOR,
            versionNum: clientReview.currentVersion.versionNum,
            num: nextNum,
            reviewerName: input.reviewerName,
            panel: input.panel,
            x: input.x,
            y: input.y,
            body: input.body,
            state: "open",
            threadId: null,
            fixedInVersion: null,
            replies: [],
            createdAt: NOW,
          },
        ],
      };
      return Promise.resolve(clientReview);
    },
    postClientReviewVerdict: (_token, input) => {
      clientReview = {
        ...clientReview,
        approved: input.verdict === "approve",
        currentVersion: {
          ...clientReview.currentVersion,
          approved: input.verdict === "approve",
          approvedBy:
            input.verdict === "approve"
              ? [...clientReview.currentVersion.approvedBy, input.reviewerName]
              : clientReview.currentVersion.approvedBy,
        },
      };
      return Promise.resolve(clientReview);
    },
    getProjectHosting: () =>
      Promise.resolve({
        deployments,
        domains: [],
        restorePoints: [],
        targets: [],
        deviceSessions: [],
      }),
    getProjectBackendOverview: (projectId: string) =>
      Promise.resolve({
        projectId,
        provisioned: true,
        keyHint: "vc_app_1234...abcd",
        dbUrl: `https://api.vibecloud.example/v1/apps/${projectId}/db`,
        authUrl: `https://api.vibecloud.example/v1/apps/${projectId}/auth`,
        storageUrl: `https://api.vibecloud.example/v1/apps/${projectId}/storage`,
        aiBaseUrl: `https://api.vibecloud.example/v1/apps/${projectId}/ai`,
        billingUrl: `https://api.vibecloud.example/v1/apps/${projectId}/billing`,
        tables: [{ table: "bookings", rowCount: 14, updatedAt: NOW }],
        totalRows: 14,
        userCount: 6,
        storageObjectCount: 3,
        storageTotalBytes: 24_576,
        aiUsage: {
          requestCount: 12,
          ownKeyRequests: 2,
          promptTokens: 4800,
          completionTokens: 2100,
          providerCents: 100,
          markupCents: 20,
          totalCents: 120,
        },
        billing: {
          plans: [
            {
              id: "vplan_pro",
              projectId,
              slug: "pro",
              name: "Pro Plan",
              amountCents: 1900,
              interval: "month" as const,
              createdAt: NOW,
            },
          ],
          checkoutCount: 2,
          activeEntitlements: 2,
          revenueCents: 3800,
        },
      }),
    provisionProjectBackend: (projectId: string) =>
      Promise.resolve({
        projectId,
        appKey: "vc_app_1234567890abcdef1234567890abcdef1234567890abcd",
        dbUrl: `https://api.vibecloud.example/v1/apps/${projectId}/db`,
        authUrl: `https://api.vibecloud.example/v1/apps/${projectId}/auth`,
        storageUrl: `https://api.vibecloud.example/v1/apps/${projectId}/storage`,
        aiBaseUrl: `https://api.vibecloud.example/v1/apps/${projectId}/ai`,
        billingUrl: `https://api.vibecloud.example/v1/apps/${projectId}/billing`,
        envVars: {
          VIBECLOUD_PROJECT_ID: projectId,
          VIBECLOUD_APP_KEY: "vc_app_1234567890abcdef1234567890abcdef1234567890abcd",
        },
        provisionedAt: NOW,
      }),
    deployPreview: () => Promise.resolve(deployments[0]),
    promoteProduction: (_projectId, input) => {
      approvals = approvals.map((a) =>
        a.id === input.approvalId ? { ...a, status: "spent" as typeof a.status } : a,
      );
      if (input.simulateFail) {
        const failedDeploy: Deployment = {
          id: "dep_42_fail" as DeploymentId,
          projectId: PROJ_HARBOR,
          threadId: null,
          branch: "main",
          env: "production",
          status: "failed",
          version: 42,
          liveUrl: "book.portofastoria.example",
          approvedBy: "mara@tidewater.example",
          approvalId: input.approvalId,
          failedReason: "Simulated deploy failure — production v41 and DB left untouched",
          dbSnapshotId: null,
          createdAt: NOW,
        };
        deployments = [failedDeploy, ...deployments];
        return Promise.resolve({ deployment: failedDeploy, approvalSpent: true });
      }
      const nextLive: Deployment = {
        id: "dep_42" as DeploymentId,
        projectId: PROJ_HARBOR,
        threadId: null,
        branch: "main",
        env: "production",
        status: "live",
        version: 42,
        liveUrl: "book.portofastoria.example",
        approvedBy: "mara@tidewater.example",
        approvalId: input.approvalId,
        failedReason: null,
        dbSnapshotId: "snap_42",
        createdAt: NOW,
      };
      deployments = [nextLive, ...deployments.map((d) => ({ ...d, status: "rolled_back" as const }))];
      return Promise.resolve({ deployment: nextLive, approvalSpent: true });
    },
    rollbackProduction: () => Promise.resolve(deployments[0]),
    triggerAppBuild: () =>
      Promise.resolve({
        deployments,
        domains: [],
        restorePoints: [],
        targets: [],
        deviceSessions: [],
      }),
    exportProjectBundle: () =>
      Promise.resolve({
        projectId: PROJ_HARBOR,
        projectSlug: "harbor-booking",
        hasRepository: true,
        hasDataDump: true,
        hasDeployFile: true,
        hasEnvExampleOnly: true,
        hasReadme: true,
        files: [
          { path: "alchemy.run.ts", content: "export default {};" },
          { path: ".env.example", content: "DATABASE_URL=\n" },
          { path: "README.md", content: "# Harbor Booking Export\n" },
          { path: "dump.sql", content: "-- production dump\n" },
        ],
        generatedAt: NOW,
      }),
    listAgents: () => Promise.resolve(agents),
    connectAgent: (input) => {
      const next: ConnectedAgent = {
        id: `ag_${String(agents.length + 1)}` as AgentAccountId,
        userId: USER_MARA,
        orgId: ORG_TIDEWATER,
        vendor: input.vendor,
        way: input.way,
        label: input.label,
        deviceName: input.deviceName ?? "MacBook Pro",
        ownerEmail: "mara@tidewater.example",
        keyLast4: input.way === "key" ? "9a1c" : null,
        keySpendCents: 0,
        keyCapCents: input.keyCapCents ?? 0,
        failoverOrder: agents.length,
        windows: input.way === "local" || input.way === "box" ? [{ name: "Weekly", usedRatio: 0.1, resetsMin: 6000 }] : [],
        active: true,
      };
      agents = [...agents, next];
      return Promise.resolve(agents);
    },
    updateAgent: (agentId, patch) => {
      agents = agents.map((a) => (a.id === agentId ? { ...a, ...patch } : a));
      return Promise.resolve(agents);
    },
    disconnectAgent: (agentId) => {
      agents = agents.filter((a) => a.id !== agentId);
      return Promise.resolve(agents);
    },
    listApprovals: () => Promise.resolve(approvals),
    requestApproval: () => Promise.resolve(approvals[0]),
    decideApproval: () => Promise.resolve(approvals[0]),
    getAdminOverview: () =>
      Promise.resolve({
        orgs: adminOrgs,
        dealKeys: adminDealKeys,
        cleanup: cleanupSavings,
      }),
    suspendOrg: (orgId) => {
      adminOrgs = adminOrgs.map((o) => (o.orgId === orgId ? { ...o, suspended: true } : o));
      return Promise.resolve(adminOrgs.find((o) => o.orgId === orgId)!);
    },
    reinstateOrg: (orgId) => {
      adminOrgs = adminOrgs.map((o) => (o.orgId === orgId ? { ...o, suspended: false } : o));
      return Promise.resolve(adminOrgs.find((o) => o.orgId === orgId)!);
    },
    enterSupportView: (orgId) => {
      const target = adminOrgs.find((o) => o.orgId === orgId);
      activity = [
        {
          id: `act_staff_${String(activity.length + 1)}` as ActivityId,
          orgId: ORG_TIDEWATER,
          category: "staff",
          actorName: "VibeCloud support",
          actorRole: "Staff",
          channel: "staff",
          summary: `VibeCloud support opened ${target?.name ?? orgId} read-only`,
          metadata: { orgId },
          createdAt: NOW,
        },
        ...activity,
      ];
      return Promise.resolve({ ok: true, orgId });
    },
    issueDealKey: (input) => {
      const created: DealKey = {
        code: asDealKeyCode(input.code),
        kind: input.kind,
        percent: input.percent,
        allowanceCents: input.allowanceCents,
        label: input.label,
        usesLeft: input.maxUses,
        maxUses: input.maxUses,
        status: "Active",
        expiresAt: input.expiresAt,
        issuedBy: "staff@vibecloud.dev",
        createdAt: NOW,
      };
      adminDealKeys = [created, ...adminDealKeys];
      return Promise.resolve(created);
    },
    revokeDealKey: (code) => {
      adminDealKeys = adminDealKeys.map((k) =>
        k.code === code ? { ...k, status: "Revoked" as const } : k,
      );
      return Promise.resolve(adminDealKeys.find((k) => k.code === code)!);
    },
    reapGlobalCleanup: () => Promise.resolve(cleanupSavings),
  };

  return {
    api,
    getState: () => ({
      billing,
      approvals: approvals.map((a) => ({ id: a.id, status: a.status })),
      deployments,
      activity,
      secrets,
    }),
  };
}
