import { createHash } from "node:crypto";
import path from "node:path";
import * as CloudflareProviders from "@alchemy.run/cloudflare/Providers";
import * as R2 from "@alchemy.run/cloudflare/R2";
import * as Workers from "@alchemy.run/cloudflare/Workers";
import * as Test from "@alchemy.run/test/Vitest";
import * as Alchemy from "alchemy";
import * as Effect from "effect/Effect";
import { expect } from "vitest";
import { hashAssetDirectory, resolveStage, verifyDeploymentEndpoints } from "vibestack/alchemy";

const distDir = path.resolve(import.meta.dirname, "../dist");
const workerEntry = path.resolve(import.meta.dirname, "../../api/src/worker.ts");
const stage = resolveStage({ mode: "test", cwd: path.resolve(import.meta.dirname, "..") }).stage;
const providers = CloudflareProviders.providers();

const AppStack = Alchemy.Stack(
  "VibeCloudWorkerdTest",
  {
    providers,
    state: Alchemy.localState(),
  },
  Effect.gen(function* () {
    const assets = hashAssetDirectory(distDir);
    const cacheBucket = yield* R2.Bucket("CacheBucket", {
      forceDestroy: true,
    });
    const worker = yield* Workers.Worker("App", {
      main: workerEntry,
      compatibility: {
        date: "2026-08-01",
        flags: ["nodejs_compat"],
      },
      assets: {
        directory: assets.directory,
        hash: assets.hash,
        notFoundHandling: "single-page-application",
        runWorkerFirst: true,
      },
      env: {
        VIBECLOUD_STATE: Workers.DurableObject("VibeCloudStateDO", {
          className: "VibeCloudStateDO",
          storage: "sqlite",
        }),
        CACHE_BUCKET: cacheBucket,
      },
      workersDev: true,
    });
    return { url: worker.url, assetHash: assets.hash };
  }),
);

const { test, beforeAll, afterAll, deploy, destroy } = Test.make({
  providers,
  dev: true,
  sidecar: false,
  stage,
});

const stack = beforeAll(deploy(AppStack));
afterAll(destroy(AppStack));

