import type { ExportBundleFile, ExportBundleManifest, ProjectId } from "@repo/contracts";

export interface ProjectExportInput {
  readonly projectId: ProjectId;
  readonly projectName: string;
  readonly projectSlug: string;
  readonly orgSlug: string;
  readonly productionUrl: string | null;
  readonly secretNames: readonly string[];
  readonly customDomains: readonly string[];
  readonly tables: readonly { readonly name: string; readonly rowCount: number }[];
  readonly hasPostgres?: boolean;
  readonly hasLongRunningService?: boolean;
  readonly generatedAt?: number;
}

export function buildProjectExportBundle(input: ProjectExportInput): ExportBundleManifest {
  const generatedAt = input.generatedAt ?? Date.now();
  const exportedAtIso = new Date(generatedAt).toISOString();
  const uniqueSecrets = [
    ...new Set(input.secretNames.map((name) => name.trim()).filter(Boolean)),
  ].sort((left, right) => left.localeCompare(right));
  const envLines =
    uniqueSecrets.length > 0
      ? uniqueSecrets.map((name) => `${name}=`)
      : ["APP_SIGNING_KEY="];
  const envExample = `${envLines.join("\n")}\n`;

  const requiredSecretsCheck =
    uniqueSecrets.length > 0
      ? uniqueSecrets
          .map(
            (name) =>
              `if (!process.env.${name}?.trim()) { throw new Error("Set ${name} before running alchemy deploy"); }`,
          )
          .join("\n")
      : 'if (!process.env.APP_SIGNING_KEY?.trim()) { throw new Error("Set APP_SIGNING_KEY before running alchemy deploy"); }';

  const alchemyRunTs = [
    'import alchemy from "alchemy";',
    'import { Worker, DurableObjectNamespace, Assets } from "alchemy/cloudflare";',
    "",
    requiredSecretsCheck,
    "",
    `const app = await alchemy(${JSON.stringify(input.projectSlug)});`,
    "",
    `const state = await DurableObjectNamespace("${input.projectSlug}-state", {`,
    '  className: "AppStateDO",',
    "  sqlite: true,",
    "});",
    "",
    'const assets = await Assets("static", { path: "apps/app/dist" });',
    "",
    `export const worker = await Worker("${input.projectSlug}", {`,
    '  entrypoint: "apps/api/src/worker.ts",',
    "  bindings: {",
    "    APP_STATE: state,",
    "    ASSETS: assets,",
    "  },",
    "});",
    "",
    "await app.finalize();",
    "",
  ].join("\n");

  const sqlDumpLines = [
    `-- Production snapshot for ${input.projectName} (${input.projectSlug})`,
    `-- Exported at ${exportedAtIso}`,
    "BEGIN TRANSACTION;",
    ...(input.tables.length > 0
      ? input.tables.map(
          (table) =>
            `CREATE TABLE IF NOT EXISTS "${table.name.replaceAll('"', '""')}" (id TEXT PRIMARY KEY, payload_json TEXT NOT NULL, updated_at INTEGER NOT NULL); -- ${String(table.rowCount)} rows`,
        )
      : [
          'CREATE TABLE IF NOT EXISTS "app_records" (id TEXT PRIMARY KEY, payload_json TEXT NOT NULL, updated_at INTEGER NOT NULL);',
        ]),
    "COMMIT;",
    "",
  ];

  const externalServices: string[] = [];
  if (input.hasPostgres) {
    externalServices.push(
      "- Managed Postgres (Railway): restore `production-dump.sql` with `psql $DATABASE_URL < production-dump.sql`.",
    );
  }
  if (input.hasLongRunningService) {
    externalServices.push(
      "- Background Worker Service (Railway): deploy container image with the variables listed in `.env.example`.",
    );
  }
  if (externalServices.length === 0) {
    externalServices.push(
      "- None required: app runs entirely on Cloudflare Workers + SQLite Durable Objects.",
    );
  }

  const readmeMd = [
    `# ${input.projectName} — Self-Hosted Cloudflare Export`,
    "",
    `- **Organization:** ${input.orgSlug}`,
    `- **Git clone:** \`https://git.vibecloud.example/${input.orgSlug}/${input.projectSlug}.git\` (all branches included)`,
    `- **Previous production URL:** ${input.productionUrl ?? "Not yet deployed"}`,
    `- **Custom domains:** ${input.customDomains.length > 0 ? input.customDomains.join(", ") : "None"}`,
    `- **Exported:** ${exportedAtIso}`,
    "",
    "## 1. Set Required Environment Variables",
    "",
    "Copy `.env.example` to `.env` and fill in your values (VibeCloud never exports live secret values):",
    "",
    "```bash",
    "cp .env.example .env",
    "```",
    "",
    "## 2. Deploy to Your Own Cloudflare Account",
    "",
    "`alchemy.run.ts` halts until all required environment variables are set.",
    "",
    "```bash",
    "pnpm install",
    "pnpm build",
    "pnpm exec alchemy deploy",
    "```",
    "",
    "## 3. External Services & Data",
    "",
    ...externalServices,
    "",
  ].join("\n");

  const gitManifest = `${JSON.stringify(
    {
      cloneUrl: `https://git.vibecloud.example/${input.orgSlug}/${input.projectSlug}.git`,
      defaultBranch: "main",
      allBranchesIncluded: true,
      exportedAt: exportedAtIso,
    },
    null,
    2,
  )}\n`;

  const files: readonly ExportBundleFile[] = [
    { path: "alchemy.run.ts", content: alchemyRunTs },
    { path: ".env.example", content: envExample },
    { path: "production-dump.sql", content: sqlDumpLines.join("\n") },
    { path: "README.md", content: readmeMd },
    { path: "git-manifest.json", content: gitManifest },
  ];

  return {
    projectId: input.projectId,
    projectSlug: input.projectSlug,
    hasRepository: true,
    hasDataDump: true,
    hasDeployFile: true,
    hasEnvExampleOnly: true,
    hasReadme: true,
    files,
    generatedAt,
  };
}
