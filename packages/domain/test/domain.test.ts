import {
  asApprovalId,
  asDealKeyCode,
  asOrgId,
  asProjectId,
  asThreadId,
  asUserId,
  MCP_ALLOWED_ACTIONS,
  MCP_BROWSER_ONLY_ACTIONS,
  UNKNOWN_PASSKEY_ERROR,
  type AgentAccountId,
  type ApprovalItem,
  type AutoTopUpConfig,
  type CacheArtifactMeta,
  type ChatThread,
  type CheckRunId,
  type ConnectedAgent,
  type ContainerId,
  type ContainerInstance,
  type DealKey,
  type DesignVersion,
  type DesignVersionId,
  type GoalId,
  type PinId,
  type ReviewPin,
  type StaffOrgRow,
  type SwarmGoal,
} from "@repo/contracts";
import { describe, expect, test } from "vitest";
import {
  accrueMillicents,
  applyClientReviewVerdict,
  applyTopUp,
  buildMemberRemovalCleanupPlan,
  buildUsageLineItem,
  CACHE_QUOTA_BYTES,
  canReadCacheArtifact,
  canStartAppBuild,
  chargeWallet,
  CHECK_STAGE_COUNT,
  checklistItemCountForPlatform,
  classifyThreadGroup,
  computeBuilderPlanFeeCents,
  computeCapAlertLevel,
  computePrdSyncState,
  CONTAINER_IDLE_LIMIT_SECS,
  CONTAINER_RETENTION_SECS,
  createInitialOrgWallet,
  evaluateDealKeyRedemption,
  evaluateInviteAcceptance,
  evaluateMagicLink,
  evaluateMcpAction,
  evaluateMemberRoleChange,
  evaluatePasskeySignIn,
  evaluateSupportViewAccess,
  evaluateWarmSparePool,
  executeCheckPipeline,
  INVITE_TTL_MS,
  MAGIC_LINK_TTL_MS,
  may,
  mayInOrg,
  permissionsForRole,
  planSwarmGoal,
  priceProviderCharge,
  priceWithDealKey,
  promoteToProduction,
  reapIdleContainers,
  refundPaidBalance,
  requiresPasskeyApproval,
  rollbackProduction,
  runMergeAllReady,
  selectNextAgentAccount,
  settleApproval,
  shouldOfferCloudHandoff,
  sortStaffOrgsLowestMarginFirst,
  summarizePrdRules,
  transitionThreadConflict,
  validateCachePut,
  verifyExportBundleManifest,
} from "../src/index.ts";

