import {
  asDealKeyCode,
  asOrgId,
  BILLING_CONSTANTS,
  type AutoTopUpConfig,
  type BillingMeter,
  type BillingWallet,
  type VibeAiBillingMeta,
} from "@repo/contracts";
import type { BillingWalletRecord, ProjectRecord, VibeCloudRepositories } from "@repo/db";
import { chargeWallet } from "@repo/domain";
import { z } from "zod";
import { mapDealKeyDto } from "./identity.ts";

export interface ManagedBackendAiEnv {
  readonly OPENROUTER_API_KEY?: string;
  readonly OPENAI_API_KEY?: string;
  readonly ANTHROPIC_API_KEY?: string;
  readonly GEMINI_API_KEY?: string;
}

export interface VibeAiHandlerDeps {
  readonly repos: VibeCloudRepositories;
  readonly aiEnv?: ManagedBackendAiEnv;
  readonly fetchImpl?: typeof fetch;
  readonly corsHeaders: Readonly<Record<string, string>>;
}

interface ModelTokenRateCentsPerMillion {
  readonly inputCentsPerMillion: number;
  readonly outputCentsPerMillion: number;
}

interface NormalizedUpstreamCompletion {
  readonly id: string;
  readonly provider: string;
  readonly model: string;
  readonly content: string;
  readonly finishReason: string;
  readonly promptTokens: number;
  readonly completionTokens: number;
  readonly reportedUsdCost?: number;
}

const chatMessageSchema = z.object({
  role: z.enum(["system", "user", "assistant", "developer"]),
  content: z.union([
    z.string(),
    z.array(z.record(z.string(), z.unknown())),
  ]),
});

const chatCompletionsSchema = z.object({
  model: z.string().trim().min(1).max(160).default("gpt-4.1-mini"),
  messages: z.array(chatMessageSchema).min(1).max(100),
  temperature: z.number().min(0).max(2).optional(),
  max_tokens: z.number().int().min(1).max(32_000).optional(),
});

const MODEL_RATE_TABLE: Readonly<Record<string, ModelTokenRateCentsPerMillion>> = {
  "google/gemini-2.5-flash": { inputCentsPerMillion: 15, outputCentsPerMillion: 60 },
  "gemini-2.5-flash": { inputCentsPerMillion: 15, outputCentsPerMillion: 60 },
  "openai/gpt-4.1-mini": { inputCentsPerMillion: 40, outputCentsPerMillion: 160 },
  "gpt-4.1-mini": { inputCentsPerMillion: 40, outputCentsPerMillion: 160 },
  "openai/gpt-4.1": { inputCentsPerMillion: 200, outputCentsPerMillion: 800 },
  "gpt-4.1": { inputCentsPerMillion: 200, outputCentsPerMillion: 800 },
  "gpt-4o": { inputCentsPerMillion: 250, outputCentsPerMillion: 1000 },
  "anthropic/claude-sonnet-4": { inputCentsPerMillion: 300, outputCentsPerMillion: 1500 },
  "claude-sonnet-4-20250514": { inputCentsPerMillion: 300, outputCentsPerMillion: 1500 },
  "anthropic/claude-opus-4": { inputCentsPerMillion: 1500, outputCentsPerMillion: 7500 },
  "claude-opus-4-20250514": { inputCentsPerMillion: 1500, outputCentsPerMillion: 7500 },
};

const DEFAULT_MODEL_RATE: ModelTokenRateCentsPerMillion = {
  inputCentsPerMillion: 200,
  outputCentsPerMillion: 800,
};

function aiJson(
  body: unknown,
  status: number,
  corsHeaders: Readonly<Record<string, string>>,
  extraHeaders?: Readonly<Record<string, string>>,
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
      ...corsHeaders,
      ...extraHeaders,
    },
  });
}

function extractTextContent(content: string | readonly Record<string, unknown>[]): string {
  if (typeof content === "string") {
    return content;
  }
  return content
    .map((part) => (typeof part.text === "string" ? part.text : ""))
    .filter((item) => item.length > 0)
    .join("\n");
}

