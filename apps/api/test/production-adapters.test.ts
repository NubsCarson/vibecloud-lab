import { UNKNOWN_PASSKEY_ERROR, type Deployment } from "@repo/contracts";
import { createNodeSqliteDbStore } from "@repo/db";
import { describe, expect, it } from "vitest";
import {
  BoatContainerExecutor,
  bytesToBase64Url,
  CloudflareDispatchDeployExecutor,
} from "../src/adapters/index.ts";
import { createVibeCloudApiApp } from "../src/app.ts";
import { extractCookiePair } from "./helpers.ts";

function toRequestUrl(input: string | URL | Request): string {
  if (typeof input === "string") {
    return input;
  }
  return input instanceof URL ? input.toString() : input.url;
}

async function buildSignedWebAuthnAssertion(input: {
  readonly privateKey: CryptoKey;
  readonly challenge: string;
  readonly origin: string;
  readonly rpId: string;
  readonly signCount: number;
  readonly flags?: number;
  readonly tamperSignature?: boolean;
}): Promise<{
  readonly clientDataJSON: string;
  readonly authenticatorData: string;
  readonly signature: string;
}> {
  const clientDataBytes = new TextEncoder().encode(
    JSON.stringify({
      type: "webauthn.get",
      challenge: input.challenge,
      origin: input.origin,
    }),
  );
  const rpIdBytes = new TextEncoder().encode(input.rpId);
  const rpIdCopy = new Uint8Array(rpIdBytes.byteLength);
  rpIdCopy.set(rpIdBytes);
  const rpIdHash = new Uint8Array(await globalThis.crypto.subtle.digest("SHA-256", rpIdCopy.buffer));

  const authData = new Uint8Array(37);
  authData.set(rpIdHash, 0);
  authData[32] = input.flags ?? 0x05;
  const view = new DataView(authData.buffer);
  view.setUint32(33, input.signCount, false);

  const clientDataCopy = new Uint8Array(clientDataBytes.byteLength);
  clientDataCopy.set(clientDataBytes);
  const clientDataHash = new Uint8Array(
    await globalThis.crypto.subtle.digest("SHA-256", clientDataCopy.buffer),
  );
  const payload = new Uint8Array(authData.length + clientDataHash.length);
  payload.set(authData, 0);
  payload.set(clientDataHash, authData.length);

  const sigBuffer = await globalThis.crypto.subtle.sign(
    { name: "ECDSA", hash: "SHA-256" },
    input.privateKey,
    payload.buffer,
  );
  const sigBytes = new Uint8Array(sigBuffer);
  if (input.tamperSignature) {
    sigBytes[0] = (sigBytes[0] ?? 0) ^ 0xff;
  }

  return {
    clientDataJSON: bytesToBase64Url(clientDataBytes),
    authenticatorData: bytesToBase64Url(authData),
    signature: bytesToBase64Url(sigBytes),
  };
}

