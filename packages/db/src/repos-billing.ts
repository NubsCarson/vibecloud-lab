import { randomUUID } from "node:crypto";
import type { DbStore } from "./store.ts";

export interface BillingWalletRecord {
  readonly orgId: string;
  readonly balanceCents: number;
  readonly trialGranted: boolean;
  readonly trialCreditCents: number;
  readonly trialDaysRemaining: number;
  readonly includedCents: number;
  readonly buildersCount: number;
  readonly billersCount: number;
  readonly planDue: boolean;
  readonly planDeclined: boolean;
  readonly spentCents: number;
  readonly markupSpentCents: number;
  readonly monthlyCapCents: number;
  readonly buildsPaused: boolean;
  readonly productionUp: boolean;
  readonly autoTopupEnabled: boolean;
  readonly declinedTopups: number;
  readonly cardLast4: string | null;
  readonly stripeCustomerId: string | null;
  readonly activeDealKeyCode: string | null;
  readonly carriedMillicents: Readonly<Record<string, number>>;
  readonly updatedAt: number;
}

export interface BillingLedgerRecord {
  readonly id: string;
  readonly orgId: string;
  readonly projectId: string | null;
  readonly dayIso: string;
  readonly monthIso: string;
  readonly entryKind: string;
  readonly meter: string;
  readonly category: string;
  readonly providerCents: number;
  readonly markupCents: number;
  readonly totalCents: number;
  readonly quantityLabel: string;
  readonly idempotencyKey: string | null;
  readonly createdAt: number;
}

export interface BillingInvoiceRecord {
  readonly id: string;
  readonly orgId: string;
  readonly monthIso: string;
  readonly status: string;
  readonly planCents: number;
  readonly providerCents: number;
  readonly markupCents: number;
  readonly totalCents: number;
  readonly issuedAt: number;
  readonly paidAt: number | null;
}

export interface DealKeyRecord {
  readonly code: string;
  readonly kind: string;
  readonly percent: number;
  readonly allowanceCents: number;
  readonly label: string;
  readonly usesLeft: number;
  readonly maxUses: number;
  readonly status: string;
  readonly expiresAt: number | null;
  readonly issuedBy: string;
  readonly createdAt: number;
}

interface WalletRow extends Record<string, unknown> {
  readonly org_id: string;
  readonly balance_cents: number;
  readonly trial_granted: number;
  readonly trial_credit_cents: number;
  readonly trial_days_remaining: number;
  readonly included_cents: number;
  readonly builders_count: number;
  readonly billers_count: number;
  readonly plan_due: number;
  readonly plan_declined: number;
  readonly spent_cents: number;
  readonly markup_spent_cents: number;
  readonly monthly_cap_cents: number;
  readonly builds_paused: number;
  readonly production_up: number;
  readonly auto_topup_enabled: number;
  readonly declined_topups: number;
  readonly card_last4: string | null;
  readonly stripe_customer_id: string | null;
  readonly active_deal_key_code: string | null;
  readonly carried_millicents_json: string;
  readonly updated_at: number;
}

interface LedgerRow extends Record<string, unknown> {
  readonly id: string;
  readonly org_id: string;
  readonly project_id: string | null;
  readonly day_iso: string;
  readonly month_iso: string;
  readonly entry_kind: string;
  readonly meter: string;
  readonly category: string;
  readonly provider_cents: number;
  readonly markup_cents: number;
  readonly total_cents: number;
  readonly quantity_label: string;
  readonly idempotency_key: string | null;
  readonly created_at: number;
}

interface InvoiceRow extends Record<string, unknown> {
  readonly id: string;
  readonly org_id: string;
  readonly month_iso: string;
  readonly status: string;
  readonly plan_cents: number;
  readonly provider_cents: number;
  readonly markup_cents: number;
  readonly total_cents: number;
  readonly issued_at: number;
  readonly paid_at: number | null;
}

interface DealKeyRow extends Record<string, unknown> {
  readonly code: string;
  readonly kind: string;
  readonly percent: number;
  readonly allowance_cents: number;
  readonly label: string;
  readonly uses_left: number;
  readonly max_uses: number;
  readonly status: string;
  readonly expires_at: number | null;
  readonly issued_by: string;
  readonly created_at: number;
}

