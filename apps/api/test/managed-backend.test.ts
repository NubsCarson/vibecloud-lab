import { DatabaseSync } from "node:sqlite";
import type {
  BillingSummary,
  ManagedBackendOverview,
  ManagedBackendProvisionResult,
  VibeAiBillingMeta,
  VibeAuthResponse,
  VibeDbRow,
} from "@repo/contracts";
import {
  createNodeSqliteDbStore,
  type DurableObjectSqlCursorLike,
  type DurableObjectStorageLike,
} from "@repo/db";
import { describe, expect, test } from "vitest";
import { createVibeCloudApiApp, type R2BucketLike } from "../src/index.ts";
import workerDefault, {
  VibeCloudStateDO,
  type VibeCloudWorkerEnv,
} from "../src/worker.ts";
import { extractCookiePair } from "./helpers.ts";

function createSqliteBackedDoStorage(): {
  readonly storage: DurableObjectStorageLike;
  readonly close: () => void;
} {
  const raw = new DatabaseSync(":memory:");
  raw.exec("PRAGMA foreign_keys = ON;");
  const storage: DurableObjectStorageLike = {
    sql: {
      exec<Row extends Record<string, unknown>>(
        query: string,
        ...bindings: readonly unknown[]
      ): DurableObjectSqlCursorLike<Row> {
        const stmt = raw.prepare(query);
        const normalized = bindings.map((v) =>
          v === undefined ? null : (v as string | number | bigint | null | Uint8Array),
        );
        const upper = query.trimStart().toUpperCase();
        if (upper.startsWith("SELECT") || upper.startsWith("PRAGMA")) {
          const rows = stmt.all(...normalized) as unknown as Row[];
          return {
            toArray: () => rows,
            rowsRead: rows.length,
            rowsWritten: 0,
          };
        }
        const info = stmt.run(...normalized);
        return {
          toArray: () => [],
          rowsRead: 0,
          rowsWritten: Number(info.changes),
        };
      },
    },
    transactionSync<T>(closure: () => T): T {
      raw.exec("BEGIN IMMEDIATE");
      try {
        const result = closure();
        raw.exec("COMMIT");
        return result;
      } catch (err) {
        raw.exec("ROLLBACK");
        throw err;
      }
    },
  };
  return { storage, close: () => raw.close() };
}

function createMockR2Bucket(): {
  readonly bucket: R2BucketLike;
  readonly objects: Map<string, Uint8Array>;
} {
  const objects = new Map<string, Uint8Array>();
  const bucket: R2BucketLike = {
    put(key, value) {
      if (typeof value === "string") {
        objects.set(key, new TextEncoder().encode(value));
      } else if (value instanceof ArrayBuffer) {
        objects.set(key, new Uint8Array(value));
      } else {
        objects.set(key, new Uint8Array(value.buffer, value.byteOffset, value.byteLength));
      }
      return Promise.resolve();
    },
    get(key) {
      const hit = objects.get(key);
      if (!hit) {
        return Promise.resolve(null);
      }
      return Promise.resolve({
        arrayBuffer: () => Promise.resolve(hit.slice().buffer),
      });
    },
    head(key) {
      const hit = objects.get(key);
      return Promise.resolve(hit ? { size: hit.byteLength } : null);
    },
    delete(key) {
      objects.delete(key);
      return Promise.resolve();
    },
  };
  return { bucket, objects };
}

async function setupDemoProject(app: ReturnType<typeof createVibeCloudApiApp>) {
  const loginRes = await app.handle(
    new Request("http://localhost:8788/api/auth/demo", {
      method: "POST",
      headers: { "sec-fetch-site": "same-origin" },
    }),
  );
  expect(loginRes.status).toBe(200);
  const cookie = extractCookiePair(loginRes.headers.get("set-cookie"));
  const projectsRes = await app.handle(
    new Request("http://localhost:8788/api/projects", {
      headers: { cookie },
    }),
  );
  const { projects } = (await projectsRes.json()) as {
    readonly projects: readonly { readonly id: string; readonly orgId: string; readonly name: string }[];
  };
  const project = projects[0];
  if (!project) {
    throw new Error("Expected seeded project");
  }
  return { cookie, project };
}

