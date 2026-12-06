import { useState } from "react";
import {
  BILLING_CONSTANTS,
  type BillingSummary,
  type ManagedBackendOverview,
  type UsageLineItem,
} from "@repo/contracts";
import {
  Alert,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  Label,
  NativeDialog,
  Progress,
  Separator,
  StatusDot,
  Switch,
} from "@repo/ui";
import { AlertTriangle, CreditCard, RefreshCw, Shield, Tag } from "lucide-react";
import { formatAgo, formatUsd } from "../components/shell/format.ts";
import { mayPermission, type ScreenProps } from "../state/store.ts";

function capTone(spent: number, cap: number): "default" | "warn" | "destructive" {
  if (cap <= 0 || spent >= cap) return "destructive";
  if (spent / cap >= 0.8) return "warn";
  return "default";
}

function parseDollarInput(raw: string): number {
  const cleaned = raw.replace(/[$,\s]/g, "");
  const parsed = Number.parseFloat(cleaned);
  if (!Number.isFinite(parsed) || parsed < 0) return 0;
  return Math.round(parsed * 100);
}

interface SpendCardProps {
  readonly billing: BillingSummary;
  readonly canSetCaps: boolean;
  readonly busy: boolean;
  readonly onOpenCap: () => void;
}

function SpendSummaryCard({ billing, canSetCaps, busy, onOpenCap }: SpendCardProps) {
  const { wallet, cap } = billing;
  const pct = cap.orgCapCents > 0 ? Math.min(100, Math.round((cap.orgSpentCents / cap.orgCapCents) * 100)) : 0;
  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <span className="text-xs font-medium text-muted-foreground">This month&apos;s usage (USD)</span>
          <span data-num="" className="text-3xl font-semibold tracking-tight text-foreground">
            {formatUsd(wallet.spentCents)}
          </span>
          <span className="text-xs text-muted-foreground">
            {billing.planName} · {billing.builderSeats} builder{billing.builderSeats === 1 ? "" : "s"} ×{" "}
            {formatUsd(billing.monthlySeatFeeCents, false)}/mo ({formatUsd(billing.includedPerBuilderCents, false)}{" "}
            included per builder)
          </span>
        </div>
        {canSetCaps ? (
          <Button variant="primary" size="sm" disabled={busy} onClick={onOpenCap}>
            Cap {formatUsd(cap.orgCapCents, false)}
          </Button>
        ) : (
          <Badge variant="outline">Cap {formatUsd(cap.orgCapCents, false)}</Badge>
        )}
      </div>

      <div className="mt-4 flex flex-col gap-2">
        <Progress
          value={cap.orgSpentCents}
          max={Math.max(1, cap.orgCapCents)}
          tone={capTone(cap.orgSpentCents, cap.orgCapCents)}
          aria-label={`${formatUsd(cap.orgSpentCents)} of ${formatUsd(cap.orgCapCents, false)} monthly cap`}
        />
        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <span data-num="">
            {pct}% of {formatUsd(cap.orgCapCents, false)} cap (alerts at 50%, 80%, 100%)
          </span>
          <span data-num="">
            Provider {formatUsd(wallet.providerSpentCents)} + Markup {formatUsd(wallet.markupSpentCents)}
          </span>
        </div>
      </div>

      {wallet.buildsPaused && (
        <Alert variant="warn" className="mt-4 flex items-center gap-2 text-xs">
          <StatusDot tone="wait" label="Builds paused" />
          <span>
            Builds and previews are paused. Production stays live for{" "}
            {BILLING_CONSTANTS.PRODUCTION_GRACE_HOURS}h after the wallet empties.
          </span>
        </Alert>
      )}
    </Card>
  );
}

interface WalletCardProps {
  readonly billing: BillingSummary;
  readonly canManageCards: boolean;
  readonly busy: boolean;
  readonly onTopUp: (amountCents: number, simulateDecline: boolean, isAutoTopUp: boolean) => void;
  readonly onToggleAutoTopUp: (enabled: boolean) => void;
  readonly onOpenTopUpDialog: () => void;
  readonly onOpenRefundDialog: () => void;
}