describe("@repo/domain identity & RBAC", () => {
  test("enforces exact permission matrix, suspended org restrictions, and last-owner protection", () => {
    expect(may("Owner", "DeleteOrganization")).toBe(true);
    expect(may("Admin", "ApproveProduction")).toBe(true);
    expect(may("Admin", "ManageCards")).toBe(false);
    expect(may("Admin", "SetCaps")).toBe(false);
    expect(may("Developer", "Build")).toBe(true);
    expect(may("Developer", "SeeUsage")).toBe(false);
    expect(may("Billing", "ManageCards")).toBe(true);
    expect(may("Billing", "Build")).toBe(false);
    expect(may("Reviewer", "Comment")).toBe(true);
    expect(may("Reviewer", "Clone")).toBe(false);

    expect(mayInOrg("Developer", "Build", true)).toBe(false);
    expect(mayInOrg("Developer", "Clone", true)).toBe(true);
    expect(mayInOrg("Billing", "ManageCards", true)).toBe(true);
    expect(mayInOrg("Billing", "SetCaps", true)).toBe(false);
    expect(permissionsForRole("Owner", true)).toEqual([
      "SeeUsage",
      "ManageCards",
      "SeeInvoices",
      "ReadRecord",
      "Clone",
    ]);

    const soleOwnerDemote = evaluateMemberRoleChange({
      actorRole: "Owner",
      targetRole: "Owner",
      nextRole: "Admin",
      ownerCount: 1,
      isSelf: true,
      orgPhase: "Active",
      orgSuspended: false,
    });
    expect(soleOwnerDemote.allowed).toBe(false);

    const moveDevToBilling = evaluateMemberRoleChange({
      actorRole: "Owner",
      targetRole: "Developer",
      nextRole: "Billing",
      ownerCount: 1,
      isSelf: false,
      orgPhase: "Active",
      orgSuspended: false,
    });
    expect(moveDevToBilling.allowed).toBe(true);
    expect(moveDevToBilling.requiresCleanup).toBe(true);

    const cleanup = buildMemberRemovalCleanupPlan({
      userId: asUserId("u_dev"),
      email: "dev@tidewater.example",
      activeThreadIds: [asThreadId("t1")],
      activeContainerIds: ["hb-2"],
      activeSessionIds: ["sess_1"],
    });
    expect(cleanup.stopTurnThreadIds).toEqual(["t1"]);
    expect(cleanup.wipeCloudBoxLogins).toBe(true);
    expect(cleanup.revokeGitCredentials).toBe(true);
    expect(cleanup.handoffThreadActionLabel).toBe("Continue on my account");
  });

  test("enforces passkey non-creation, 15m magic links, 7d invites, support view audit, and staff sorting", () => {
    expect(evaluatePasskeySignIn(false)).toEqual({
      ok: false,
      error: UNKNOWN_PASSKEY_ERROR,
    });
    expect(evaluatePasskeySignIn(true)).toEqual({ ok: true, error: null });

    const now = Date.UTC(2026, 11, 5, 14, 0, 0);
    expect(
      evaluateMagicLink({ createdAt: now - 5 * 60_000, usedAt: null, invalidated: false, now }),
    ).toEqual({ valid: true, reason: "ok" });
    expect(
      evaluateMagicLink({ createdAt: now - MAGIC_LINK_TTL_MS, usedAt: null, invalidated: false, now }),
    ).toEqual({ valid: false, reason: "expired" });

    expect(
      evaluateInviteAcceptance({
        inviteEmail: "priya@tidewater.example",
        userEmail: "PRIYA@tidewater.example",
        status: "pending",
        createdAt: now - 2 * 86_400_000,
        expiresAt: now + 5 * 86_400_000,
        orgPhase: "Active",
        orgSuspended: false,
        now,
      }),
    ).toEqual({ ok: true, reason: "ok" });

    expect(
      evaluateInviteAcceptance({
        inviteEmail: "priya@tidewater.example",
        userEmail: "other@tidewater.example",
        status: "pending",
        createdAt: now,
        expiresAt: now + INVITE_TTL_MS,
        orgPhase: "Active",
        orgSuspended: false,
        now,
      }),
    ).toEqual({ ok: false, reason: "email_mismatch" });

    expect(
      evaluateSupportViewAccess({ isStaff: false, staffName: "Mara", orgId: asOrgId("org_1") }).allowed,
    ).toBe(false);
    const support = evaluateSupportViewAccess({
      isStaff: true,
      staffName: "Mara Okafor",
      orgId: asOrgId("org_1"),
    });
    expect(support.allowed).toBe(true);
    expect(support.readOnly).toBe(true);
    expect(support.auditEntry?.actorRole).toBe("Staff");

    const rows: StaffOrgRow[] = [
      {
        orgId: asOrgId("org_high"),
        name: "High Margin Co",
        slug: "high",
        planName: "Builder",
        builderSeats: 4,
        phase: "Active",
        suspended: false,
        balanceCents: 4000,
        providerCents: 1000,
        revenueCents: 1200,
        marginCents: 200,
        marginPercent: 16.7,
        activeDealKeyCode: null,
        createdAt: now,
      },
      {
        orgId: asOrgId("org_low"),
        name: "Deal Key Studio",
        slug: "low",
        planName: "Builder",
        builderSeats: 3,
        phase: "Active",
        suspended: false,
        balanceCents: 500,
        providerCents: 2000,
        revenueCents: 1000,
        marginCents: -1000,
        marginPercent: -100,
        activeDealKeyCode: "VC-FRIEND-2026",
        createdAt: now,
      },
    ];
    expect(sortStaffOrgsLowestMarginFirst(rows).map((r) => r.slug)).toEqual(["low", "high"]);
  });
});

