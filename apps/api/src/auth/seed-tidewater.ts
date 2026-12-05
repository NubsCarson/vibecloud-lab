import type { OrgFieldCipher, VibeCloudRepositories } from "@repo/db";
import { APPROVAL_EXPIRY_MS, priceProviderCharge } from "@repo/domain";

export const TIDEWATER_ORG_ID = "org_tidewater";
export const TIDEWATER_HARBOR_PROJECT_ID = "harbor";
export const TIDEWATER_FIELDNOTES_PROJECT_ID = "fieldnotes";
export const TIDEWATER_LEDGERLINE_PROJECT_ID = "ledgerline";
export const TIDEWATER_REVIEW_TOKEN = "astoria-7fk2";
export const TIDEWATER_MARA_EMAIL = "mara@tidewater.example";

export interface SeededTidewaterResult {
  readonly orgId: string;
  readonly maraUserId: string;
  readonly harborProjectId: string;
  readonly reviewToken: string;
  readonly pendingProdApprovalId: string;
}

function seedUsersAndOrgs(repos: VibeCloudRepositories): {
  readonly maraId: string;
  readonly jonasId: string;
  readonly priyaId: string;
  readonly anaId: string;
} {
  const mara = repos.users.upsert({
    id: "usr_mara",
    email: TIDEWATER_MARA_EMAIL,
    name: "Mara Okafor",
    isStaff: true,
    trialClaimed: true,
  });
  const jonas = repos.users.upsert({
    id: "usr_jonas",
    email: "jonas@tidewater.example",
    name: "Jonas Lind",
    isStaff: false,
    trialClaimed: true,
  });
  const priya = repos.users.upsert({
    id: "usr_priya",
    email: "priya@tidewater.example",
    name: "Priya Raman",
    isStaff: false,
    trialClaimed: true,
  });
  const ana = repos.users.upsert({
    id: "usr_ana",
    email: "ana@tidewater.example",
    name: "Ana Souza",
    isStaff: false,
    trialClaimed: true,
  });

  if (repos.passkeys.listByUserId(mara.id).length === 0) {
    repos.passkeys.create({
      userId: mara.id,
      label: "MacBook Pro Touch ID",
      credentialId: "cred_mara_mbp",
      publicKeyB64: "cHVibGljX2tleV9tYXJhX21icA",
    });
    repos.passkeys.create({
      userId: mara.id,
      label: "iPhone Face ID",
      credentialId: "cred_mara_iphone",
      publicKeyB64: "cHVibGljX2tleV9tYXJhX2lwaG9uZQ",
    });
  }

  if (!repos.orgs.findById(TIDEWATER_ORG_ID)) {
    repos.orgs.create({
      id: TIDEWATER_ORG_ID,
      slug: "tidewater",
      name: "Tidewater Studio",
    });
  }
  repos.orgMembers.upsert({ orgId: TIDEWATER_ORG_ID, userId: mara.id, role: "Owner" });
  repos.orgMembers.upsert({ orgId: TIDEWATER_ORG_ID, userId: jonas.id, role: "Admin" });
  repos.orgMembers.upsert({ orgId: TIDEWATER_ORG_ID, userId: priya.id, role: "Developer" });
  repos.orgMembers.upsert({ orgId: TIDEWATER_ORG_ID, userId: ana.id, role: "Billing" });

  if (!repos.orgs.findById("org_northlight")) {
    repos.orgs.create({ id: "org_northlight", slug: "northlight", name: "Northlight Labs" });
  }
  if (!repos.orgs.findById("org_brightwater")) {
    repos.orgs.create({ id: "org_brightwater", slug: "brightwater", name: "Brightwater Co-op" });
  }
  if (!repos.orgs.findById("org_kitedev")) {
    repos.orgs.create({ id: "org_kitedev", slug: "kitedev", name: "kite.dev" });
  }

  return { maraId: mara.id, jonasId: jonas.id, priyaId: priya.id, anaId: ana.id };
}

function seedDealKeys(repos: VibeCloudRepositories): void {
  const keys = [
    {
      code: "VC-FRIENDS-9Q2M",
      kind: "Unlimited",
      percent: 0,
      allowanceCents: 20000,
      label: "Design partners",
      maxUses: 12,
      expiresAt: Date.parse("2027-06-30T00:00:00Z"),
    },
    {
      code: "VC-LAUNCH-50",
      kind: "Percent",
      percent: 50,
      allowanceCents: 0,
      label: "Launch week",
      maxUses: 500,
      expiresAt: Date.parse("2027-01-15T00:00:00Z"),
    },
    {
      code: "VC-EDU-30",
      kind: "Percent",
      percent: 30,
      allowanceCents: 0,
      label: "Students",
      maxUses: 1000,
      expiresAt: Date.parse("2027-08-31T00:00:00Z"),
    },
    {
      code: "VC-PILOT-ASTORIA",
      kind: "Unlimited",
      percent: 0,
      allowanceCents: 10000,
      label: "Port of Astoria pilot",
      maxUses: 1,
      expiresAt: Date.parse("2027-03-01T00:00:00Z"),
    },
  ];
  for (const key of keys) {
    if (!repos.dealKeys.findByCode(key.code)) {
      repos.dealKeys.create({ ...key, issuedBy: "Mara Okafor" });
      if (key.code === "VC-PILOT-ASTORIA") {
        repos.dealKeys.revoke(key.code);
      }
    }
  }
}

