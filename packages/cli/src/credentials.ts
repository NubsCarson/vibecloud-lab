import { chmod, mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { homedir } from "node:os";
import { z } from "zod";

export const storedCredentialSchema = z.object({
  host: z.string().min(1),
  protocol: z.string().min(1).default("https"),
  username: z.string().min(1).default("vibecloud"),
  token: z.string().min(1),
  orgId: z.string().min(1).optional(),
  vendor: z.string().min(1).optional(),
  savedAt: z.string().min(1),
});

export type StoredCredential = z.infer<typeof storedCredentialSchema>;

const credentialStoreSchema = z.object({
  version: z.literal(1),
  credentials: z.array(storedCredentialSchema),
});

export type CredentialStore = z.infer<typeof credentialStoreSchema>;

export interface GitCredentialFields {
  readonly protocol?: string;
  readonly host?: string;
  readonly path?: string;
  readonly username?: string;
  readonly password?: string;
}

export function defaultCredentialsFile(
  env: Readonly<Record<string, string | undefined>>,
): string {
  if (env.VIBECLOUD_CREDENTIALS_FILE) {
    return env.VIBECLOUD_CREDENTIALS_FILE;
  }
  return join(homedir(), ".config", "vibecloud", "credentials.json");
}

export async function loadCredentialStore(filePath: string): Promise<CredentialStore> {
  try {
    const raw = await readFile(filePath, "utf8");
    const parsed: unknown = JSON.parse(raw);
    const validated = credentialStoreSchema.safeParse(parsed);
    if (validated.success) {
      return validated.data;
    }
    return { version: 1, credentials: [] };
  } catch {
    return { version: 1, credentials: [] };
  }
}

export async function saveCredentialStore(
  filePath: string,
  store: CredentialStore,
): Promise<void> {
  await mkdir(dirname(filePath), { recursive: true, mode: 0o700 });
  const serialized = `${JSON.stringify(store, null, 2)}\n`;
  await writeFile(filePath, serialized, { encoding: "utf8", mode: 0o600 });
  await chmod(filePath, 0o600).catch(() => undefined);
}

export async function upsertCredential(
  filePath: string,
  entry: StoredCredential,
): Promise<void> {
  const store = await loadCredentialStore(filePath);
  const next = store.credentials.filter(
    (item) => item.host.toLowerCase() !== entry.host.toLowerCase(),
  );
  next.push(entry);
  await saveCredentialStore(filePath, { version: 1, credentials: next });
}

export async function removeCredential(filePath: string, host: string): Promise<boolean> {
  const store = await loadCredentialStore(filePath);
  const target = host.toLowerCase();
  const next = store.credentials.filter((item) => item.host.toLowerCase() !== target);
  if (next.length === store.credentials.length) {
    return false;
  }
  await saveCredentialStore(filePath, { version: 1, credentials: next });
  return true;
}

export async function resolveScopedToken(
  filePath: string,
  env: Readonly<Record<string, string | undefined>>,
  host?: string,
): Promise<StoredCredential | null> {
  const envToken = env.VIBECLOUD_TOKEN ?? env.TURBO_TOKEN;
  const targetHost = host ?? env.VIBECLOUD_GIT_HOST ?? "git.vibecloud.dev";
  if (envToken) {
    return {
      host: targetHost,
      protocol: "https",
      username: env.VIBECLOUD_USERNAME ?? "vibecloud",
      token: envToken,
      savedAt: new Date().toISOString(),
    };
  }
  const store = await loadCredentialStore(filePath);
  if (host) {
    const exact = store.credentials.find(
      (item) => item.host.toLowerCase() === host.toLowerCase(),
    );
    if (exact) {
      return exact;
    }
  }
  return store.credentials[0] ?? null;
}

export function parseGitCredentialInput(stdinText: string): GitCredentialFields {
  const fields: Record<string, string> = {};
  for (const rawLine of stdinText.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) {
      continue;
    }
    const separator = line.indexOf("=");
    if (separator <= 0) {
      continue;
    }
    const key = line.slice(0, separator).trim();
    const value = line.slice(separator + 1).trim();
    if (key) {
      fields[key] = value;
    }
  }
  return {
    protocol: fields.protocol,
    host: fields.host,
    path: fields.path,
    username: fields.username,
    password: fields.password,
  };
}

export function formatGitCredentialOutput(entry: {
  readonly protocol: string;
  readonly host: string;
  readonly username: string;
  readonly password: string;
}): string {
  return [
    `protocol=${entry.protocol}`,
    `host=${entry.host}`,
    `username=${entry.username}`,
    `password=${entry.password}`,
    "",
  ].join("\n");
}