describe("@repo/domain dollars-only billing & deal keys", () => {
  test("computes 20% floored markup, millicent carryover, $0 OwnInference, and separate receipt columns", () => {
    expect(priceProviderCharge(1000, "Building")).toEqual({
      meter: "Building",
      providerCents: 1000,
      markupCents: 200,
      totalCents: 1200,
      markupPercent: 20,
    });
    expect(priceProviderCharge(7, "Production")).toMatchObject({
      providerCents: 7,
      markupCents: 1,
      totalCents: 8,
    });
    expect(priceProviderCharge(500, "OwnInference")).toMatchObject({
      providerCents: 0,
      markupCents: 0,
      totalCents: 0,
    });
    expect(accrueMillicents(750, 600)).toEqual({
      billableCents: 1,
      nextCarriedMillicents: 350,
    });
    expect(computeCapAlertLevel(2500, 5000)).toBe(50);
    expect(computeCapAlertLevel(4000, 5000)).toBe(80);
    expect(computeCapAlertLevel(5000, 5000)).toBe(100);

    const line = buildUsageLineItem({
      id: "line_1",
      orgId: asOrgId("org_1"),
      projectId: asProjectId("harbor"),
      projectName: "Harbor Booking",
      dayIso: "2026-12-05",
      category: "Build",
      meter: "Building",
      label: "Container 8 vCPU",
      quantityLabel: "2.0 hours",
      providerCents: 14,
      createdAt: 1,
    });
    expect([line.providerCents, line.markupCents, line.totalCents]).toEqual([14, 2, 16]);
  });

  test("enforces spend order (Trial -> Included -> Prepaid, MeteredInference skips Trial), declines, refunds, and deal keys", () => {
    const now = Date.UTC(2026, 11, 5, 15, 0, 0);
    const baseWallet = {
      ...createInitialOrgWallet({ orgId: asOrgId("org_1"), trialEligible: true, now }),
      includedCents: 500,
      balanceCents: 1000,
    };
    const autoTopUp: AutoTopUpConfig = {
      enabled: true,
      thresholdCents: 500,
      amountCents: 2500,
      lastDeclinedAt: null,
      declinedCount: 0,
    };

    const meteredCharge = chargeWallet({
      wallet: baseWallet,
      autoTopUp,
      orgCapCents: 5000,
      projectSpentCents: 0,
      projectCapCents: 5000,
      providerCents: 500,
      meter: "MeteredInference",
      now,
    });
    expect(meteredCharge.trialUsedCents).toBe(0);
    expect(meteredCharge.includedUsedCents).toBe(500);
    expect(meteredCharge.balanceUsedCents).toBe(100);
    expect(meteredCharge.wallet.trialCents).toBe(500);

    const buildCharge = chargeWallet({
      wallet: meteredCharge.wallet,
      autoTopUp,
      orgCapCents: 5000,
      projectSpentCents: meteredCharge.projectSpentCents,
      projectCapCents: 5000,
      providerCents: 500,
      meter: "Building",
      now,
    });
    expect(buildCharge.trialUsedCents).toBe(500);
    expect(buildCharge.balanceUsedCents).toBe(100);
    expect(buildCharge.wallet.trialCents).toBe(0);
    expect(buildCharge.wallet.balanceCents).toBe(800);

    const declinedAuto = applyTopUp({
      wallet: buildCharge.wallet,
      autoTopUp,
      orgCapCents: 5000,
      amountCents: 2500,
      actorRole: "Owner",
      isAutoTopUp: true,
      declined: true,
      now,
    });
    expect(declinedAuto.ok).toBe(false);
    expect(declinedAuto.addedCents).toBe(0);
    expect(declinedAuto.wallet.balanceCents).toBe(800);
    expect(declinedAuto.autoTopUp.enabled).toBe(false);
    expect(declinedAuto.alert?.code).toBe("AUTO_TOPUP_DECLINED");

    const refunded = refundPaidBalance({
      wallet: { ...buildCharge.wallet, trialCents: 200, includedCents: 300, balanceCents: 800 },
      autoTopUp: { ...autoTopUp, enabled: true },
      actorRole: "Billing",
      now,
    });
    expect(refunded.ok).toBe(true);
    expect(refunded.refundedCents).toBe(800);
    expect(refunded.wallet.balanceCents).toBe(0);
    expect(refunded.wallet.trialCents).toBe(200);
    expect(refunded.wallet.includedCents).toBe(300);
    expect(refunded.autoTopUp.enabled).toBe(false);

    const percentKey: DealKey = {
      code: asDealKeyCode("VC-LAUNCH-50"),
      kind: "Percent",
      percent: 50,
      allowanceCents: 0,
      label: "50% off plan and markup",
      usesLeft: 5,
      maxUses: 5,
      status: "Active",
      expiresAt: now + 86_400_000,
      issuedBy: "Mara",
      createdAt: now,
    };
    const pricedPercent = priceWithDealKey({
      providerCents: 1000,
      meter: "Building",
      dealKey: percentKey,
    });
    expect(pricedPercent.providerCents).toBe(1000);
    expect(pricedPercent.markupCents).toBe(100);
    expect(pricedPercent.totalCents).toBe(1100);
    expect(computeBuilderPlanFeeCents(2, percentKey)).toEqual({
      monthlySeatFeeCents: 750,
      totalPlanCents: 1500,
      includedCents: 1000,
    });

    const unlimitedKey: DealKey = {
      ...percentKey,
      code: asDealKeyCode("VC-FRIEND-2026"),
      kind: "Unlimited",
      percent: 100,
      allowanceCents: 2500,
    };
    const pastAllowance = priceWithDealKey({
      providerCents: 3000,
      meter: "Building",
      dealKey: unlimitedKey,
      allowanceRemainingCents: 2500,
    });
    expect(pastAllowance.allowanceConsumedCents).toBe(2500);
    expect(pastAllowance.markupCents).toBe(0);
    expect(pastAllowance.totalCents).toBe(500);

    expect(
      evaluateDealKeyRedemption({
        code: "  vc-launch-50 ",
        dealKey: percentKey,
        actorRole: "Owner",
        orgSuspended: false,
        hasExistingKey: false,
        now,
      }).ok,
    ).toBe(true);
    expect(
      evaluateDealKeyRedemption({
        code: "VC-MISSING-99",
        dealKey: null,
        actorRole: "Owner",
        orgSuspended: false,
        hasExistingKey: false,
        now,
      }).reason,
    ).toBe("No deal key VC-MISSING-99");
  });
});