test(
  "serves built SPA, Tidewater Studio Durable Object API, and R2 Turborepo Remote Cache v8 inside local workerd",
  Effect.gen(function* () {
    const outputs = yield* stack;
    const url = outputs?.url;
    expect(url).toMatch(/^http:\/\/(?:localhost|127\.0\.0\.1):/);
    if (!url) {
      throw new Error("Missing local workerd URL");
    }
    const base = url.replace(/\/$/, "");

    const receipt = yield* Effect.promise(() =>
      verifyDeploymentEndpoints(
        url,
        [
          {
            path: "/",
            expectedStatus: 200,
            expectedHeaders: {
              "x-content-type-options": "nosniff",
            },
            bodyIncludes: ['id="root"'],
          },
          {
            path: "/api/health",
            expectedStatus: 200,
            bodyIncludes: ['"ok":true', '"vibecloud-api"'],
          },
        ],
        { assetHash: outputs.assetHash },
      ),
    );
    expect(receipt.ok).toBe(true);

    const demoRes = yield* Effect.promise(() =>
      fetch(`${base}/api/auth/demo`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "sec-fetch-site": "same-origin",
        },
        body: JSON.stringify({ role: "Owner" }),
      }),
    );
    expect(demoRes.status).toBe(200);
    const rawCookie = demoRes.headers.get("set-cookie") ?? "";
    const sessionCookie = rawCookie.split(";")[0] ?? "";
    expect(sessionCookie).toContain("vc_session=");

    const projectsRes = yield* Effect.promise(() =>
      fetch(`${base}/api/projects`, {
        headers: { cookie: sessionCookie },
      }),
    );
    expect(projectsRes.status).toBe(200);
    const projectsBody = (yield* Effect.promise(() => projectsRes.json())) as {
      readonly projects: readonly { readonly id: string; readonly name: string }[];
    };
    expect(projectsBody.projects.length).toBeGreaterThanOrEqual(1);

    const statusRes = yield* Effect.promise(() =>
      fetch(`${base}/v8/artifacts/status`, {
        headers: { cookie: sessionCookie },
      }),
    );
    expect(statusRes.status).toBe(200);
    const statusBody = (yield* Effect.promise(() => statusRes.json())) as {
      readonly status: string;
      readonly maxOrgQuotaBytes: number;
    };
    expect(statusBody.status).toBe("enabled");
    expect(statusBody.maxOrgQuotaBytes).toBe(20 * 1024 * 1024 * 1024);

    const payload = Buffer.from("vibecloud-turborepo-artifact-binary-payload-v1", "utf8");
    const digest = createHash("sha256").update(payload).digest("hex");

    const putRes = yield* Effect.promise(() =>
      fetch(`${base}/v8/artifacts/turbo-hash-001`, {
        method: "PUT",
        headers: {
          cookie: sessionCookie,
          "content-type": "application/octet-stream",
          "x-artifact-sha256": digest,
          "x-artifact-duration": "420",
        },
        body: payload,
      }),
    );
    expect(putRes.status).toBe(200);
    const putBody = (yield* Effect.promise(() => putRes.json())) as {
      readonly hash: string;
      readonly digestSha256: string;
      readonly bytes: number;
    };
    expect(putBody.hash).toBe("turbo-hash-001");
    expect(putBody.digestSha256).toBe(digest);
    expect(putBody.bytes).toBe(payload.byteLength);

    const headRes = yield* Effect.promise(() =>
      fetch(`${base}/v8/artifacts/turbo-hash-001`, {
        method: "HEAD",
        headers: { cookie: sessionCookie },
      }),
    );
    expect(headRes.status).toBe(200);
    expect(headRes.headers.get("x-artifact-tag")).toBe(digest);
    expect(headRes.headers.get("content-length")).toBe(String(payload.byteLength));

    const getRes = yield* Effect.promise(() =>
      fetch(`${base}/v8/artifacts/turbo-hash-001`, {
        headers: { cookie: sessionCookie },
      }),
    );
    expect(getRes.status).toBe(200);
    const roundTripBytes = Buffer.from(yield* Effect.promise(() => getRes.arrayBuffer()));
    expect(roundTripBytes.equals(payload)).toBe(true);

    const badDigestRes = yield* Effect.promise(() =>
      fetch(`${base}/v8/artifacts/turbo-bad-digest`, {
        method: "PUT",
        headers: {
          cookie: sessionCookie,
          "content-type": "application/octet-stream",
          "x-artifact-sha256": "0".repeat(64),
        },
        body: payload,
      }),
    );
    expect(badDigestRes.status).toBe(400);

    const untrustedProofPut = yield* Effect.promise(() =>
      fetch(`${base}/v8/artifacts/proof-branch-001`, {
        method: "PUT",
        headers: {
          cookie: sessionCookie,
          "content-type": "application/octet-stream",
          "x-vibecloud-artifact-kind": "ProofResults",
        },
        body: payload,
      }),
    );
    expect(untrustedProofPut.status).toBe(200);
    const untrustedMainRead = yield* Effect.promise(() =>
      fetch(`${base}/v8/artifacts/proof-branch-001?trustedOnly=1`, {
        headers: { cookie: sessionCookie },
      }),
    );
    expect(untrustedMainRead.status).toBe(403);

    const trustedProofPut = yield* Effect.promise(() =>
      fetch(`${base}/v8/artifacts/proof-main-001`, {
        method: "PUT",
        headers: {
          cookie: sessionCookie,
          "content-type": "application/octet-stream",
          "x-vibecloud-artifact-kind": "ProofResults",
          "x-vibecloud-trusted-token": "vibecloud-trusted-main-check-token",
        },
        body: payload,
      }),
    );
    expect(trustedProofPut.status).toBe(200);
    const trustedMainRead = yield* Effect.promise(() =>
      fetch(`${base}/v8/artifacts/proof-main-001?trustedOnly=1`, {
        headers: { cookie: sessionCookie },
      }),
    );
    expect(trustedMainRead.status).toBe(200);
  }),
);