function lookupModelRate(model: string): ModelTokenRateCentsPerMillion {
  const exact = MODEL_RATE_TABLE[model];
  if (exact) {
    return exact;
  }
  const lower = model.toLowerCase();
  for (const [key, rates] of Object.entries(MODEL_RATE_TABLE)) {
    if (lower.includes(key.toLowerCase())) {
      return rates;
    }
  }
  return DEFAULT_MODEL_RATE;
}

function computeProviderCents(completion: NormalizedUpstreamCompletion): number {
  if (
    typeof completion.reportedUsdCost === "number" &&
    Number.isFinite(completion.reportedUsdCost) &&
    completion.reportedUsdCost > 0
  ) {
    return Math.max(1, Math.round(completion.reportedUsdCost * 100));
  }
  const rates = lookupModelRate(completion.model);
  const rawCents =
    (completion.promptTokens * rates.inputCentsPerMillion) / 1_000_000 +
    (completion.completionTokens * rates.outputCentsPerMillion) / 1_000_000;
  return Math.max(1, Math.ceil(rawCents));
}

function toDomainWallet(record: BillingWalletRecord): BillingWallet {
  const millicents = Object.values(record.carriedMillicents).reduce((sum, val) => sum + val, 0);
  return {
    orgId: asOrgId(record.orgId),
    balanceCents: record.balanceCents,
    trialGranted: record.trialGranted,
    trialCents: record.trialCreditCents,
    trialExpiresAt:
      record.trialDaysRemaining > 0
        ? Date.now() + record.trialDaysRemaining * 86_400_000
        : null,
    includedCents: record.includedCents,
    buildersPaidFor: record.buildersCount,
    planDueCents: record.planDue ? record.buildersCount * BILLING_CONSTANTS.BUILDER_SEAT_CENTS : 0,
    planDeclined: record.planDeclined,
    spentCents: record.spentCents,
    providerSpentCents: Math.max(0, record.spentCents - record.markupSpentCents),
    markupSpentCents: record.markupSpentCents,
    millicentCarryover: millicents,
    buildsPaused: record.buildsPaused,
    emptySince:
      record.balanceCents + record.trialCreditCents + record.includedCents === 0
        ? record.updatedAt
        : null,
    prodStoppedAt: record.productionUp ? null : record.updatedAt,
    cardLast4: record.cardLast4,
    activeDealKeyCode: record.activeDealKeyCode ? asDealKeyCode(record.activeDealKeyCode) : null,
    updatedAt: record.updatedAt,
  };
}

function toAutoTopUp(record: BillingWalletRecord): AutoTopUpConfig {
  return {
    enabled: record.autoTopupEnabled,
    thresholdCents: BILLING_CONSTANTS.AUTO_TOPUP_THRESHOLD_CENTS,
    amountCents: BILLING_CONSTANTS.AUTO_TOPUP_AMOUNT_CENTS,
    lastDeclinedAt: record.declinedTopups > 0 ? record.updatedAt : null,
    declinedCount: record.declinedTopups,
  };
}

function ensureWalletRecord(orgId: string, repos: VibeCloudRepositories): BillingWalletRecord {
  const existing = repos.wallets.getByOrgId(orgId);
  if (existing) {
    return existing;
  }
  return repos.wallets.upsert({
    orgId,
    balanceCents: 0,
    trialGranted: true,
    trialCreditCents: BILLING_CONSTANTS.TRIAL_CENTS,
    trialDaysRemaining: BILLING_CONSTANTS.TRIAL_DAYS,
    includedCents: 0,
    buildersCount: 1,
    billersCount: 0,
    planDue: false,
    planDeclined: false,
    spentCents: 0,
    markupSpentCents: 0,
    monthlyCapCents: BILLING_CONSTANTS.DEFAULT_MONTHLY_CAP_CENTS,
    buildsPaused: false,
    productionUp: true,
    autoTopupEnabled: false,
    declinedTopups: 0,
    cardLast4: null,
    stripeCustomerId: null,
    activeDealKeyCode: null,
    carriedMillicents: {},
  });
}

