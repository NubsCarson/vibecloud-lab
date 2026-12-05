import { UNKNOWN_PASSKEY_ERROR, type ActivityEntry, type StaffOrgRow } from "@repo/contracts";
import { afterEach, describe, expect, it } from "vitest";
import { createTestHarness, extractCookiePair, type TestHarness } from "./helpers.ts";

let activeHarness: TestHarness | null = null;

function setupHarness(): TestHarness {
  activeHarness = createTestHarness();
  return activeHarness;
}

afterEach(() => {
  activeHarness?.close();
  activeHarness = null;
});

describe("Auth doors, CSRF Fetch Metadata, RBAC, and Staff Console", () => {
  it("authenticates Tidewater demo sandbox, switches roles, and enforces unknown passkey copy", async () => {
    const h = setupHarness();
    const { cookie, me } = await h.loginDemo();

    expect(cookie).toContain("vc_session=");
    const userObj = me.user as { isStaff?: boolean } | undefined;
    expect(me.authenticated).toBe(true);
    expect(me.role).toBe("Owner");
    expect(userObj?.isStaff).toBe(true);

    const unknownPasskey = await h.json<{ code: string; error: string }>(
      "POST",
      "/api/auth/passkey/verify",
      { body: { credId: "cred_nonexistent_device" } },
    );
    expect(unknownPasskey.status).toBe(401);
    expect(unknownPasskey.data.code).toBe("UNKNOWN_PASSKEY");
    expect(unknownPasskey.data.error).toBe(UNKNOWN_PASSKEY_ERROR);

    const knownPasskey = await h.json<{ authenticated: boolean; passkeyVerified: boolean }>(
      "POST",
      "/api/auth/passkey/verify",
      { cookie, body: { credId: "cred_mara_mbp" } },
    );
    expect(knownPasskey.status).toBe(200);
    expect(knownPasskey.data.passkeyVerified).toBe(true);

    await h.switchRole(cookie, "Developer");
    const devMe = await h.json<{ role: string; user: { isStaff: boolean } }>("GET", "/api/auth/me", {
      cookie,
    });
    expect(devMe.data.role).toBe("Developer");
    expect(devMe.data.user.isStaff).toBe(false);

    await h.switchRole(cookie, "Staff");
    const staffMe = await h.json<{ role: string; user: { isStaff: boolean } }>("GET", "/api/auth/me", {
      cookie,
    });
    expect(staffMe.data.user.isStaff).toBe(true);

    await h.switchRole(cookie, "Owner");
    const ownerMe = await h.json<{ role: string; user: { isStaff: boolean } }>("GET", "/api/auth/me", {
      cookie,
    });
    expect(ownerMe.data.role).toBe("Owner");
    expect(ownerMe.data.user.isStaff).toBe(true);
  });

  it("enforces single-use 15m magic links where resend invalidates the prior token", async () => {
    const h = setupHarness();
    const first = await h.json<{ sent: boolean; expiresInMinutes: number; token: string }>(
      "POST",
      "/api/auth/magic-link",
      { body: { email: "newbuilder@astoria.example" } },
    );
    expect(first.status).toBe(200);
    expect(first.data.expiresInMinutes).toBe(15);

    const second = await h.json<{ sent: boolean; token: string }>(
      "POST",
      "/api/auth/magic-link",
      { body: { email: "newbuilder@astoria.example" } },
    );
    expect(second.status).toBe(200);
    expect(second.data.token).not.toBe(first.data.token);

    const staleVerify = await h.json<{ code: string }>("POST", "/api/auth/magic-link/verify", {
      body: { token: first.data.token },
    });
    expect(staleVerify.status).toBe(401);

    const freshVerify = await h.json<{ authenticated: boolean; user: { email: string } }>(
      "POST",
      "/api/auth/magic-link/verify",
      { body: { token: second.data.token } },
    );
    expect(freshVerify.status).toBe(200);
    expect(freshVerify.data.authenticated).toBe(true);
    expect(freshVerify.data.user.email).toBe("newbuilder@astoria.example");
    expect(extractCookiePair(freshVerify.headers.get("set-cookie"))).toContain("vc_session=");

    const replayVerify = await h.json<{ code: string }>("POST", "/api/auth/magic-link/verify", {
      body: { token: second.data.token },
    });
    expect(replayVerify.status).toBe(401);
  });

  it("rejects cross-site mutations via Fetch Metadata CSRF policy", async () => {
    const h = setupHarness();
    const { cookie } = await h.loginDemo();

    const blocked = await h.json<{ code: string }>("POST", "/api/projects", {
      cookie,
      headers: { "sec-fetch-site": "cross-site" },
      body: { name: "Evil CSRF Project" },
    });
    expect(blocked.status).toBe(403);
    expect(blocked.data.code).toBe("FORBIDDEN_CROSS_SITE");

    const allowedGet = await h.json<{ projects: unknown[] }>("GET", "/api/projects", {
      cookie,
      headers: { "sec-fetch-site": "cross-site" },
    });
    expect(allowedGet.status).toBe(200);
  });

  it("enforces strict RBAC for Developer and Admin, last-owner guard, and member removal cleanup", async () => {
    const h = setupHarness();
    const { cookie } = await h.loginDemo();

    await h.switchRole(cookie, "Developer");
    const devBilling = await h.json("GET", "/api/billing/summary", { cookie });
    expect(devBilling.status).toBe(403);

    const devPromote = await h.json("POST", "/api/projects/harbor/hosting/promote", {
      cookie,
      body: { approvalId: "apr_harbor_v42", passkeyVerified: true },
    });
    expect(devPromote.status).toBe(403);

    const devInvite = await h.json("POST", "/api/org/invites", {
      cookie,
      body: { email: "nope@example.com", role: "Developer" },
    });
    expect(devInvite.status).toBe(403);

    await h.switchRole(cookie, "Admin");
    const adminBilling = await h.json("GET", "/api/billing/summary", { cookie });
    expect(adminBilling.status).toBe(200);

    const adminTopUp = await h.json("POST", "/api/billing/topup", {
      cookie,
      body: { amountCents: 2500 },
    });
    expect(adminTopUp.status).toBe(403);

    const adminCap = await h.json("POST", "/api/billing/cap", {
      cookie,
      body: { capCents: 20000 },
    });
    expect(adminCap.status).toBe(403);

    await h.switchRole(cookie, "Owner");
    const membersRes = await h.json<{ members: readonly { userId: string; role: string; email: string }[] }>(
      "GET",
      "/api/org/members",
      { cookie },
    );
    const mara = membersRes.data.members.find((m) => m.role === "Owner");
    const priya = membersRes.data.members.find((m) => m.email.includes("priya"));
    expect(mara).toBeDefined();
    expect(priya).toBeDefined();

    const demoteLastOwner = await h.json("PATCH", `/api/org/members/${mara!.userId}`, {
      cookie,
      body: { role: "Admin" },
    });
    expect(demoteLastOwner.status).toBe(403);

    const deleteLastOwnerAccount = await h.json<{ code: string }>("DELETE", "/api/account", {
      cookie,
    });
    expect(deleteLastOwnerAccount.status).toBe(400);
    expect(deleteLastOwnerAccount.data.code).toBe("LAST_OWNER");

    const removePriya = await h.json<{ stoppedContainers: number }>(
      "DELETE",
      `/api/org/members/${priya!.userId}`,
      { cookie },
    );
    expect(removePriya.status).toBe(200);
    expect(removePriya.data.stoppedContainers).toBeGreaterThanOrEqual(1);

    const activityRes = await h.json<{ activity: readonly ActivityEntry[] }>(
      "GET",
      "/api/org/activity",
      { cookie },
    );
    expect(activityRes.data.activity.some((entry) => entry.summary.includes("Removed Priya"))).toBe(
      true,
    );
  });

  it("sorts Staff Console orgs lowest-margin-first and logs 1 Staff row in activity on Support View", async () => {
    const h = setupHarness();
    const { cookie } = await h.loginDemo();

    const beforeActivity = await h.json<{ activity: readonly ActivityEntry[] }>(
      "GET",
      "/api/org/activity",
      { cookie },
    );
    expect(beforeActivity.status).toBe(200);
    const beforeStaffRows = beforeActivity.data.activity.filter(
      (item) => item.actorRole === "Staff",
    ).length;

    await h.switchRole(cookie, "Developer");
    const deniedAdmin = await h.json("GET", "/api/admin/orgs", { cookie });
    expect(deniedAdmin.status).toBe(403);

    await h.switchRole(cookie, "Staff");
    const orgsRes = await h.json<{ orgs: readonly StaffOrgRow[] }>("GET", "/api/admin/orgs", {
      cookie,
    });
    expect(orgsRes.status).toBe(200);
    expect(orgsRes.data.orgs.length).toBeGreaterThanOrEqual(4);
    for (let i = 1; i < orgsRes.data.orgs.length; i += 1) {
      const current = orgsRes.data.orgs[i];
      const previous = orgsRes.data.orgs[i - 1];
      expect(current?.marginPercent).toBeGreaterThanOrEqual(previous?.marginPercent ?? -Infinity);
    }

    const supportRes = await h.json<{ ok: boolean; readOnly: boolean; activityEntry: ActivityEntry }>(
      "POST",
      "/api/admin/support-view",
      { cookie, body: { orgId: "org_tidewater" } },
    );
    expect(supportRes.status).toBe(200);
    expect(supportRes.data.readOnly).toBe(true);
    expect(supportRes.data.activityEntry.actorRole).toBe("Staff");

    const blockedMutation = await h.json<{ code: string }>("POST", "/api/projects", {
      cookie,
      body: { name: "Blocked in Support View" },
    });
    expect(blockedMutation.status).toBe(403);
    expect(blockedMutation.data.code).toBe("SUPPORT_VIEW_READ_ONLY");

    const afterActivity = await h.json<{ activity: readonly ActivityEntry[] }>(
      "GET",
      "/api/org/activity",
      { cookie },
    );
    expect(afterActivity.status).toBe(200);
    const afterStaffRows = afterActivity.data.activity.filter(
      (item) => item.actorRole === "Staff",
    ).length;
    expect(afterStaffRows).toBe(beforeStaffRows + 1);

    const suspendRes = await h.json<{ org: StaffOrgRow }>("POST", "/api/admin/suspend", {
      cookie,
      body: { orgId: "org_kitedev", reason: "Abuse check" },
    });
    expect(suspendRes.status).toBe(200);
    expect(suspendRes.data.org.suspended).toBe(true);

    const reinstateRes = await h.json<{ org: StaffOrgRow }>("POST", "/api/admin/reinstate", {
      cookie,
      body: { orgId: "org_kitedev" },
    });
    expect(reinstateRes.status).toBe(200);
    expect(reinstateRes.data.org.suspended).toBe(false);
  });
});