function mapWallet(row: WalletRow): BillingWalletRecord {
  return {
    orgId: row.org_id,
    balanceCents: row.balance_cents,
    trialGranted: row.trial_granted === 1,
    trialCreditCents: row.trial_credit_cents,
    trialDaysRemaining: row.trial_days_remaining,
    includedCents: row.included_cents,
    buildersCount: row.builders_count,
    billersCount: row.billers_count,
    planDue: row.plan_due === 1,
    planDeclined: row.plan_declined === 1,
    spentCents: row.spent_cents,
    markupSpentCents: row.markup_spent_cents,
    monthlyCapCents: row.monthly_cap_cents,
    buildsPaused: row.builds_paused === 1,
    productionUp: row.production_up === 1,
    autoTopupEnabled: row.auto_topup_enabled === 1,
    declinedTopups: row.declined_topups,
    cardLast4: row.card_last4,
    stripeCustomerId: row.stripe_customer_id,
    activeDealKeyCode: row.active_deal_key_code,
    carriedMillicents: JSON.parse(row.carried_millicents_json) as Readonly<Record<string, number>>,
    updatedAt: row.updated_at,
  };
}

function mapLedger(row: LedgerRow): BillingLedgerRecord {
  return {
    id: row.id,
    orgId: row.org_id,
    projectId: row.project_id,
    dayIso: row.day_iso,
    monthIso: row.month_iso,
    entryKind: row.entry_kind,
    meter: row.meter,
    category: row.category,
    providerCents: row.provider_cents,
    markupCents: row.markup_cents,
    totalCents: row.total_cents,
    quantityLabel: row.quantity_label,
    idempotencyKey: row.idempotency_key,
    createdAt: row.created_at,
  };
}

function mapInvoice(row: InvoiceRow): BillingInvoiceRecord {
  return {
    id: row.id,
    orgId: row.org_id,
    monthIso: row.month_iso,
    status: row.status,
    planCents: row.plan_cents,
    providerCents: row.provider_cents,
    markupCents: row.markup_cents,
    totalCents: row.total_cents,
    issuedAt: row.issued_at,
    paidAt: row.paid_at,
  };
}

function mapDealKey(row: DealKeyRow): DealKeyRecord {
  return {
    code: row.code,
    kind: row.kind,
    percent: row.percent,
    allowanceCents: row.allowance_cents,
    label: row.label,
    usesLeft: row.uses_left,
    maxUses: row.max_uses,
    status: row.status,
    expiresAt: row.expires_at,
    issuedBy: row.issued_by,
    createdAt: row.created_at,
  };
}

