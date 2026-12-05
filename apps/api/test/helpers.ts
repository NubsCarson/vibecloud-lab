import {
  createNodeSqliteDbStore,
  createOrgFieldCipher,
  createVibeCloudRepositories,
  type DbStore,
  type OrgFieldCipher,
  type VibeCloudRepositories,
} from "@repo/db";
import { createControlPlaneRouter, type ControlPlaneRouter } from "../src/routes/index.ts";

export const TEST_STRIPE_WEBHOOK_KEY = "whsec_test_vibecloud_signing_key_2026";
export const TEST_APP_BASE_URL = "https://app.vibecloud.example";

export interface TestHarness {
  readonly db: DbStore;
  readonly repos: VibeCloudRepositories;
  readonly cipher: OrgFieldCipher;
  readonly router: ControlPlaneRouter;
  request(
    method: string,
    path: string,
    options?: {
      readonly body?: unknown;
      readonly rawBody?: string;
      readonly cookie?: string | null;
      readonly headers?: Readonly<Record<string, string>>;
    },
  ): Promise<Response>;
  json<T>(
    method: string,
    path: string,
    options?: {
      readonly body?: unknown;
      readonly rawBody?: string;
      readonly cookie?: string | null;
      readonly headers?: Readonly<Record<string, string>>;
    },
  ): Promise<{ readonly status: number; readonly data: T; readonly headers: Headers }>;
  loginDemo(): Promise<{ readonly cookie: string; readonly me: Record<string, unknown> }>;
  switchRole(cookie: string, role: "Owner" | "Admin" | "Developer" | "Billing" | "Staff"): Promise<void>;
  close(): void;
}

export function extractCookiePair(setCookieHeader: string | null): string {
  if (!setCookieHeader) {
    return "";
  }
  return setCookieHeader.split(";")[0]?.trim() ?? "";
}

export function createTestHarness(): TestHarness {
  const db = createNodeSqliteDbStore(":memory:");
  const repos = createVibeCloudRepositories(db);
  const cipher = createOrgFieldCipher("vibecloud-test-master-key-2026-abcdef");
  const router = createControlPlaneRouter({
    repos,
    cipher,
    stripeWebhookKey: TEST_STRIPE_WEBHOOK_KEY,
    appBaseUrl: TEST_APP_BASE_URL,
  });

  const request: TestHarness["request"] = async (method, path, options = {}) => {
    const headers = new Headers(options.headers);
    if (options.cookie) {
      headers.set("cookie", options.cookie);
    }
    if (!headers.has("sec-fetch-site") && method.toUpperCase() !== "GET") {
      headers.set("sec-fetch-site", "same-origin");
    }
    let bodyInit: string | undefined;
    if (options.rawBody !== undefined) {
      bodyInit = options.rawBody;
    } else if (options.body !== undefined) {
      headers.set("content-type", "application/json");
      bodyInit = JSON.stringify(options.body);
    }
    const req = new Request(`http://localhost:8788${path}`, {
      method,
      headers,
      body: bodyInit,
    });
    const res = await router.handle(req);
    if (!res) {
      return new Response(JSON.stringify({ error: "Not found" }), {
        status: 404,
        headers: { "content-type": "application/json" },
      });
    }
    return res;
  };

  const json: TestHarness["json"] = async <T,>(
    method: string,
    path: string,
    options?: Parameters<TestHarness["request"]>[2],
  ) => {
    const res = await request(method, path, options);
    const data = (await res.json()) as T;
    return { status: res.status, data, headers: res.headers };
  };

  const loginDemo: TestHarness["loginDemo"] = async () => {
    const res = await json<Record<string, unknown>>("POST", "/api/auth/demo");
    if (res.status !== 200) {
      throw new Error(`Demo login failed with status ${String(res.status)}`);
    }
    const cookie = extractCookiePair(res.headers.get("set-cookie"));
    return { cookie, me: res.data };
  };

  const switchRole: TestHarness["switchRole"] = async (cookie, role) => {
    const res = await json<Record<string, unknown>>("POST", "/api/auth/demo/role", {
      cookie,
      body: { role },
    });
    if (res.status !== 200) {
      throw new Error(`Switch role to ${role} failed with status ${String(res.status)}`);
    }
  };

  return {
    db,
    repos,
    cipher,
    router,
    request,
    json,
    loginDemo,
    switchRole,
    close: () => {
      db.close();
    },
  };
}
