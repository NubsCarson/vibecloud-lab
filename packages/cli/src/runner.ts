import { VIBECLOUD_API_PORT, VIBECLOUD_APP_PORT } from "@repo/contracts";
import { runCache } from "./commands/cache.ts";
import { runConnect } from "./commands/connect.ts";
import { runDoctor } from "./commands/doctor.ts";
import { runGitCredential } from "./commands/git-credential.ts";
import { runPush } from "./commands/push.ts";
import { defaultCredentialsFile } from "./credentials.ts";
import {
  CLI_COMMANDS,
  type CliExecutionResult,
  type CliRuntimeContext,
  type CliStatusPayload,
  type ParsedFlags,
} from "./types.ts";

export function getCliStatus(): CliStatusPayload {
  return {
    ok: true,
    apiPort: VIBECLOUD_API_PORT,
    appPort: VIBECLOUD_APP_PORT,
    commands: [...CLI_COMMANDS],
  };
}

export function parseCliArgs(argv: readonly string[]): {
  readonly command: string;
  readonly flags: ParsedFlags;
} {
  let json = false;
  let offline = false;
  let requireLive = false;
  let poll = false;
  let apiUrl: string | undefined;
  let appUrl: string | undefined;
  let project: string | undefined;
  let thread: string | undefined;
  let branch: string | undefined;
  let commit: string | undefined;
  let machine: string | undefined;
  let probe: string | undefined;
  const positionals: string[] = [];

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index] ?? "";
    if (arg === "--json") {
      json = true;
    } else if (arg === "--offline") {
      offline = true;
    } else if (arg === "--require-live") {
      requireLive = true;
    } else if (arg === "--poll") {
      poll = true;
    } else if (arg === "--api-url" && argv[index + 1]) {
      index += 1;
      apiUrl = argv[index];
    } else if (arg === "--app-url" && argv[index + 1]) {
      index += 1;
      appUrl = argv[index];
    } else if (arg === "--project" && argv[index + 1]) {
      index += 1;
      project = argv[index];
    } else if (arg === "--thread" && argv[index + 1]) {
      index += 1;
      thread = argv[index];
    } else if (arg === "--branch" && argv[index + 1]) {
      index += 1;
      branch = argv[index];
    } else if (arg === "--commit" && argv[index + 1]) {
      index += 1;
      commit = argv[index];
    } else if (arg === "--machine" && argv[index + 1]) {
      index += 1;
      machine = argv[index];
    } else if (arg === "--probe" && argv[index + 1]) {
      index += 1;
      probe = argv[index];
    } else if (!arg.startsWith("--")) {
      positionals.push(arg);
    }
  }

  const command = positionals[0] ?? "status";
  return {
    command,
    flags: {
      json,
      offline,
      requireLive,
      poll,
      apiUrl,
      appUrl,
      project,
      thread,
      branch,
      commit,
      machine,
      probe,
      positionals: positionals.slice(1),
    },
  };
}

export interface RunCliOverrides {
  readonly cwd?: string;
  readonly env?: Readonly<Record<string, string | undefined>>;
  readonly stdinText?: string;
  readonly fetchImpl?: typeof globalThis.fetch;
  readonly credentialsFile?: string;
}

function buildContext(flags: ParsedFlags, overrides: RunCliOverrides): CliRuntimeContext {
  const env = overrides.env ?? process.env;
  const apiPort = env.VIBECLOUD_API_PORT ?? String(VIBECLOUD_API_PORT);
  const appPort = env.VIBECLOUD_APP_PORT ?? String(VIBECLOUD_APP_PORT);
  const apiUrl = (flags.apiUrl ?? env.VIBECLOUD_API_URL ?? `http://127.0.0.1:${apiPort}`).replace(
    /\/+$/,
    "",
  );
  const appUrl = (flags.appUrl ?? env.VIBECLOUD_APP_URL ?? `http://127.0.0.1:${appPort}`).replace(
    /\/+$/,
    "",
  );

  return {
    cwd: overrides.cwd ?? process.cwd(),
    env,
    apiUrl,
    appUrl,
    credentialsFile: overrides.credentialsFile ?? defaultCredentialsFile(env),
    stdinText: overrides.stdinText ?? "",
    fetchImpl: overrides.fetchImpl ?? globalThis.fetch,
  };
}

function runStatus(): CliExecutionResult {
  const status = getCliStatus();
  return {
    exitCode: 0,
    payload: { ...status },
    text: `VibeCloud CLI ready (api:${String(status.apiPort)} app:${String(status.appPort)}) — commands: ${status.commands.join(", ")}\n`,
  };
}

function runHelp(): CliExecutionResult {
  const status = getCliStatus();
  const text = [
    "VibeCloud CLI",
    "Usage: pnpm cli <command> [options] [--json]",
    "Commands:",
    "  status                     Show CLI status and default ports",
    "  connect <agent> [--poll]   Device-code handoff (claude|codex|antigravity|grok-build|muse)",
    "  push [--project <id>]      Trigger 10-stage check run and preview status",
    "  git-credential <op>        Git credential helper (get|store|erase)",
    "  cache [--probe <hash>]     Verify Turborepo Remote Cache v8 endpoint and R2 config",
    "  doctor [--offline]         Verify spec/lock.json, 18 gen/*.ts modules, prototype, services, env",
  ].join("\n");
  return {
    exitCode: 0,
    payload: { ...status, help: true },
    text: `${text}\n`,
  };
}

export async function runCli(
  argv: readonly string[],
  overrides: RunCliOverrides = {},
): Promise<CliExecutionResult> {
  const { command, flags } = parseCliArgs(argv);
  const ctx = buildContext(flags, overrides);

  if (command === "status") {
    return runStatus();
  }
  if (command === "help") {
    return runHelp();
  }
  if (command === "connect") {
    return runConnect(flags, ctx);
  }
  if (command === "push") {
    return runPush(flags, ctx);
  }
  if (command === "git-credential") {
    return runGitCredential(flags, ctx);
  }
  if (command === "cache") {
    return runCache(flags, ctx);
  }
  if (command === "doctor") {
    return runDoctor(flags, ctx);
  }

  return {
    exitCode: 1,
    payload: {
      ok: false,
      error: `Unknown command: ${command}`,
      commands: CLI_COMMANDS,
    },
    text: `Unknown command "${command}". Available: ${CLI_COMMANDS.join(", ")}\n`,
  };
}
