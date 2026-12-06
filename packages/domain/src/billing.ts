import {
  BILLING_CONSTANTS,
  type AutoTopUpConfig,
  type BillingAlert,
  type BillingMeter,
  type BillingWallet,
  type DealKey,
  type ExtendedRole,
  type OrgId,
  type PriceListRow,
  type ProjectId,
  type UsageCategory,
  type UsageLineItem,
} from "@repo/contracts";
import * as specBilling from "../../../gen/billing.ts";
import * as specPrices from "../../../gen/billing__prices.ts";
import * as specKeys from "../../../gen/keys.ts";
import { may } from "./identity.ts";

export interface PricedChargeLine {
  readonly meter: BillingMeter;
  readonly providerCents: number;
  readonly markupCents: number;
  readonly totalCents: number;
  readonly markupPercent: number;
}

export interface MillicentAccrualResult {
  readonly billableCents: number;
  readonly nextCarriedMillicents: number;
}

export interface DealKeyPricingResult {
  readonly providerCents: number;
  readonly markupCents: number;
  readonly discountCents: number;
  readonly totalCents: number;
  readonly allowanceConsumedCents: number;
}

export interface WalletChargeInput {
  readonly wallet: BillingWallet;
  readonly autoTopUp: AutoTopUpConfig;
  readonly orgCapCents: number;
  readonly projectSpentCents: number;
  readonly projectCapCents: number;
  readonly providerCents: number;
  readonly meter: BillingMeter;
  readonly dealKey?: DealKey | null;
  readonly allowanceRemainingCents?: number;
  readonly now: number;
}

export interface WalletChargeResult {
  readonly wallet: BillingWallet;
  readonly projectSpentCents: number;
  readonly projectPaused: boolean;
  readonly providerChargedCents: number;
  readonly markupChargedCents: number;
  readonly totalChargedCents: number;
  readonly trialUsedCents: number;
  readonly includedUsedCents: number;
  readonly balanceUsedCents: number;
  readonly absorbedMarkupCents: number;
  readonly needsAutoTopUp: boolean;
  readonly alertLevel: 0 | 50 | 80 | 100;
}

export interface TopUpInput {
  readonly wallet: BillingWallet;
  readonly autoTopUp: AutoTopUpConfig;
  readonly orgCapCents: number;
  readonly amountCents: number;
  readonly actorRole: ExtendedRole;
  readonly isAutoTopUp?: boolean;
  readonly declined?: boolean;
  readonly now: number;
}

export interface TopUpResult {
  readonly ok: boolean;
  readonly wallet: BillingWallet;
  readonly autoTopUp: AutoTopUpConfig;
  readonly addedCents: number;
  readonly alert: BillingAlert | null;
  readonly error: string | null;
}

export interface RefundResult {
  readonly ok: boolean;
  readonly refundedCents: number;
  readonly wallet: BillingWallet;
  readonly autoTopUp: AutoTopUpConfig;
  readonly error: string | null;
}

export interface DealKeyRedemptionDecision {
  readonly ok: boolean;
  readonly normalizedCode: string;
  readonly reason: string | null;
}

export const VIBECLOUD_PRICE_LIST: readonly PriceListRow[] = [
  { group: "Build", item: "Container, 4 vCPU and 8 GB", unit: "hour", providerUsd: 0.036, via: "boat.dev" },
  { group: "Build", item: "Container, 8 vCPU and 16 GB", unit: "hour", providerUsd: 0.072, via: "boat.dev" },
  { group: "Build", item: "Mac runner", unit: "minute", providerUsd: 0.08, via: "hosted macOS" },
  { group: "Build", item: "Windows runner", unit: "minute", providerUsd: 0.008, via: "hosted Windows" },
  { group: "Build", item: "Simulator or emulator session", unit: "minute", providerUsd: 0.1, via: "hosted devices" },
  { group: "Build", item: "Browser session", unit: "hour", providerUsd: 0.018, via: "boat.dev" },
  { group: "Build", item: "Cache", unit: "GB-month", providerUsd: 0.015, via: "Cloudflare R2" },
  { group: "Run", item: "Requests", unit: "million", providerUsd: 0.3, via: "Cloudflare Workers" },
  { group: "Run", item: "Database storage", unit: "GB-month", providerUsd: 0.2, via: "Cloudflare Durable Objects" },
  { group: "Run", item: "Files", unit: "GB-month", providerUsd: 0.015, via: "Cloudflare R2" },
  { group: "Run", item: "Custom domain", unit: "month", providerUsd: 0.1, via: "Cloudflare" },
  { group: "Service", item: "Postgres CPU", unit: "vCPU-month", providerUsd: 20.0, via: "Railway" },
  { group: "Service", item: "Postgres memory", unit: "GB-month", providerUsd: 10.0, via: "Railway" },
  { group: "Think", item: "Inference, your subscription or key", unit: "", providerUsd: 0, via: "your vendor", ownInference: true },
  { group: "Think", item: "Inference, metered on our key", unit: "vendor list price", providerUsd: null, via: "Anthropic" },
];

