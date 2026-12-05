import {
  formatGitCredentialOutput,
  parseGitCredentialInput,
  removeCredential,
  resolveScopedToken,
  upsertCredential,
} from "../credentials.ts";
import { extractHost } from "../http.ts";
import type {
  CliExecutionResult,
  CliRuntimeContext,
  ParsedFlags,
} from "../types.ts";

export async function runGitCredential(
  flags: ParsedFlags,
  ctx: CliRuntimeContext,
): Promise<CliExecutionResult> {
  const action = flags.positionals[0]?.toLowerCase() ?? "get";
  const input = parseGitCredentialInput(ctx.stdinText);
  const host = input.host ?? ctx.env.VIBECLOUD_GIT_HOST ?? extractHost(ctx.apiUrl);
  const protocol = input.protocol ?? "https";

  if (action === "get") {
    const resolved = await resolveScopedToken(ctx.credentialsFile, ctx.env, host);
    if (!resolved) {
      const payload = {
        ok: false,
        command: "git-credential",
        action,
        host,
        authenticated: false,
        error: "No VibeCloud git credential found. Run `pnpm cli connect <agent>` first.",
      };
      return {
        exitCode: 1,
        payload,
        text: "",
      };
    }

    const payload = {
      ok: true,
      command: "git-credential",
      action,
      host: resolved.host,
      protocol: resolved.protocol,
      username: resolved.username,
      authenticated: true,
      source: ctx.env.VIBECLOUD_TOKEN || ctx.env.TURBO_TOKEN ? "env" : "store",
    };

    return {
      exitCode: 0,
      payload,
      text: formatGitCredentialOutput({
        protocol,
        host,
        username: resolved.username,
        password: resolved.token,
      }),
    };
  }

  if (action === "store") {
    if (!input.password) {
      const payload = {
        ok: false,
        command: "git-credential",
        action,
        host,
        error: "Missing password field on stdin",
      };
      return {
        exitCode: 1,
        payload,
        text: "git-credential store requires password=<token> on stdin\n",
      };
    }
    await upsertCredential(ctx.credentialsFile, {
      host,
      protocol,
      username: input.username ?? "vibecloud",
      token: input.password,
      savedAt: new Date().toISOString(),
    });
    const payload = {
      ok: true,
      command: "git-credential",
      action,
      host,
      stored: true,
    };
    return {
      exitCode: 0,
      payload,
      text: "",
    };
  }

  if (action === "erase") {
    const erased = await removeCredential(ctx.credentialsFile, host);
    const payload = {
      ok: true,
      command: "git-credential",
      action,
      host,
      erased,
    };
    return {
      exitCode: 0,
      payload,
      text: "",
    };
  }

  const payload = {
    ok: false,
    command: "git-credential",
    action,
    error: "Expected action: get | store | erase",
  };
  return {
    exitCode: 1,
    payload,
    text: "Usage: pnpm cli git-credential <get|store|erase>\n",
  };
}
