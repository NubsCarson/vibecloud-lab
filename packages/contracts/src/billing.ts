import { z } from "zod";
import type { DealKeyCode, InvoiceId, OrgId, ProjectId } from "./ids.ts";

export const BILLING_METER_VALUES = [
  "Building",
  "Production",
  "Storage",
  "MeteredInference",
  "OwnInference",
] as const;
export const billingMeterSchema = z.enum(BILLING_METER_VALUES);
export type BillingMeter = z.infer<typeof billingMeterSchema>;

export const USAGE_CATEGORY_VALUES = ["Build", "Run", "Service", "Think"] as const;
export const usageCategorySchema = z.enum(USAGE_CATEGORY_VALUES);
export type UsageCategory = z.infer<typeof usageCategorySchema>;

export const DEAL_KEY_KIND_VALUES = ["Percent", "Unlimited"] as const;
export const dealKeyKindSchema = z.enum(DEAL_KEY_KIND_VALUES);
export type DealKeyKind = z.infer<typeof dealKeyKindSchema>;

export const DEAL_KEY_STATUS_VALUES = ["Active", "Revoked", "Expired", "Exhausted"] as const;
export const dealKeyStatusSchema = z.enum(DEAL_KEY_STATUS_VALUES);
export type DealKeyStatus = z.infer<typeof dealKeyStatusSchema>;

export const INVOICE_STATUS_VALUES = ["draft", "open", "paid", "void"] as const;
export const invoiceStatusSchema = z.enum(INVOICE_STATUS_VALUES);
export type InvoiceStatus = z.infer<typeof invoiceStatusSchema>;

export const BILLING_CONSTANTS = {
  BUILDER_SEAT_CENTS: 1500,
  INCLUDED_PER_BUILDER_CENTS: 500,
  TRIAL_CENTS: 500,
  TRIAL_DAYS: 30,
  MARKUP_PERCENT: 20,
  MILLICENTS_PER_CENT: 1000,
  MIN_TOPUP_CENTS: 1000,
  AUTO_TOPUP_THRESHOLD_CENTS: 500,
  AUTO_TOPUP_AMOUNT_CENTS: 2500,
  DEFAULT_MONTHLY_CAP_CENTS: 5000,
  PRODUCTION_GRACE_HOURS: 72,
  STOPPED_PROD_RETENTION_DAYS: 30,
  SPEND_APPROVAL_THRESHOLD_CENTS: 500,
} as const;

export interface BillingWallet {
  readonly orgId: OrgId;
  readonly balanceCents: number;
  readonly trialGranted: boolean;
  readonly trialCents: number;
  readonly trialExpiresAt: number | null;
  readonly includedCents: number;
  readonly buildersPaidFor: number;
  readonly planDueCents: number;
  readonly planDeclined: boolean;
  readonly spentCents: number;
  readonly providerSpentCents: number;
  readonly markupSpentCents: number;
  readonly millicentCarryover: number;
  readonly buildsPaused: boolean;
  readonly emptySince: number | null;
  readonly prodStoppedAt: number | null;
  readonly cardLast4: string | null;
  readonly activeDealKeyCode: DealKeyCode | null;
  readonly updatedAt: number;
}

export interface UsageLineItem {
  readonly id: string;
  readonly orgId: OrgId;
  readonly projectId: ProjectId | null;
  readonly projectName: string | null;
  readonly dayIso: string;
  readonly category: UsageCategory;
  readonly meter: BillingMeter;
  readonly label: string;
  readonly quantityLabel: string;
  readonly providerCents: number;
  readonly markupCents: number;
  readonly totalCents: number;
  readonly createdAt: number;
}

export interface Invoice {
  readonly id: InvoiceId;
  readonly orgId: OrgId;
  readonly monthIso: string;
  readonly status: InvoiceStatus;
  readonly planCents: number;
  readonly providerCents: number;
  readonly markupCents: number;
  readonly discountCents: number;
  readonly totalCents: number;
  readonly issuedAt: number;
  readonly paidAt: number | null;
}

