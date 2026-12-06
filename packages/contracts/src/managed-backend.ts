import { z } from "zod";

export const VIBE_BILLING_INTERVAL_VALUES = ["month", "one_time"] as const;
export const vibeBillingIntervalSchema = z.enum(VIBE_BILLING_INTERVAL_VALUES);
export type VibeBillingInterval = z.infer<typeof vibeBillingIntervalSchema>;

export const VIBE_ENTITLEMENT_STATUS_VALUES = ["active", "pending", "canceled"] as const;
export const vibeEntitlementStatusSchema = z.enum(VIBE_ENTITLEMENT_STATUS_VALUES);
export type VibeEntitlementStatus = z.infer<typeof vibeEntitlementStatusSchema>;

export interface ManagedBackendProvisionResult {
  readonly projectId: string;
  readonly appKey: string;
  readonly dbUrl: string;
  readonly authUrl: string;
  readonly storageUrl: string;
  readonly aiBaseUrl: string;
  readonly billingUrl: string;
  readonly envVars: Readonly<Record<string, string>>;
  readonly provisionedAt: number;
}

export interface ManagedBackendTableStat {
  readonly table: string;
  readonly rowCount: number;
  readonly updatedAt: number;
}

export interface ManagedBackendPlan {
  readonly id: string;
  readonly projectId: string;
  readonly slug: string;
  readonly name: string;
  readonly amountCents: number;
  readonly interval: VibeBillingInterval;
  readonly createdAt: number;
}

export interface ManagedBackendAiUsageSummary {
  readonly requestCount: number;
  readonly ownKeyRequests: number;
  readonly promptTokens: number;
  readonly completionTokens: number;
  readonly providerCents: number;
  readonly markupCents: number;
  readonly totalCents: number;
}

export interface ManagedBackendBillingSummary {
  readonly plans: readonly ManagedBackendPlan[];
  readonly checkoutCount: number;
  readonly activeEntitlements: number;
  readonly revenueCents: number;
}

export interface ManagedBackendOverview {
  readonly projectId: string;
  readonly provisioned: boolean;
  readonly keyHint: string | null;
  readonly dbUrl: string;
  readonly authUrl: string;
  readonly storageUrl: string;
  readonly aiBaseUrl: string;
  readonly billingUrl: string;
  readonly tables: readonly ManagedBackendTableStat[];
  readonly totalRows: number;
  readonly userCount: number;
  readonly storageObjectCount: number;
  readonly storageTotalBytes: number;
  readonly aiUsage: ManagedBackendAiUsageSummary;
  readonly billing: ManagedBackendBillingSummary;
}

export interface VibeDbRow {
  readonly id: string;
  readonly table: string;
  readonly data: Readonly<Record<string, unknown>>;
  readonly createdAt: number;
  readonly updatedAt: number;
}

export interface VibeAuthUser {
  readonly id: string;
  readonly projectId: string;
  readonly email: string;
  readonly name: string;
  readonly createdAt: number;
}

export interface VibeAuthResponse {
  readonly user: VibeAuthUser;
  readonly token: string;
  readonly expiresAt: number;
}

export interface VibeAiBillingMeta {
  readonly meter: "MeteredInference" | "OwnInference";
  readonly provider: string;
  readonly model: string;
  readonly promptTokens: number;
  readonly completionTokens: number;
  readonly providerCents: number;
  readonly markupCents: number;
  readonly totalCents: number;
  readonly markupPercent: number;
  readonly trialUsedCents: number;
  readonly includedUsedCents: number;
  readonly balanceUsedCents: number;
}

export interface VibeBillingEntitlement {
  readonly id: string;
  readonly projectId: string;
  readonly email: string;
  readonly planSlug: string;
  readonly planName: string;
  readonly status: VibeEntitlementStatus;
  readonly amountCents: number;
  readonly interval: VibeBillingInterval;
  readonly checkoutSessionId: string | null;
  readonly createdAt: number;
}

export const vibeAuthSignupRequestSchema = z.object({
  email: z.string().trim().email().max(200),
  password: z.string().min(8).max(200),
  name: z.string().trim().min(1).max(120).optional(),
});
export type VibeAuthSignupRequest = z.infer<typeof vibeAuthSignupRequestSchema>;

export const vibeAuthLoginRequestSchema = z.object({
  email: z.string().trim().email().max(200),
  password: z.string().min(1).max(200),
});
export type VibeAuthLoginRequest = z.infer<typeof vibeAuthLoginRequestSchema>;

export const vibeBillingPlanRequestSchema = z.object({
  slug: z
    .string()
    .trim()
    .min(1)
    .max(64)
    .regex(/^[a-z0-9][a-z0-9_-]*$/),
  name: z.string().trim().min(1).max(120),
  amountCents: z.number().int().min(50).max(10_000_000),
  interval: vibeBillingIntervalSchema,
});
export type VibeBillingPlanRequest = z.infer<typeof vibeBillingPlanRequestSchema>;

export const vibeBillingCheckoutRequestSchema = z.object({
  planSlug: z.string().trim().min(1).max(64),
  email: z.string().trim().email().max(200),
  successUrl: z.string().url().max(2048).optional(),
  cancelUrl: z.string().url().max(2048).optional(),
});
export type VibeBillingCheckoutRequest = z.infer<typeof vibeBillingCheckoutRequestSchema>;