function createWalletsAndLedgerRepos(db: DbStore) {
  const wallets = {
    getByOrgId(orgId: string): BillingWalletRecord | undefined {
      const row = db.queryOne<WalletRow>("SELECT * FROM billing_wallets WHERE org_id = ?", [orgId]);
      return row ? mapWallet(row) : undefined;
    },
    listAll(): readonly BillingWalletRecord[] {
      return db.query<WalletRow>("SELECT * FROM billing_wallets ORDER BY updated_at DESC").map(mapWallet);
    },
    upsert(wallet: Omit<BillingWalletRecord, "updatedAt">): BillingWalletRecord {
      const now = Date.now();
      db.execute(
        `INSERT INTO billing_wallets (
          org_id, balance_cents, trial_granted, trial_credit_cents, trial_days_remaining,
          included_cents, builders_count, billers_count, plan_due, plan_declined,
          spent_cents, markup_spent_cents, monthly_cap_cents, builds_paused, production_up,
          auto_topup_enabled, declined_topups, card_last4, stripe_customer_id,
          active_deal_key_code, carried_millicents_json, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(org_id) DO UPDATE SET
          balance_cents = excluded.balance_cents,
          trial_granted = excluded.trial_granted,
          trial_credit_cents = excluded.trial_credit_cents,
          trial_days_remaining = excluded.trial_days_remaining,
          included_cents = excluded.included_cents,
          builders_count = excluded.builders_count,
          billers_count = excluded.billers_count,
          plan_due = excluded.plan_due,
          plan_declined = excluded.plan_declined,
          spent_cents = excluded.spent_cents,
          markup_spent_cents = excluded.markup_spent_cents,
          monthly_cap_cents = excluded.monthly_cap_cents,
          builds_paused = excluded.builds_paused,
          production_up = excluded.production_up,
          auto_topup_enabled = excluded.auto_topup_enabled,
          declined_topups = excluded.declined_topups,
          card_last4 = excluded.card_last4,
          stripe_customer_id = excluded.stripe_customer_id,
          active_deal_key_code = excluded.active_deal_key_code,
          carried_millicents_json = excluded.carried_millicents_json,
          updated_at = excluded.updated_at`,
        [
          wallet.orgId,
          wallet.balanceCents,
          wallet.trialGranted ? 1 : 0,
          wallet.trialCreditCents,
          wallet.trialDaysRemaining,
          wallet.includedCents,
          wallet.buildersCount,
          wallet.billersCount,
          wallet.planDue ? 1 : 0,
          wallet.planDeclined ? 1 : 0,
          wallet.spentCents,
          wallet.markupSpentCents,
          wallet.monthlyCapCents,
          wallet.buildsPaused ? 1 : 0,
          wallet.productionUp ? 1 : 0,
          wallet.autoTopupEnabled ? 1 : 0,
          wallet.declinedTopups,
          wallet.cardLast4,
          wallet.stripeCustomerId,
          wallet.activeDealKeyCode,
          JSON.stringify(wallet.carriedMillicents),
          now,
        ],
      );
      return wallets.getByOrgId(wallet.orgId)!;
    },
    patch(
      orgId: string,
      changes: Partial<Omit<BillingWalletRecord, "orgId" | "updatedAt">>,
    ): BillingWalletRecord | undefined {
      const existing = wallets.getByOrgId(orgId);
      if (!existing) {
        return undefined;
      }
      return wallets.upsert({ ...existing, ...changes });
    },
  };

  const billingLedger = {
    findByIdempotencyKey(key: string): BillingLedgerRecord | undefined {
      const row = db.queryOne<LedgerRow>(
        "SELECT * FROM billing_ledger WHERE idempotency_key = ?",
        [key],
      );
      return row ? mapLedger(row) : undefined;
    },
    append(input: {
      readonly orgId: string;
      readonly projectId?: string | null;
      readonly dayIso: string;
      readonly monthIso: string;
      readonly entryKind: string;
      readonly meter: string;
      readonly category: string;
      readonly providerCents: number;
      readonly markupCents: number;
      readonly totalCents: number;
      readonly quantityLabel?: string;
      readonly idempotencyKey?: string | null;
    }): BillingLedgerRecord {
      if (input.idempotencyKey) {
        const dup = billingLedger.findByIdempotencyKey(input.idempotencyKey);
        if (dup) {
          return dup;
        }
      }
      const id = `led_${randomUUID()}`;
      const createdAt = Date.now();
      db.execute(
        `INSERT INTO billing_ledger (
          id, org_id, project_id, day_iso, month_iso, entry_kind, meter, category,
          provider_cents, markup_cents, total_cents, quantity_label, idempotency_key, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          id,
          input.orgId,
          input.projectId ?? null,
          input.dayIso,
          input.monthIso,
          input.entryKind,
          input.meter,
          input.category,
          input.providerCents,
          input.markupCents,
          input.totalCents,
          input.quantityLabel ?? "",
          input.idempotencyKey ?? null,
          createdAt,
        ],
      );
      return {
        id,
        orgId: input.orgId,
        projectId: input.projectId ?? null,
        dayIso: input.dayIso,
        monthIso: input.monthIso,
        entryKind: input.entryKind,
        meter: input.meter,
        category: input.category,
        providerCents: input.providerCents,
        markupCents: input.markupCents,
        totalCents: input.totalCents,
        quantityLabel: input.quantityLabel ?? "",
        idempotencyKey: input.idempotencyKey ?? null,
        createdAt,
      };
    },
    listByOrgId(orgId: string, limit = 200): readonly BillingLedgerRecord[] {
      return db
        .query<LedgerRow>(
          "SELECT * FROM billing_ledger WHERE org_id = ? ORDER BY created_at DESC LIMIT ?",
          [orgId, limit],
        )
        .map(mapLedger);
    },
  };

  return { wallets, billingLedger };
}

function createInvoicesAndDealKeysRepos(db: DbStore) {
  const billingInvoices = {
    listByOrgId(orgId: string): readonly BillingInvoiceRecord[] {
      return db
        .query<InvoiceRow>(
          "SELECT * FROM billing_invoices WHERE org_id = ? ORDER BY issued_at DESC",
          [orgId],
        )
        .map(mapInvoice);
    },
    create(input: {
      readonly orgId: string;
      readonly monthIso: string;
      readonly status: string;
      readonly planCents: number;
      readonly providerCents: number;
      readonly markupCents: number;
      readonly totalCents: number;
      readonly paidAt?: number | null;
    }): BillingInvoiceRecord {
      const id = `invb_${randomUUID()}`;
      const issuedAt = Date.now();
      db.execute(
        `INSERT INTO billing_invoices (
          id, org_id, month_iso, status, plan_cents, provider_cents, markup_cents, total_cents, issued_at, paid_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          id,
          input.orgId,
          input.monthIso,
          input.status,
          input.planCents,
          input.providerCents,
          input.markupCents,
          input.totalCents,
          issuedAt,
          input.paidAt ?? null,
        ],
      );
      return {
        id,
        orgId: input.orgId,
        monthIso: input.monthIso,
        status: input.status,
        planCents: input.planCents,
        providerCents: input.providerCents,
        markupCents: input.markupCents,
        totalCents: input.totalCents,
        issuedAt,
        paidAt: input.paidAt ?? null,
      };
    },
  };

  const dealKeys = {
    findByCode(code: string): DealKeyRecord | undefined {
      const row = db.queryOne<DealKeyRow>(
        "SELECT * FROM deal_keys WHERE UPPER(code) = UPPER(?)",
        [code.trim()],
      );
      return row ? mapDealKey(row) : undefined;
    },
    listAll(): readonly DealKeyRecord[] {
      return db.query<DealKeyRow>("SELECT * FROM deal_keys ORDER BY created_at DESC").map(mapDealKey);
    },
    create(input: {
      readonly code: string;
      readonly kind: string;
      readonly percent: number;
      readonly allowanceCents: number;
      readonly label: string;
      readonly maxUses: number;
      readonly expiresAt?: number | null;
      readonly issuedBy: string;
    }): DealKeyRecord {
      const now = Date.now();
      const code = input.code.trim().toUpperCase();
      db.execute(
        `INSERT INTO deal_keys (
          code, kind, percent, allowance_cents, label, uses_left, max_uses, status, expires_at, issued_by, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?)
        ON CONFLICT(code) DO UPDATE SET
          kind = excluded.kind,
          percent = excluded.percent,
          allowance_cents = excluded.allowance_cents,
          label = excluded.label,
          uses_left = excluded.uses_left,
          max_uses = excluded.max_uses,
          status = excluded.status,
          expires_at = excluded.expires_at`,
        [
          code,
          input.kind,
          input.percent,
          input.allowanceCents,
          input.label,
          input.maxUses,
          input.maxUses,
          input.expiresAt ?? null,
          input.issuedBy,
          now,
        ],
      );
      return dealKeys.findByCode(code)!;
    },
    decrementUse(code: string): DealKeyRecord | undefined {
      const existing = dealKeys.findByCode(code);
      if (!existing || existing.usesLeft <= 0) {
        return undefined;
      }
      db.execute("UPDATE deal_keys SET uses_left = uses_left - 1 WHERE UPPER(code) = UPPER(?)", [
        code,
      ]);
      return dealKeys.findByCode(code);
    },
    revoke(code: string): DealKeyRecord | undefined {
      db.execute("UPDATE deal_keys SET status = 'revoked' WHERE UPPER(code) = UPPER(?)", [code]);
      return dealKeys.findByCode(code);
    },
  };

  return { billingInvoices, dealKeys };
}

export function createBillingRepositories(db: DbStore) {
  return {
    ...createWalletsAndLedgerRepos(db),
    ...createInvoicesAndDealKeysRepos(db),
  };
}