describe("Real WebAuthn ES256 passkey verification", () => {
  it("verifies real P-256 WebCrypto signatures and rejects replay, wrong origin, low signCount, and tampered signatures", async () => {
    const db = createNodeSqliteDbStore(":memory:");
    const app = createVibeCloudApiApp({
      db,
      env: { APP_BASE_URL: "https://vibecloud.example" },
    });

    try {
      const demoRes = await app.handle(
        new Request("http://localhost:4326/api/auth/demo", {
          method: "POST",
          headers: { "sec-fetch-site": "same-origin" },
        }),
      );
      const cookie = extractCookiePair(demoRes.headers.get("set-cookie"));

      const keyPair = await globalThis.crypto.subtle.generateKey(
        { name: "ECDSA", namedCurve: "P-256" },
        true,
        ["sign", "verify"],
      );
      const spkiBytes = new Uint8Array(await globalThis.crypto.subtle.exportKey("spki", keyPair.publicKey));
      const credId = "cred_real_es256_key_01";

      const regRes = await app.handle(
        new Request("http://localhost:4326/api/auth/passkey/register", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "sec-fetch-site": "same-origin",
            cookie,
          },
          body: JSON.stringify({
            label: "YubiKey 5C",
            credId,
            publicKeyB64: bytesToBase64Url(spkiBytes),
          }),
        }),
      );
      expect(regRes.status).toBe(201);

      const issueChallenge = async () => {
        const res = await app.handle(
          new Request("http://localhost:4326/api/auth/passkey/challenge", {
            method: "POST",
            headers: { "sec-fetch-site": "same-origin", cookie },
          }),
        );
        expect(res.status).toBe(200);
        return (await res.json()) as { readonly challenge: string; readonly rpId: string };
      };

      const c1 = await issueChallenge();
      expect(c1.rpId).toBe("vibecloud.example");
      const validAssertion = await buildSignedWebAuthnAssertion({
        privateKey: keyPair.privateKey,
        challenge: c1.challenge,
        origin: "https://vibecloud.example",
        rpId: c1.rpId,
        signCount: 1,
      });

      const okRes = await app.handle(
        new Request("http://localhost:4326/api/auth/passkey/verify", {
          method: "POST",
          headers: { "content-type": "application/json", "sec-fetch-site": "same-origin", cookie },
          body: JSON.stringify({ credentialId: credId, ...validAssertion }),
        }),
      );
      expect(okRes.status).toBe(200);
      const okJson = (await okRes.json()) as {
        readonly passkeyVerified: boolean;
        readonly verifiedCrypto: boolean;
      };
      expect(okJson.passkeyVerified).toBe(true);
      expect(okJson.verifiedCrypto).toBe(true);

      const replayRes = await app.handle(
        new Request("http://localhost:4326/api/auth/passkey/verify", {
          method: "POST",
          headers: { "content-type": "application/json", "sec-fetch-site": "same-origin", cookie },
          body: JSON.stringify({ credentialId: credId, ...validAssertion }),
        }),
      );
      expect(replayRes.status).toBe(401);
      expect(((await replayRes.json()) as { code: string }).code).toBe("CHALLENGE_MISMATCH");

      const c2 = await issueChallenge();
      const wrongOrigin = await buildSignedWebAuthnAssertion({
        privateKey: keyPair.privateKey,
        challenge: c2.challenge,
        origin: "https://phishing.evil",
        rpId: c2.rpId,
        signCount: 2,
      });
      const wrongOriginRes = await app.handle(
        new Request("http://localhost:4326/api/auth/passkey/verify", {
          method: "POST",
          headers: { "content-type": "application/json", "sec-fetch-site": "same-origin", cookie },
          body: JSON.stringify({ credentialId: credId, ...wrongOrigin }),
        }),
      );
      expect(wrongOriginRes.status).toBe(401);
      expect(((await wrongOriginRes.json()) as { code: string }).code).toBe("ORIGIN_MISMATCH");

      const c3 = await issueChallenge();
      const staleCounter = await buildSignedWebAuthnAssertion({
        privateKey: keyPair.privateKey,
        challenge: c3.challenge,
        origin: "https://vibecloud.example",
        rpId: c3.rpId,
        signCount: 1,
      });
      const staleRes = await app.handle(
        new Request("http://localhost:4326/api/auth/passkey/verify", {
          method: "POST",
          headers: { "content-type": "application/json", "sec-fetch-site": "same-origin", cookie },
          body: JSON.stringify({ credentialId: credId, ...staleCounter }),
        }),
      );
      expect(staleRes.status).toBe(401);
      expect(((await staleRes.json()) as { code: string }).code).toBe("SIGN_COUNT_REPLAY");

      const c4 = await issueChallenge();
      const tampered = await buildSignedWebAuthnAssertion({
        privateKey: keyPair.privateKey,
        challenge: c4.challenge,
        origin: "https://vibecloud.example",
        rpId: c4.rpId,
        signCount: 3,
        tamperSignature: true,
      });
      const tamperedRes = await app.handle(
        new Request("http://localhost:4326/api/auth/passkey/verify", {
          method: "POST",
          headers: { "content-type": "application/json", "sec-fetch-site": "same-origin", cookie },
          body: JSON.stringify({ credentialId: credId, ...tampered }),
        }),
      );
      expect(tamperedRes.status).toBe(401);
      expect(((await tamperedRes.json()) as { code: string }).code).toBe("INVALID_SIGNATURE");

      const unknownRes = await app.handle(
        new Request("http://localhost:4326/api/auth/passkey/verify", {
          method: "POST",
          headers: { "content-type": "application/json", "sec-fetch-site": "same-origin" },
          body: JSON.stringify({ credentialId: "cred_missing", ...validAssertion }),
        }),
      );
      expect(unknownRes.status).toBe(401);
      expect(((await unknownRes.json()) as { error: string }).error).toBe(UNKNOWN_PASSKEY_ERROR);
    } finally {
      db.close();
    }
  });
});