function detectOwnProvider(
  ownKey: string,
  headerHint: string | null,
): "openrouter" | "openai" | "anthropic" | "gemini" {
  const hint = headerHint?.trim().toLowerCase();
  if (hint === "openrouter" || hint === "openai" || hint === "anthropic" || hint === "gemini") {
    return hint;
  }
  if (ownKey.startsWith("sk-or-")) {
    return "openrouter";
  }
  if (ownKey.startsWith("sk-ant-")) {
    return "anthropic";
  }
  if (ownKey.startsWith("AIza")) {
    return "gemini";
  }
  return "openai";
}

function isLikelyLiveOwnKey(ownKey: string): boolean {
  return (
    ownKey.startsWith("sk-or-v1-") ||
    ownKey.startsWith("sk-ant-api") ||
    ownKey.startsWith("sk-proj-") ||
    ownKey.startsWith("AIzaSy")
  );
}

function resolveUpstreamTarget(
  ownKey: string | null,
  ownProviderHeader: string | null,
  aiEnv: ManagedBackendAiEnv | undefined,
  hasCustomFetch: boolean,
): { readonly provider: "openrouter" | "openai" | "anthropic" | "gemini"; readonly apiKey: string } | null {
  if (ownKey) {
    if (hasCustomFetch || isLikelyLiveOwnKey(ownKey)) {
      return {
        provider: detectOwnProvider(ownKey, ownProviderHeader),
        apiKey: ownKey,
      };
    }
    return null;
  }
  if (aiEnv?.OPENROUTER_API_KEY?.trim()) {
    return { provider: "openrouter", apiKey: aiEnv.OPENROUTER_API_KEY.trim() };
  }
  if (aiEnv?.OPENAI_API_KEY?.trim()) {
    return { provider: "openai", apiKey: aiEnv.OPENAI_API_KEY.trim() };
  }
  if (aiEnv?.ANTHROPIC_API_KEY?.trim()) {
    return { provider: "anthropic", apiKey: aiEnv.ANTHROPIC_API_KEY.trim() };
  }
  if (aiEnv?.GEMINI_API_KEY?.trim()) {
    return { provider: "gemini", apiKey: aiEnv.GEMINI_API_KEY.trim() };
  }
  return null;
}