function toSpecMeter(meter: BillingMeter): specPrices.Meter {
  if (meter === "Storage") {
    return "Production";
  }
  return meter;
}

export function priceProviderCharge(
  providerCents: number,
  meter: BillingMeter = "Building",
): PricedChargeLine {
  const safeCost = Math.max(0, Math.trunc(providerCents));
  const specMeter = toSpecMeter(meter);
  return {
    meter,
    providerCents: meter === "OwnInference" ? 0 : safeCost,
    markupCents: specPrices.markup(safeCost, specMeter),
    totalCents: specPrices.price(safeCost, specMeter),
    markupPercent: specPrices.markupPercent,
  };
}

export function accrueMillicents(
  carriedMillicents: number,
  addedMillicents: number,
): MillicentAccrualResult {
  const safeTotal = Math.max(0, Math.trunc(carriedMillicents) + Math.trunc(addedMillicents));
  return {
    billableCents: specPrices.dayLine(safeTotal),
    nextCarriedMillicents: specPrices.carriedOver(safeTotal),
  };
}

export function computeCapAlertLevel(
  spentCents: number,
  capCents: number,
): 0 | 50 | 80 | 100 {
  const level = specPrices.alertLevel(Math.max(0, Math.trunc(spentCents)), Math.max(0, Math.trunc(capCents)));
  if (level >= 100) {
    return 100;
  }
  if (level >= 80) {
    return 80;
  }
  if (level >= 50) {
    return 50;
  }
  return 0;
}

export function buildUsageLineItem(input: {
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
  readonly createdAt: number;
}): UsageLineItem {
  const priced = priceProviderCharge(input.providerCents, input.meter);
  const line = specPrices.billLine(
    priced.providerCents,
    toSpecMeter(input.meter),
    priced.totalCents,
  );
  return {
    id: input.id,
    orgId: input.orgId,
    projectId: input.projectId,
    projectName: input.projectName,
    dayIso: input.dayIso,
    category: input.category,
    meter: input.meter,
    label: input.label,
    quantityLabel: input.quantityLabel,
    providerCents: line.provider,
    markupCents: line.markup,
    totalCents: line.provider + line.markup,
    createdAt: input.createdAt,
  };
}

export function normalizeDealKeyCode(rawCode: string): string {
  return rawCode.trim().replace(/\s+/g, "").toUpperCase();
}