function WalletCard({
  billing,
  canManageCards,
  busy,
  onTopUp,
  onToggleAutoTopUp,
  onOpenTopUpDialog,
  onOpenRefundDialog,
}: WalletCardProps) {
  const { wallet, autoTopUp } = billing;
  const totalAvailableCents = wallet.trialCents + wallet.includedCents + wallet.balanceCents;
  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <span className="text-xs font-medium text-muted-foreground">Wallet balance (dollars only)</span>
          <span
            data-num=""
            className={
              totalAvailableCents <= 0
                ? "text-3xl font-semibold tracking-tight text-destructive"
                : "text-3xl font-semibold tracking-tight text-foreground"
            }
          >
            {formatUsd(wallet.balanceCents)}
          </span>
        </div>
        {canManageCards && (
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="primary" disabled={busy} onClick={onOpenTopUpDialog}>
              <CreditCard className="size-3.5" aria-hidden="true" />
              Add funds
            </Button>
          </div>
        )}
      </div>

      <div className="mt-4 grid grid-cols-3 gap-2 rounded-md border border-border bg-muted/40 p-3 text-xs">
        <div className="flex flex-col gap-0.5">
          <span className="text-muted-foreground">Trial</span>
          <span data-num="" className="font-semibold text-foreground">
            {formatUsd(wallet.trialCents)}
          </span>
        </div>
        <div className="flex flex-col gap-0.5">
          <span className="text-muted-foreground">Included</span>
          <span data-num="" className="font-semibold text-foreground">
            {formatUsd(wallet.includedCents)}
          </span>
        </div>
        <div className="flex flex-col gap-0.5">
          <span className="text-muted-foreground">Prepaid</span>
          <span data-num="" className="font-semibold text-foreground">
            {formatUsd(wallet.balanceCents)}
          </span>
        </div>
      </div>

      <p className="mt-2 text-xs text-muted-foreground">
        Spend order: Trial credit, then Included usage, then Prepaid balance. Zero credits or tokens.
      </p>

      <Separator className="my-4" />

      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-3">
          <div className="flex flex-col gap-0.5">
            <span className="text-sm font-medium text-foreground">
              Auto top-up ({formatUsd(autoTopUp.amountCents, false)} when under{" "}
              {formatUsd(autoTopUp.thresholdCents, false)})
            </span>
            <span className="text-xs text-muted-foreground">
              {wallet.cardLast4 ? `Card ending ${wallet.cardLast4}` : "No card on file"}
              {autoTopUp.declinedCount > 0 ? " · Last card attempt declined" : ""}
            </span>
          </div>
          {canManageCards ? (
            <Switch
              aria-label="Auto top-up"
              checked={autoTopUp.enabled}
              disabled={busy}
              onCheckedChange={onToggleAutoTopUp}
            />
          ) : (
            <Badge variant="outline">{autoTopUp.enabled ? "On" : "Off"}</Badge>
          )}
        </div>

        {canManageCards && (
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={() => onTopUp(BILLING_CONSTANTS.AUTO_TOPUP_AMOUNT_CENTS, true, true)}
            >
              <AlertTriangle className="size-3.5 text-warn" aria-hidden="true" />
              Simulate Declined Card
            </Button>
            {wallet.balanceCents > 0 && (
              <Button size="sm" variant="ghost" disabled={busy} onClick={onOpenRefundDialog}>
                <RefreshCw className="size-3.5" aria-hidden="true" />
                Refund paid balance ({formatUsd(wallet.balanceCents)})
              </Button>
            )}
          </div>
        )}
      </div>
    </Card>
  );
}

interface ReceiptTableProps {
  readonly billing: BillingSummary;
  readonly canSetCaps: boolean;
  readonly busy: boolean;
  readonly dealCode: string;
  readonly onDealCodeChange: (next: string) => void;
  readonly onRedeemDealKey: () => void;
  readonly onRemoveDealKey: () => void;
}