describe("OAuth 2.0 + PKCE and Resend magic-link delivery", () => {
  it("runs GitHub OAuth PKCE S256 authorize -> callback -> session creation and blocks state replay", async () => {
    const db = createNodeSqliteDbStore(":memory:");
    const capturedBodies: string[] = [];
    const mockFetch: typeof fetch = (input, init) => {
      const url = toRequestUrl(input);
      if (url === "https://github.com/login/oauth/access_token") {
        capturedBodies.push(typeof init?.body === "string" ? init.body : "");
        return Promise.resolve(
          new Response(JSON.stringify({ access_token: "gho_test_token_123" }), { status: 200 }),
        );
      }
      if (url === "https://api.github.com/user") {
        return Promise.resolve(
          new Response(JSON.stringify({ id: 4242, login: "nubs", name: "Nubs Carson" }), {
            status: 200,
          }),
        );
      }
      if (url === "https://api.github.com/user/emails") {
        return Promise.resolve(
          new Response(
            JSON.stringify([
              { email: "nubs@vibecloud.example", primary: true, verified: true },
            ]),
            { status: 200 },
          ),
        );
      }
      return Promise.resolve(new Response("Not Found", { status: 404 }));
    };

    const app = createVibeCloudApiApp({
      db,
      env: {
        APP_BASE_URL: "https://vibecloud.example",
        GITHUB_CLIENT_ID: "gh_client_123",
        GITHUB_CLIENT_SECRET: "gh_secret_456",
      },
      fetchImpl: mockFetch,
    });

    try {
      const startRes = await app.handle(new Request("http://localhost:4326/api/auth/oauth/github"));
      expect(startRes.status).toBe(200);
      const startJson = (await startRes.json()) as {
        readonly configured: boolean;
        readonly mode: string;
        readonly redirectUrl: string;
        readonly state: string;
        readonly codeChallengeMethod: string;
      };
      expect(startJson.configured).toBe(true);
      expect(startJson.mode).toBe("live");
      expect(startJson.codeChallengeMethod).toBe("S256");
      expect(startJson.redirectUrl).toContain("code_challenge=");
      expect(startJson.redirectUrl).toContain("code_challenge_method=S256");

      const callbackRes = await app.handle(
        new Request(
          `http://localhost:4326/api/auth/oauth/github/callback?code=gh_code_abc&state=${encodeURIComponent(startJson.state)}`,
          { headers: { accept: "application/json" } },
        ),
      );
      expect(callbackRes.status).toBe(200);
      expect(extractCookiePair(callbackRes.headers.get("set-cookie"))).toContain("vc_session=");
      const callbackJson = (await callbackRes.json()) as {
        readonly authenticated: boolean;
        readonly user: { readonly email: string; readonly name: string };
      };
      expect(callbackJson.authenticated).toBe(true);
      expect(callbackJson.user.email).toBe("nubs@vibecloud.example");
      expect(capturedBodies[0]).toContain("code_verifier=");

      const replayRes = await app.handle(
        new Request(
          `http://localhost:4326/api/auth/oauth/github/callback?code=gh_code_abc&state=${encodeURIComponent(startJson.state)}`,
          { headers: { accept: "application/json" } },
        ),
      );
      expect(replayRes.status).toBe(400);
      expect(((await replayRes.json()) as { code: string }).code).toBe("OAUTH_INVALID_STATE");
    } finally {
      db.close();
    }
  });

  it("delivers 15m magic-link email via Resend API without exposing raw token in JSON", async () => {
    const db = createNodeSqliteDbStore(":memory:");
    let capturedAuth = "";
    const capturedPayloads: Record<string, unknown>[] = [];
    const mockFetch: typeof fetch = (input, init) => {
      const url = toRequestUrl(input);
      if (url === "https://api.resend.com/emails") {
        capturedAuth = new Headers(init?.headers).get("authorization") ?? "";
        const bodyText = typeof init?.body === "string" ? init.body : "{}";
        capturedPayloads.push(JSON.parse(bodyText) as Record<string, unknown>);
        return Promise.resolve(
          new Response(JSON.stringify({ id: "re_msg_999" }), { status: 200 }),
        );
      }
      return Promise.resolve(new Response("Not Found", { status: 404 }));
    };

    const app = createVibeCloudApiApp({
      db,
      env: {
        APP_BASE_URL: "https://vibecloud.example",
        RESEND_API_KEY: "re_test_key_001",
        EMAIL_FROM: "VibeCloud <auth@vibecloud.example>",
      },
      fetchImpl: mockFetch,
    });

    try {
      const res = await app.handle(
        new Request("http://localhost:4326/api/auth/magic-link", {
          method: "POST",
          headers: { "content-type": "application/json", "sec-fetch-site": "same-origin" },
          body: JSON.stringify({ email: "founder@astoria.example" }),
        }),
      );
      expect(res.status).toBe(200);
      const data = (await res.json()) as {
        readonly sent: boolean;
        readonly deliveryMode: string;
        readonly provider: string;
        readonly messageId: string;
        readonly token?: string;
      };
      expect(data.sent).toBe(true);
      expect(data.deliveryMode).toBe("live");
      expect(data.provider).toBe("resend");
      expect(data.messageId).toBe("re_msg_999");
      expect(data.token).toBeUndefined();
      const payload = capturedPayloads[0];
      expect(capturedAuth).toBe("Bearer re_test_key_001");
      expect(payload?.from).toBe("VibeCloud <auth@vibecloud.example>");
      expect(payload?.to).toEqual(["founder@astoria.example"]);
      const textBody = typeof payload?.text === "string" ? payload.text : "";
      expect(textBody).toContain("https://vibecloud.example/#signin?token=");
    } finally {
      db.close();
    }
  });
});