function requestUrlString(input: string | URL | Request): string {
  if (typeof input === "string") {
    return input;
  }
  return input instanceof URL ? input.href : input.url;
}

describe("VibeCloud 4-Pack Managed App Backend", () => {
  test("provisions idempotently and exercises VibeDB, R2 Storage, VibeAuth (PBKDF2+JWT), and VibeBilling", async () => {
    const db = createNodeSqliteDbStore(":memory:");
    const r2 = createMockR2Bucket();
    let stripeRequestBody = "";
    const app = createVibeCloudApiApp({
      db,
      env: {
        APP_BASE_URL: "https://cloud.vibe.test",
        MASTER_ENCRYPTION_KEY: "vibecloud-managed-backend-test-key-32b",
      },
      fetchImpl: (url, init) => {
        if (requestUrlString(url).includes("api.stripe.com/v1/checkout/sessions")) {
          stripeRequestBody = typeof init?.body === "string" ? init.body : "";
          return Promise.resolve(
            new Response(
              JSON.stringify({ id: "cs_live_123", url: "https://checkout.stripe.com/c/pay/cs_live_123" }),
              { status: 200, headers: { "content-type": "application/json" } },
            ),
          );
        }
        return Promise.resolve(new Response("Not Found", { status: 404 }));
      },
    });

    try {
      const { cookie, project } = await setupDemoProject(app);

      const prov1Res = await app.handle(
        new Request(`http://localhost:8788/api/projects/${project.id}/backend/provision`, {
          method: "POST",
          headers: { cookie, "sec-fetch-site": "same-origin" },
        }),
      );
      expect(prov1Res.status).toBe(200);
      const prov1 = (await prov1Res.json()) as ManagedBackendProvisionResult;
      expect(prov1.appKey.startsWith("vc_app_")).toBe(true);
      expect(prov1.dbUrl).toBe(`https://cloud.vibe.test/v1/apps/${project.id}/db`);
      expect(prov1.envVars.VIBECLOUD_APP_KEY).toBe(prov1.appKey);

      const prov2Res = await app.handle(
        new Request(`http://localhost:8788/api/projects/${project.id}/backend/provision`, {
          method: "POST",
          headers: { cookie, "sec-fetch-site": "same-origin" },
        }),
      );
      const prov2 = (await prov2Res.json()) as ManagedBackendProvisionResult;
      expect(prov2.appKey).toBe(prov1.appKey);

      const appAuthHeaders = { authorization: `Bearer ${prov1.appKey}` };

      const unauthDb = await app.handle(
        new Request(`http://localhost:8788/v1/apps/${project.id}/db/tables`),
      );
      expect(unauthDb.status).toBe(401);

      const insertRes = await app.handle(
        new Request(`http://localhost:8788/v1/apps/${project.id}/db/tables/tasks`, {
          method: "POST",
          headers: { ...appAuthHeaders, "content-type": "application/json" },
          body: JSON.stringify({ title: "Ship 4-pack backend", status: "open" }),
        }),
      );
      expect(insertRes.status).toBe(201);
      const row1 = (await insertRes.json()) as VibeDbRow;
      expect(row1.table).toBe("tasks");
      expect(row1.data.title).toBe("Ship 4-pack backend");

      await app.handle(
        new Request(`http://localhost:8788/v1/apps/${project.id}/db/tables/tasks`, {
          method: "POST",
          headers: { ...appAuthHeaders, "content-type": "application/json" },
          body: JSON.stringify({ title: "Done item", status: "done" }),
        }),
      );

      const listOpenRes = await app.handle(
        new Request(
          `http://localhost:8788/v1/apps/${project.id}/db/tables/tasks?eq=status:open&limit=10&offset=0`,
          { headers: appAuthHeaders },
        ),
      );
      expect(listOpenRes.status).toBe(200);
      const listOpen = (await listOpenRes.json()) as { readonly rows: readonly VibeDbRow[]; readonly total: number };
      expect(listOpen.total).toBe(1);
      expect(listOpen.rows[0]?.id).toBe(row1.id);

      const patchRes = await app.handle(
        new Request(`http://localhost:8788/v1/apps/${project.id}/db/tables/tasks/${row1.id}`, {
          method: "PATCH",
          headers: { ...appAuthHeaders, "content-type": "application/json" },
          body: JSON.stringify({ status: "in_progress" }),
        }),
      );
      expect(patchRes.status).toBe(200);
      const patched = (await patchRes.json()) as VibeDbRow;
      expect(patched.data.status).toBe("in_progress");
      expect(patched.data.title).toBe("Ship 4-pack backend");

      const tablesRes = await app.handle(
        new Request(`http://localhost:8788/v1/apps/${project.id}/db/tables`, {
          headers: appAuthHeaders,
        }),
      );
      const tablesData = (await tablesRes.json()) as {
        readonly tables: readonly { readonly table: string; readonly rowCount: number }[];
      };
      expect(tablesData.tables).toMatchObject([{ table: "tasks", rowCount: 2 }]);

      const delRes = await app.handle(
        new Request(`http://localhost:8788/v1/apps/${project.id}/db/tables/tasks/${row1.id}`, {
          method: "DELETE",
          headers: appAuthHeaders,
        }),
      );
      expect(delRes.status).toBe(200);

      const payloadBytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
      const putObjRes = await app.handle(
        new Request(`http://localhost:8788/v1/apps/${project.id}/storage/avatars/maya.png`, {
          method: "PUT",
          headers: { ...appAuthHeaders, "content-type": "image/png" },
          body: payloadBytes,
        }),
      );
      expect(putObjRes.status).toBe(200);
      const getObjRes = await app.handle(
        new Request(`http://localhost:8788/v1/apps/${project.id}/storage/avatars/maya.png`, {
          headers: appAuthHeaders,
        }),
      );
      expect(getObjRes.status).toBe(200);
      expect(getObjRes.headers.get("content-type")).toBe("image/png");
      expect(new Uint8Array(await getObjRes.arrayBuffer())).toEqual(payloadBytes);

      const signupRes = await app.handle(
        new Request(`http://localhost:8788/v1/apps/${project.id}/auth/signup`, {
          method: "POST",
          headers: { ...appAuthHeaders, "content-type": "application/json" },
          body: JSON.stringify({
            email: "alice@customer.app",
            password: "correct-horse-battery",
            name: "Alice",
          }),
        }),
      );
      expect(signupRes.status).toBe(201);
      const signedUp = (await signupRes.json()) as VibeAuthResponse;
      expect(signedUp.user.email).toBe("alice@customer.app");
      expect(signedUp.token.split(".")).toHaveLength(3);

      const storedUser = app.repos.vibeAuth.findByEmail(project.id, "alice@customer.app");
      expect(storedUser?.passwordHash.startsWith("pbkdf2_sha256$100000$")).toBe(true);
      expect(storedUser?.passwordHash).not.toContain("correct-horse-battery");

      const dupSignupRes = await app.handle(
        new Request(`http://localhost:8788/v1/apps/${project.id}/auth/signup`, {
          method: "POST",
          headers: { ...appAuthHeaders, "content-type": "application/json" },
          body: JSON.stringify({ email: "alice@customer.app", password: "another-password" }),
        }),
      );
      expect(dupSignupRes.status).toBe(409);

      const badLoginRes = await app.handle(
        new Request(`http://localhost:8788/v1/apps/${project.id}/auth/login`, {
          method: "POST",
          headers: { ...appAuthHeaders, "content-type": "application/json" },
          body: JSON.stringify({ email: "alice@customer.app", password: "wrong-password" }),
        }),
      );
      expect(badLoginRes.status).toBe(401);

      const goodLoginRes = await app.handle(
        new Request(`http://localhost:8788/v1/apps/${project.id}/auth/login`, {
          method: "POST",
          headers: { ...appAuthHeaders, "content-type": "application/json" },
          body: JSON.stringify({ email: "alice@customer.app", password: "correct-horse-battery" }),
        }),
      );
      expect(goodLoginRes.status).toBe(200);
      const loggedIn = (await goodLoginRes.json()) as VibeAuthResponse;

      const meViaJwtRes = await app.handle(
        new Request(`http://localhost:8788/v1/apps/${project.id}/auth/me`, {
          headers: { authorization: `Bearer ${loggedIn.token}` },
        }),
      );
      expect(meViaJwtRes.status).toBe(200);
      expect(((await meViaJwtRes.json()) as { readonly user: { readonly email: string } }).user.email).toBe(
        "alice@customer.app",
      );

      const meViaHeaderRes = await app.handle(
        new Request(`http://localhost:8788/v1/apps/${project.id}/auth/me`, {
          headers: { ...appAuthHeaders, "x-vibecloud-user-token": loggedIn.token },
        }),
      );
      expect(meViaHeaderRes.status).toBe(200);

      const badJwtRes = await app.handle(
        new Request(`http://localhost:8788/v1/apps/${project.id}/auth/me`, {
          headers: { authorization: `Bearer ${loggedIn.token}tampered` },
        }),
      );
      expect(badJwtRes.status).toBe(401);

      const planRes = await app.handle(
        new Request(`http://localhost:8788/v1/apps/${project.id}/billing/plans`, {
          method: "POST",
          headers: { ...appAuthHeaders, "content-type": "application/json" },
          body: JSON.stringify({
            slug: "pro-monthly",
            name: "Pro Monthly",
            amountCents: 2900,
            interval: "month",
          }),
        }),
      );
      expect(planRes.status).toBe(201);

      const checkoutRes = await app.handle(
        new Request(`http://localhost:8788/v1/apps/${project.id}/billing/checkout`, {
          method: "POST",
          headers: { ...appAuthHeaders, "content-type": "application/json" },
          body: JSON.stringify({ planSlug: "pro-monthly", email: "alice@customer.app" }),
        }),
      );
      expect(checkoutRes.status).toBe(200);
      const checkoutBody = (await checkoutRes.json()) as { readonly mode: string };
      expect(checkoutBody.mode).toBe("sandbox");

      const entRes = await app.handle(
        new Request(
          `http://localhost:8788/v1/apps/${project.id}/billing/entitlements?email=alice@customer.app`,
          { headers: appAuthHeaders },
        ),
      );
      expect(entRes.status).toBe(200);
      const entBody = (await entRes.json()) as { readonly activePlans: readonly string[] };
      expect(entBody.activePlans).toEqual(["pro-monthly"]);

      const overviewRes = await app.handle(
        new Request(`http://localhost:8788/api/projects/${project.id}/backend/overview`, {
          headers: { cookie },
        }),
      );
      expect(overviewRes.status).toBe(200);
      const overview = (await overviewRes.json()) as ManagedBackendOverview;
      expect(overview.provisioned).toBe(true);
      expect(overview.totalRows).toBe(1);
      expect(overview.userCount).toBe(1);
      expect(overview.storageObjectCount).toBe(1);
      expect(overview.storageTotalBytes).toBe(payloadBytes.byteLength);
      expect(overview.billing.activeEntitlements).toBe(1);
      expect(overview.billing.revenueCents).toBe(2900);
      expect(stripeRequestBody).toBe("");
      expect(r2.objects.size).toBe(0);

      const delObjRes = await app.handle(
        new Request(`http://localhost:8788/v1/apps/${project.id}/storage/avatars/maya.png`, {
          method: "DELETE",
          headers: appAuthHeaders,
        }),
      );
      expect(delObjRes.status).toBe(200);
      const missingObjRes = await app.handle(
        new Request(`http://localhost:8788/v1/apps/${project.id}/storage/avatars/maya.png`, {
          headers: appAuthHeaders,
        }),
      );
      expect(missingObjRes.status).toBe(404);
    } finally {
      app.close();
      db.close();
    }
  });

  test("VibeAI enforces exact floor(20%) markup, skips trialCredit, hits 402 at cap/empty, and bills $0 for OwnInference", async () => {
    const db = createNodeSqliteDbStore(":memory:");
    let nextReportedUsdCost = 0.17;
    let upstreamCallCount = 0;

    const app = createVibeCloudApiApp({
      db,
      env: {
        APP_BASE_URL: "https://cloud.vibe.test",
        MASTER_ENCRYPTION_KEY: "vibecloud-managed-backend-test-key-32b",
        OPENROUTER_API_KEY: "or-live-test-key",
      },
      fetchImpl: () => {
        upstreamCallCount += 1;
        return Promise.resolve(
          new Response(
            JSON.stringify({
              id: `chatcmpl_or_${String(upstreamCallCount)}`,
              model: "openai/gpt-4.1-mini",
              choices: [
                {
                  message: { role: "assistant", content: "Exact Shaw billing verified." },
                  finish_reason: "stop",
                },
              ],
              usage: {
                prompt_tokens: 1000,
                completion_tokens: 500,
                cost: nextReportedUsdCost,
              },
            }),
            { status: 200, headers: { "content-type": "application/json" } },
          ),
        );
      },
    });

    try {
      const { cookie, project } = await setupDemoProject(app);
      const provRes = await app.handle(
        new Request(`http://localhost:8788/api/projects/${project.id}/backend/provision`, {
          method: "POST",
          headers: { cookie, "sec-fetch-site": "same-origin" },
        }),
      );
      const { appKey } = (await provRes.json()) as ManagedBackendProvisionResult;

      app.repos.wallets.patch(project.orgId, {
        trialCreditCents: 1000,
        includedCents: 0,
        balanceCents: 0,
        spentCents: 0,
        markupSpentCents: 0,
        monthlyCapCents: 5000,
        buildsPaused: false,
        planDeclined: false,
      });

      const trialOnlyRes = await app.handle(
        new Request(`http://localhost:8788/v1/apps/${project.id}/ai/chat/completions`, {
          method: "POST",
          headers: {
            authorization: `Bearer ${appKey}`,
            "content-type": "application/json",
          },
          body: JSON.stringify({
            model: "openai/gpt-4.1-mini",
            messages: [{ role: "user", content: "Should fail on trial credit only" }],
          }),
        }),
      );
      expect(trialOnlyRes.status).toBe(402);
      expect(upstreamCallCount).toBe(0);
      expect(app.repos.wallets.getByOrgId(project.orgId)?.trialCreditCents).toBe(1000);

      const byokRes = await app.handle(
        new Request(`http://localhost:8788/v1/apps/${project.id}/ai/chat/completions`, {
          method: "POST",
          headers: {
            authorization: `Bearer ${appKey}`,
            "x-vibecloud-own-key": "sk-user-own-key-123",
            "content-type": "application/json",
          },
          body: JSON.stringify({
            model: "openai/gpt-4.1-mini",
            messages: [{ role: "user", content: "Run on my own key" }],
          }),
        }),
      );
      expect(byokRes.status).toBe(200);
      expect(byokRes.headers.get("x-vibecloud-provider-cents")).toBe("0");
      expect(byokRes.headers.get("x-vibecloud-markup-cents")).toBe("0");
      expect(byokRes.headers.get("x-vibecloud-total-cents")).toBe("0");
      expect(byokRes.headers.get("x-vibecloud-meter")).toBe("OwnInference");
      const byokBody = (await byokRes.json()) as { readonly vibecloud_billing: VibeAiBillingMeta };
      expect(byokBody.vibecloud_billing.totalCents).toBe(0);
      expect(byokBody.vibecloud_billing.meter).toBe("OwnInference");

      app.repos.wallets.patch(project.orgId, {
        trialCreditCents: 1000,
        includedCents: 15,
        balanceCents: 500,
        spentCents: 0,
        markupSpentCents: 0,
        monthlyCapCents: 50,
        buildsPaused: false,
      });

      nextReportedUsdCost = 0.17;
      const metered1Res = await app.handle(
        new Request(`http://localhost:8788/v1/apps/${project.id}/ai/chat/completions`, {
          method: "POST",
          headers: {
            authorization: `Bearer ${appKey}`,
            "content-type": "application/json",
          },
          body: JSON.stringify({
            model: "openai/gpt-4.1-mini",
            messages: [{ role: "user", content: "Compute floor(17 * 20%)" }],
          }),
        }),
      );
      expect(metered1Res.status).toBe(200);
      expect(metered1Res.headers.get("x-vibecloud-provider-cents")).toBe("17");
      expect(metered1Res.headers.get("x-vibecloud-markup-cents")).toBe("3");
      expect(metered1Res.headers.get("x-vibecloud-total-cents")).toBe("20");
      const m1 = (await metered1Res.json()) as { readonly vibecloud_billing: VibeAiBillingMeta };
      expect(m1.vibecloud_billing.trialUsedCents).toBe(0);
      expect(m1.vibecloud_billing.includedUsedCents).toBe(15);
      expect(m1.vibecloud_billing.balanceUsedCents).toBe(5);

      const walletAfterM1 = app.repos.wallets.getByOrgId(project.orgId);
      expect(walletAfterM1?.trialCreditCents).toBe(1000);
      expect(walletAfterM1?.includedCents).toBe(0);
      expect(walletAfterM1?.balanceCents).toBe(495);
      expect(walletAfterM1?.spentCents).toBe(20);
      expect(walletAfterM1?.markupSpentCents).toBe(3);

      nextReportedUsdCost = 0.03;
      const metered2Res = await app.handle(
        new Request(`http://localhost:8788/v1/apps/${project.id}/ai/chat/completions`, {
          method: "POST",
          headers: {
            authorization: `Bearer ${appKey}`,
            "content-type": "application/json",
          },
          body: JSON.stringify({
            model: "openai/gpt-4.1-mini",
            messages: [{ role: "user", content: "Compute floor(3 * 20%)" }],
          }),
        }),
      );
      expect(metered2Res.status).toBe(200);
      expect(metered2Res.headers.get("x-vibecloud-provider-cents")).toBe("3");
      expect(metered2Res.headers.get("x-vibecloud-markup-cents")).toBe("0");
      expect(metered2Res.headers.get("x-vibecloud-total-cents")).toBe("3");

      nextReportedUsdCost = 0.30;
      const metered3Res = await app.handle(
        new Request(`http://localhost:8788/v1/apps/${project.id}/ai/chat/completions`, {
          method: "POST",
          headers: {
            authorization: `Bearer ${appKey}`,
            "content-type": "application/json",
          },
          body: JSON.stringify({
            model: "openai/gpt-4.1-mini",
            messages: [{ role: "user", content: "Push spend over $0.50 cap" }],
          }),
        }),
      );
      expect(metered3Res.status).toBe(200);
      expect(metered3Res.headers.get("x-vibecloud-total-cents")).toBe("36");

      const callsBeforeCapBlock = upstreamCallCount;
      const cappedRes = await app.handle(
        new Request(`http://localhost:8788/v1/apps/${project.id}/ai/chat/completions`, {
          method: "POST",
          headers: {
            authorization: `Bearer ${appKey}`,
            "content-type": "application/json",
          },
          body: JSON.stringify({
            model: "openai/gpt-4.1-mini",
            messages: [{ role: "user", content: "Should block at cap" }],
          }),
        }),
      );
      expect(cappedRes.status).toBe(402);
      expect(upstreamCallCount).toBe(callsBeforeCapBlock);

      const billingSummaryRes = await app.handle(
        new Request("http://localhost:8788/api/billing/summary", { headers: { cookie } }),
      );
      const billingSummary = (await billingSummaryRes.json()) as BillingSummary;
      const thinkLines = billingSummary.lines.filter((line) => line.category === "Think");
      expect(thinkLines.some((line) => line.providerCents === 17 && line.markupCents === 3)).toBe(true);
      expect(thinkLines.some((line) => line.meter === "OwnInference" && line.totalCents === 0)).toBe(true);
    } finally {
      app.close();
      db.close();
    }
  });

  test("persists Managed Backend state and R2 storage across VibeCloudStateDO restarts via Worker routing", async () => {
    const doStorage = createSqliteBackedDoStorage();
    const r2 = createMockR2Bucket();

    let currentDo: VibeCloudStateDO;
    const makeWorkerEnv = (): VibeCloudWorkerEnv => ({
      VIBECLOUD_STATE: {
        idFromName: (name) => ({ toString: () => name }),
        get: () => ({
          fetch: (req) => currentDo.fetch(req),
        }),
      },
      CACHE_BUCKET: r2.bucket,
      APP_BASE_URL: "https://worker.vibecloud.dev",
      MASTER_ENCRYPTION_KEY: "vibecloud-do-persistence-key-32bytes",
    });

    try {
      const env1 = makeWorkerEnv();
      currentDo = new VibeCloudStateDO({ storage: doStorage.storage }, env1);

      const loginRes = await workerDefault.fetch(
        new Request("https://worker.vibecloud.dev/api/auth/demo", {
          method: "POST",
          headers: { "sec-fetch-site": "same-origin" },
        }),
        env1,
      );
      const cookie = extractCookiePair(loginRes.headers.get("set-cookie"));
      const projectsRes = await workerDefault.fetch(
        new Request("https://worker.vibecloud.dev/api/projects", { headers: { cookie } }),
        env1,
      );
      const { projects } = (await projectsRes.json()) as { readonly projects: readonly { readonly id: string }[] };
      const projectId = projects[0]?.id ?? "";
      expect(projectId.length).toBeGreaterThan(0);

      const provRes = await workerDefault.fetch(
        new Request(`https://worker.vibecloud.dev/api/projects/${projectId}/backend/provision`, {
          method: "POST",
          headers: { cookie, "sec-fetch-site": "same-origin" },
        }),
        env1,
      );
      const prov = (await provRes.json()) as ManagedBackendProvisionResult;

      await workerDefault.fetch(
        new Request(`https://worker.vibecloud.dev/v1/apps/${projectId}/db/tables/notes`, {
          method: "POST",
          headers: { authorization: `Bearer ${prov.appKey}`, "content-type": "application/json" },
          body: JSON.stringify({ body: "Persisted across DO restart" }),
        }),
        env1,
      );

      await workerDefault.fetch(
        new Request(`https://worker.vibecloud.dev/v1/apps/${projectId}/storage/docs/readme.txt`, {
          method: "PUT",
          headers: { authorization: `Bearer ${prov.appKey}`, "content-type": "text/plain" },
          body: "hello-r2-do",
        }),
        env1,
      );
      expect(r2.objects.has(`vibe-storage/${projectId}/docs/readme.txt`)).toBe(true);

      const env2 = makeWorkerEnv();
      currentDo = new VibeCloudStateDO({ storage: doStorage.storage }, env2);

      const rowsAfterRestart = await workerDefault.fetch(
        new Request(`https://worker.vibecloud.dev/v1/apps/${projectId}/db/tables/notes`, {
          headers: { authorization: `Bearer ${prov.appKey}` },
        }),
        env2,
      );
      expect(rowsAfterRestart.status).toBe(200);
      const rowsData = (await rowsAfterRestart.json()) as { readonly rows: readonly VibeDbRow[] };
      expect(rowsData.rows).toHaveLength(1);
      expect(rowsData.rows[0]?.data.body).toBe("Persisted across DO restart");

      const fileAfterRestart = await workerDefault.fetch(
        new Request(`https://worker.vibecloud.dev/v1/apps/${projectId}/storage/docs/readme.txt`, {
          headers: { authorization: `Bearer ${prov.appKey}` },
        }),
        env2,
      );
      expect(fileAfterRestart.status).toBe(200);
      expect(await fileAfterRestart.text()).toBe("hello-r2-do");
    } finally {
      doStorage.close();
    }
  });

  test("VibeBilling creates a real Stripe Checkout session when STRIPE_SECRET_KEY is configured", async () => {
    const db = createNodeSqliteDbStore(":memory:");
    let stripeBody = "";
    const app = createVibeCloudApiApp({
      db,
      env: {
        APP_BASE_URL: "https://cloud.vibe.test",
        MASTER_ENCRYPTION_KEY: "vibecloud-managed-backend-test-key-32b",
        STRIPE_SECRET_KEY: "sk_test_live_checkout_123",
      },
      fetchImpl: (url, init) => {
        if (requestUrlString(url).includes("api.stripe.com/v1/checkout/sessions")) {
          stripeBody = typeof init?.body === "string" ? init.body : "";
          return Promise.resolve(
            new Response(
              JSON.stringify({
                id: "cs_test_stripe_999",
                url: "https://checkout.stripe.com/c/pay/cs_test_stripe_999",
              }),
              { status: 200, headers: { "content-type": "application/json" } },
            ),
          );
        }
        return Promise.resolve(new Response("Not Found", { status: 404 }));
      },
    });

    try {
      const { cookie, project } = await setupDemoProject(app);
      const provRes = await app.handle(
        new Request(`http://localhost:8788/api/projects/${project.id}/backend/provision`, {
          method: "POST",
          headers: { cookie, "sec-fetch-site": "same-origin" },
        }),
      );
      const { appKey } = (await provRes.json()) as ManagedBackendProvisionResult;

      await app.handle(
        new Request(`http://localhost:8788/v1/apps/${project.id}/billing/plans`, {
          method: "POST",
          headers: { authorization: `Bearer ${appKey}`, "content-type": "application/json" },
          body: JSON.stringify({
            slug: "starter-one-time",
            name: "Starter Kit",
            amountCents: 4900,
            interval: "one_time",
          }),
        }),
      );

      const checkoutRes = await app.handle(
        new Request(`http://localhost:8788/v1/apps/${project.id}/billing/checkout`, {
          method: "POST",
          headers: { authorization: `Bearer ${appKey}`, "content-type": "application/json" },
          body: JSON.stringify({ planSlug: "starter-one-time", email: "buyer@app.dev" }),
        }),
      );
      expect(checkoutRes.status).toBe(200);
      const data = (await checkoutRes.json()) as {
        readonly mode: string;
        readonly sessionId: string;
        readonly checkoutUrl: string;
      };
      expect(data.mode).toBe("stripe");
      expect(data.sessionId).toBe("cs_test_stripe_999");
      expect(data.checkoutUrl).toContain("checkout.stripe.com");
      expect(stripeBody).toContain("mode=payment");
      expect(stripeBody).toContain("unit_amount%5D=4900");
    } finally {
      app.close();
      db.close();
    }
  });
});