function seedBillingAndKeys(repos: VibeCloudRepositories): void {
  seedDealKeys(repos);

  const lineSeeds = [
    {
      key: "seed_line_containers",
      projectId: TIDEWATER_HARBOR_PROJECT_ID,
      category: "Build",
      meter: "Building",
      providerCents: 420,
      qty: "18.0 hours · Agent workspaces",
    },
    {
      key: "seed_line_devices",
      projectId: TIDEWATER_HARBOR_PROJECT_ID,
      category: "Build",
      meter: "Building",
      providerCents: 340,
      qty: "34 minutes · iPhone 17 & Pixel 9",
    },
    {
      key: "seed_line_checks",
      projectId: TIDEWATER_HARBOR_PROJECT_ID,
      category: "Build",
      meter: "Building",
      providerCents: 185,
      qty: "38 checks · 8 vCPU boxes",
    },
    {
      key: "seed_line_hosting",
      projectId: TIDEWATER_HARBOR_PROJECT_ID,
      category: "Run",
      meter: "Production",
      providerCents: 112,
      qty: "3 apps · Workers + SQLite + Domain",
    },
    {
      key: "seed_line_cache",
      projectId: TIDEWATER_HARBOR_PROJECT_ID,
      category: "Build",
      meter: "Storage",
      providerCents: 15,
      qty: "6.8 GB · Turborepo R2 cache",
    },
    {
      key: "seed_line_own_inference",
      projectId: TIDEWATER_HARBOR_PROJECT_ID,
      category: "Think",
      meter: "OwnInference",
      providerCents: 0,
      qty: "Studio API key ($14.20 at Anthropic · $0 here)",
    },
    {
      key: "seed_line_fieldnotes_checks",
      projectId: TIDEWATER_FIELDNOTES_PROJECT_ID,
      category: "Build",
      meter: "Building",
      providerCents: 130,
      qty: "9 checks · Store build check",
    },
  ];

  let totalProvider = 0;
  let totalMarkup = 0;
  for (const item of lineSeeds) {
    const priced = priceProviderCharge(
      item.providerCents,
      item.meter as "Building" | "Production" | "Storage" | "OwnInference",
    );
    totalProvider += priced.providerCents;
    totalMarkup += priced.markupCents;
    repos.billingLedger.append({
      orgId: TIDEWATER_ORG_ID,
      projectId: item.projectId,
      dayIso: "2026-12-05",
      monthIso: "2026-12",
      entryKind: "usage",
      meter: item.meter,
      category: item.category,
      providerCents: priced.providerCents,
      markupCents: priced.markupCents,
      totalCents: priced.totalCents,
      quantityLabel: item.qty,
      idempotencyKey: item.key,
    });
  }

  if (!repos.wallets.getByOrgId(TIDEWATER_ORG_ID)) {
    repos.wallets.upsert({
      orgId: TIDEWATER_ORG_ID,
      balanceCents: 4250,
      trialGranted: false,
      trialCreditCents: 0,
      trialDaysRemaining: 0,
      includedCents: 1500,
      buildersCount: 3,
      billersCount: 1,
      planDue: false,
      planDeclined: false,
      spentCents: totalProvider + totalMarkup,
      markupSpentCents: totalMarkup,
      monthlyCapCents: 10000,
      buildsPaused: false,
      productionUp: true,
      autoTopupEnabled: true,
      declinedTopups: 0,
      cardLast4: "4242",
      stripeCustomerId: "cus_tidewater_demo",
      activeDealKeyCode: null,
      carriedMillicents: {},
    });
  }

  if (repos.billingInvoices.listByOrgId(TIDEWATER_ORG_ID).length === 0) {
    repos.billingInvoices.create({
      orgId: TIDEWATER_ORG_ID,
      monthIso: "2026-11",
      status: "paid",
      planCents: 4500,
      providerCents: 4260,
      markupCents: 852,
      totalCents: 9612,
      paidAt: Date.now() - 1000 * 60 * 60 * 24 * 4,
    });
    repos.billingInvoices.create({
      orgId: TIDEWATER_ORG_ID,
      monthIso: "2026-10",
      status: "paid",
      planCents: 3000,
      providerCents: 742,
      markupCents: 148,
      totalCents: 3890,
      paidAt: Date.now() - 1000 * 60 * 60 * 24 * 34,
    });
  }

  if (!repos.wallets.getByOrgId("org_northlight")) {
    repos.wallets.upsert({
      orgId: "org_northlight",
      balanceCents: 12000,
      trialGranted: false,
      trialCreditCents: 0,
      trialDaysRemaining: 0,
      includedCents: 3500,
      buildersCount: 7,
      billersCount: 1,
      planDue: false,
      planDeclined: false,
      spentCents: 18420,
      markupSpentCents: 3070,
      monthlyCapCents: 25000,
      buildsPaused: false,
      productionUp: true,
      autoTopupEnabled: true,
      declinedTopups: 0,
      cardLast4: "8811",
      stripeCustomerId: null,
      activeDealKeyCode: null,
      carriedMillicents: {},
    });
  }
  if (!repos.wallets.getByOrgId("org_brightwater")) {
    repos.wallets.upsert({
      orgId: "org_brightwater",
      balanceCents: 0,
      trialGranted: false,
      trialCreditCents: 0,
      trialDaysRemaining: 0,
      includedCents: 20000,
      buildersCount: 2,
      billersCount: 0,
      planDue: false,
      planDeclined: false,
      spentCents: 6120,
      markupSpentCents: 0,
      monthlyCapCents: 20000,
      buildsPaused: false,
      productionUp: true,
      autoTopupEnabled: false,
      declinedTopups: 0,
      cardLast4: null,
      stripeCustomerId: null,
      activeDealKeyCode: "VC-FRIENDS-9Q2M",
      carriedMillicents: {},
    });
  }
  if (!repos.wallets.getByOrgId("org_kitedev")) {
    repos.wallets.upsert({
      orgId: "org_kitedev",
      balanceCents: 0,
      trialGranted: true,
      trialCreditCents: 0,
      trialDaysRemaining: 12,
      includedCents: 0,
      buildersCount: 1,
      billersCount: 0,
      planDue: false,
      planDeclined: false,
      spentCents: 500,
      markupSpentCents: 83,
      monthlyCapCents: 5000,
      buildsPaused: true,
      productionUp: false,
      autoTopupEnabled: false,
      declinedTopups: 0,
      cardLast4: null,
      stripeCustomerId: null,
      activeDealKeyCode: null,
      carriedMillicents: {},
    });
  }
}