function UsageReceiptCard({
  billing,
  canSetCaps,
  busy,
  dealCode,
  onDealCodeChange,
  onRedeemDealKey,
  onRemoveDealKey,
}: ReceiptTableProps) {
  const builderFeeCents = billing.builderSeats * billing.monthlySeatFeeCents;
  const includedCreditCents = billing.builderSeats * billing.includedPerBuilderCents;

  return (
    <Card className="overflow-hidden">
      <CardHeader className="border-b border-border px-5 py-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle>Itemized receipt</CardTitle>
            <CardDescription>
              Provider cost and flat {BILLING_CONSTANTS.MARKUP_PERCENT}% markup floored to the cent, shown separately.
            </CardDescription>
          </div>
          <Badge variant="outline">Own agent inference: $0.00</Badge>
        </div>
      </CardHeader>

      <div className="overflow-x-auto">
        <table
          data-usage-receipt=""
          aria-label="Usage receipt"
          className="w-full border-collapse text-left text-sm"
        >
          <thead>
            <tr className="border-b border-border bg-muted/40 text-xs text-muted-foreground">
              <th className="px-5 py-2.5 font-medium">Line</th>
              <th className="px-3 py-2.5 text-right font-medium">Provider</th>
              <th className="px-3 py-2.5 text-right font-medium">Markup</th>
              <th className="px-5 py-2.5 text-right font-medium">You pay</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {billing.lines.map((line: UsageLineItem) => {
              const isOwn = line.meter === "OwnInference";
              return (
                <tr key={line.id} className="hover:bg-muted/30">
                  <td className="px-5 py-2.5">
                    <div className="flex flex-col">
                      <span className="font-medium text-foreground">{line.label}</span>
                      <span className="text-xs text-muted-foreground">
                        {line.projectName ? `${line.projectName} · ` : ""}
                        {line.quantityLabel}
                      </span>
                    </div>
                  </td>
                  <td data-num="" className="px-3 py-2.5 text-right whitespace-nowrap text-muted-foreground">
                    {isOwn ? "Your subscription" : formatUsd(line.providerCents)}
                  </td>
                  <td data-num="" className="px-3 py-2.5 text-right whitespace-nowrap text-muted-foreground">
                    {isOwn ? "—" : formatUsd(line.markupCents)}
                  </td>
                  <td data-num="" className="px-5 py-2.5 text-right font-medium whitespace-nowrap text-foreground">
                    {isOwn ? "$0.00" : formatUsd(line.totalCents)}
                  </td>
                </tr>
              );
            })}
            <tr className="bg-muted/30 font-medium">
              <td className="px-5 py-2.5 text-foreground">Usage subtotal</td>
              <td data-num="" className="px-3 py-2.5 text-right text-foreground">
                {formatUsd(billing.totalProviderCents)}
              </td>
              <td data-num="" className="px-3 py-2.5 text-right text-foreground">
                {formatUsd(billing.totalMarkupCents)}
              </td>
              <td data-num="" className="px-5 py-2.5 text-right text-foreground">
                {formatUsd(billing.totalYouPayCents)}
              </td>
            </tr>
            <tr>
              <td className="px-5 py-2.5 text-muted-foreground">
                Builder plan ({billing.builderSeats} × {formatUsd(billing.monthlySeatFeeCents, false)})
              </td>
              <td className="px-3 py-2.5" />
              <td className="px-3 py-2.5" />
              <td data-num="" className="px-5 py-2.5 text-right text-foreground">
                {formatUsd(builderFeeCents)}
              </td>
            </tr>
            <tr>
              <td className="px-5 py-2.5 text-muted-foreground">Included usage allowance</td>
              <td className="px-3 py-2.5" />
              <td className="px-3 py-2.5" />
              <td data-num="" className="px-5 py-2.5 text-right text-ok">
                {formatUsd(-includedCreditCents)}
              </td>
            </tr>
            <tr className="bg-muted/40 text-base font-semibold">
              <td className="px-5 py-3 text-foreground">Estimated monthly total</td>
              <td className="px-3 py-3" />
              <td className="px-3 py-3" />
              <td data-num="" className="px-5 py-3 text-right text-foreground">
                {formatUsd(Math.max(0, billing.totalYouPayCents + builderFeeCents - includedCreditCents))}
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <div className="border-t border-border px-5 py-4">
        {billing.activeDealKey ? (
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <div className="flex items-center gap-2">
              <Tag className="size-4 text-ok" aria-hidden="true" />
              <span className="font-mono font-medium text-foreground">{billing.activeDealKey.code}</span>
              <span className="text-muted-foreground">
                {billing.activeDealKey.label} ·{" "}
                {billing.activeDealKey.kind === "Unlimited"
                  ? `${formatUsd(billing.activeDealKey.allowanceCents, false)}/mo allowance`
                  : `${billing.activeDealKey.percent}% off plan & markup`}
              </span>
            </div>
            {canSetCaps && (
              <Button size="sm" variant="ghost" disabled={busy} onClick={onRemoveDealKey}>
                Remove key
              </Button>
            )}
          </div>
        ) : canSetCaps ? (
          <form
            className="flex flex-wrap items-end gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              if (dealCode.trim().length > 0) onRedeemDealKey();
            }}
          >
            <div className="flex min-w-48 flex-1 flex-col gap-1">
              <Label htmlFor="usage-deal-key">Deal key</Label>
              <Input
                id="usage-deal-key"
                placeholder="VC-LAUNCH-50"
                value={dealCode}
                onChange={(event) => onDealCodeChange(event.target.value)}
              />
            </div>
            <Button type="submit" size="md" variant="outline" disabled={busy || dealCode.trim().length === 0}>
              Apply key
            </Button>
          </form>
        ) : (
          <span className="text-xs text-muted-foreground">
            Only an Owner or Billing member can redeem deal keys.
          </span>
        )}
      </div>
    </Card>
  );
}