describe("boat.dev container executor and Cloudflare Workers-for-Platforms tenant deploy", () => {
  it("runs BoatContainerExecutor HTTP lifecycle and wires container actions through projects routes", async () => {
    const db = createNodeSqliteDbStore(":memory:");
    const calls: string[] = [];
    const mockFetch: typeof fetch = (input, init) => {
      const url = toRequestUrl(input);
      calls.push(`${init?.method ?? "GET"} ${url}`);
      return Promise.resolve(new Response(JSON.stringify({ id: "hb-3" }), { status: 200 }));
    };

    const boat = new BoatContainerExecutor({
      apiKey: "boat_key_test",
      apiUrl: "https://api.boat.dev/v1",
      fetchImpl: mockFetch,
    });
    const created = await boat.create({
      containerId: "hb-new",
      projectId: "harbor",
      size: "4vcpu_8gb",
    });
    expect(created.ok).toBe(true);
    expect(created.driver).toBe("boat");

    const app = createVibeCloudApiApp({
      db,
      env: {
        VIBECLOUD_CONTAINER_DRIVER: "boat",
        BOAT_API_KEY: "boat_key_test",
        BOAT_API_URL: "https://api.boat.dev/v1",
      },
      fetchImpl: mockFetch,
    });

    try {
      const demoRes = await app.handle(
        new Request("http://localhost:4326/api/auth/demo", {
          method: "POST",
          headers: { "sec-fetch-site": "same-origin" },
        }),
      );
      const cookie = extractCookiePair(demoRes.headers.get("set-cookie"));

      const sleepRes = await app.handle(
        new Request("http://localhost:4326/api/projects/harbor/containers/hb-3/sleep", {
          method: "POST",
          headers: { "sec-fetch-site": "same-origin", cookie },
        }),
      );
      expect(sleepRes.status).toBe(200);
      const wakeRes = await app.handle(
        new Request("http://localhost:4326/api/projects/harbor/containers/hb-3/wake", {
          method: "POST",
          headers: { "sec-fetch-site": "same-origin", cookie },
        }),
      );
      expect(wakeRes.status).toBe(200);
      const deleteRes = await app.handle(
        new Request("http://localhost:4326/api/projects/harbor/containers/hb-3/delete", {
          method: "POST",
          headers: { "sec-fetch-site": "same-origin", cookie },
        }),
      );
      expect(deleteRes.status).toBe(200);

      expect(calls).toEqual([
        "POST https://api.boat.dev/v1/containers",
        "POST https://api.boat.dev/v1/containers/hb-3/sleep",
        "POST https://api.boat.dev/v1/containers/hb-3/wake",
        "DELETE https://api.boat.dev/v1/containers/hb-3",
      ]);
    } finally {
      db.close();
    }
  });

  it("uploads tenant worker to Cloudflare Dispatch namespace and preserves prod v41 + DB untouched + spent approval on deploy failure", async () => {
    const db = createNodeSqliteDbStore(":memory:");
    let shouldFailUpload = true;
    const uploadedEndpoints: string[] = [];
    const mockFetch: typeof fetch = (input, init) => {
      const url = toRequestUrl(input);
      uploadedEndpoints.push(`${init?.method ?? "GET"} ${url}`);
      if (shouldFailUpload) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              success: false,
              errors: [{ message: "Dispatch namespace quota exceeded" }],
            }),
            { status: 500 },
          ),
        );
      }
      return Promise.resolve(new Response(JSON.stringify({ success: true }), { status: 200 }));
    };

    const app = createVibeCloudApiApp({
      db,
      env: {
        CLOUDFLARE_API_TOKEN: "cf_token_test",
        CLOUDFLARE_ACCOUNT_ID: "acct_test_123",
        VIBECLOUD_DISPATCH_NAMESPACE: "vibecloud-tenants",
      },
      fetchImpl: mockFetch,
    });

    try {
      const demoRes = await app.handle(
        new Request("http://localhost:4326/api/auth/demo", {
          method: "POST",
          headers: { "sec-fetch-site": "same-origin" },
        }),
      );
      const cookie = extractCookiePair(demoRes.headers.get("set-cookie"));

      const failedPromote = await app.handle(
        new Request("http://localhost:4326/api/projects/harbor/hosting/promote", {
          method: "POST",
          headers: { "content-type": "application/json", "sec-fetch-site": "same-origin", cookie },
          body: JSON.stringify({ approvalId: "apr_harbor_v42", passkeyVerified: true }),
        }),
      );
      expect(failedPromote.status).toBe(200);
      const failedJson = (await failedPromote.json()) as {
        readonly deployment: Deployment;
        readonly approvalSpent: boolean;
        readonly prodVersion: number;
        readonly dbUntouched: boolean;
        readonly driver: string;
      };
      expect(failedJson.driver).toBe("cloudflare_dispatch");
      expect(failedJson.deployment.status).toBe("failed");
      expect(failedJson.deployment.failedReason).toContain("Dispatch namespace quota exceeded");
      expect(failedJson.approvalSpent).toBe(true);
      expect(failedJson.prodVersion).toBe(41);
      expect(failedJson.dbUntouched).toBe(true);
      expect(app.repos.projects.findById("harbor")?.productionVersion).toBe(41);

      const reuseSpent = await app.handle(
        new Request("http://localhost:4326/api/projects/harbor/hosting/promote", {
          method: "POST",
          headers: { "content-type": "application/json", "sec-fetch-site": "same-origin", cookie },
          body: JSON.stringify({ approvalId: "apr_harbor_v42", passkeyVerified: true }),
        }),
      );
      expect(reuseSpent.status).toBe(403);

      shouldFailUpload = false;
      const directExecutor = new CloudflareDispatchDeployExecutor({
        apiToken: "cf_token_test",
        accountId: "acct_test_123",
        dispatchNamespace: "vibecloud-tenants",
        fetchImpl: mockFetch,
      });
      const directResult = await directExecutor.deploy({
        projectId: "harbor",
        projectSlug: "harbor",
        envKind: "production",
        versionNum: 42,
        liveUrl: "https://book.portofastoria.example",
      });
      expect(directResult.ok).toBe(true);
      expect(directResult.driver).toBe("cloudflare_dispatch");
      expect(uploadedEndpoints[0]).toBe(
        "PUT https://api.cloudflare.com/client/v4/accounts/acct_test_123/workers/dispatch/namespaces/vibecloud-tenants/scripts/harbor-booking-prod",
      );
      expect(uploadedEndpoints[1]).toBe(
        "PUT https://api.cloudflare.com/client/v4/accounts/acct_test_123/workers/dispatch/namespaces/vibecloud-tenants/scripts/harbor-prod",
      );
    } finally {
      db.close();
    }
  });
});