async function callUpstreamCompletion(
  target: { readonly provider: "openrouter" | "openai" | "anthropic" | "gemini"; readonly apiKey: string },
  body: z.infer<typeof chatCompletionsSchema>,
  fetchFn: typeof fetch,
): Promise<NormalizedUpstreamCompletion> {
  const signal = AbortSignal.timeout(30_000);

  if (target.provider === "openrouter" || target.provider === "openai") {
    const endpoint =
      target.provider === "openrouter"
        ? "https://openrouter.ai/api/v1/chat/completions"
        : "https://api.openai.com/v1/chat/completions";
    const res = await fetchFn(endpoint, {
      method: "POST",
      headers: {
        authorization: `Bearer ${target.apiKey}`,
        "content-type": "application/json",
        ...(target.provider === "openrouter" ? { "x-title": "VibeCloud VibeAI" } : {}),
      },
      body: JSON.stringify({
        model: body.model,
        messages: body.messages,
        ...(typeof body.temperature === "number" ? { temperature: body.temperature } : {}),
        ...(typeof body.max_tokens === "number" ? { max_tokens: body.max_tokens } : {}),
        ...(target.provider === "openrouter" ? { usage: { include: true } } : {}),
      }),
      signal,
    });
    if (!res.ok) {
      throw new Error(`Upstream ${target.provider} returned HTTP ${String(res.status)}`);
    }
    const data = (await res.json()) as {
      readonly id?: string;
      readonly model?: string;
      readonly choices?: readonly {
        readonly message?: { readonly content?: string | null };
        readonly finish_reason?: string | null;
      }[];
      readonly usage?: {
        readonly prompt_tokens?: number;
        readonly completion_tokens?: number;
        readonly cost?: number;
      };
    };
    const content = data.choices?.[0]?.message?.content ?? "";
    return {
      id: data.id ?? `chatcmpl_vc_${crypto.randomUUID().slice(0, 12)}`,
      provider: target.provider,
      model: data.model ?? body.model,
      content,
      finishReason: data.choices?.[0]?.finish_reason ?? "stop",
      promptTokens: data.usage?.prompt_tokens ?? 120,
      completionTokens: data.usage?.completion_tokens ?? Math.max(24, Math.ceil(content.length / 4)),
      ...(typeof data.usage?.cost === "number" ? { reportedUsdCost: data.usage.cost } : {}),
    };
  }

  if (target.provider === "anthropic") {
    const systemText = body.messages
      .filter((msg) => msg.role === "system" || msg.role === "developer")
      .map((msg) => extractTextContent(msg.content))
      .join("\n\n");
    const nonSystem = body.messages
      .filter((msg) => msg.role === "user" || msg.role === "assistant")
      .map((msg) => ({ role: msg.role, content: extractTextContent(msg.content) }));
    const res = await fetchFn("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "x-api-key": target.apiKey,
        "anthropic-version": "2023-06-01",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        model: body.model,
        max_tokens: body.max_tokens ?? 1024,
        ...(systemText ? { system: systemText } : {}),
        messages: nonSystem.length > 0 ? nonSystem : [{ role: "user", content: "Continue." }],
        ...(typeof body.temperature === "number" ? { temperature: body.temperature } : {}),
      }),
      signal,
    });
    if (!res.ok) {
      throw new Error(`Upstream anthropic returned HTTP ${String(res.status)}`);
    }
    const data = (await res.json()) as {
      readonly id?: string;
      readonly model?: string;
      readonly content?: readonly { readonly type?: string; readonly text?: string }[];
      readonly usage?: { readonly input_tokens?: number; readonly output_tokens?: number };
    };
    const content = (data.content ?? [])
      .filter((block) => block.type === "text" && typeof block.text === "string")
      .map((block) => block.text ?? "")
      .join("");
    return {
      id: data.id ?? `chatcmpl_vc_${crypto.randomUUID().slice(0, 12)}`,
      provider: "anthropic",
      model: data.model ?? body.model,
      content,
      finishReason: "stop",
      promptTokens: data.usage?.input_tokens ?? 120,
      completionTokens: data.usage?.output_tokens ?? Math.max(24, Math.ceil(content.length / 4)),
    };
  }

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(body.model)}:generateContent`;
  const res = await fetchFn(endpoint, {
    method: "POST",
    headers: {
      "x-goog-api-key": target.apiKey,
      "content-type": "application/json",
    },
    body: JSON.stringify({
      contents: body.messages.map((msg) => ({
        role: msg.role === "assistant" ? "model" : "user",
        parts: [{ text: extractTextContent(msg.content) }],
      })),
    }),
    signal,
  });
  if (!res.ok) {
    throw new Error(`Upstream gemini returned HTTP ${String(res.status)}`);
  }
  const data = (await res.json()) as {
    readonly candidates?: readonly {
      readonly content?: { readonly parts?: readonly { readonly text?: string }[] };
    }[];
    readonly usageMetadata?: {
      readonly promptTokenCount?: number;
      readonly candidatesTokenCount?: number;
    };
  };
  const content = (data.candidates?.[0]?.content?.parts ?? [])
    .map((part) => part.text ?? "")
    .join("");
  return {
    id: `chatcmpl_vc_${crypto.randomUUID().slice(0, 12)}`,
    provider: "gemini",
    model: body.model,
    content,
    finishReason: "stop",
    promptTokens: data.usageMetadata?.promptTokenCount ?? 120,
    completionTokens:
      data.usageMetadata?.candidatesTokenCount ?? Math.max(24, Math.ceil(content.length / 4)),
  };
}

function buildSandboxCompletion(
  project: ProjectRecord,
  body: z.infer<typeof chatCompletionsSchema>,
): NormalizedUpstreamCompletion {
  const joinedPrompt = body.messages.map((msg) => extractTextContent(msg.content)).join(" ").trim();
  const lastUser = [...body.messages].reverse().find((msg) => msg.role === "user");
  const lastPrompt = lastUser ? extractTextContent(lastUser.content).trim() : joinedPrompt;
  const content = `VibeAI sandbox response for ${project.name}: processed "${lastPrompt.slice(0, 140)}" using ${body.model}.`;
  return {
    id: `chatcmpl_vc_${crypto.randomUUID().slice(0, 12)}`,
    provider: "sandbox",
    model: body.model,
    content,
    finishReason: "stop",
    promptTokens: Math.max(24, Math.ceil(joinedPrompt.length / 4)),
    completionTokens: Math.max(18, Math.ceil(content.length / 4)),
  };
}

function checkMeteredEligibility(
  project: ProjectRecord,
  wallet: BillingWalletRecord,
  repos: VibeCloudRepositories,
): { readonly ok: true } | { readonly ok: false; readonly reason: string; readonly error: string; readonly availableCents: number } {
  const org = repos.orgs.findById(project.orgId);
  if (org?.suspended) {
    return {
      ok: false,
      reason: "org_suspended",
      error: "Organization is suspended; metered inference is paused.",
      availableCents: 0,
    };
  }
  if (wallet.planDeclined) {
    return {
      ok: false,
      reason: "plan_declined",
      error: "Builder plan payment was declined; settle billing before running metered inference.",
      availableCents: Math.max(0, wallet.includedCents) + Math.max(0, wallet.balanceCents),
    };
  }
  if (wallet.buildsPaused) {
    return {
      ok: false,
      reason: "builds_paused",
      error: "Organization usage is paused due to wallet or cap limit.",
      availableCents: Math.max(0, wallet.includedCents) + Math.max(0, wallet.balanceCents),
    };
  }
  if (wallet.spentCents >= wallet.monthlyCapCents) {
    return {
      ok: false,
      reason: "org_cap_reached",
      error: "Organization monthly spend cap reached.",
      availableCents: Math.max(0, wallet.includedCents) + Math.max(0, wallet.balanceCents),
    };
  }
  if (project.projectCapCents !== null && project.projectSpentCents >= project.projectCapCents) {
    return {
      ok: false,
      reason: "project_cap_reached",
      error: "Project monthly spend cap reached.",
      availableCents: Math.max(0, wallet.includedCents) + Math.max(0, wallet.balanceCents),
    };
  }
  const availableForInference = Math.max(0, wallet.includedCents) + Math.max(0, wallet.balanceCents);
  if (availableForInference <= 0) {
    return {
      ok: false,
      reason: "insufficient_balance",
      error: "Metered inference requires included usage or prepaid wallet balance (trial credit does not apply).",
      availableCents: 0,
    };
  }
  return { ok: true };
}

export async function handleVibeAiChatCompletions(
  request: Request,
  project: ProjectRecord,
  deps: VibeAiHandlerDeps,
): Promise<Response> {
  const rawBody: unknown = await request.json().catch(() => null);
  const parsed = chatCompletionsSchema.safeParse(rawBody);
  if (!parsed.success) {
    return aiJson(
      { code: "INVALID_AI_REQUEST", error: "Provide a valid OpenAI chat completions payload." },
      400,
      deps.corsHeaders,
    );
  }

  const ownKey = request.headers.get("x-vibecloud-own-key")?.trim() || null;
  const ownProviderHeader = request.headers.get("x-vibecloud-own-provider");
  const isOwnKey = Boolean(ownKey);
  const meter: BillingMeter = isOwnKey ? "OwnInference" : "MeteredInference";

  const walletRecord = ensureWalletRecord(project.orgId, deps.repos);
  if (!isOwnKey) {
    const eligibility = checkMeteredEligibility(project, walletRecord, deps.repos);
    if (!eligibility.ok) {
      return aiJson(
        {
          code: "PAYMENT_REQUIRED",
          reason: eligibility.reason,
          error: eligibility.error,
          availableCents: eligibility.availableCents,
          trialCreditIgnored: true,
        },
        402,
        deps.corsHeaders,
      );
    }
  }

  const target = resolveUpstreamTarget(
    ownKey,
    ownProviderHeader,
    deps.aiEnv,
    Boolean(deps.fetchImpl),
  );
  let completion: NormalizedUpstreamCompletion;
  try {
    completion = target
      ? await callUpstreamCompletion(target, parsed.data, deps.fetchImpl ?? fetch)
      : buildSandboxCompletion(project, parsed.data);
  } catch (err) {
    return aiJson(
      {
        code: "UPSTREAM_AI_ERROR",
        error: err instanceof Error ? err.message : "Upstream inference failed.",
      },
      502,
      deps.corsHeaders,
    );
  }

  const rawProviderCents = isOwnKey ? 0 : computeProviderCents(completion);
  const activeDealRecord = walletRecord.activeDealKeyCode
    ? deps.repos.dealKeys.findByCode(walletRecord.activeDealKeyCode)
    : undefined;
  const dealKey = activeDealRecord ? mapDealKeyDto(activeDealRecord) : null;
  const now = Date.now();
  const projectCap = project.projectCapCents ?? walletRecord.monthlyCapCents;

  const charged = chargeWallet({
    wallet: toDomainWallet(walletRecord),
    autoTopUp: toAutoTopUp(walletRecord),
    orgCapCents: walletRecord.monthlyCapCents,
    projectSpentCents: project.projectSpentCents,
    projectCapCents: projectCap,
    providerCents: rawProviderCents,
    meter,
    dealKey,
    now,
  });

  if (!isOwnKey) {
    deps.repos.wallets.patch(project.orgId, {
      balanceCents: charged.wallet.balanceCents,
      trialCreditCents: charged.wallet.trialCents,
      includedCents: charged.wallet.includedCents,
      spentCents: charged.wallet.spentCents,
      markupSpentCents: charged.wallet.markupSpentCents,
      buildsPaused: charged.wallet.buildsPaused,
    });
    deps.repos.projects.update(project.id, {
      projectSpentCents: charged.projectSpentCents,
    });
  }

  const nowIso = new Date(now).toISOString();
  deps.repos.billingLedger.append({
    orgId: project.orgId,
    projectId: project.id,
    dayIso: nowIso.slice(0, 10),
    monthIso: nowIso.slice(0, 7),
    entryKind: "usage",
    meter,
    category: "Think",
    providerCents: charged.providerChargedCents,
    markupCents: charged.markupChargedCents,
    totalCents: charged.totalChargedCents,
    quantityLabel: `${completion.model} (${String(completion.promptTokens)} in / ${String(completion.completionTokens)} out)`,
  });

  deps.repos.vibeAi.recordRequest({
    orgId: project.orgId,
    projectId: project.id,
    meter,
    provider: completion.provider,
    model: completion.model,
    promptTokens: completion.promptTokens,
    completionTokens: completion.completionTokens,
    providerCents: charged.providerChargedCents,
    markupCents: charged.markupChargedCents,
    totalCents: charged.totalChargedCents,
  });

  const billingMeta: VibeAiBillingMeta = {
    meter: isOwnKey ? "OwnInference" : "MeteredInference",
    provider: completion.provider,
    model: completion.model,
    promptTokens: completion.promptTokens,
    completionTokens: completion.completionTokens,
    providerCents: charged.providerChargedCents,
    markupCents: charged.markupChargedCents,
    totalCents: charged.totalChargedCents,
    markupPercent: isOwnKey ? 0 : BILLING_CONSTANTS.MARKUP_PERCENT,
    trialUsedCents: charged.trialUsedCents,
    includedUsedCents: charged.includedUsedCents,
    balanceUsedCents: charged.balanceUsedCents,
  };

  return aiJson(
    {
      id: completion.id,
      object: "chat.completion",
      created: Math.floor(now / 1000),
      model: completion.model,
      choices: [
        {
          index: 0,
          message: { role: "assistant", content: completion.content },
          finish_reason: completion.finishReason,
        },
      ],
      usage: {
        prompt_tokens: completion.promptTokens,
        completion_tokens: completion.completionTokens,
        total_tokens: completion.promptTokens + completion.completionTokens,
      },
      vibecloud_billing: billingMeta,
    },
    200,
    deps.corsHeaders,
    {
      "x-vibecloud-provider-cents": String(billingMeta.providerCents),
      "x-vibecloud-markup-cents": String(billingMeta.markupCents),
      "x-vibecloud-total-cents": String(billingMeta.totalCents),
      "x-vibecloud-meter": billingMeta.meter,
    },
  );
}
