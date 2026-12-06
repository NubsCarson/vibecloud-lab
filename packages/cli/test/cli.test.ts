import { mkdtemp, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  CHECK_STAGE_NAMES,
  EXPECTED_GEN_MODULES,
  getCliStatus,
  loadCredentialStore,
  runCli,
} from "../src/index.ts";

const WORKSPACE_ROOT = resolve(import.meta.dirname, "..", "..", "..");

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function requestUrl(input: Parameters<typeof globalThis.fetch>[0]): string {
  if (typeof input === "string") {
    return input;
  }
  if (input instanceof URL) {
    return input.href;
  }
  return input.url;
}

describe("@repo/cli", () => {
  const tempDirs: string[] = [];

  async function makeTempCredsFile(): Promise<string> {
    const dir = await mkdtemp(join(tmpdir(), "vibecloud-cli-test-"));
    tempDirs.push(dir);
    return join(dir, "credentials.json");
  }

  afterEach(async () => {
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop();
      if (dir) {
        await rm(dir, { recursive: true, force: true });
      }
    }
  });

  it("returns backward-compatible status payload with all commands", async () => {
    const status = getCliStatus();
    expect(status.ok).toBe(true);
    expect(status.apiPort).toBe(4326);
    expect(status.appPort).toBe(5174);
    expect(status.commands).toEqual([
      "status",
      "connect",
      "push",
      "git-credential",
      "cache",
      "doctor",
    ]);

    const res = await runCli(["--json"]);
    expect(res.exitCode).toBe(0);
    expect(res.payload.ok).toBe(true);
    expect(res.payload.apiPort).toBe(4326);
  });

  it("handles connect device-code handoff and stores token securely without printing it", async () => {
    const credsFile = await makeTempCredsFile();
    const rawToken = "vc_scoped_tok_never_print_9981";
    const mockFetch: typeof globalThis.fetch = (input) => {
      const url = requestUrl(input);
      if (url.endsWith("/api/device/code")) {
        return Promise.resolve(
          jsonResponse({
            code: "dev_code_123",
            userCode: "HBRK-4471",
            verificationUrl: "http://127.0.0.1:5174/#connect",
            expiresInSeconds: 900,
          }),
        );
      }
      if (url.includes("/api/device/poll?code=dev_code_123")) {
        return Promise.resolve(
          jsonResponse({
            status: "approved",
            token: rawToken,
            email: "mara@tidewater.example",
            orgId: "org_tidewater",
          }),
        );
      }
      return Promise.resolve(jsonResponse({ error: "not found" }, 404));
    };

    const result = await runCli(["connect", "claude", "--poll", "--machine", "MacBook-Pro"], {
      credentialsFile: credsFile,
      fetchImpl: mockFetch,
      env: {},
    });

    expect(result.exitCode).toBe(0);
    expect(result.payload.ok).toBe(true);
    expect(result.payload.vendor).toBe("claude");
    expect(result.payload.userCode).toBe("HBRK-4471");
    expect(result.payload.tokenStored).toBe(true);
    expect(JSON.stringify(result.payload)).not.toContain(rawToken);
    expect(result.text).not.toContain(rawToken);

    const stored = await loadCredentialStore(credsFile);
    expect(stored.credentials).toHaveLength(1);
    expect(stored.credentials[0]?.token).toBe(rawToken);
    expect(stored.credentials[0]?.vendor).toBe("claude");
    const fileInfo = await stat(credsFile);
    expect(fileInfo.mode & 0o777).toBe(0o600);
  });

  it("rejects unsupported agent vendor in connect", async () => {
    const result = await runCli(["connect", "unknown-agent"]);
    expect(result.exitCode).toBe(1);
    expect(result.payload.ok).toBe(false);
    expect(result.text).toContain("Usage: pnpm cli connect");
  });

  it("triggers 10-stage check run via push and reports preview URL", async () => {
    const credsFile = await makeTempCredsFile();
    const stages = CHECK_STAGE_NAMES.map((name, idx) => ({
      name,
      status: idx < 3 ? "reused" : "ok",
      secs: idx < 3 ? 0 : 4,
    }));

    const mockFetch: typeof globalThis.fetch = (input) => {
      const url = requestUrl(input);
      if (url.endsWith("/api/projects/harbor/checks/run")) {
        return Promise.resolve(
          jsonResponse({
            id: "chk_42",
            projectId: "harbor",
            branch: "feat/berths",
            result: "passed",
            billedSecs: 28,
            reusedCount: 3,
            previewUrl: "https://feat-berths.harbor.preview.vibecloud.example",
            stages,
          }),
        );
      }
      return Promise.resolve(jsonResponse({ error: "not found" }, 404));
    };

    const result = await runCli(
      ["push", "--project", "harbor", "--branch", "feat/berths", "--commit", "abc1234"],
      {
        credentialsFile: credsFile,
        fetchImpl: mockFetch,
        env: { VIBECLOUD_TOKEN: "vc_push_tok_1" },
      },
    );

    expect(result.exitCode).toBe(0);
    expect(result.payload.ok).toBe(true);
    expect(result.payload.stageCount).toBe(10);
    expect(result.payload.reusedCount).toBe(3);
    expect(result.payload.previewUrl).toBe(
      "https://feat-berths.harbor.preview.vibecloud.example",
    );
    expect(result.text).toContain("Deploy preview");
  });

  it("supports git-credential store, get, json-redacted get, and erase", async () => {
    const credsFile = await makeTempCredsFile();
    const tok = "vc_git_scoped_secret_771";

    const storeRes = await runCli(["git-credential", "store"], {
      credentialsFile: credsFile,
      env: {},
      stdinText: `protocol=https\nhost=git.vibecloud.dev\nusername=mara\npassword=${tok}\n`,
    });
    expect(storeRes.exitCode).toBe(0);

    const getRes = await runCli(["git-credential", "get"], {
      credentialsFile: credsFile,
      env: {},
      stdinText: "protocol=https\nhost=git.vibecloud.dev\n",
    });
    expect(getRes.exitCode).toBe(0);
    expect(getRes.text).toContain(`password=${tok}`);
    expect(getRes.text).toContain("username=mara");
    expect(JSON.stringify(getRes.payload)).not.toContain(tok);
    expect(getRes.payload.authenticated).toBe(true);

    const eraseRes = await runCli(["git-credential", "erase"], {
      credentialsFile: credsFile,
      env: {},
      stdinText: "protocol=https\nhost=git.vibecloud.dev\n",
    });
    expect(eraseRes.exitCode).toBe(0);
    expect(eraseRes.payload.erased).toBe(true);

    const missingRes = await runCli(["git-credential", "get"], {
      credentialsFile: credsFile,
      env: {},
      stdinText: "protocol=https\nhost=git.vibecloud.dev\n",
    });
    expect(missingRes.exitCode).toBe(1);
    expect(missingRes.payload.authenticated).toBe(false);
  });

  it("verifies Turborepo Remote Cache v8 endpoint and optional hash probe", async () => {
    const credsFile = await makeTempCredsFile();
    const mockFetch: typeof globalThis.fetch = (input, init) => {
      const url = requestUrl(input);
      if (url.endsWith("/v8/artifacts/status")) {
        return Promise.resolve(
          jsonResponse({
            status: "enabled",
            quotaBytes: 20_000_000_000,
            usedBytes: 420_000_000,
            storage: "r2",
          }),
        );
      }
      if (url.endsWith("/v8/artifacts/deadbeef") && init?.method === "HEAD") {
        return Promise.resolve(new Response(null, { status: 200 }));
      }
      return Promise.resolve(new Response(null, { status: 404 }));
    };

    const result = await runCli(["cache", "--probe", "deadbeef"], {
      credentialsFile: credsFile,
      fetchImpl: mockFetch,
      env: { R2_BUCKET_NAME: "vibecloud-cache" },
    });

    expect(result.exitCode).toBe(0);
    expect(result.payload.ok).toBe(true);
    expect(result.payload.cacheStatus).toBe("enabled");
    expect(result.payload.r2Configured).toBe(true);
    expect(result.payload.probe).toEqual({
      hash: "deadbeef",
      hit: true,
      status: 200,
    });
  });

  it("doctor verifies spec/lock.json, 18 gen/*.ts modules, 13 prototype journeys, and never leaks secrets", async () => {
    const fakeSecrets = {
      STRIPE_SECRET_KEY: "sk_live_FAKE_DO_NOT_LEAK_111",
      STRIPE_WEBHOOK_SECRET: "whsec_FAKE_DO_NOT_LEAK_222",
      VIBECLOUD_CACHE_BUCKET: "vibecloud-r2-prod",
      R2_ACCESS_KEY_ID: "r2_ak_FAKE_333",
      R2_SECRET_ACCESS_KEY: "r2_sk_FAKE_DO_NOT_LEAK_444",
      CLOUDFLARE_ACCOUNT_ID: "cf_acct_FAKE_555",
      CLOUDFLARE_API_TOKEN: "cf_tok_FAKE_DO_NOT_LEAK_666",
      VIBECLOUD_ENCRYPTION_KEY: "enc_key_FAKE_DO_NOT_LEAK_777",
    };

    const mockFetch: typeof globalThis.fetch = (input) => {
      const url = requestUrl(input);
      if (url.endsWith("/api/health")) {
        return Promise.resolve(
          jsonResponse({ ok: true, service: "vibecloud-api", version: "0.1.0", port: 4326 }),
        );
      }
      return Promise.resolve(new Response(null, { status: 200 }));
    };

    const result = await runCli(["doctor", "--json", "--require-live"], {
      cwd: WORKSPACE_ROOT,
      env: fakeSecrets,
      fetchImpl: mockFetch,
    });

    expect(result.exitCode).toBe(0);
    expect(result.payload.ok).toBe(true);

    const specLock = result.payload.specLock as { ok: boolean; domains: number };
    const generated = result.payload.generatedModules as {
      ok: boolean;
      foundCount: number;
      expectedCount: number;
      missing: string[];
    };
    const prototype = result.payload.prototype as { ok: boolean; journeyCount: number };
    const prodEnv = result.payload.productionEnv as Record<string, boolean>;

    expect(specLock.ok).toBe(true);
    expect(specLock.domains).toBeGreaterThanOrEqual(16);
    expect(generated.ok).toBe(true);
    expect(generated.expectedCount).toBe(EXPECTED_GEN_MODULES.length);
    expect(generated.foundCount).toBe(18);
    expect(generated.missing).toEqual([]);
    expect(prototype.ok).toBe(true);
    expect(prototype.journeyCount).toBe(13);

    expect(prodEnv.stripeSecretKeyConfigured).toBe(true);
    expect(prodEnv.stripeWebhookSecretConfigured).toBe(true);
    expect(prodEnv.r2BucketConfigured).toBe(true);
    expect(prodEnv.r2CredentialsConfigured).toBe(true);
    expect(prodEnv.cloudflareAccountIdConfigured).toBe(true);
    expect(prodEnv.cloudflareApiTokenConfigured).toBe(true);
    expect(prodEnv.encryptionKeyConfigured).toBe(true);

    const combined = `${JSON.stringify(result.payload)}\n${result.text}`;
    for (const secretValue of Object.values(fakeSecrets)) {
      expect(combined).not.toContain(secretValue);
    }
  });
});