export function priceWithDealKey(input: {
  readonly providerCents: number;
  readonly meter: BillingMeter;
  readonly dealKey?: DealKey | null;
  readonly allowanceRemainingCents?: number;
}): DealKeyPricingResult {
  const safeCost = input.meter === "OwnInference" ? 0 : Math.max(0, Math.trunc(input.providerCents));
  const listMarkup = specPrices.markup(safeCost, toSpecMeter(input.meter));
  if (!input.dealKey || input.dealKey.status !== "Active") {
    return {
      providerCents: safeCost,
      markupCents: listMarkup,
      discountCents: 0,
      totalCents: safeCost + listMarkup,
      allowanceConsumedCents: 0,
    };
  }
  if (input.dealKey.kind === "Percent") {
    const total = specKeys.usagePrice(safeCost, "PercentOff", input.dealKey.percent, 0);
    const markupCents = Math.max(0, total - safeCost);
    return {
      providerCents: safeCost,
      markupCents,
      discountCents: Math.max(0, listMarkup - markupCents),
      totalCents: total,
      allowanceConsumedCents: 0,
    };
  }
  const room = Math.max(0, Math.trunc(input.allowanceRemainingCents ?? input.dealKey.allowanceCents));
  const covered = specKeys.covered(safeCost, room);
  const total = specKeys.usagePrice(safeCost, "Waived", 0, room);
  return {
    providerCents: total,
    markupCents: 0,
    discountCents: listMarkup + covered,
    totalCents: total,
    allowanceConsumedCents: covered,
  };
}

export function computeBuilderPlanFeeCents(
  builderSeats: number,
  dealKey?: DealKey | null,
): { readonly monthlySeatFeeCents: number; readonly totalPlanCents: number; readonly includedCents: number } {
  const seats = Math.max(0, Math.trunc(builderSeats));
  if (dealKey && dealKey.status === "Active") {
    if (dealKey.kind === "Unlimited") {
      return {
        monthlySeatFeeCents: specKeys.planFee("Waived", 0),
        totalPlanCents: 0,
        includedCents: dealKey.allowanceCents,
      };
    }
    const discountedSeat = specKeys.planFee("PercentOff", dealKey.percent);
    return {
      monthlySeatFeeCents: discountedSeat,
      totalPlanCents: discountedSeat * seats,
      includedCents: specKeys.includedPerBuilder * seats,
    };
  }
  return {
    monthlySeatFeeCents: specBilling.planPrice,
    totalPlanCents: specBilling.planFee(seats),
    includedCents: specBilling.includedPerBuilder * seats,
  };
}

export function createInitialOrgWallet(input: {
  readonly orgId: OrgId;
  readonly trialEligible: boolean;
  readonly now: number;
}): BillingWallet {
  const trialCents = input.trialEligible ? specBilling.trialGrant : 0;
  const trialExpiresAt = input.trialEligible
    ? input.now + specBilling.trialLength * 24 * 60 * 60 * 1000
    : null;
  return {
    orgId: input.orgId,
    balanceCents: 0,
    trialGranted: input.trialEligible,
    trialCents,
    trialExpiresAt,
    includedCents: 0,
    buildersPaidFor: 0,
    planDueCents: 0,
    planDeclined: false,
    spentCents: 0,
    providerSpentCents: 0,
    markupSpentCents: 0,
    millicentCarryover: 0,
    buildsPaused: trialCents === 0,
    emptySince: trialCents === 0 ? input.now : null,
    prodStoppedAt: null,
    cardLast4: null,
    activeDealKeyCode: null,
    updatedAt: input.now,
  };
}

export function totalWalletFundsCents(wallet: BillingWallet, meter?: BillingMeter): number {
  const trialAvailable = meter === "MeteredInference" ? 0 : Math.max(0, wallet.trialCents);
  return trialAvailable + Math.max(0, wallet.includedCents) + Math.max(0, wallet.balanceCents);
}

