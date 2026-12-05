import {
  asDealKeyCode,
  asOrgId,
  asProjectId,
  BILLING_CONSTANTS,
  redeemDealKeyRequestSchema,
  topUpRequestSchema,
  updateAutoTopUpRequestSchema,
  updateBillingCapRequestSchema,
  type AutoTopUpConfig,
  type BillingAlert,
  type BillingMeter,
  type BillingSummary,
  type BillingWallet,
  type Invoice,
  type InvoiceId,
  type InvoiceStatus,
  type ProjectCapStatus,
  type UsageCategory,
  type UsageLineItem,
} from "@repo/contracts";
import type {
  BillingInvoiceRecord,
  BillingLedgerRecord,
  BillingWalletRecord,
  VibeCloudRepositories,
} from "@repo/db";
import {
  applyTopUp,
  computeBuilderPlanFeeCents,
  computeCapAlertLevel,
  evaluateDealKeyRedemption,
  refundPaidBalance,
  VIBECLOUD_PRICE_LIST,
} from "@repo/domain";
import Stripe from "stripe";
import {
  jsonResponse,
  readJsonBody,
  requireOrgPermission,
  type AuthenticatedContext,
  type RealtimeHub,
} from "../middleware/index.ts";
import { mapDealKeyDto, type RouteHandler } from "./identity.ts";

export interface BillingRouteDeps {
  readonly repos: VibeCloudRepositories;
  readonly hub: RealtimeHub;
  readonly stripeKey?: string | null;
  readonly stripeWebhookKey?: string | null;
  readonly appBaseUrl?: string;
}

