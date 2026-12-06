import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { describe, expect, test } from "vitest";
import {
  createDurableObjectSqlDbStore,
  createNodeSqliteDbStore,
  createOrgFieldCipher,
  createVibeCloudRepositories,
  type DurableObjectSqlCursorLike,
  type DurableObjectStorageLike,
} from "../src/index.ts";

describe("@repo/db VibeCloud schema, cipher, and Durable Object adapter", () => {
  test("creates all 38 tables and executes identity, billing, infra, cache LRU, workspace, and managed backend CRUD", () => {
    const db = createNodeSqliteDbStore(":memory:");
    try {
      const tables = db
        .query<{ readonly name: string }>(
          "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name ASC",
        )
        .map((row) => row.name);
      expect(tables).toHaveLength(38);
      expect(tables).toContain("billing_wallets");
      expect(tables).toContain("cache_artifacts");
      expect(tables).toContain("review_pins");
      expect(tables).toContain("project_backend_configs");
      expect(tables).toContain("vibe_db_rows");
      expect(tables).toContain("vibe_storage_objects");
      expect(tables).toContain("vibe_auth_users");
      expect(tables).toContain("vibe_ai_requests");
      expect(tables).toContain("vibe_billing_plans");
      expect(tables).toContain("vibe_billing_entitlements");

      const repos = createVibeCloudRepositories(db);
      const user = repos.users.upsert({
        email: "alex@tidewater.studio",
        name: "Alex Rivera",
        isStaff: true,
      });
      const org = repos.orgs.create({ slug: "tidewater", name: "Tidewater Studio" });
      repos.orgMembers.upsert({ orgId: org.id, userId: user.id, role: "Owner" });
      expect(repos.orgMembers.countOwners(org.id)).toBe(1);

      const firstLink = repos.magicLinks.create({
        tokenHash: "hash-1",
        email: user.email,
        expiresAt: Date.now() + 900_000,
      });
      expect(repos.magicLinks.findValidByHash(firstLink.tokenHash)).toBeDefined();
      repos.magicLinks.create({
        tokenHash: "hash-2",
        email: user.email,
        expiresAt: Date.now() + 900_000,
      });
      expect(repos.magicLinks.findValidByHash("hash-1")).toBeUndefined();
      expect(repos.magicLinks.markUsed("hash-2")).toBe(true);
      expect(repos.magicLinks.markUsed("hash-2")).toBe(false);

      const wallet = repos.wallets.upsert({
        orgId: org.id,
        balanceCents: 2500,
        trialGranted: true,
        trialCreditCents: 500,
        trialDaysRemaining: 24,
        includedCents: 500,
        buildersCount: 2,
        billersCount: 1,
        planDue: false,
        planDeclined: false,
        spentCents: 1200,
        markupSpentCents: 200,
        monthlyCapCents: 5000,
        buildsPaused: false,
        productionUp: true,
        autoTopupEnabled: true,
        declinedTopups: 0,
        cardLast4: "4242",
        stripeCustomerId: null,
        activeDealKeyCode: null,
        carriedMillicents: { Building: 400 },
      });
      expect(wallet.balanceCents).toBe(2500);

      const project = repos.projects.create({
        orgId: org.id,
        slug: "harbor-crm",
        name: "Harbor CRM",
        repoUrl: "https://git.vibecloud.dev/tidewater/harbor-crm.git",
      });

      const a1 = repos.cacheArtifacts.upsert({
        orgId: org.id,
        projectId: project.id,
        hash: "h1",
        kind: "BuildOutput",
        trusted: false,
        digestSha256: "d1",
        bytes: 600,
        storageKey: "org/h1",
        expiresAt: Date.now() + 100_000,
      });
      repos.cacheArtifacts.upsert({
        orgId: org.id,
        projectId: project.id,
        hash: "h2",
        kind: "ProofResults",
        trusted: true,
        digestSha256: "d2",
        bytes: 600,
        storageKey: "org/h2",
        expiresAt: Date.now() + 100_000,
      });
      repos.cacheArtifacts.touchHit(org.id, "h2", Date.now() + 10);
      const evicted = repos.cacheArtifacts.evictLruToFit(org.id, 1000, 300);
      expect(evicted.map((entry) => entry.hash)).toEqual([a1.hash]);
      expect(repos.cacheArtifacts.findByOrgAndHash(org.id, "h2")?.trusted).toBe(true);
    } finally {
      db.close();
    }
  });

  test("encrypts org credentials with AES-256-GCM + HKDF purpose binding", () => {
    const cipher = createOrgFieldCipher("vibecloud-test-master-key-32-chars");
    const enc = cipher.encrypt("sk_live_demo_value", "project:env:DATABASE_URL");
    expect(enc.startsWith("vc1:")).toBe(true);
    expect(cipher.decrypt(enc, "project:env:DATABASE_URL")).toBe("sk_live_demo_value");
    expect(() => cipher.decrypt(enc, "project:env:OTHER_KEY")).toThrow();
  });

  test("wraps Cloudflare Durable Object SqlStorage synchronously with transactionSync rollback", () => {
    const raw = new DatabaseSync(":memory:");
    raw.exec("PRAGMA foreign_keys = ON;");
    let depth = 0;
    const fakeStorage: DurableObjectStorageLike = {
      sql: {
        exec<Row extends Record<string, unknown> = Record<string, unknown>>(
          query: string,
          ...bindings: readonly unknown[]
        ): DurableObjectSqlCursorLike<Row> {
          const params = bindings as SQLInputValue[];
          const upper = query.trim().toUpperCase();
          if (upper.startsWith("SELECT") || upper.startsWith("PRAGMA")) {
            const rows = raw.prepare(query).all(...params) as Row[];
            return { toArray: () => rows, rowsRead: rows.length, rowsWritten: 0 };
          }
          const res = raw.prepare(query).run(...params);
          return { toArray: () => [], rowsRead: 0, rowsWritten: Number(res.changes) };
        },
      },
      transactionSync<T>(closure: () => T): T {
        const sp = `do_sp_${String(depth++)}`;
        raw.exec(`SAVEPOINT ${sp}`);
        try {
          const out = closure();
          raw.exec(`RELEASE SAVEPOINT ${sp}`);
          return out;
        } catch (err) {
          raw.exec(`ROLLBACK TO SAVEPOINT ${sp}`);
          raw.exec(`RELEASE SAVEPOINT ${sp}`);
          throw err;
        }
      },
    };
    try {
      const doDb = createDurableObjectSqlDbStore(fakeStorage);
      const repos = createVibeCloudRepositories(doDb);
      const org = repos.orgs.create({ slug: "do-org", name: "DO Org" });
      expect(() =>
        doDb.transaction(() => {
          repos.projects.create({
            orgId: org.id,
            slug: "rollback-proj",
            name: "Rollback",
            repoUrl: "https://git.vibecloud.dev/do-org/rollback.git",
          });
          throw new Error("tx-abort");
        }),
      ).toThrow("tx-abort");
      expect(repos.projects.listByOrgId(org.id)).toHaveLength(0);
    } finally {
      raw.close();
    }
  });
});