export function chargeWallet(input: WalletChargeInput): WalletChargeResult {
  const priced = priceWithDealKey({
    providerCents: input.providerCents,
    meter: input.meter,
    dealKey: input.dealKey,
    allowanceRemainingCents: input.allowanceRemainingCents,
  });

  const trialEligible = input.meter === "MeteredInference" ? 0 : Math.max(0, input.wallet.trialCents);
  const includedEligible = Math.max(0, input.wallet.includedCents);
  const balanceEligible = Math.max(0, input.wallet.balanceCents);
  const available = trialEligible + includedEligible + balanceEligible;

  const actualTotal = Math.min(priced.totalCents, available);
  const line = specPrices.billLine(
    priced.providerCents,
    toSpecMeter(input.meter),
    actualTotal,
  );
  const absorbedMarkupCents = Math.max(0, priced.markupCents - line.markup);

  const trialUsedCents = Math.min(actualTotal, trialEligible);
  const afterTrial = actualTotal - trialUsedCents;
  const includedUsedCents = Math.min(afterTrial, includedEligible);
  const afterIncluded = afterTrial - includedUsedCents;
  const balanceUsedCents = Math.min(afterIncluded, balanceEligible);

  const nextTrialCents = input.wallet.trialCents - trialUsedCents;
  const nextIncludedCents = input.wallet.includedCents - includedUsedCents;
  const nextBalanceCents = input.wallet.balanceCents - balanceUsedCents;
  const nextSpentCents = input.wallet.spentCents + actualTotal;
  const nextProviderSpentCents = input.wallet.providerSpentCents + line.provider;
  const nextMarkupSpentCents = input.wallet.markupSpentCents + line.markup;
  const nextProjectSpent = input.projectSpentCents + actualTotal;

  const remainingTotalFunds = nextTrialCents + nextIncludedCents + nextBalanceCents;
  const buildsPaused =
    nextSpentCents >= input.orgCapCents ||
    remainingTotalFunds === 0 ||
    input.wallet.planDeclined;
  const projectPaused = buildsPaused || nextProjectSpent >= input.projectCapCents;
  const nextWallet: BillingWallet = {
    ...input.wallet,
    trialCents: nextTrialCents,
    includedCents: nextIncludedCents,
    balanceCents: nextBalanceCents,
    spentCents: nextSpentCents,
    providerSpentCents: nextProviderSpentCents,
    markupSpentCents: nextMarkupSpentCents,
    buildsPaused,
    emptySince: remainingTotalFunds === 0 ? (input.wallet.emptySince ?? input.now) : null,
    updatedAt: input.now,
  };

  return {
    wallet: nextWallet,
    projectSpentCents: nextProjectSpent,
    projectPaused,
    providerChargedCents: line.provider,
    markupChargedCents: line.markup,
    totalChargedCents: actualTotal,
    trialUsedCents,
    includedUsedCents,
    balanceUsedCents,
    absorbedMarkupCents,
    needsAutoTopUp: input.autoTopUp.enabled && remainingTotalFunds < input.autoTopUp.thresholdCents,
    alertLevel: computeCapAlertLevel(nextSpentCents, input.orgCapCents),
  };
}

export function applyTopUp(input: TopUpInput): TopUpResult {
  const isAuto = Boolean(input.isAutoTopUp);
  if (!isAuto && !may(input.actorRole, "ManageCards")) {
    return {
      ok: false,
      wallet: input.wallet,
      autoTopUp: input.autoTopUp,
      addedCents: 0,
      alert: null,
      error: "Only Owner or Billing members may top up the wallet.",
    };
  }
  const amount = Math.trunc(input.amountCents);
  if (!isAuto && amount < BILLING_CONSTANTS.MIN_TOPUP_CENTS) {
    return {
      ok: false,
      wallet: input.wallet,
      autoTopUp: input.autoTopUp,
      addedCents: 0,
      alert: null,
      error: "Minimum top-up is $10.00.",
    };
  }

  if (input.declined) {
    const nextAutoTopUp: AutoTopUpConfig = isAuto
      ? {
          ...input.autoTopUp,
          enabled: false,
          lastDeclinedAt: input.now,
          declinedCount: input.autoTopUp.declinedCount + 1,
        }
      : {
          ...input.autoTopUp,
          lastDeclinedAt: input.now,
          declinedCount: input.autoTopUp.declinedCount + 1,
        };
    const alert: BillingAlert = {
      id: `alert_decline_${String(input.now)}`,
      severity: "critical",
      code: isAuto ? "AUTO_TOPUP_DECLINED" : "TOPUP_DECLINED",
      message: isAuto
        ? "Auto top-up card charge was declined. Auto top-up has been turned off; Owners and Billing notified."
        : "Card top-up was declined. Your balance was not changed.",
      createdAt: input.now,
    };
    return {
      ok: false,
      wallet: { ...input.wallet, updatedAt: input.now },
      autoTopUp: nextAutoTopUp,
      addedCents: 0,
      alert,
      error: alert.message,
    };
  }

  const nextBalance = input.wallet.balanceCents + amount;
  const remainingTotal = input.wallet.trialCents + input.wallet.includedCents + nextBalance;
  const buildsPaused =
    input.wallet.spentCents >= input.orgCapCents ||
    remainingTotal === 0 ||
    input.wallet.planDeclined;
  const nextWallet: BillingWallet = {
    ...input.wallet,
    balanceCents: nextBalance,
    buildsPaused,
    emptySince: null,
    prodStoppedAt: null,
    updatedAt: input.now,
  };
  return {
    ok: true,
    wallet: nextWallet,
    autoTopUp: input.autoTopUp,
    addedCents: amount,
    alert: null,
    error: null,
  };
}

