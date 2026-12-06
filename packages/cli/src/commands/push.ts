import { z } from "zod";
import { resolveScopedToken } from "../credentials.ts";
import { extractHost, requestJson } from "../http.ts";
import type {
  CliExecutionResult,
  CliRuntimeContext,
  ParsedFlags,
} from "../types.ts";

export const CHECK_STAGE_NAMES = [
  "Set up",
  "Generate",
  "Model",
  "Simulate",
  "Replay",
  "Types",
  "Proofs",
  "Tests",
  "Click-through",
  "Deploy preview",
] as const;

const stageEntrySchema = z.object({
  name: z.string().min(1),
  status: z.enum(["ok", "run", "fail", "cut", "reused", "wait"]),
  secs: z.number().nonnegative().optional(),
});

const checkRunResponseSchema = z
  .object({
    id: z.string().min(1).optional(),
    runId: z.string().min(1).optional(),
    projectId: z.string().min(1).optional(),
    branch: z.string().min(1).optional(),
    result: z.string().min(1).optional(),
    status: z.string().min(1).optional(),
    previewUrl: z.string().min(1).optional(),
    preview_url: z.string().min(1).optional(),
    billedSecs: z.number().nonnegative().optional(),
    billed_secs: z.number().nonnegative().optional(),
    reusedCount: z.number().int().nonnegative().optional(),
    reused_count: z.number().int().nonnegative().optional(),
    stages: z.array(stageEntrySchema).optional(),
  })
  .passthrough();

function normalizeStages(
  raw: readonly z.infer<typeof stageEntrySchema>[] | undefined,
  result: string,
): readonly z.infer<typeof stageEntrySchema>[] {
  if (raw && raw.length > 0) {
    return raw;
  }
  const fallbackStatus = result === "passed" || result === "ok" ? "ok" : "run";
  return CHECK_STAGE_NAMES.map((name) => ({ name, status: fallbackStatus }));
}

export async function runPush(
  flags: ParsedFlags,
  ctx: CliRuntimeContext,
): Promise<CliExecutionResult> {
  const projectId =
    flags.project ?? flags.positionals[0] ?? ctx.env.VIBECLOUD_PROJECT_ID ?? "harbor";
  const branch = flags.branch ?? ctx.env.VIBECLOUD_BRANCH ?? "main";
  const commitSha = flags.commit ?? ctx.env.VIBECLOUD_COMMIT_SHA ?? "HEAD";
  const credential = await resolveScopedToken(
    ctx.credentialsFile,
    ctx.env,
    extractHost(ctx.apiUrl),
  );

  const body = {
    branch,
    commitSha,
    ...(flags.thread ? { threadId: flags.thread } : {}),
    trigger: "push",
  };

  let response = await requestJson(
    `${ctx.apiUrl}/api/projects/${encodeURIComponent(projectId)}/checks/run`,
    {
      method: "POST",
      body,
      token: credential?.token,
      fetchImpl: ctx.fetchImpl,
    },
  );

  if (response.reachable && response.status === 404) {
    response = await requestJson(
      `${ctx.apiUrl}/api/projects/${encodeURIComponent(projectId)}/checks`,
      {
        method: "POST",
        body,
        token: credential?.token,
        fetchImpl: ctx.fetchImpl,
      },
    );
  }

  if (!response.reachable || !response.ok) {
    const payload = {
      ok: false,
      command: "push",
      projectId,
      branch,
      commitSha,
      apiUrl: ctx.apiUrl,
      error: response.error ?? "Check run failed to start",
    };
    return {
      exitCode: 1,
      payload,
      text: `Push check failed for ${projectId}@${branch}: ${payload.error}\n`,
    };
  }

  const parsed = checkRunResponseSchema.safeParse(response.data);
  const raw = parsed.success ? parsed.data : {};
  const result = raw.result ?? raw.status ?? "running";
  const stages = normalizeStages(raw.stages, result);
  const previewUrl = raw.previewUrl ?? raw.preview_url ?? null;
  const billedSecs = raw.billedSecs ?? raw.billed_secs ?? 0;
  const reusedCount =
    raw.reusedCount ??
    raw.reused_count ??
    stages.filter((stage) => stage.status === "reused").length;
  const runId = raw.id ?? raw.runId ?? "check-run";
  const failed = result === "failed" || result === "fail" || stages.some((s) => s.status === "fail");

  const payload = {
    ok: !failed,
    command: "push",
    runId,
    projectId: raw.projectId ?? projectId,
    branch: raw.branch ?? branch,
    commitSha,
    result,
    stageCount: stages.length,
    reusedCount,
    billedSecs,
    previewUrl,
    stages,
  };

  const lines = [
    `Check run ${runId} (${payload.projectId}@${payload.branch}): ${result}`,
    ...stages.map(
      (stage, index) =>
        `  ${String(index + 1).padStart(2, " ")}. [${stage.status}] ${stage.name}`,
    ),
  ];
  if (previewUrl) {
    lines.push(`Preview: ${previewUrl}`);
  }
  lines.push(
    `Cached stages reused: ${String(reusedCount)} | Billed: ${String(billedSecs)}s`,
  );

  return {
    exitCode: failed ? 1 : 0,
    payload,
    text: `${lines.join("\n")}\n`,
  };
}
