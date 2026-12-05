import { hostname } from "node:os";
import { z } from "zod";
import { upsertCredential } from "../credentials.ts";
import { extractHost, requestJson } from "../http.ts";
import {
  AGENT_VENDORS,
  agentVendorSchema,
  type AgentVendor,
  type CliExecutionResult,
  type CliRuntimeContext,
  type ParsedFlags,
} from "../types.ts";

const deviceCodeResponseSchema = z
  .object({
    code: z.string().min(1).optional(),
    deviceCode: z.string().min(1).optional(),
    device_code: z.string().min(1).optional(),
    userCode: z.string().min(1).optional(),
    user_code: z.string().min(1).optional(),
    verificationUrl: z.string().min(1).optional(),
    verification_url: z.string().min(1).optional(),
    expiresInSeconds: z.number().int().positive().optional(),
    expires_in: z.number().int().positive().optional(),
  })
  .passthrough();

const devicePollResponseSchema = z
  .object({
    status: z.string().min(1),
    token: z.string().min(1).optional(),
    accessToken: z.string().min(1).optional(),
    access_token: z.string().min(1).optional(),
    orgId: z.string().min(1).optional(),
    org_id: z.string().min(1).optional(),
    email: z.string().min(1).optional(),
  })
  .passthrough();

const VENDOR_COMMANDS: Readonly<Record<AgentVendor, string>> = {
  claude: "/plugin install vibecloud",
  codex: "codex mcp add vibecloud",
  antigravity: "agy plugin add vibecloud",
  "grok-build": "grok plugin add vibecloud",
  muse: "muse connect vibecloud",
};

function normalizeDevicePayload(raw: z.infer<typeof deviceCodeResponseSchema>, appUrl: string): {
  readonly code: string;
  readonly userCode: string;
  readonly verificationUrl: string;
  readonly expiresInSeconds: number;
} | null {
  const code = raw.code ?? raw.deviceCode ?? raw.device_code;
  const userCode = raw.userCode ?? raw.user_code;
  if (!code || !userCode) {
    return null;
  }
  const verificationUrl = raw.verificationUrl ?? raw.verification_url ?? `${appUrl}/#connect`;
  const expiresInSeconds = raw.expiresInSeconds ?? raw.expires_in ?? 900;
  return { code, userCode, verificationUrl, expiresInSeconds };
}

export async function runConnect(
  flags: ParsedFlags,
  ctx: CliRuntimeContext,
): Promise<CliExecutionResult> {
  const rawVendor = flags.positionals[0]?.toLowerCase() ?? "";
  const vendorCheck = agentVendorSchema.safeParse(rawVendor);
  if (!vendorCheck.success) {
    const allowed = AGENT_VENDORS.join(", ");
    const payload = {
      ok: false,
      command: "connect",
      error: `Expected agent vendor (${allowed})`,
      supportedVendors: AGENT_VENDORS,
    };
    return {
      exitCode: 1,
      payload,
      text: `Usage: pnpm cli connect <${AGENT_VENDORS.join("|")}>\n`,
    };
  }

  const vendor = vendorCheck.data;
  const machineName = flags.machine ?? ctx.env.VIBECLOUD_MACHINE_NAME ?? hostname();
  const installHint = VENDOR_COMMANDS[vendor];

  const response = await requestJson(`${ctx.apiUrl}/api/device/code`, {
    method: "POST",
    body: {
      vendor,
      agentVendor: vendor,
      machineName,
    },
    fetchImpl: ctx.fetchImpl,
  });

  if (!response.reachable || !response.ok) {
    const payload = {
      ok: false,
      command: "connect",
      vendor,
      machineName,
      apiUrl: ctx.apiUrl,
      installHint,
      error: response.error ?? "Device code request failed",
    };
    return {
      exitCode: 1,
      payload,
      text: `Connect ${vendor} failed (${payload.error}). Start API at ${ctx.apiUrl} and retry.\n`,
    };
  }

  const parsed = deviceCodeResponseSchema.safeParse(response.data);
  const normalized = parsed.success ? normalizeDevicePayload(parsed.data, ctx.appUrl) : null;
  if (!normalized) {
    const payload = {
      ok: false,
      command: "connect",
      vendor,
      error: "API returned invalid device-code response",
    };
    return {
      exitCode: 1,
      payload,
      text: "Device-code response was missing code or userCode.\n",
    };
  }

  let pollStatus = "pending";
  let tokenStored = false;
  let signedInEmail: string | undefined;

  if (flags.poll) {
    const pollRes = await requestJson(
      `${ctx.apiUrl}/api/device/poll?code=${encodeURIComponent(normalized.code)}`,
      { method: "GET", fetchImpl: ctx.fetchImpl },
    );
    const pollParsed = devicePollResponseSchema.safeParse(pollRes.data);
    if (pollRes.ok && pollParsed.success) {
      pollStatus = pollParsed.data.status;
      signedInEmail = pollParsed.data.email;
      const issuedToken =
        pollParsed.data.token ?? pollParsed.data.accessToken ?? pollParsed.data.access_token;
      if (
        (pollStatus === "approved" || pollStatus === "confirmed") &&
        issuedToken
      ) {
        await upsertCredential(ctx.credentialsFile, {
          host: extractHost(ctx.apiUrl),
          protocol: ctx.apiUrl.startsWith("https") ? "https" : "http",
          username: signedInEmail ?? "vibecloud",
          token: issuedToken,
          orgId: pollParsed.data.orgId ?? pollParsed.data.org_id,
          vendor,
          savedAt: new Date().toISOString(),
        });
        tokenStored = true;
      }
    }
  }

  const payload = {
    ok: true,
    command: "connect",
    vendor,
    machineName,
    installHint,
    deviceCode: normalized.code,
    userCode: normalized.userCode,
    verificationUrl: normalized.verificationUrl,
    expiresInSeconds: normalized.expiresInSeconds,
    pollStatus,
    tokenStored,
    ...(signedInEmail ? { email: signedInEmail } : {}),
  };

  const lines = [
    `Connect ${vendor} on ${machineName}`,
    `Install plugin: ${installHint}`,
    `Open: ${normalized.verificationUrl}`,
    `Code: ${normalized.userCode} (expires in ${String(Math.round(normalized.expiresInSeconds / 60))}m)`,
  ];
  if (flags.poll) {
    lines.push(
      tokenStored
        ? `Status: ${pollStatus} (scoped credential saved)`
        : `Status: ${pollStatus}`,
    );
  }
  return {
    exitCode: 0,
    payload,
    text: `${lines.join("\n")}\n`,
  };
}