interface UsageSidebarProps {
  readonly billing: BillingSummary;
  readonly backendOverview: ManagedBackendOverview | null;
  readonly canSetCaps: boolean;
  readonly onEditProjectCap: (projectId: string, capCents: number) => void;
}

function UsageSidebarColumn({
  billing,
  backendOverview,
  canSetCaps,
  onEditProjectCap,
}: UsageSidebarProps) {
  return (
    <div className="flex flex-col gap-4">
      <Card className="p-4">
        <CardHeader className="pb-2">
          <CardTitle>Project caps</CardTitle>
          <CardDescription>Independent monthly spend ceilings per project.</CardDescription>
        </CardHeader>
        <CardContent className="gap-3">
          {billing.cap.projectCaps.length === 0 ? (
            <p className="text-xs text-muted-foreground">No active projects yet.</p>
          ) : (
            billing.cap.projectCaps.map((proj) => (
              <div key={proj.projectId} className="flex flex-col gap-1.5 rounded-md border border-border p-3">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="flex items-center gap-1.5 font-medium text-foreground">
                    {proj.paused && <StatusDot tone="wait" label="Paused" />}
                    {proj.projectName}
                  </span>
                  {canSetCaps && (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => onEditProjectCap(proj.projectId, proj.capCents)}
                    >
                      Edit
                    </Button>
                  )}
                </div>
                <Progress
                  value={proj.spentCents}
                  max={Math.max(1, proj.capCents)}
                  tone={capTone(proj.spentCents, proj.capCents)}
                />
                <span data-num="" className="text-xs text-muted-foreground">
                  {formatUsd(proj.spentCents)} of {formatUsd(proj.capCents, false)} cap
                </span>
              </div>
            ))
          )}
        </CardContent>
      </Card>

      {backendOverview && (
        <Card className="p-4">
          <CardHeader className="pb-2">
            <CardTitle>Managed backend</CardTitle>
            <CardDescription>
              VibeAI gateway (Provider | 20% Markup | You pay) and end-user app checkout.
            </CardDescription>
          </CardHeader>
          <CardContent className="gap-2 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">VibeAI provider</span>
              <span data-num="" className="font-medium text-foreground">
                {formatUsd(backendOverview.aiUsage.providerCents)}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">20% markup</span>
              <span data-num="" className="font-medium text-foreground">
                {formatUsd(backendOverview.aiUsage.markupCents)}
              </span>
            </div>
            <div className="flex items-center justify-between border-t border-border pt-1.5">
              <span className="font-medium text-foreground">VibeAI you pay</span>
              <span data-num="" className="font-semibold text-foreground">
                {formatUsd(backendOverview.aiUsage.totalCents)}
              </span>
            </div>
            <div className="flex items-center justify-between pt-1">
              <span className="text-muted-foreground">
                App checkout ({backendOverview.billing.activeEntitlements} active)
              </span>
              <span data-num="" className="font-medium text-foreground">
                {formatUsd(backendOverview.billing.revenueCents)}
              </span>
            </div>
          </CardContent>
        </Card>
      )}

      <Card className="p-4">
        <CardHeader className="pb-2">
          <CardTitle>Past invoices</CardTitle>
        </CardHeader>
        <CardContent className="gap-2">
          {billing.invoices.length === 0 ? (
            <p className="text-xs text-muted-foreground">No prior monthly invoices yet.</p>
          ) : (
            billing.invoices.map((inv) => (
              <div
                key={inv.id}
                className="flex items-center justify-between rounded-md border border-border px-3 py-2 text-xs"
              >
                <div className="flex flex-col">
                  <span className="font-medium text-foreground">{inv.monthIso}</span>
                  <span className="text-muted-foreground">{inv.status}</span>
                </div>
                <span data-num="" className="font-semibold text-foreground">
                  {formatUsd(inv.totalCents)}
                </span>
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}

interface UsageDialogsProps {
  readonly billing: BillingSummary;
  readonly capDialogOpen: boolean;
  readonly onCapDialogOpenChange: (open: boolean) => void;
  readonly capTargetProjectId: string | null;
  readonly capDollars: string;
  readonly onCapDollarsChange: (next: string) => void;
  readonly onSaveCap: () => void;
  readonly topUpDialogOpen: boolean;
  readonly onTopUpDialogOpenChange: (open: boolean) => void;
  readonly topUpDollars: string;
  readonly onTopUpDollarsChange: (next: string) => void;
  readonly onSubmitTopUp: (cents: number) => void;
  readonly refundDialogOpen: boolean;
  readonly onRefundDialogOpenChange: (open: boolean) => void;
  readonly onConfirmRefund: () => void;
}

function UsageDialogs({
  billing,
  capDialogOpen,
  onCapDialogOpenChange,
  capTargetProjectId,
  capDollars,
  onCapDollarsChange,
  onSaveCap,
  topUpDialogOpen,
  onTopUpDialogOpenChange,
  topUpDollars,
  onTopUpDollarsChange,
  onSubmitTopUp,
  refundDialogOpen,
  onRefundDialogOpenChange,
  onConfirmRefund,
}: UsageDialogsProps) {
  return (
    <>
      <NativeDialog
        open={capDialogOpen}
        onOpenChange={onCapDialogOpenChange}
        title={capTargetProjectId ? "Project spend cap" : "Organization monthly spend cap"}
        description="When spend hits the cap, builds and previews pause; production stays up while the wallet pays."
      >
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            onSaveCap();
          }}
        >
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="cap-dollars-input">Monthly cap (USD)</Label>
            <Input
              id="cap-dollars-input"
              inputMode="decimal"
              value={capDollars}
              onChange={(event) => onCapDollarsChange(event.target.value)}
            />
          </div>
          <div className="flex flex-wrap gap-2">
            {[25, 50, 100, 250].map((preset) => (
              <Button key={preset} size="sm" variant="outline" onClick={() => onCapDollarsChange(String(preset))}>
                ${preset}
              </Button>
            ))}
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => onCapDialogOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={parseDollarInput(capDollars) < 100}>
              <Shield className="size-3.5" aria-hidden="true" />
              Save cap
            </Button>
          </div>
        </form>
      </NativeDialog>

      <NativeDialog
        open={topUpDialogOpen}
        onOpenChange={onTopUpDialogOpenChange}
        title="Add funds to wallet"
        description="Minimum top-up is $10. Paid balances are refundable in full at any time."
      >
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            const cents = parseDollarInput(topUpDollars);
            if (cents >= BILLING_CONSTANTS.MIN_TOPUP_CENTS) {
              onSubmitTopUp(cents);
            }
          }}
        >
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="topup-dollars-input">Amount (USD, min $10)</Label>
            <Input
              id="topup-dollars-input"
              inputMode="decimal"
              value={topUpDollars}
              onChange={(event) => onTopUpDollarsChange(event.target.value)}
            />
          </div>
          <div className="flex flex-wrap gap-2">
            {[10, 25, 50, 100].map((preset) => (
              <Button key={preset} size="sm" variant="outline" onClick={() => onTopUpDollarsChange(String(preset))}>
                ${preset}
              </Button>
            ))}
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => onTopUpDialogOpenChange(false)}>
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              disabled={parseDollarInput(topUpDollars) < BILLING_CONSTANTS.MIN_TOPUP_CENTS}
            >
              Add {formatUsd(parseDollarInput(topUpDollars), false)}
            </Button>
          </div>
        </form>
      </NativeDialog>

      <NativeDialog
        open={refundDialogOpen}
        onOpenChange={onRefundDialogOpenChange}
        title="Refund paid wallet balance"
        description="Returns 100% of your remaining prepaid balance to your card and disables auto top-up."
      >
        <div className="flex flex-col gap-4 text-sm">
          <p className="text-muted-foreground">
            {formatUsd(billing.wallet.balanceCents)} will be refunded to your card. Trial credit and monthly included
            usage are never refunded.
          </p>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => onRefundDialogOpenChange(false)}>
              Cancel
            </Button>
            <Button variant="primary" onClick={onConfirmRefund}>
              Confirm refund ({formatUsd(billing.wallet.balanceCents)})
            </Button>
          </div>
        </div>
      </NativeDialog>
    </>
  );
}