function seedHarborProject(
  repos: VibeCloudRepositories,
  cipher: OrgFieldCipher,
  maraId: string,
  priyaId: string,
): void {
  if (!repos.projects.findById(TIDEWATER_HARBOR_PROJECT_ID)) {
    repos.projects.create({
      id: TIDEWATER_HARBOR_PROJECT_ID,
      orgId: TIDEWATER_ORG_ID,
      slug: "harbor-booking",
      name: "Harbor Booking",
      clientName: "Port of Astoria",
      repoUrl: "https://git.vibecloud.example/tidewater/harbor-booking.git",
      previewUrl: "https://daily-report.harbor.preview.vibecloud.example",
      productionUrl: "https://book.portofastoria.example",
      productionVersion: 41,
      dbEngine: "sqlite",
      projectCapCents: 5000,
    });
    repos.projects.update(TIDEWATER_HARBOR_PROJECT_ID, {
      maxParallel: 5,
      projectSpentCents: 1286,
      customDomains: [
        {
          id: "dom_astoria",
          projectId: TIDEWATER_HARBOR_PROJECT_ID,
          hostname: "book.portofastoria.example",
          status: "Serving",
          cnameTarget: "harbor-booking.vibecloud.edge",
          monthlyProviderCents: 10,
          monthlyMarkupCents: 2,
        },
      ],
      restorePoints: [
        {
          id: "rp_v41",
          projectId: TIDEWATER_HARBOR_PROJECT_ID,
          label: "Before v41 NOAA tide migration",
          restoredCopyId: null,
          createdAt: Date.now() - 86_400_000,
        },
      ],
    });
  }

  if (repos.projectEnvVars.listByProjectId(TIDEWATER_HARBOR_PROJECT_ID).length === 0) {
    const secrets = [
      { env: "production", name: "STRIPE_SECRET_KEY", val: "sk_live_placeholder_harbor_4242" },
      { env: "production", name: "STRIPE_WEBHOOK_SECRET", val: "whsec_placeholder_harbor_9910" },
      { env: "preview", name: "NOAA_TOKEN", val: "noaa_token_placeholder_1122" },
    ];
    for (const entry of secrets) {
      repos.projectEnvVars.upsert({
        projectId: TIDEWATER_HARBOR_PROJECT_ID,
        envKind: entry.env,
        name: entry.name,
        valueEnc: cipher.encrypt(
          entry.val,
          `project_env:${TIDEWATER_HARBOR_PROJECT_ID}:${entry.env}:${entry.name}`,
        ),
        updatedBy: "Mara Okafor",
      });
    }
  }

  if (repos.containers.listByProjectId(TIDEWATER_HARBOR_PROJECT_ID).length === 0) {
    const now = Date.now();
    repos.containers.create({
      id: "hb-2",
      orgId: TIDEWATER_ORG_ID,
      projectId: TIDEWATER_HARBOR_PROJECT_ID,
      threadId: "t1",
      ownerUserId: maraId,
      size: "4vcpu_8gb",
      role: "Agent workspace",
      phase: "Busy",
      idleSeconds: 0,
      billedSeconds: 2760,
      lastUsedAt: now,
    });
    repos.containers.create({
      id: "hb-3",
      orgId: TIDEWATER_ORG_ID,
      projectId: TIDEWATER_HARBOR_PROJECT_ID,
      threadId: "t2",
      ownerUserId: maraId,
      size: "4vcpu_8gb",
      role: "Agent workspace",
      phase: "Ready",
      idleSeconds: 780,
      billedSeconds: 11400,
      lastUsedAt: now - 780_000,
    });
    repos.containers.create({
      id: "hb-4",
      orgId: TIDEWATER_ORG_ID,
      projectId: TIDEWATER_HARBOR_PROJECT_ID,
      threadId: "t4",
      ownerUserId: maraId,
      size: "4vcpu_8gb",
      role: "Agent workspace",
      phase: "Hibernated",
      idleSeconds: 600,
      billedSeconds: 6900,
      savedCents: 18,
      lastUsedAt: now - 840_000,
    });
    repos.containers.create({
      id: "hb-5",
      orgId: TIDEWATER_ORG_ID,
      projectId: TIDEWATER_HARBOR_PROJECT_ID,
      threadId: "t8",
      ownerUserId: priyaId,
      size: "4vcpu_8gb",
      role: "Agent workspace",
      phase: "Ready",
      idleSeconds: 180,
      billedSeconds: 1440,
      lastUsedAt: now - 180_000,
    });
    repos.containers.create({
      id: "hb-7",
      orgId: TIDEWATER_ORG_ID,
      projectId: TIDEWATER_HARBOR_PROJECT_ID,
      threadId: null,
      ownerUserId: null,
      size: "4vcpu_8gb",
      role: "Warm spare",
      phase: "Ready",
      isSpare: true,
      idleSeconds: 95,
      billedSeconds: 95,
      lastUsedAt: now - 95_000,
    });
    repos.cleanupEvents.record({
      orgId: TIDEWATER_ORG_ID,
      projectId: TIDEWATER_HARBOR_PROJECT_ID,
      containerId: "hb-4",
      resourceLabel: "hb-4 (Agent workspace)",
      reason: "Idle 10m — hibernated by sweeper",
      savedCents: 18,
    });
    repos.cleanupEvents.record({
      orgId: TIDEWATER_ORG_ID,
      projectId: TIDEWATER_HARBOR_PROJECT_ID,
      containerId: "hb-1",
      resourceLabel: "hb-1 (Agent workspace)",
      reason: "Asleep 23h — saved $0.42",
      savedCents: 42,
    });
  }

  seedHarborWorkspaceArtifacts(repos, maraId, priyaId);
}

