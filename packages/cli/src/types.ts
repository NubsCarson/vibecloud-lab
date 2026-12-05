import { z } from "zod";

export const AGENT_VENDORS = [
  "claude",
  "codex",
  "antigravity",
  "grok-build",
  "muse",
] as const;

export const agentVendorSchema = z.enum(AGENT_VENDORS);

export type AgentVendor = z.infer<typeof agentVendorSchema>;

export const CLI_COMMANDS = [
  "status",
  "connect",
  "push",
  "git-credential",
  "cache",
  "doctor",
] as const;

export type CliCommandName = (typeof CLI_COMMANDS)[number];

export interface CliStatusPayload {
  readonly ok: true;
  readonly apiPort: number;
  readonly appPort: number;
  readonly commands: readonly string[];
}

export interface CliRuntimeContext {
  readonly cwd: string;
  readonly env: Readonly<Record<string, string | undefined>>;
  readonly apiUrl: string;
  readonly appUrl: string;
  readonly credentialsFile: string;
  readonly stdinText: string;
  readonly fetchImpl: typeof globalThis.fetch;
}

export interface CliExecutionResult {
  readonly exitCode: number;
  readonly payload: Readonly<Record<string, unknown>>;
  readonly text: string;
}

export interface ParsedFlags {
  readonly json: boolean;
  readonly offline: boolean;
  readonly requireLive: boolean;
  readonly poll: boolean;
  readonly apiUrl?: string;
  readonly appUrl?: string;
  readonly project?: string;
  readonly thread?: string;
  readonly branch?: string;
  readonly commit?: string;
  readonly machine?: string;
  readonly probe?: string;
  readonly positionals: readonly string[];
}
