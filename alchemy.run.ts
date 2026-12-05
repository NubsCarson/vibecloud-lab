import fs from "node:fs";
import path from "node:path";
import * as CloudflareProviders from "@alchemy.run/cloudflare/Providers";
import * as Workers from "@alchemy.run/cloudflare/Workers";
import * as Alchemy from "alchemy";
import * as Effect from "effect/Effect";
import {
  type HashedAssetDirectory,
  assertStageGuard,
  hashAssetDirectory,
  resolveStage,
  verifyDeploymentEndpoints,
} from "vibestack/alchemy";

const appDir = path.resolve(import.meta.dirname, "apps/app");
const distDir = path.join(appDir, "dist");
const workerEntry = path.resolve(import.meta.dirname, "apps/api/src/worker.ts");

export function makeVibeCloudWorker(
  assets: HashedAssetDirectory,
  customDomain?: string,
) {
  return Workers.Worker("App", {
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
    ...(customDomain ? { domain: customDomain } : {}),
  });
}

const VerifyApp = Alchemy.Action(
  "VerifyApp",
  (input: { readonly url: string | undefined; readonly assetHash: string }) =>
    Effect.tryPromise(async () => {
      if (!input.url) {
        throw new Error("Deployed worker did not return a URL");
      }
      return verifyDeploymentEndpoints(
        input.url,
        [
          {
            path: "/",
            expectedStatus: 200,
            bodyIncludes: ['id="root"'],
          },
          {
            path: "/api/health",
            expectedStatus: 200,
            bodyIncludes: ['"ok":true', '"vibecloud-api"'],
          },
        ],
        { assetHash: input.assetHash },
      );
    }),
);

export default Alchemy.Stack(
  "VibeCloud",
  {
    providers: CloudflareProviders.providers(),
    state: Alchemy.localState(),
  },
  Effect.gen(function* () {
    const ctx = yield* Alchemy.AlchemyContext;
    const stageName = yield* Alchemy.Stage;
    const stageTarget = resolveStage({ stage: stageName, cwd: import.meta.dirname });
    const customDomain = stageTarget.kind === "production" ? process.env.APP_DOMAIN : undefined;
    assertStageGuard(stageTarget, {
      domains: customDomain ? [customDomain] : [],
      productionDomains: process.env.APP_DOMAIN ? [process.env.APP_DOMAIN] : [],
    });

    if (!fs.existsSync(path.join(distDir, "index.html"))) {
      throw new Error("Build apps/app first via `pnpm build` before running alchemy.run.ts");
    }
    const assets = hashAssetDirectory(distDir);
    const app = yield* makeVibeCloudWorker(assets, customDomain).pipe(
      Alchemy.AdoptPolicy.adopt(true),
    );
    if (ctx.dev) {
      return { url: app.url, stage: stageTarget.stage, assetHash: assets.hash };
    }
    const receipt = yield* VerifyApp({ url: app.url, assetHash: assets.hash });
    return { url: app.url, stage: stageTarget.stage, assetHash: assets.hash, receipt };
  }),
);