function seedHarborWorkspaceArtifacts(
  repos: VibeCloudRepositories,
  maraId: string,
  priyaId: string,
): void {
  if (repos.checkRuns.listByProjectId(TIDEWATER_HARBOR_PROJECT_ID).length === 0) {
    repos.checkRuns.create({
      id: "r-481",
      projectId: TIDEWATER_HARBOR_PROJECT_ID,
      threadId: "t4",
      triggerKind: "push",
      commitSha: "e4b7a10",
      status: "passed",
      trustedMain: true,
      reusedStages: 2,
      billedSeconds: 214,
      stages: [
        { index: 0, key: "setup", label: "Set up", status: "ok", durationSecs: 3, reused: false, evidence: null },
        { index: 1, key: "generate", label: "Generate", status: "reused", durationSecs: 0, reused: true, evidence: null },
        { index: 2, key: "model", label: "Model", status: "reused", durationSecs: 0, reused: true, evidence: null },
        { index: 3, key: "simulate", label: "Simulate", status: "ok", durationSecs: 31, reused: false, evidence: null },
        { index: 4, key: "replay", label: "Replay", status: "ok", durationSecs: 7, reused: false, evidence: null },
        { index: 5, key: "types", label: "Types", status: "ok", durationSecs: 11, reused: false, evidence: null },
        { index: 6, key: "proofs", label: "Proofs", status: "ok", durationSecs: 96, reused: false, evidence: "64 of 64 proved" },
        { index: 7, key: "tests", label: "Tests", status: "ok", durationSecs: 28, reused: false, evidence: "12 journeys" },
        { index: 8, key: "clickthrough", label: "Click-through", status: "ok", durationSecs: 26, reused: false, evidence: null },
        { index: 9, key: "preview", label: "Deploy preview", status: "ok", durationSecs: 6, reused: false, evidence: "daily-report.harbor.preview" },
      ],
      finishedAt: Date.now() - 1_440_000,
    });
    repos.checkRuns.create({
      id: "r-478",
      projectId: TIDEWATER_HARBOR_PROJECT_ID,
      threadId: "t8",
      triggerKind: "push",
      commitSha: "a1c9f02",
      status: "failed",
      trustedMain: false,
      reusedStages: 0,
      billedSeconds: 74,
      evidenceKind: "FailingTest",
      evidenceText: "a stay moved overnight got two reminders",
      stages: [
        { index: 0, key: "setup", label: "Set up", status: "ok", durationSecs: 3, reused: false, evidence: null },
        { index: 1, key: "generate", label: "Generate", status: "ok", durationSecs: 2, reused: false, evidence: null },
        { index: 2, key: "model", label: "Model", status: "ok", durationSecs: 4, reused: false, evidence: null },
        { index: 3, key: "simulate", label: "Simulate", status: "ok", durationSecs: 21, reused: false, evidence: null },
        { index: 4, key: "replay", label: "Replay", status: "ok", durationSecs: 6, reused: false, evidence: null },
        { index: 5, key: "types", label: "Types", status: "ok", durationSecs: 9, reused: false, evidence: null },
        { index: 6, key: "proofs", label: "Proofs", status: "ok", durationSecs: 18, reused: false, evidence: null },
        { index: 7, key: "tests", label: "Tests", status: "fail", durationSecs: 11, reused: false, evidence: "a stay moved overnight got two reminders" },
        { index: 8, key: "clickthrough", label: "Click-through", status: "cut", durationSecs: 0, reused: false, evidence: null },
        { index: 9, key: "preview", label: "Deploy preview", status: "cut", durationSecs: 0, reused: false, evidence: null },
      ],
      finishedAt: Date.now() - 1_920_000,
    });
  }

  if (repos.deployments.listByProjectId(TIDEWATER_HARBOR_PROJECT_ID).length === 0) {
    repos.deployments.create({
      id: "dep_harbor_v40",
      projectId: TIDEWATER_HARBOR_PROJECT_ID,
      threadId: "t6",
      envKind: "production",
      versionNum: 40,
      status: "rolled_back",
      liveUrl: "https://book.portofastoria.example",
      approvedBy: "Mara Okafor",
    });
    repos.deployments.create({
      id: "dep_harbor_v41",
      projectId: TIDEWATER_HARBOR_PROJECT_ID,
      threadId: "t5",
      envKind: "production",
      versionNum: 41,
      status: "live",
      liveUrl: "https://book.portofastoria.example",
      approvedBy: "Mara Okafor",
    });
    repos.deployments.create({
      id: "dep_harbor_prev42",
      projectId: TIDEWATER_HARBOR_PROJECT_ID,
      threadId: "t4",
      envKind: "preview",
      versionNum: 42,
      status: "live",
      liveUrl: "https://daily-report.harbor.preview.vibecloud.example",
    });
  }

  if (repos.appBuilds.listByProjectId(TIDEWATER_HARBOR_PROJECT_ID).length === 0) {
    const targets = [
      { target: "web", status: "released", buildNumber: 41, checklist: [], unsigned: false, url: "https://book.portofastoria.example" },
      { target: "pwa", status: "released", buildNumber: 41, checklist: [], unsigned: false, url: "https://book.portofastoria.example/manifest.json" },
      {
        target: "ios",
        status: "building",
        buildNumber: 14,
        checklist: [
          { id: "ios_1", label: "Apple Developer membership", done: true },
          { id: "ios_2", label: "App Store Connect API key", done: true },
          { id: "ios_3", label: "App record created", done: true },
          { id: "ios_4", label: "Privacy answers", done: true },
        ],
        unsigned: false,
        url: null,
      },
      {
        target: "android",
        status: "ready",
        buildNumber: 9,
        checklist: [
          { id: "and_1", label: "Play Console account", done: true },
          { id: "and_2", label: "Play API access", done: true },
          { id: "and_3", label: "Play app record", done: true },
        ],
        unsigned: false,
        url: null,
      },
      {
        target: "macos",
        status: "idle",
        buildNumber: 0,
        checklist: [{ id: "mac_1", label: "Developer ID certificate", done: false }],
        unsigned: false,
        url: null,
      },
      {
        target: "windows",
        status: "idle",
        buildNumber: 0,
        checklist: [{ id: "win_1", label: "Code signing certificate", done: false }],
        unsigned: false,
        url: null,
      },
    ];
    for (const item of targets) {
      repos.appBuilds.upsert({
        projectId: TIDEWATER_HARBOR_PROJECT_ID,
        target: item.target,
        status: item.status,
        buildNumber: item.buildNumber,
        checklist: item.checklist,
        unsigned: item.unsigned,
        downloadUrl: item.url,
      });
    }
  }

  seedHarborChatAndPrd(repos, maraId, priyaId);
}