describe("@repo/domain containers & cache", () => {
  test("reaps idle containers without interrupting busy runs and enforces 20 GB cache LRU + ProofResults trust gate", () => {
    const now = Date.UTC(2026, 11, 5, 16, 0, 0);
    const containers: ContainerInstance[] = [
      {
        id: "hb-idle" as ContainerId,
        projectId: asProjectId("harbor"),
        threadId: asThreadId("t1"),
        ownerEmail: "mara@tidewater.example",
        size: "4vcpu_8gb",
        phase: "Ready",
        isSpare: false,
        restored: true,
        idleSecs: CONTAINER_IDLE_LIMIT_SECS,
        asleepSecs: 0,
        billedSecs: 900,
        chargedSecs: 900,
        savedSecs: 0,
        lastUsedAt: now - CONTAINER_IDLE_LIMIT_SECS * 1000,
        createdAt: now - 3600_000,
      },
      {
        id: "hb-busy" as ContainerId,
        projectId: asProjectId("harbor"),
        threadId: asThreadId("t2"),
        ownerEmail: "mara@tidewater.example",
        size: "8vcpu_16gb",
        phase: "Busy",
        isSpare: false,
        restored: true,
        idleSecs: CONTAINER_IDLE_LIMIT_SECS + 120,
        asleepSecs: 0,
        billedSecs: 900,
        chargedSecs: 900,
        savedSecs: 0,
        lastUsedAt: now - 900_000,
        createdAt: now - 3600_000,
      },
      {
        id: "hb-stale" as ContainerId,
        projectId: asProjectId("harbor"),
        threadId: null,
        ownerEmail: "mara@tidewater.example",
        size: "4vcpu_8gb",
        phase: "Hibernated",
        isSpare: false,
        restored: true,
        idleSecs: 600,
        asleepSecs: CONTAINER_RETENTION_SECS,
        billedSecs: 300,
        chargedSecs: 300,
        savedSecs: 3600,
        lastUsedAt: now - CONTAINER_RETENTION_SECS * 1000,
        createdAt: now - CONTAINER_RETENTION_SECS * 1000,
      },
    ];

    const reaped = reapIdleContainers({ orgId: asOrgId("org_1"), containers, now });
    expect(reaped.hibernatedIds).toEqual(["hb-idle"]);
    expect(reaped.destroyedIds).toEqual(["hb-stale"]);
    expect(reaped.savings).toHaveLength(1);
    expect(reaped.savings[0]?.savedCents).toBeGreaterThan(0);
    expect(reaped.containers.find((c) => c.id === "hb-busy")?.phase).toBe("Busy");

    expect(
      evaluateWarmSparePool({ currentSpares: 1, projectStopped: true, quietSecs: 0 }),
    ).toEqual({ targetSpares: 0, action: "sleep_spare" });

    const existing: CacheArtifactMeta[] = [
      {
        hash: "old_1",
        orgId: asOrgId("org_1"),
        projectId: asProjectId("harbor"),
        kind: "BuildOutput",
        trusted: false,
        digestSha256: "aaa",
        bytes: 12 * 1024 * 1024 * 1024,
        hits: 2,
        lastUsedAt: now - 5000,
        expiresAt: now + 86_400_000,
      },
      {
        hash: "new_2",
        orgId: asOrgId("org_1"),
        projectId: asProjectId("harbor"),
        kind: "BuildOutput",
        trusted: false,
        digestSha256: "bbb",
        bytes: 6 * 1024 * 1024 * 1024,
        hits: 1,
        lastUsedAt: now - 1000,
        expiresAt: now + 86_400_000,
      },
    ];

    const mismatch = validateCachePut({
      hash: "bad_hash",
      declaredDigestSha256: "abc",
      actualDigestSha256: "def",
      bytes: 100,
      kind: "BuildOutput",
      actor: "Run",
      existingOrgArtifacts: existing,
    });
    expect(mismatch.ok).toBe(false);

    const lruPut = validateCachePut({
      hash: "proof_branch",
      declaredDigestSha256: "sha_ok",
      actualDigestSha256: "sha_ok",
      bytes: 5 * 1024 * 1024 * 1024,
      kind: "ProofResults",
      actor: "Run",
      existingOrgArtifacts: existing,
      quotaBytes: CACHE_QUOTA_BYTES,
    });
    expect(lruPut.ok).toBe(true);
    expect(lruPut.trusted).toBe(false);
    expect(lruPut.evictedHashes).toEqual(["old_1"]);

    const branchProofArtifact: CacheArtifactMeta = {
      hash: "proof_branch",
      orgId: asOrgId("org_1"),
      projectId: asProjectId("harbor"),
      kind: "ProofResults",
      trusted: false,
      digestSha256: "sha_ok",
      bytes: 1024,
      hits: 0,
      lastUsedAt: now,
      expiresAt: now + 86_400_000,
    };
    expect(
      canReadCacheArtifact({
        artifact: branchProofArtifact,
        requesterOrgId: asOrgId("org_1"),
        isMainCheck: true,
        now,
      }),
    ).toEqual({ allowed: false, reason: "untrusted_proof_for_main" });

    const trustedPut = validateCachePut({
      hash: "proof_main",
      declaredDigestSha256: "sha_ok",
      actualDigestSha256: "sha_ok",
      bytes: 1024,
      kind: "ProofResults",
      actor: "TrustedRun",
      existingOrgArtifacts: [],
    });
    expect(trustedPut.ok).toBe(true);
    expect(trustedPut.trusted).toBe(true);
  });
});

