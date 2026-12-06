import fs from "node:fs";
import path from "node:path";
import * as CloudflareProviders from "@alchemy.run/cloudflare/Providers";
import * as R2 from "@alchemy.run/cloudflare/R2";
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

function loadRepoEnvFiles(repoRoot: string): void {
  for (const fileName of [".env.local", ".env"]) {
    const envPath = path.join(repoRoot, fileName);
    if (fs.existsSync(envPath)) {
      try {
        process.loadEnvFile(envPath);
      } catch {
        continue;
      }
    }
  }
}

loadRepoEnvFiles(import.meta.dirname);

const appDir = path.resolve(import.meta.dirname, "apps/app");
const distDir = path.join(appDir, "dist");
const workerEntry = path.resolve(import.meta.dirname, "apps/api/src/worker.ts");

const FORWARDED_ENV_KEYS = [
  "APP_BASE_URL",
  "MASTER_ENCRYPTION_KEY",
  "TRUSTED_CHECK_TOKEN",
  "VIBECLOUD_TRUSTED_CACHE_TOKEN",
  "STRIPE_SECRET_KEY",
  "STRIPE_WEBHOOK_SECRET",
  "OPENROUTER_API_KEY",
  "OPENAI_API_KEY",
  "ANTHROPIC_API_KEY",
  "GEMINI_API_KEY",
  "GITHUB_CLIENT_ID",
  "GITHUB_CLIENT_SECRET",
  "GOOGLE_CLIENT_ID",
  "GOOGLE_CLIENT_SECRET",
  "RESEND_API_KEY",
  "EMAIL_FROM",
  "VIBECLOUD_CONTAINER_DRIVER",
  "BOAT_API_KEY",
  "BOAT_API_URL",
  "VIBECLOUD_DISPATCH_NAMESPACE",
] as const;

function forwardedWorkerEnv(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const key of FORWARDED_ENV_KEYS) {
    const value = process.env[key];
    if (typeof value === "string" && value.trim().length > 0) {
      out[key] = value;
    }
  }
  return out;
}

export function makeVibeCloudWorker(
  assets: HashedAssetDirectory,
  cacheBucket?: R2.Bucket,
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
      ...(cacheBucket ? { CACHE_BUCKET: cacheBucket } : {}),
      ...forwardedWorkerEnv(),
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
    const useR2 = ctx.dev || process.env.VIBECLOUD_R2_ENABLED === "1";
    const cacheBucket = useR2
      ? yield* R2.Bucket("CacheBucket", {
          forceDestroy: true,
        }).pipe(Alchemy.AdoptPolicy.adopt(true))
      : undefined;
    const app = yield* makeVibeCloudWorker(assets, cacheBucket, customDomain).pipe(
      Alchemy.AdoptPolicy.adopt(true),
    );
    if (ctx.dev) {
      return { url: app.url, stage: stageTarget.stage, assetHash: assets.hash };
    }
    const receipt = yield* VerifyApp({ url: app.url, assetHash: assets.hash });
    return { url: app.url, stage: stageTarget.stage, assetHash: assets.hash, receipt };
  }),
);