function seedHarborChatAndPrd(
  repos: VibeCloudRepositories,
  maraId: string,
  priyaId: string,
): void {
  if (repos.swarmGoals.listByProjectId(TIDEWATER_HARBOR_PROJECT_ID).length === 0) {
    repos.swarmGoals.create({
      id: "gol_harbor_pilot",
      projectId: TIDEWATER_HARBOR_PROJECT_ID,
      goalText: "Ship the Port of Astoria pilot by Friday",
      tasks: [
        { threadId: "t6", title: "Fix double booking on back-to-back stays", done: true },
        { threadId: "t5", title: "Import NOAA tide tables", done: true },
        { threadId: "t4", title: "Harbormaster daily report", done: false },
        { threadId: "t1", title: "Drag a stay to another berth", done: false },
        { threadId: "t2", title: "Deposit and refund rules", done: false },
      ],
      doneCount: 2,
      totalCount: 5,
    });
  }

  if (repos.chatThreads.listByProjectId(TIDEWATER_HARBOR_PROJECT_ID).length === 0) {
    repos.chatThreads.create({
      id: "t1",
      projectId: TIDEWATER_HARBOR_PROJECT_ID,
      goalId: "gol_harbor_pilot",
      starterUserId: maraId,
      title: "Drag a stay to another berth",
      branch: "berth-drag",
      stage: "working",
      driverAgent: "Claude",
      diffAdd: 184,
      diffDel: 22,
      summary: "Drag a stay on the calendar to a berth that fits; no stay can overlap after a move.",
    });
    repos.chatThreads.create({
      id: "t2",
      projectId: TIDEWATER_HARBOR_PROJECT_ID,
      goalId: "gol_harbor_pilot",
      starterUserId: maraId,
      title: "Deposit and refund rules",
      branch: "deposits",
      stage: "waiting",
      need: "Refund deposit in full up to 48 hours before arrival, or prorate?",
      driverAgent: "Codex",
      diffAdd: 96,
      diffDel: 8,
      summary: "Needs your call: refund the deposit in full up to 48 hours before arrival, or prorate?",
    });
    repos.chatThreads.create({
      id: "t4",
      projectId: TIDEWATER_HARBOR_PROJECT_ID,
      goalId: "gol_harbor_pilot",
      starterUserId: maraId,
      title: "Harbormaster daily report",
      branch: "daily-report",
      stage: "review",
      checksPassed: true,
      driverAgent: "Claude",
      diffAdd: 312,
      diffDel: 40,
      summary: "Arrivals, departures and unpaid deposits on one page, with a print view.",
    });
    repos.chatThreads.create({
      id: "t8",
      projectId: TIDEWATER_HARBOR_PROJECT_ID,
      goalId: "gol_harbor_pilot",
      starterUserId: priyaId,
      title: "Reminder texts before arrival",
      branch: "reminders",
      stage: "review",
      checksFailed: true,
      driverAgent: "Codex",
      diffAdd: 88,
      diffDel: 6,
      summary: "Texts each boater the day before arrival with the berth and the tide.",
    });
    repos.chatThreads.create({
      id: "t5",
      projectId: TIDEWATER_HARBOR_PROJECT_ID,
      goalId: "gol_harbor_pilot",
      starterUserId: maraId,
      title: "Import NOAA tide tables",
      branch: "tides",
      stage: "done",
      checksPassed: true,
      merged: true,
      driverAgent: "Antigravity",
      diffAdd: 140,
      diffDel: 3,
      summary: "Merged. Tide height shows on every arrival.",
    });
    repos.chatMessages.append({
      projectId: TIDEWATER_HARBOR_PROJECT_ID,
      threadId: "t4",
      senderKind: "me",
      senderName: "Mara Okafor",
      body: "/goal Ship the Port of Astoria pilot by Friday. Dale needs the harbormaster report and both phone apps.",
    });
    repos.chatMessages.append({
      projectId: TIDEWATER_HARBOR_PROJECT_ID,
      threadId: "t4",
      senderKind: "agent",
      senderName: "Claude Code",
      body: "Checks passed (64 of 64 proved). Daily report preview is live and ready for production promotion.",
      card: { kind: "review", threadId: "t4", label: "Ready to promote v42" },
    });
  }

  if (repos.prdSections.listByProjectId(TIDEWATER_HARBOR_PROJECT_ID).length === 0) {
    repos.prdSections.upsert({
      id: "prd_booking",
      projectId: TIDEWATER_HARBOR_PROJECT_ID,
      slug: "booking",
      title: "Booking a stay",
      bodyMd: "A stay has an arrival and departure date. No two stays may occupy the same berth on the same night. Checkout day is free for the next arrival.",
      syncState: "InStep",
      sortOrder: 0,
      stories: [
        {
          id: "sty_book",
          projectId: TIDEWATER_HARBOR_PROJECT_ID,
          sectionId: "prd_booking",
          title: "Book a berth",
          bodyMd: "As a boater, I want to reserve a berth for my dates so a slip is waiting when I arrive.",
          syncState: "InStep",
          prdVersionAtLink: 1,
          specVersion: 1,
          rules: [
            { id: "rul_overlap", storyId: "sty_book", heading: "No two stays share a berth on the same night", quintSource: "alwaysNoOverlap(m)", status: "Proved", checking: false },
            { id: "rul_checkout", storyId: "sty_book", heading: "Checkout day is free for the next arrival", quintSource: "overlaps(a, b)", status: "Proved", checking: false },
          ],
        },
      ],
    });
    repos.prdSections.upsert({
      id: "prd_deposits",
      projectId: TIDEWATER_HARBOR_PROJECT_ID,
      slug: "deposits",
      title: "Deposits and refunds",
      bodyMd: "A booking is held for 15 minutes while the boater pays a deposit of one night. Refunds never exceed what was paid.",
      syncState: "PrdAhead",
      sortOrder: 1,
      stories: [
        {
          id: "sty_deposit",
          projectId: TIDEWATER_HARBOR_PROJECT_ID,
          sectionId: "prd_deposits",
          title: "Hold a deposit",
          bodyMd: "As a boater, I want my berth held while I pay so nobody takes it mid-checkout.",
          syncState: "PrdAhead",
          prdVersionAtLink: 1,
          specVersion: 1,
          rules: [
            { id: "rul_refund", storyId: "sty_deposit", heading: "A refund never exceeds what was paid", quintSource: "alwaysRefundWithinPaid(b)", status: "Failing", checking: false },
          ],
        },
      ],
    });
  }

  if (repos.designVersions.listByProjectId(TIDEWATER_HARBOR_PROJECT_ID).length === 0) {
    repos.designVersions.create({
      projectId: TIDEWATER_HARBOR_PROJECT_ID,
      versionNum: 1,
      summary: "Berth calendar",
      screens: [{ name: "calendar", html: "<section><h2>Berth calendar</h2><p>240 slips</p></section>" }],
      verdict: "approved",
      verdictBy: "Rin Takeda",
    });
    repos.designVersions.create({
      projectId: TIDEWATER_HARBOR_PROJECT_ID,
      versionNum: 2,
      summary: "Report page, print view",
      screens: [{ name: "arrivals", html: "<section><h2>Harbormaster Daily Report</h2><p>Unpaid deposits sorted first</p></section>" }],
      verdict: "changes",
      verdictBy: "Dale Whitcombe",
    });
    repos.reviewLinks.upsert({
      projectId: TIDEWATER_HARBOR_PROJECT_ID,
      token: TIDEWATER_REVIEW_TOKEN,
      enabled: true,
      externalViews: 14,
      lastVisitorName: "Dale Whitcombe",
      expiresAt: null,
    });
    repos.reviewPins.create({
      projectId: TIDEWATER_HARBOR_PROJECT_ID,
      versionNum: 2,
      authorName: "Dale Whitcombe",
      screenName: "calendar",
      pinX: 86,
      pinY: 14,
      body: 'We say "slip", not "berth", on anything a boater sees.',
    });
  }
}