describe("@repo/domain checks, hosting, approvals, builds & workspace MCP", () => {
  test("runs 10-stage checks with trusted-main reuse and enforces failed prod deploy + approval spend + DB-safe rollback", () => {
    const now = Date.UTC(2026, 11, 5, 17, 0, 0);
    const mainRun = executeCheckPipeline({
      id: "chk_1" as CheckRunId,
      projectId: asProjectId("harbor"),
      threadId: null,
      trigger: "merge",
      commitSha: "abc1234",
      trustedMain: true,
      stagePlans: {
        setup: { cached: true, trustedCache: true },
        model: { cached: true, trustedCache: false, durationSecs: 6 },
        proofs: { cached: true, trustedCache: true },
      },
      now,
    });
    expect(mainRun.stages).toHaveLength(CHECK_STAGE_COUNT);
    expect(mainRun.status).toBe("passed");
    expect(mainRun.stages[0]?.status).toBe("reused");
    expect(mainRun.stages[2]?.status).toBe("ok");
    expect(mainRun.stages[6]?.status).toBe("reused");

    const failedRun = executeCheckPipeline({
      id: "chk_2" as CheckRunId,
      projectId: asProjectId("harbor"),
      threadId: asThreadId("t8"),
      trigger: "push",
      commitSha: "def5678",
      trustedMain: false,
      stagePlans: {
        proofs: { durationSecs: 11, failEvidence: "Unproved obligation in depositRefund" },
      },
      now,
    });
    expect(failedRun.status).toBe("failed");
    expect(failedRun.evidenceKind).toBe("UnprovedRule");
    expect(failedRun.stages[6]?.status).toBe("fail");
    expect(failedRun.stages[7]?.status).toBe("cut");

    const approval: ApprovalItem = {
      id: asApprovalId("apr_prod_1"),
      orgId: asOrgId("org_1"),
      projectId: asProjectId("harbor"),
      threadId: asThreadId("t4"),
      kind: "ProductionDeploy",
      title: "Ship Harbor Booking v42",
      detail: "Promote checked branch daily-report",
      cents: 0,
      requiresPasskey: requiresPasskeyApproval({ kind: "ProductionDeploy" }),
      status: "approved",
      targetRoles: ["Owner", "Admin"],
      passkeyVerified: true,
      settledBy: "Mara Okafor",
      expiresAt: now + 3600_000,
      createdAt: now - 60_000,
    };

    const failedDeploy = promoteToProduction({
      currentProdVersion: 41,
      currentDbSnapshotId: "snap_db_41",
      candidateVersion: 42,
      candidateChecksPassed: true,
      approval,
      actorRole: "Owner",
      passkeyVerified: true,
      simulateFail: true,
      now,
    });
    expect(failedDeploy.ok).toBe(false);
    expect(failedDeploy.prodVersion).toBe(41);
    expect(failedDeploy.dbSnapshotId).toBe("snap_db_41");
    expect(failedDeploy.approvalSpent).toBe(true);
    expect(failedDeploy.updatedApproval?.status).toBe("spent");

    const reuseSpent = promoteToProduction({
      currentProdVersion: 41,
      currentDbSnapshotId: "snap_db_41",
      candidateVersion: 42,
      candidateChecksPassed: true,
      approval: failedDeploy.updatedApproval,
      actorRole: "Owner",
      passkeyVerified: true,
      now,
    });
    expect(reuseSpent.ok).toBe(false);

    const rolledBack = rollbackProduction({
      currentProdVersion: 41,
      currentDbSnapshotId: "snap_db_41",
      targetVersion: 40,
      shippedVersions: [40, 41],
      actorRole: "Admin",
    });
    expect(rolledBack.ok).toBe(true);
    expect(rolledBack.prodVersion).toBe(40);
    expect(rolledBack.dbSnapshotId).toBe("snap_db_41");
    expect(rolledBack.dbUntouched).toBe(true);

    const settled = settleApproval({
      approval: { ...approval, status: "pending", passkeyVerified: false },
      actorRole: "Owner",
      actorName: "Mara",
      passkeyVerified: false,
      decision: "approve",
      now,
    });
    expect(settled.ok).toBe(false);
    expect(checklistItemCountForPlatform("ios")).toBe(4);
    expect(
      canStartAppBuild({
        platform: "ios",
        enabled: true,
        checklist: [],
        checklistRemaining: 2,
        hasSigningKey: true,
        shipsUnsigned: false,
        state: "idle",
        buildNumber: 0,
        releasedVersion: null,
        rejectionReason: null,
        downloadUrl: null,
      }).ok,
    ).toBe(false);
  });

  test("enforces thread conflicts, swarm limits, PRD sync, client review verdicts, agent failover, MCP 8/8 policy, and export completeness", () => {
    const now = Date.UTC(2026, 11, 5, 18, 0, 0);
    const thread: ChatThread = {
      id: asThreadId("t4"),
      projectId: asProjectId("harbor"),
      goalId: "goal_1" as GoalId,
      title: "Harbormaster daily report",
      branch: "daily-report",
      ownerEmail: "mara@tidewater.example",
      stage: "review",
      group: "needs_you",
      checksPassed: true,
      checksFailed: false,
      cantMerge: false,
      merged: false,
      retryCount: 0,
      accountId: null,
      containerId: "hb-4",
      diffAdd: 312,
      diffDel: 40,
      costCents: 12,
      summary: "Daily report",
      deployedVersion: null,
      createdAt: now - 10_000,
      endedAt: now - 1000,
    };
    expect(classifyThreadGroup(thread, "mara@tidewater.example")).toBe("needs_you");

    const conflicted = transitionThreadConflict({ thread, action: "mark_conflict" });
    expect(conflicted.ok).toBe(true);
    expect(conflicted.thread.cantMerge).toBe(true);
    const rebased = transitionThreadConflict({ thread: conflicted.thread, action: "rebase" });
    expect(rebased.ok).toBe(true);
    expect(rebased.thread.cantMerge).toBe(false);
    expect(rebased.thread.checksPassed).toBe(false);

    const activeGoal: SwarmGoal = {
      id: "goal_1" as GoalId,
      projectId: asProjectId("harbor"),
      text: "Ship pilot",
      phase: "Active",
      limit: 5,
      doneCount: 2,
      totalCount: 7,
      threadIds: [asThreadId("t4")],
      createdAt: now,
    };
    expect(
      planSwarmGoal({ goalText: "New goal", taskCount: 3, existingOpenGoal: activeGoal })
        .needsGoalChoice,
    ).toBe(true);
    expect(
      planSwarmGoal({ goalText: "Ship pilot", taskCount: 7, limit: 5, existingOpenGoal: null }),
    ).toMatchObject({ ok: true, clampedLimit: 5, startNowCount: 5, queuedCount: 2 });

    const batch = runMergeAllReady({
      threads: [
        { ...thread, id: asThreadId("t_first"), createdAt: now - 20_000 },
        { ...thread, id: asThreadId("t_conflict"), createdAt: now - 10_000 },
        { ...thread, id: asThreadId("t_after"), createdAt: now - 5_000 },
      ],
      conflictThreadIds: new Set(["t_conflict"]),
      paused: false,
      mirrored: false,
    });
    expect(batch.mergedIds).toEqual(["t_first"]);
    expect(batch.stoppedOnConflictId).toBe("t_conflict");
    expect(batch.threads.find((t) => t.id === "t_conflict")?.cantMerge).toBe(true);

    expect(
      computePrdSyncState({
        sectionVersion: 3,
        prdVersionAtLink: 2,
        specVersion: 2,
        specVersionAtLink: 2,
      }),
    ).toBe("PrdAhead");
    expect(summarizePrdRules([]).headerSummary).toBe("0 of 0 proved");

    const designV4: DesignVersion = {
      id: "dv_4" as DesignVersionId,
      projectId: asProjectId("harbor"),
      versionNum: 4,
      summary: "Berth calendar layout",
      previewHtml: "<div>v4</div>",
      approved: false,
      approvedBy: [],
      changesRequestedBy: [],
      openPinCount: 1,
      createdAt: now,
    };
    const openPin: ReviewPin = {
      id: "pin_1" as PinId,
      projectId: asProjectId("harbor"),
      versionNum: 4,
      num: 1,
      reviewerName: "Dale",
      panel: "Calendar",
      x: 42,
      y: 28,
      body: "Make low-tide warning bolder",
      state: "open",
      threadId: null,
      fixedInVersion: null,
      replies: [],
      createdAt: now,
    };
    const approvedWithOpenPin = applyClientReviewVerdict({
      version: designV4,
      pins: [openPin],
      reviewerName: "Dale",
      verdict: "approve",
    });
    expect(approvedWithOpenPin.approved).toBe(false);
    const approvedClean = applyClientReviewVerdict({
      version: designV4,
      pins: [{ ...openPin, state: "resolved" }],
      reviewerName: "Dale",
      verdict: "approve",
    });
    expect(approvedClean.approved).toBe(true);

    const accounts: ConnectedAgent[] = [
      {
        id: "a1" as AgentAccountId,
        userId: asUserId("u1"),
        orgId: asOrgId("org_1"),
        vendor: "Claude",
        way: "local",
        label: "Claude Max",
        deviceName: "MacBook Pro",
        ownerEmail: "mara@tidewater.example",
        keyLast4: null,
        keySpendCents: 0,
        keyCapCents: 0,
        failoverOrder: 1,
        windows: [{ name: "5 hours", usedRatio: 1.0, resetsMin: 40 }],
        active: true,
      },
      {
        id: "a6" as AgentAccountId,
        userId: asUserId("u1"),
        orgId: asOrgId("org_1"),
        vendor: "Claude",
        way: "box",
        label: "Claude Work",
        deviceName: "Cloud box",
        ownerEmail: "mara@tidewater.example",
        keyLast4: null,
        keySpendCents: 0,
        keyCapCents: 0,
        failoverOrder: 2,
        windows: [{ name: "5 hours", usedRatio: 0.2, resetsMin: 180 }],
        active: true,
      },
    ];
    const failoverBlocked = selectNextAgentAccount({ accounts, currentAccountId: "a1" });
    expect(failoverBlocked.needsSecondAccountConsent).toBe(true);
    const failoverAllowed = selectNextAgentAccount({
      accounts,
      currentAccountId: "a1",
      sameVendorSecondAccountConsent: true,
    });
    expect(failoverAllowed.selectedAccount?.id).toBe("a6");
    expect(
      shouldOfferCloudHandoff({ idleMinutes: 2, hasLocalSession: true, hasCloudFallback: true }),
    ).toBe(true);

    for (const allowed of MCP_ALLOWED_ACTIONS) {
      const res = evaluateMcpAction({ action: allowed, actorRole: "Owner" });
      expect(res.allowed).toBe(true);
      expect(res.browserOnly).toBe(false);
    }
    for (const browserOnly of MCP_BROWSER_ONLY_ACTIONS) {
      const res = evaluateMcpAction({ action: browserOnly, actorRole: "Owner" });
      expect(res.allowed).toBe(false);
      expect(res.browserOnly).toBe(true);
      expect(res.browserUrl).toContain("http://localhost:5174/#");
    }
    expect(evaluateMcpAction({ action: "ReadUsage", actorRole: "Developer" }).allowed).toBe(false);

    expect(
      verifyExportBundleManifest({
        projectId: asProjectId("harbor"),
        projectSlug: "harbor",
        hasRepository: true,
        hasDataDump: true,
        hasDeployFile: true,
        hasEnvExampleOnly: true,
        hasReadme: true,
        files: [],
        generatedAt: now,
      }),
    ).toEqual({ valid: true, missingItems: [] });
  });
});