export function UsageScreen({ snapshot, store }: ScreenProps) {
  const [capDialogOpen, setCapDialogOpen] = useState(false);
  const [capTargetProjectId, setCapTargetProjectId] = useState<string | null>(null);
  const [capDollars, setCapDollars] = useState("50");
  const [topUpDialogOpen, setTopUpDialogOpen] = useState(false);
  const [topUpDollars, setTopUpDollars] = useState("25");
  const [refundDialogOpen, setRefundDialogOpen] = useState(false);
  const [dealCode, setDealCode] = useState("");

  const canSeeUsage = mayPermission(snapshot, "SeeUsage");
  const isSuspended = Boolean(snapshot.org?.suspended);
  const canManageCards = mayPermission(snapshot, "ManageCards");
  const canSetCaps = mayPermission(snapshot, "SetCaps") && !isSuspended;

  if (!canSeeUsage) {
    return (
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 p-6">
        <Alert variant="info">
          Billing and usage meters are visible only to Owner, Admin, and Billing roles.
        </Alert>
        <div>
          <Button variant="primary" onClick={() => store.navigate("projects")}>
            Back to Projects
          </Button>
        </div>
      </div>
    );
  }

  const billing = snapshot.billing;
  if (!billing) {
    return (
      <div className="mx-auto flex w-full max-w-4xl flex-col gap-4 p-6">
        <Card className="p-6 text-sm text-muted-foreground">Loading billing summary…</Card>
      </div>
    );
  }

  const openCapModal = (projectId: string | null, currentCents: number) => {
    setCapTargetProjectId(projectId);
    setCapDollars(String(Math.round(currentCents / 100)));
    setCapDialogOpen(true);
  };

  const handleSaveCap = () => {
    const nextCents = parseDollarInput(capDollars);
    if (nextCents < 100) return;
    const currentCents = capTargetProjectId
      ? (billing.cap.projectCaps.find((p) => p.projectId === capTargetProjectId)?.capCents ?? 0)
      : billing.cap.orgCapCents;
    const apply = async () => {
      setCapDialogOpen(false);
      await store.updateBillingCap({
        capCents: nextCents,
        ...(capTargetProjectId ? { projectId: capTargetProjectId } : {}),
      });
    };
    if (nextCents > currentCents && nextCents - currentCents > BILLING_CONSTANTS.SPEND_APPROVAL_THRESHOLD_CENTS) {
      setCapDialogOpen(false);
      store.openPasskeyStepUp({
        title: `Raise spend cap to ${formatUsd(nextCents, false)}`,
        detail: "Raising a monthly cap by more than $5 requires a passkey step-up.",
        actionLabel: `Raise to ${formatUsd(nextCents, false)}`,
        onConfirm: apply,
      });
      return;
    }
    void apply();
  };

  const handleTopUp = (amountCents: number, simulateDecline: boolean, isAutoTopUp: boolean) => {
    setTopUpDialogOpen(false);
    void store.topUpWallet({ amountCents, simulateDecline, isAutoTopUp });
  };

  const handleConfirmRefund = () => {
    const refundAmount = billing.wallet.balanceCents;
    setRefundDialogOpen(false);
    if (refundAmount > BILLING_CONSTANTS.SPEND_APPROVAL_THRESHOLD_CENTS) {
      store.openPasskeyStepUp({
        title: `Refund ${formatUsd(refundAmount)}`,
        detail: "Full paid balance goes back to your card and auto top-up turns off. Trial and included usage are never refunded.",
        actionLabel: `Refund ${formatUsd(refundAmount)}`,
        onConfirm: async () => {
          await store.refundPaidBalance();
        },
      });
      return;
    }
    void store.refundPaidBalance();
  };

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-5 p-6">
      {billing.wallet.planDeclined && (
        <Alert variant="destructive" className="flex items-center justify-between gap-3">
          <span>Monthly Builder plan charge was declined. Builds and previews remain paused until settled.</span>
        </Alert>
      )}

      {billing.alerts.map((item) => (
        <Alert
          key={item.id}
          variant={item.severity === "critical" ? "destructive" : item.severity === "warn" ? "warn" : "info"}
          className="flex items-center justify-between gap-2 text-xs"
        >
          <span>{item.message}</span>
          <span className="shrink-0 text-muted-foreground">{formatAgo(item.createdAt)}</span>
        </Alert>
      ))}

      <div className="grid gap-4 lg:grid-cols-2">
        <SpendSummaryCard
          billing={billing}
          canSetCaps={canSetCaps}
          busy={snapshot.busy}
          onOpenCap={() => openCapModal(null, billing.cap.orgCapCents)}
        />
        <WalletCard
          billing={billing}
          canManageCards={canManageCards}
          busy={snapshot.busy}
          onTopUp={handleTopUp}
          onToggleAutoTopUp={(enabled) => {
            void store.updateAutoTopUp({
              enabled,
              thresholdCents: billing.autoTopUp.thresholdCents,
              amountCents: billing.autoTopUp.amountCents,
            });
          }}
          onOpenTopUpDialog={() => setTopUpDialogOpen(true)}
          onOpenRefundDialog={() => setRefundDialogOpen(true)}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <UsageReceiptCard
            billing={billing}
            canSetCaps={canSetCaps}
            busy={snapshot.busy}
            dealCode={dealCode}
            onDealCodeChange={setDealCode}
            onRedeemDealKey={() => {
              const code = dealCode.trim();
              setDealCode("");
              void store.redeemDealKey(code);
            }}
            onRemoveDealKey={() => {
              void store.removeDealKey();
            }}
          />
        </div>
        <UsageSidebarColumn
          billing={billing}
          backendOverview={snapshot.projectData.backendOverview}
          canSetCaps={canSetCaps}
          onEditProjectCap={openCapModal}
        />
      </div>

      <UsageDialogs
        billing={billing}
        capDialogOpen={capDialogOpen}
        onCapDialogOpenChange={setCapDialogOpen}
        capTargetProjectId={capTargetProjectId}
        capDollars={capDollars}
        onCapDollarsChange={setCapDollars}
        onSaveCap={handleSaveCap}
        topUpDialogOpen={topUpDialogOpen}
        onTopUpDialogOpenChange={setTopUpDialogOpen}
        topUpDollars={topUpDollars}
        onTopUpDollarsChange={setTopUpDollars}
        onSubmitTopUp={(cents) => handleTopUp(cents, false, false)}
        refundDialogOpen={refundDialogOpen}
        onRefundDialogOpenChange={setRefundDialogOpen}
        onConfirmRefund={handleConfirmRefund}
      />
    </div>
  );
}