function seedSecondaryProjects(repos: VibeCloudRepositories): void {
  if (!repos.projects.findById(TIDEWATER_FIELDNOTES_PROJECT_ID)) {
    repos.projects.create({
      id: TIDEWATER_FIELDNOTES_PROJECT_ID,
      orgId: TIDEWATER_ORG_ID,
      slug: "fieldnotes",
      name: "Fieldnotes",
      clientName: "Tidewater",
      repoUrl: "https://git.vibecloud.example/tidewater/fieldnotes.git",
      previewUrl: "https://main.fieldnotes.preview.vibecloud.example",
      productionUrl: null,
      productionVersion: 0,
      projectCapCents: 500,
    });
  }
  if (!repos.projects.findById(TIDEWATER_LEDGERLINE_PROJECT_ID)) {
    repos.projects.create({
      id: TIDEWATER_LEDGERLINE_PROJECT_ID,
      orgId: TIDEWATER_ORG_ID,
      slug: "ledgerline",
      name: "Ledgerline",
      clientName: "Tidewater",
      repoUrl: "https://git.vibecloud.example/tidewater/ledgerline.git",
      previewUrl: "https://ledger.preview.vibecloud.example",
      productionUrl: "https://ledger.tidewater.example",
      productionVersion: 12,
      projectCapCents: 5000,
    });
    repos.projects.update(TIDEWATER_LEDGERLINE_PROJECT_ID, { autoMerge: true });
  }
}