function toDomainWallet(record: BillingWalletRecord): BillingWallet {
  const millicents = Object.values(record.carriedMillicents).reduce((sum, val) => sum + val, 0);
  const providerSpentCents = Math.max(0, record.spentCents - record.markupSpentCents);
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
    providerSpentCents,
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

function toAutoTopUpConfig(record: BillingWalletRecord): AutoTopUpConfig {
  return {
    enabled: record.autoTopupEnabled,
    thresholdCents: BILLING_CONSTANTS.AUTO_TOPUP_THRESHOLD_CENTS,
    amountCents: BILLING_CONSTANTS.AUTO_TOPUP_AMOUNT_CENTS,
    lastDeclinedAt: record.declinedTopups > 0 ? record.updatedAt : null,
    declinedCount: record.declinedTopups,
  };
}

function mapUsageLine(
  record: BillingLedgerRecord,
  projectNames: ReadonlyMap<string, string>,
): UsageLineItem {
  const category: UsageCategory =
    record.category === "Run" || record.category === "Service" || record.category === "Think"
      ? record.category
      : "Build";
  const meter: BillingMeter =
    record.meter === "Production" ||
    record.meter === "Storage" ||
    record.meter === "MeteredInference" ||
    record.meter === "OwnInference"
      ? record.meter
      : "Building";
  return {
    id: record.id,
    orgId: asOrgId(record.orgId),
    projectId: record.projectId ? asProjectId(record.projectId) : null,
    projectName: record.projectId ? (projectNames.get(record.projectId) ?? record.projectId) : null,
    dayIso: record.dayIso,
    category,
    meter,
    label: record.entryKind === "usage" ? `${category} (${meter})` : record.entryKind,
    quantityLabel: record.quantityLabel,
    providerCents: record.providerCents,
    markupCents: record.markupCents,
    totalCents: record.totalCents,
    createdAt: record.createdAt,
  };
}

function mapInvoice(record: BillingInvoiceRecord): Invoice {
  const status: InvoiceStatus =
    record.status === "draft" || record.status === "open" || record.status === "void"
      ? record.status
      : "paid";
  return {
    id: record.id as InvoiceId,
    orgId: asOrgId(record.orgId),
    monthIso: record.monthIso,
    status,
    planCents: record.planCents,
    providerCents: record.providerCents,
    markupCents: record.markupCents,
    discountCents: 0,
    totalCents: record.totalCents,
    issuedAt: record.issuedAt,
    paidAt: record.paidAt,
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

export function buildBillingSummary(
  orgId: string,
  repos: VibeCloudRepositories,
  extraAlerts: readonly BillingAlert[] = [],
): BillingSummary {
  const walletRec = ensureWalletRecord(orgId, repos);
  const wallet = toDomainWallet(walletRec);
  const autoTopUp = toAutoTopUpConfig(walletRec);
  const dealKeyRec = walletRec.activeDealKeyCode
    ? repos.dealKeys.findByCode(walletRec.activeDealKeyCode)
    : undefined;
  const activeDealKey = dealKeyRec ? mapDealKeyDto(dealKeyRec) : null;
  const fee = computeBuilderPlanFeeCents(walletRec.buildersCount, activeDealKey);

  const projects = repos.projects.listByOrgId(orgId).filter((prj) => prj.deletedAt === null);
  const projectNames = new Map<string, string>(projects.map((prj) => [prj.id, prj.name]));
  const projectCaps: readonly ProjectCapStatus[] = projects.map((prj) => {
    const capCents = prj.projectCapCents ?? BILLING_CONSTANTS.DEFAULT_MONTHLY_CAP_CENTS;
    return {
      projectId: asProjectId(prj.id),
      projectName: prj.name,
      capCents,
      spentCents: prj.projectSpentCents,
      paused: wallet.buildsPaused || prj.projectSpentCents >= capCents,
    };
  });

  const ledgerRecords = repos.billingLedger.listByOrgId(orgId, 200);
  const usageRecords = ledgerRecords.filter((entry) => entry.entryKind === "usage");
  const lines = usageRecords.map((entry) => mapUsageLine(entry, projectNames));
  const invoices = repos.billingInvoices.listByOrgId(orgId).map(mapInvoice);

  const totalProviderCents = lines.reduce((sum, item) => sum + item.providerCents, 0);
  const totalMarkupCents = lines.reduce((sum, item) => sum + item.markupCents, 0);
  const totalYouPayCents = lines.reduce((sum, item) => sum + item.totalCents, 0);

  const alertLevel = computeCapAlertLevel(wallet.spentCents, walletRec.monthlyCapCents);
  const alerts: BillingAlert[] = [...extraAlerts];
  if (walletRec.declinedTopups > 0 && extraAlerts.length === 0) {
    alerts.push({
      id: `alert_declined_${orgId}`,
      severity: "critical",
      code: "AUTO_TOPUP_DECLINED",
      message:
        "A recent top-up card charge was declined. Auto top-up is turned off until a working card is set.",
      createdAt: walletRec.updatedAt,
    });
  }
  if (alertLevel >= 80) {
    alerts.push({
      id: `alert_cap_${String(alertLevel)}`,
      severity: alertLevel >= 100 ? "critical" : "warn",
      code: `CAP_${String(alertLevel)}`,
      message: `Monthly usage reached ${String(alertLevel)}% of your spend cap.`,
      createdAt: walletRec.updatedAt,
    });
  }

  return {
    orgId: asOrgId(orgId),
    planName: activeDealKey
      ? `Key: ${activeDealKey.label}`
      : walletRec.trialGranted && walletRec.buildersCount === 0
        ? "Trial"
        : "Builder",
    builderSeats: walletRec.buildersCount,
    monthlySeatFeeCents: fee.monthlySeatFeeCents,
    includedPerBuilderCents: BILLING_CONSTANTS.INCLUDED_PER_BUILDER_CENTS,
    wallet,
    cap: {
      orgCapCents: walletRec.monthlyCapCents,
      orgSpentCents: wallet.spentCents,
      alertLevel,
      projectCaps,
    },
    autoTopUp,
    activeDealKey,
    lines,
    invoices,
    alerts,
    totalProviderCents,
    totalMarkupCents,
    totalYouPayCents,
  };
}

async function handleStripeWebhook(
  deps: BillingRouteDeps,
  request: Request,
): Promise<Response> {
  const envRecord = typeof process !== "undefined" ? process.env : undefined;
  const secret = deps.stripeWebhookKey?.trim() || envRecord?.STRIPE_WEBHOOK_SECRET?.trim();
  const stripeKey = deps.stripeKey?.trim() || envRecord?.STRIPE_SECRET_KEY?.trim();
  const signature = request.headers.get("stripe-signature");
  const rawBody = await request.text();

  if (!secret || !signature) {
    return jsonResponse(
      { code: "INVALID_SIGNATURE", error: "Missing Stripe webhook signature or signing key" },
      400,
    );
  }
  try {
    const stripe = new Stripe(stripeKey || "sk_test_webhook_verifier");
    const event = await stripe.webhooks.constructEventAsync(
      rawBody,
      signature,
      secret,
      undefined,
      Stripe.createSubtleCryptoProvider(),
    );
    if (event.type === "checkout.session.completed") {
      const sessionObj = event.data.object;
      const orgId = sessionObj.metadata?.orgId;
      const amountCents = sessionObj.amount_total ?? 0;
      if (orgId && amountCents >= BILLING_CONSTANTS.MIN_TOPUP_CENTS) {
        const dup = deps.repos.billingLedger.findByIdempotencyKey(`stripe:${event.id}`);
        if (!dup) {
          const wallet = ensureWalletRecord(orgId, deps.repos);
          const nextBalance = wallet.balanceCents + amountCents;
          deps.repos.wallets.patch(orgId, {
            balanceCents: nextBalance,
            buildsPaused: false,
            productionUp: true,
          });
          const today = new Date().toISOString();
          deps.repos.billingLedger.append({
            orgId,
            dayIso: today.slice(0, 10),
            monthIso: today.slice(0, 7),
            entryKind: "topup",
            meter: "Building",
            category: "Build",
            providerCents: amountCents,
            markupCents: 0,
            totalCents: amountCents,
            quantityLabel: `Stripe Checkout ${event.id}`,
            idempotencyKey: `stripe:${event.id}`,
          });
        }
      }
    }
    return jsonResponse({ received: true, id: event.id }, 200);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Invalid Stripe webhook signature";
    return jsonResponse({ code: "INVALID_SIGNATURE", error: message }, 400);
  }
}

export function createBillingRoutes(deps: BillingRouteDeps): RouteHandler {
  const handle = async (
    request: Request,
    session: AuthenticatedContext | null,
  ): Promise<Response | null> => {
    const url = new URL(request.url);
    const method = request.method.toUpperCase();

    if (url.pathname === "/api/billing/prices" && method === "GET") {
      return jsonResponse({ prices: VIBECLOUD_PRICE_LIST }, 200);
    }

    if (url.pathname === "/api/billing/webhooks/stripe" && method === "POST") {
      return await handleStripeWebhook(deps, request);
    }

    if (url.pathname === "/api/billing/summary" && method === "GET") {
      const permErr = requireOrgPermission(session, "SeeUsage");
      if (permErr || !session || !session.activeOrg) {
        return permErr;
      }
      return jsonResponse(buildBillingSummary(session.activeOrg.id, deps.repos), 200);
    }

    if (url.pathname === "/api/billing/topup" && method === "POST") {
      const permErr = requireOrgPermission(session, "ManageCards");
      if (permErr || !session || !session.activeOrg) {
        return permErr;
      }
      const raw = await readJsonBody(request);
      const parsed = topUpRequestSchema.safeParse(raw);
      if (!parsed.success) {
        return jsonResponse({ error: "Minimum top-up is $10.00 (1000 cents)." }, 400);
      }
      const orgId = session.activeOrg.id;
      const walletRec = ensureWalletRecord(orgId, deps.repos);
      const now = Date.now();
      const result = applyTopUp({
        wallet: toDomainWallet(walletRec),
        autoTopUp: toAutoTopUpConfig(walletRec),
        orgCapCents: walletRec.monthlyCapCents,
        amountCents: parsed.data.amountCents,
        actorRole: session.effectiveRole,
        isAutoTopUp: parsed.data.isAutoTopUp,
        declined: parsed.data.simulateDecline,
        now,
      });

      deps.repos.wallets.patch(orgId, {
        balanceCents: result.wallet.balanceCents,
        buildsPaused: result.wallet.buildsPaused,
        productionUp: true,
        autoTopupEnabled: result.autoTopUp.enabled,
        declinedTopups: result.autoTopUp.declinedCount,
        cardLast4: walletRec.cardLast4 ?? "4242",
      });

      if (!result.ok && result.alert) {
        deps.repos.activityLog.append({
          orgId,
          category: "billing",
          actorUserId: session.user.id,
          actorName: session.user.name,
          actorRole: session.effectiveRole,
          summary: result.alert.message,
          metadata: { code: result.alert.code },
        });
        deps.hub.publish({
          type: "billing_updated",
          orgId: asOrgId(orgId),
          balanceCents: result.wallet.balanceCents,
          buildsPaused: result.wallet.buildsPaused,
        });
        return jsonResponse(buildBillingSummary(orgId, deps.repos, [result.alert]), 200);
      }

      const today = new Date(now).toISOString();
      deps.repos.billingLedger.append({
        orgId,
        dayIso: today.slice(0, 10),
        monthIso: today.slice(0, 7),
        entryKind: "topup",
        meter: "Building",
        category: "Build",
        providerCents: result.addedCents,
        markupCents: 0,
        totalCents: result.addedCents,
        quantityLabel: `Wallet top-up ($${(result.addedCents / 100).toFixed(2)})`,
      });
      deps.repos.activityLog.append({
        orgId,
        category: "billing",
        actorUserId: session.user.id,
        actorName: session.user.name,
        actorRole: session.effectiveRole,
        summary: `Added $${(result.addedCents / 100).toFixed(2)} to wallet`,
      });
      deps.hub.publish({
        type: "billing_updated",
        orgId: asOrgId(orgId),
        balanceCents: result.wallet.balanceCents,
        buildsPaused: result.wallet.buildsPaused,
      });
      return jsonResponse(buildBillingSummary(orgId, deps.repos), 200);
    }

    if (url.pathname === "/api/billing/auto-topup" && method === "POST") {
      const permErr = requireOrgPermission(session, "ManageCards");
      if (permErr || !session || !session.activeOrg) {
        return permErr;
      }
      const raw = await readJsonBody(request);
      const parsed = updateAutoTopUpRequestSchema.safeParse(raw);
      if (!parsed.success) {
        return jsonResponse({ error: "Invalid auto top-up payload" }, 400);
      }
      const orgId = session.activeOrg.id;
      ensureWalletRecord(orgId, deps.repos);
      deps.repos.wallets.patch(orgId, {
        autoTopupEnabled: parsed.data.enabled,
        ...(parsed.data.enabled ? { declinedTopups: 0 } : {}),
      });
      return jsonResponse(buildBillingSummary(orgId, deps.repos), 200);
    }

    if (url.pathname === "/api/billing/cap" && method === "POST") {
      const permErr = requireOrgPermission(session, "SetCaps");
      if (permErr || !session || !session.activeOrg) {
        return permErr;
      }
      const raw = await readJsonBody(request);
      const parsed = updateBillingCapRequestSchema.safeParse(raw);
      if (!parsed.success) {
        return jsonResponse({ error: "Invalid spend cap payload" }, 400);
      }
      const orgId = session.activeOrg.id;
      if (parsed.data.projectId) {
        const project = deps.repos.projects.findById(parsed.data.projectId);
        if (!project || project.orgId !== orgId) {
          return jsonResponse({ error: "Project not found" }, 404);
        }
        deps.repos.projects.update(project.id, { projectCapCents: parsed.data.capCents });
      } else {
        const wallet = ensureWalletRecord(orgId, deps.repos);
        const funds = wallet.balanceCents + wallet.trialCreditCents + wallet.includedCents;
        const paused =
          wallet.spentCents >= parsed.data.capCents || funds === 0 || wallet.planDeclined;
        deps.repos.wallets.patch(orgId, {
          monthlyCapCents: parsed.data.capCents,
          buildsPaused: paused,
        });
      }
      return jsonResponse(buildBillingSummary(orgId, deps.repos), 200);
    }

    if (url.pathname === "/api/billing/refund" && method === "POST") {
      const permErr = requireOrgPermission(session, "ManageCards");
      if (permErr || !session || !session.activeOrg) {
        return permErr;
      }
      const orgId = session.activeOrg.id;
      const walletRec = ensureWalletRecord(orgId, deps.repos);
      const result = refundPaidBalance({
        wallet: toDomainWallet(walletRec),
        autoTopUp: toAutoTopUpConfig(walletRec),
        actorRole: session.effectiveRole,
        now: Date.now(),
      });
      if (!result.ok) {
        return jsonResponse({ error: result.error ?? "Unable to refund balance" }, 400);
      }
      deps.repos.wallets.patch(orgId, {
        balanceCents: result.wallet.balanceCents,
        buildsPaused: result.wallet.buildsPaused,
        autoTopupEnabled: result.autoTopUp.enabled,
      });
      deps.repos.activityLog.append({
        orgId,
        category: "billing",
        actorUserId: session.user.id,
        actorName: session.user.name,
        actorRole: session.effectiveRole,
        summary: `Refunded paid balance of $${(result.refundedCents / 100).toFixed(2)} and turned auto top-up off`,
      });
      return jsonResponse(buildBillingSummary(orgId, deps.repos), 200);
    }

    if (url.pathname === "/api/billing/deal-key/redeem" && method === "POST") {
      const permErr = requireOrgPermission(session, "ManageCards");
      if (permErr || !session || !session.activeOrg) {
        return permErr;
      }
      const raw = await readJsonBody(request);
      const parsed = redeemDealKeyRequestSchema.safeParse(raw);
      if (!parsed.success) {
        return jsonResponse({ error: "Deal key code is required" }, 400);
      }
      const orgId = session.activeOrg.id;
      const walletRec = ensureWalletRecord(orgId, deps.repos);
      const keyRec = deps.repos.dealKeys.findByCode(parsed.data.code);
      const decision = evaluateDealKeyRedemption({
        code: parsed.data.code,
        dealKey: keyRec ? mapDealKeyDto(keyRec) : null,
        actorRole: session.effectiveRole,
        orgSuspended: session.activeOrg.suspended,
        hasExistingKey: walletRec.activeDealKeyCode !== null,
        now: Date.now(),
      });
      if (!decision.ok || !keyRec) {
        return jsonResponse({ error: decision.reason ?? "Invalid deal key" }, 400);
      }
      deps.repos.dealKeys.decrementUse(keyRec.code);
      deps.repos.wallets.patch(orgId, {
        activeDealKeyCode: keyRec.code,
        ...(keyRec.kind === "Unlimited" ? { includedCents: keyRec.allowanceCents } : {}),
      });
      deps.repos.activityLog.append({
        orgId,
        category: "billing",
        actorUserId: session.user.id,
        actorName: session.user.name,
        actorRole: session.effectiveRole,
        summary: `Applied deal key ${keyRec.code} (${keyRec.label})`,
      });
      return jsonResponse(buildBillingSummary(orgId, deps.repos), 200);
    }

    if (
      (url.pathname === "/api/billing/deal-key/redeem" ||
        url.pathname === "/api/billing/deal-key") &&
      method === "DELETE"
    ) {
      const permErr = requireOrgPermission(session, "ManageCards");
      if (permErr || !session || !session.activeOrg) {
        return permErr;
      }
      const orgId = session.activeOrg.id;
      if (session.activeOrg.suspended) {
        return jsonResponse(
          { error: "Deal keys cannot be changed while the organization is suspended." },
          403,
        );
      }
      deps.repos.wallets.patch(orgId, { activeDealKeyCode: null });
      return jsonResponse(buildBillingSummary(orgId, deps.repos), 200);
    }

    return null;
  };

  return { handle };
}