export interface ProjectCapStatus {
  readonly projectId: ProjectId;
  readonly projectName: string;
  readonly capCents: number;
  readonly spentCents: number;
  readonly paused: boolean;
}

export interface BillingCap {
  readonly orgCapCents: number;
  readonly orgSpentCents: number;
  readonly alertLevel: 0 | 50 | 80 | 100;
  readonly projectCaps: readonly ProjectCapStatus[];
}

export interface AutoTopUpConfig {
  readonly enabled: boolean;
  readonly thresholdCents: number;
  readonly amountCents: number;
  readonly lastDeclinedAt: number | null;
  readonly declinedCount: number;
}

export interface DealKey {
  readonly code: DealKeyCode;
  readonly kind: DealKeyKind;
  readonly percent: number;
  readonly allowanceCents: number;
  readonly label: string;
  readonly usesLeft: number;
  readonly maxUses: number;
  readonly status: DealKeyStatus;
  readonly expiresAt: number | null;
  readonly issuedBy: string;
  readonly createdAt: number;
}

export interface BillingAlert {
  readonly id: string;
  readonly severity: "info" | "warn" | "critical";
  readonly code: string;
  readonly message: string;
  readonly createdAt: number;
}

export interface PriceListRow {
  readonly group: UsageCategory;
  readonly item: string;
  readonly unit: string;
  readonly providerUsd: number | null;
  readonly via: string;
  readonly ownInference?: boolean;
}

export interface BillingSummary {
  readonly orgId: OrgId;
  readonly planName: string;
  readonly builderSeats: number;
  readonly monthlySeatFeeCents: number;
  readonly includedPerBuilderCents: number;
  readonly wallet: BillingWallet;
  readonly cap: BillingCap;
  readonly autoTopUp: AutoTopUpConfig;
  readonly activeDealKey: DealKey | null;
  readonly lines: readonly UsageLineItem[];
  readonly invoices: readonly Invoice[];
  readonly alerts: readonly BillingAlert[];
  readonly totalProviderCents: number;
  readonly totalMarkupCents: number;
  readonly totalYouPayCents: number;
}

export const topUpRequestSchema = z.object({
  amountCents: z.number().int().min(BILLING_CONSTANTS.MIN_TOPUP_CENTS),
  simulateDecline: z.boolean().optional(),
  isAutoTopUp: z.boolean().optional(),
});
export type TopUpRequest = z.infer<typeof topUpRequestSchema>;

export const updateAutoTopUpRequestSchema = z.object({
  enabled: z.boolean(),
  thresholdCents: z.number().int().min(100).optional(),
  amountCents: z.number().int().min(BILLING_CONSTANTS.MIN_TOPUP_CENTS).optional(),
});
export type UpdateAutoTopUpRequest = z.infer<typeof updateAutoTopUpRequestSchema>;

export const updateBillingCapRequestSchema = z.object({
  capCents: z.number().int().min(0),
  projectId: z.string().min(1).optional(),
});
export type UpdateBillingCapRequest = z.infer<typeof updateBillingCapRequestSchema>;

export const redeemDealKeyRequestSchema = z.object({
  code: z.string().trim().min(1),
});
export type RedeemDealKeyRequest = z.infer<typeof redeemDealKeyRequestSchema>;

export const issueDealKeyRequestSchema = z.object({
  code: z.string().trim().min(4),
  kind: dealKeyKindSchema,
  percent: z.number().int().min(0).max(100).default(0),
  allowanceCents: z.number().int().min(0).default(0),
  label: z.string().trim().min(1),
  maxUses: z.number().int().min(1).default(1),
  expiresAt: z.number().int().nullable().default(null),
});
export type IssueDealKeyRequest = z.infer<typeof issueDealKeyRequestSchema>;
