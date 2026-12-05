import path from "node:path";
import * as CloudflareProviders from "@alchemy.run/cloudflare/Providers";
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
  "serves built SPA and live SQLite Durable Object API inside local workerd",
  Effect.gen(function* () {
    const outputs = yield* stack;
    const url = outputs?.url;
    expect(url).toMatch(/^http:\/\/(?:localhost|127\.0\.0\.1):/);
    if (!url) {
      throw new Error("Missing local workerd URL");
    }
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
    expect(receipt.probes).toHaveLength(2);
  }),
);