export function refundPaidBalance(input: {
  readonly wallet: BillingWallet;
  readonly autoTopUp: AutoTopUpConfig;
  readonly actorRole: ExtendedRole;
  readonly now: number;
}): RefundResult {
  if (!may(input.actorRole, "ManageCards")) {
    return {
      ok: false,
      refundedCents: 0,
      wallet: input.wallet,
      autoTopUp: input.autoTopUp,
      error: "Only Owner or Billing members may refund the paid balance.",
    };
  }
  const paidBalance = Math.max(0, input.wallet.balanceCents);
  if (paidBalance === 0) {
    return {
      ok: false,
      refundedCents: 0,
      wallet: input.wallet,
      autoTopUp: input.autoTopUp,
      error: "No refundable paid balance remaining. Trial and included usage are non-refundable.",
    };
  }
  const remainingFunds = input.wallet.trialCents + input.wallet.includedCents;
  const nextWallet: BillingWallet = {
    ...input.wallet,
    balanceCents: 0,
    buildsPaused: remainingFunds === 0 || input.wallet.buildsPaused,
    emptySince: remainingFunds === 0 ? input.now : input.wallet.emptySince,
    updatedAt: input.now,
  };
  return {
    ok: true,
    refundedCents: paidBalance,
    wallet: nextWallet,
    autoTopUp: { ...input.autoTopUp, enabled: false },
    error: null,
  };
}

export function evaluateDealKeyRedemption(input: {
  readonly code: string;
  readonly dealKey: DealKey | null;
  readonly actorRole: ExtendedRole;
  readonly orgSuspended: boolean;
  readonly hasExistingKey: boolean;
  readonly now: number;
}): DealKeyRedemptionDecision {
  const normalizedCode = normalizeDealKeyCode(input.code);
  if (input.orgSuspended) {
    return {
      ok: false,
      normalizedCode,
      reason: "Deal keys cannot be changed while the organization is suspended.",
    };
  }
  if (!may(input.actorRole, "ManageCards")) {
    return {
      ok: false,
      normalizedCode,
      reason: "Only Owner or Billing members may apply a deal key.",
    };
  }
  if (input.hasExistingKey) {
    return {
      ok: false,
      normalizedCode,
      reason: "Remove your active deal key before applying another.",
    };
  }
  if (!input.dealKey || normalizeDealKeyCode(input.dealKey.code) !== normalizedCode) {
    return {
      ok: false,
      normalizedCode,
      reason: `No deal key ${normalizedCode}`,
    };
  }
  if (input.dealKey.status === "Revoked") {
    return {
      ok: false,
      normalizedCode,
      reason: `${normalizedCode} was revoked`,
    };
  }
  if (
    input.dealKey.status === "Expired" ||
    (input.dealKey.expiresAt !== null && input.now >= input.dealKey.expiresAt)
  ) {
    const endDate = input.dealKey.expiresAt
      ? new Date(input.dealKey.expiresAt).toISOString().slice(0, 10)
      : "expiry";
    return {
      ok: false,
      normalizedCode,
      reason: `${normalizedCode} ended on ${endDate}`,
    };
  }
  if (input.dealKey.status === "Exhausted" || input.dealKey.usesLeft <= 0) {
    return {
      ok: false,
      normalizedCode,
      reason: `${normalizedCode} has no uses left`,
    };
  }
  return { ok: true, normalizedCode, reason: null };
}
