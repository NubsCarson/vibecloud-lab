import {
  MCP_ALLOWED_ACTIONS,
  MCP_BROWSER_ONLY_ACTIONS,
  type BillingSummary,
  type CheckRun,
  type ClientReviewBundle,
  type Deployment,
  type ExportBundleManifest,
} from "@repo/contracts";
import Stripe from "stripe";
import { afterEach, describe, expect, it } from "vitest";
import {
  createTestHarness,
  TEST_STRIPE_WEBHOOK_KEY,
  type TestHarness,
} from "./helpers.ts";

let activeHarness: TestHarness | null = null;

function setupHarness(): TestHarness {
  activeHarness = createTestHarness();
  return activeHarness;
}

afterEach(() => {
  activeHarness?.close();
  activeHarness = null;
});

describe("Dollars-only Billing, Deal Keys, and Stripe Webhooks", () => {
  it("enforces 20% floored markup, zero credits, declined auto top-up behavior, paid-only refund, and deal keys", async () => {
    const h = setupHarness();
    const { cookie } = await h.loginDemo();

    const summaryRes = await h.json<BillingSummary>("GET", "/api/billing/summary", { cookie });
    expect(summaryRes.status).toBe(200);
    expect(JSON.stringify(summaryRes.data).toLowerCase()).not.toContain("credit");
    for (const line of summaryRes.data.lines) {
      if (line.meter === "OwnInference") {
        expect(line.totalCents).toBe(0);
      } else {
        const expectedMarkup = Math.floor((line.providerCents * 20) / 100);
        expect(line.markupCents).toBe(expectedMarkup);
        expect(line.totalCents).toBe(line.providerCents + expectedMarkup);
      }
    }

    const tooSmallTopUp = await h.json("POST", "/api/billing/topup", {
      cookie,
      body: { amountCents: 500 },
    });
    expect(tooSmallTopUp.status).toBe(400);

    const balanceBeforeDecline = summaryRes.data.wallet.balanceCents;
    const declined = await h.json<BillingSummary>("POST", "/api/billing/topup", {
      cookie,
      body: { amountCents: 2500, isAutoTopUp: true, simulateDecline: true },
    });
    expect(declined.status).toBe(200);
    expect(declined.data.wallet.balanceCents).toBe(balanceBeforeDecline);
    expect(declined.data.autoTopUp.enabled).toBe(false);
    expect(declined.data.alerts.some((a) => a.code === "AUTO_TOPUP_DECLINED")).toBe(true);

    const includedBeforeRefund = declined.data.wallet.includedCents;
    const refunded = await h.json<BillingSummary>("POST", "/api/billing/refund", { cookie });
    expect(refunded.status).toBe(200);
    expect(refunded.data.wallet.balanceCents).toBe(0);
    expect(refunded.data.wallet.includedCents).toBe(includedBeforeRefund);
    expect(refunded.data.autoTopUp.enabled).toBe(false);

    const revokedKey = await h.json<{ error: string }>("POST", "/api/billing/deal-key/redeem", {
      cookie,
      body: { code: "VC-PILOT-ASTORIA" },
    });
    expect(revokedKey.status).toBe(400);
    expect(revokedKey.data.error).toContain("revoked");

    const unknownKey = await h.json<{ error: string }>("POST", "/api/billing/deal-key/redeem", {
      cookie,
      body: { code: "VC-DOES-NOT-EXIST" },
    });
    expect(unknownKey.status).toBe(400);

    const redeemed = await h.json<BillingSummary>("POST", "/api/billing/deal-key/redeem", {
      cookie,
      body: { code: "VC-LAUNCH-50" },
    });
    expect(redeemed.status).toBe(200);
    expect(redeemed.data.activeDealKey?.code).toBe("VC-LAUNCH-50");

    const removed = await h.json<BillingSummary>("DELETE", "/api/billing/deal-key/redeem", {
      cookie,
    });
    expect(removed.status).toBe(200);
    expect(removed.data.activeDealKey).toBeNull();
  });

  it("verifies signed Stripe webhooks and deduplicates replays idempotently", async () => {
    const h = setupHarness();
    const { cookie } = await h.loginDemo();

    const before = await h.json<BillingSummary>("GET", "/api/billing/summary", { cookie });
    const badSig = await h.json("POST", "/api/billing/webhooks/stripe", {
      rawBody: JSON.stringify({ id: "evt_bad" }),
      headers: { "stripe-signature": "t=123,v1=deadbeef" },
    });
    expect(badSig.status).toBe(400);

    const payload = JSON.stringify({
      id: "evt_test_checkout_001",
      object: "event",
      type: "checkout.session.completed",
      data: {
        object: {
          id: "cs_test_001",
          amount_total: 2500,
          metadata: { orgId: "org_tidewater" },
        },
      },
    });
    const stripe = new Stripe("sk_test_signing_helper");
    const sigHeader = stripe.webhooks.generateTestHeaderString({
      payload,
      secret: TEST_STRIPE_WEBHOOK_KEY,
    });

    const first = await h.json<{ received: boolean }>("POST", "/api/billing/webhooks/stripe", {
      rawBody: payload,
      headers: { "stripe-signature": sigHeader },
    });
    expect(first.status).toBe(200);
    expect(first.data.received).toBe(true);

    const afterFirst = await h.json<BillingSummary>("GET", "/api/billing/summary", { cookie });
    expect(afterFirst.data.wallet.balanceCents).toBe(before.data.wallet.balanceCents + 2500);

    const replay = await h.json<{ received: boolean }>("POST", "/api/billing/webhooks/stripe", {
      rawBody: payload,
      headers: { "stripe-signature": sigHeader },
    });
    expect(replay.status).toBe(200);

    const afterReplay = await h.json<BillingSummary>("GET", "/api/billing/summary", { cookie });
    expect(afterReplay.data.wallet.balanceCents).toBe(before.data.wallet.balanceCents + 2500);
  });
});