function seedAgentsApprovalsAndPrefs(repos: VibeCloudRepositories, maraId: string): string {
  if (repos.connectedAgents.listByUserAndOrg(maraId, TIDEWATER_ORG_ID).length === 0) {
    repos.connectedAgents.create({
      userId: maraId,
      orgId: TIDEWATER_ORG_ID,
      vendor: "Claude",
      way: "local",
      label: "Claude Max",
      deviceName: "MacBook Pro",
      windowUsedPct: 78,
      windowResetsAt: "2h 8m",
      sortOrder: 0,
    });
    repos.connectedAgents.create({
      userId: maraId,
      orgId: TIDEWATER_ORG_ID,
      vendor: "Codex",
      way: "local",
      label: "ChatGPT Pro",
      deviceName: "MacBook Pro",
      windowUsedPct: 31,
      windowResetsAt: "4d 5h",
      sortOrder: 1,
    });
    repos.connectedAgents.create({
      userId: maraId,
      orgId: TIDEWATER_ORG_ID,
      vendor: "Antigravity",
      way: "local",
      label: "AI Ultra",
      deviceName: "Studio Mac mini",
      windowUsedPct: 12,
      windowResetsAt: "3h 30m",
      sortOrder: 2,
    });
    repos.connectedAgents.create({
      userId: maraId,
      orgId: TIDEWATER_ORG_ID,
      vendor: "Claude",
      way: "key",
      label: "Studio API key",
      deviceName: "Cloud containers",
      keyLast4: "4f2a",
      keySpendCents: 1420,
      keyCapCents: 5000,
      sortOrder: 3,
    });
  }

  const existingApprovals = repos.approvals.listByOrgId(TIDEWATER_ORG_ID);
  let prodApprovalId = existingApprovals.find((item) => item.kind === "ProductionDeploy")?.id;
  if (!prodApprovalId) {
    const prodApproval = repos.approvals.create({
      id: "apr_harbor_v42",
      orgId: TIDEWATER_ORG_ID,
      projectId: TIDEWATER_HARBOR_PROJECT_ID,
      threadId: "t4",
      kind: "ProductionDeploy",
      title: "Promote Harbor Booking v42 (Harbormaster daily report)",
      detail: "All 10 check stages passed (64 of 64 proved). Passkey required to ship to book.portofastoria.example.",
      cents: 0,
      requiresPasskey: true,
      targetRoles: ["Owner", "Admin"],
      raisedBy: "Claude Code",
      expiresAt: Date.now() + APPROVAL_EXPIRY_MS,
    });
    prodApprovalId = prodApproval.id;
    repos.approvals.create({
      id: "apr_fieldnotes_cap",
      orgId: TIDEWATER_ORG_ID,
      projectId: TIDEWATER_FIELDNOTES_PROJECT_ID,
      threadId: null,
      kind: "SpendOverLimit",
      title: "Priya Raman asked to raise the Fieldnotes cap to $20.00",
      detail: "iOS and Android store builds are waiting on the $5.00 monthly project cap.",
      cents: 2000,
      requiresPasskey: true,
      targetRoles: ["Owner", "Billing"],
      raisedBy: "Priya Raman",
      expiresAt: Date.now() + APPROVAL_EXPIRY_MS,
    });
  }

  if (!repos.notificationPrefs.getByUserId(maraId)) {
    repos.notificationPrefs.upsert({
      userId: maraId,
      channels: [
        { channel: "Push", paired: true, targetAddress: "Mara's iPhone" },
        { channel: "Telegram", paired: true, targetAddress: "@mara_okafor" },
        { channel: "Email", paired: false, targetAddress: null },
      ],
      quietHoursEnabled: true,
      quietStart: "22:00",
      quietEnd: "07:00",
      urgentKinds: ["ProductionDeploy", "DatabaseRestore", "StoreSubmission"],
      askFirstMatrix: {
        ProductionDeploy: true,
        DatabaseRestore: true,
        StoreSubmission: true,
        DesktopRelease: true,
        Deletion: true,
        EditSecrets: true,
        SpendOverLimit: true,
      },
    });
  }

  if (repos.activityLog.listByOrgId(TIDEWATER_ORG_ID).length === 0) {
    repos.activityLog.append({
      orgId: TIDEWATER_ORG_ID,
      category: "billing",
      actorUserId: maraId,
      actorName: "Mara Okafor",
      actorRole: "Owner",
      channel: "web",
      summary: "Added $25.00 to the wallet from card 4242",
    });
    repos.activityLog.append({
      orgId: TIDEWATER_ORG_ID,
      category: "security",
      actorUserId: maraId,
      actorName: "Jonas Lind",
      actorRole: "Admin",
      channel: "web",
      summary: "Set NOAA_TOKEN in Harbor Booking for preview",
    });
  }

  return prodApprovalId;
}

export function seedTidewaterSandbox(
  repos: VibeCloudRepositories,
  cipher: OrgFieldCipher,
): SeededTidewaterResult {
  const { maraId, priyaId } = seedUsersAndOrgs(repos);
  seedBillingAndKeys(repos);
  seedHarborProject(repos, cipher, maraId, priyaId);
  seedSecondaryProjects(repos);
  const pendingProdApprovalId = seedAgentsApprovalsAndPrefs(repos, maraId);

  return {
    orgId: TIDEWATER_ORG_ID,
    maraUserId: maraId,
    harborProjectId: TIDEWATER_HARBOR_PROJECT_ID,
    reviewToken: TIDEWATER_REVIEW_TOKEN,
    pendingProdApprovalId,
  };
}