describe("Projects, Deploy Invariants, 1-Click Export, Public Review, MCP, and SSE", () => {
  it("keeps live production and DB untouched on failed promote, spends approval, rolls back cleanly, and exports 5 mandatory items without secret values", async () => {
    const h = setupHarness();
    const { cookie } = await h.loginDemo();

    const secretValue = "sk_live_never_leak_this_987654";
    const setSecret = await h.json<{ secret: Record<string, unknown> }>(
      "POST",
      "/api/projects/harbor/secrets",
      {
        cookie,
        body: { env: "production", name: "STRIPE_LIVE_TOKEN", value: secretValue },
      },
    );
    expect(setSecret.status).toBe(200);
    expect(JSON.stringify(setSecret.data)).not.toContain(secretValue);

    const listSecrets = await h.json<{ secrets: readonly Record<string, unknown>[] }>(
      "GET",
      "/api/projects/harbor/secrets",
      { cookie },
    );
    expect(JSON.stringify(listSecrets.data)).not.toContain(secretValue);

    const reapRes = await h.json<{ totalSavedCents: number; containers: readonly { id: string; isSpare: boolean }[] }>(
      "POST",
      "/api/projects/harbor/containers/reap",
      { cookie },
    );
    expect(reapRes.status).toBe(200);
    expect(reapRes.data.totalSavedCents).toBeGreaterThan(0);

    const spare = reapRes.data.containers.find((c) => c.isSpare);
    expect(spare).toBeDefined();
    const sleepSpare = await h.json(
      "POST",
      `/api/projects/harbor/containers/${spare!.id}/sleep`,
      { cookie },
    );
    expect(sleepSpare.status).toBe(400);

    const checkRunRes = await h.json<{ checkRun: CheckRun }>(
      "POST",
      "/api/projects/harbor/checks/run",
      { cookie, body: { trustedMain: true } },
    );
    expect(checkRunRes.status).toBe(201);
    expect(checkRunRes.data.checkRun.stages.length).toBe(10);
    expect(checkRunRes.data.checkRun.reusedCount).toBeGreaterThan(0);

    const failedPromote = await h.json<{
      deployment: Deployment;
      approvalSpent: boolean;
      prodVersion: number;
      dbUntouched: boolean;
    }>("POST", "/api/projects/harbor/hosting/promote", {
      cookie,
      body: { approvalId: "apr_harbor_v42", passkeyVerified: true, simulateFail: true },
    });
    expect(failedPromote.status).toBe(200);
    expect(failedPromote.data.deployment.status).toBe("failed");
    expect(failedPromote.data.approvalSpent).toBe(true);
    expect(failedPromote.data.prodVersion).toBe(41);
    expect(failedPromote.data.dbUntouched).toBe(true);

    const reuseSpentApproval = await h.json<{ code: string }>(
      "POST",
      "/api/projects/harbor/hosting/promote",
      {
        cookie,
        body: { approvalId: "apr_harbor_v42", passkeyVerified: true },
      },
    );
    expect(reuseSpentApproval.status).toBe(403);

    const newApproval = await h.json<{ approval: { id: string } }>("POST", "/api/approvals", {
      cookie,
      body: {
        projectId: "harbor",
        kind: "ProductionDeploy",
        title: "Promote Harbor v42 retry",
        detail: "Retry after fixing health check",
      },
    });
    expect(newApproval.status).toBe(201);

    const livePromote = await h.json<{ deployment: Deployment; approvalSpent: boolean }>(
      "POST",
      "/api/projects/harbor/hosting/promote",
      {
        cookie,
        body: { approvalId: newApproval.data.approval.id, passkeyVerified: true },
      },
    );
    expect(livePromote.status).toBe(200);
    expect(livePromote.data.deployment.version).toBe(42);
    expect(livePromote.data.deployment.status).toBe("live");

    const rollback = await h.json<{ deployment: Deployment; dbUntouched: boolean }>(
      "POST",
      "/api/projects/harbor/hosting/rollback",
      { cookie, body: { targetVersion: 41 } },
    );
    expect(rollback.status).toBe(200);
    expect(rollback.data.deployment.version).toBe(41);
    expect(rollback.data.dbUntouched).toBe(true);

    const exported = await h.json<ExportBundleManifest>(
      "POST",
      "/api/projects/harbor/export",
      { cookie },
    );
    expect(exported.status).toBe(200);
    expect(exported.data.hasRepository).toBe(true);
    expect(exported.data.hasDataDump).toBe(true);
    expect(exported.data.hasDeployFile).toBe(true);
    expect(exported.data.hasEnvExampleOnly).toBe(true);
    expect(exported.data.hasReadme).toBe(true);
    expect(exported.data.files.map((f) => f.path)).toEqual([
      "alchemy.run.ts",
      ".env.example",
      "production-dump.sql",
      "README.md",
      "git-manifest.json",
    ]);
    expect(JSON.stringify(exported.data)).not.toContain(secretValue);
    expect(JSON.stringify(exported.data)).toContain("STRIPE_LIVE_TOKEN");
  });

  it("supports zero-auth client review, device handoff, MCP 8-allowed vs 8-browser-only policy, and SSE", async () => {
    const h = setupHarness();
    const { cookie } = await h.loginDemo();

    const firstView = await h.json<ClientReviewBundle>("GET", "/api/review/astoria-7fk2");
    expect(firstView.status).toBe(200);
    expect(firstView.data.views).toBe(15);

    const pinRes = await h.json<ClientReviewBundle>("POST", "/api/review/astoria-7fk2/pins", {
      body: {
        reviewerName: "Dale Whitcombe",
        panel: "arrivals",
        x: 42,
        y: 68,
        body: "Highlight unpaid deposits in amber.",
      },
    });
    expect(pinRes.status).toBe(201);
    expect(pinRes.data.pins.some((p) => p.body.includes("amber"))).toBe(true);

    const verdictRes = await h.json<ClientReviewBundle>(
      "POST",
      "/api/review/astoria-7fk2/verdict",
      { body: { reviewerName: "Dale Whitcombe", verdict: "approve" } },
    );
    expect(verdictRes.status).toBe(200);
    expect(verdictRes.data.currentVersion.approvedBy).toContain("Dale Whitcombe");

    const codeRes = await h.json<{ deviceCode: string; userCode: string }>(
      "POST",
      "/api/device/code",
      { body: { agentVendor: "Codex", deviceName: "MacBook Pro" } },
    );
    expect(codeRes.status).toBe(201);

    const pendingPoll = await h.json<{ status: string; confirmed: boolean }>(
      "GET",
      `/api/device/poll?code=${encodeURIComponent(codeRes.data.deviceCode)}`,
    );
    expect(pendingPoll.data.confirmed).toBe(false);

    const confirmRes = await h.json<{ ok: boolean; token: string }>("POST", "/api/device/confirm", {
      cookie,
      body: { userCode: codeRes.data.userCode, agent: "Codex" },
    });
    expect(confirmRes.status).toBe(200);
    expect(confirmRes.data.ok).toBe(true);

    const confirmedPoll = await h.json<{ status: string; confirmed: boolean }>(
      "GET",
      `/api/device/poll?code=${encodeURIComponent(codeRes.data.deviceCode)}`,
    );
    expect(confirmedPoll.data.confirmed).toBe(true);

    const mcpList = await h.json<{ result: { tools: readonly { name: string; browserOnly: boolean }[] } }>(
      "POST",
      "/api/mcp",
      { cookie, body: { jsonrpc: "2.0", id: 1, method: "tools/list" } },
    );
    expect(mcpList.status).toBe(200);
    expect(mcpList.data.result.tools.filter((t) => !t.browserOnly)).toHaveLength(
      MCP_ALLOWED_ACTIONS.length,
    );
    expect(mcpList.data.result.tools.filter((t) => t.browserOnly)).toHaveLength(
      MCP_BROWSER_ONLY_ACTIONS.length,
    );

    const conflictRes = await h.json<{ threads: readonly { id: string; stage: string; cantMerge: boolean }[] }>(
      "POST",
      "/api/projects/harbor/chat",
      { cookie, body: { action: "conflict", threadId: "t4" } },
    );
    expect(conflictRes.status).toBe(200);
    expect(conflictRes.data.threads.find((t) => t.id === "t4")?.cantMerge).toBe(true);

    const rebaseRes = await h.json<{ threads: readonly { id: string; stage: string; cantMerge: boolean }[] }>(
      "POST",
      "/api/projects/harbor/chat",
      { cookie, body: { action: "rebase", threadId: "t4" } },
    );
    expect(rebaseRes.status).toBe(200);
    expect(rebaseRes.data.threads.find((t) => t.id === "t4")?.cantMerge).toBe(false);

    const allowedActionArgs: Readonly<Record<string, Record<string, unknown>>> = {
      CreateProject: { name: "Dockside Signals" },
      EditPrd: { projectId: "harbor", sectionId: "prd_booking", bodyMd: "Updated booking rules." },
      StartThread: { projectId: "harbor", title: "Add slip lighting schedule" },
      StopThread: { projectId: "harbor", threadId: "t1" },
      ReadChecks: { projectId: "harbor" },
      OpenPreview: { projectId: "harbor" },
      ReadUsage: {},
      AskForProduction: { projectId: "harbor", title: "Promote Dockside release" },
    };
    for (const allowedAction of MCP_ALLOWED_ACTIONS) {
      const res = await h.json<{ result: { allowed: boolean; data: unknown } }>("POST", "/api/mcp", {
        cookie,
        body: {
          jsonrpc: "2.0",
          id: `allow_${allowedAction}`,
          method: "tools/call",
          params: { name: allowedAction, arguments: allowedActionArgs[allowedAction] ?? {} },
        },
      });
      expect(res.status).toBe(200);
      expect(res.data.result.allowed).toBe(true);
      expect(res.data.result.data).toBeDefined();
    }

    const projectsBeforeBrowserOnly = h.repos.projects.listByOrgId("org_tidewater").length;
    for (const blockedAction of MCP_BROWSER_ONLY_ACTIONS) {
      const blocked = await h.json<{
        result: { allowed: boolean; browserOnly: boolean; browserUrl: string | null };
      }>("POST", "/api/mcp", {
        cookie,
        body: {
          jsonrpc: "2.0",
          id: blockedAction,
          method: "tools/call",
          params: { name: blockedAction, arguments: { projectId: "harbor" } },
        },
      });
      expect(blocked.status).toBe(200);
      expect(blocked.data.result.allowed).toBe(false);
      expect(blocked.data.result.browserOnly).toBe(true);
      expect(blocked.data.result.browserUrl).toContain("https://app.vibecloud.example");
    }
    expect(h.repos.projects.listByOrgId("org_tidewater").length).toBe(projectsBeforeBrowserOnly);

    const sseRes = await h.request("GET", "/api/events?once=1", { cookie });
    expect(sseRes.status).toBe(200);
    expect(sseRes.headers.get("content-type")).toContain("text/event-stream");
    const sseText = await sseRes.text();
    expect(sseText).toContain("event: heartbeat");
    expect(sseText).toContain("event: review_updated");
  });
});
