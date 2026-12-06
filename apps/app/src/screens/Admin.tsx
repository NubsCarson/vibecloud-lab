import { useState } from "react";
import type { CleanupSaving, DealKey, DealKeyKind, StaffOrgRow } from "@repo/contracts";
import {
  Alert,
  Badge,
  Button,
  Card,
  CardContent,
  Input,
  Label,
  NativeDialog,
  Select,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@repo/ui";
import { Eye, Plus, RefreshCw, ShieldAlert } from "lucide-react";
import { formatAgo, formatUsd } from "../components/shell/format.ts";
import type { ScreenProps } from "../state/store.ts";

interface OrgsTabProps {
  readonly orgs: readonly StaffOrgRow[];
  readonly supportViewOrgId: string | null;
  readonly busy: boolean;
  readonly query: string;
  readonly onQueryChange: (val: string) => void;
  readonly onSupportView: (org: StaffOrgRow) => void;
  readonly onSuspend: (org: StaffOrgRow) => void;
  readonly onReinstate: (org: StaffOrgRow) => void;
}

function StaffOrgsTab({
  orgs,
  supportViewOrgId,
  busy,
  query,
  onQueryChange,
  onSupportView,
  onSuspend,
  onReinstate,
}: OrgsTabProps) {
  const lowered = query.trim().toLowerCase();
  const sorted = [...orgs]
    .filter((org) => !lowered || org.name.toLowerCase().includes(lowered) || org.slug.toLowerCase().includes(lowered))
    .sort((a, b) => a.marginCents - b.marginCents);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Input
          aria-label="Find an organization"
          placeholder="Filter organizations..."
          className="max-w-xs"
          value={query}
          onChange={(event) => onQueryChange(event.target.value)}
        />
        <span className="text-xs text-muted-foreground">
          Sorted lowest margin first · {sorted.length} organization{sorted.length === 1 ? "" : "s"}
        </span>
      </div>

      {supportViewOrgId && (
        <Alert variant="info" className="flex items-center gap-2 text-xs">
          <Eye className="size-4" aria-hidden="true" />
          <span>
            Read-only Support View active for <span className="font-mono font-medium">{supportViewOrgId}</span>.
            Recorded in that organization&apos;s Team Activity log.
          </span>
        </Alert>
      )}

      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table aria-label="Organizations lowest margin first" className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-border bg-muted/40 text-xs text-muted-foreground">
                <th className="px-5 py-2.5 font-medium">Organization</th>
                <th className="px-3 py-2.5 text-right font-medium">Builders</th>
                <th className="px-3 py-2.5 text-right font-medium">Revenue</th>
                <th className="px-3 py-2.5 text-right font-medium">Cost</th>
                <th className="px-3 py-2.5 text-right font-medium">Margin</th>
                <th className="px-5 py-2.5 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {sorted.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-5 py-6 text-center text-xs text-muted-foreground">
                    No matching organizations.
                  </td>
                </tr>
              ) : (
                sorted.map((org) => (
                  <tr key={org.orgId} className="hover:bg-muted/25">
                    <td className="px-5 py-3">
                      <div className="flex flex-col">
                        <span className="flex items-center gap-2 font-medium text-foreground">
                          {org.name}
                          {org.suspended && <Badge variant="destructive">Suspended</Badge>}
                        </span>
                        <span className="text-xs text-muted-foreground">
                          {org.planName}
                          {org.activeDealKeyCode ? ` · Key ${org.activeDealKeyCode}` : ""}
                        </span>
                      </div>
                    </td>
                    <td data-num="" className="px-3 py-3 text-right text-muted-foreground">
                      {org.builderSeats}
                    </td>
                    <td data-num="" className="px-3 py-3 text-right text-foreground">
                      {formatUsd(org.revenueCents)}
                    </td>
                    <td data-num="" className="px-3 py-3 text-right text-muted-foreground">
                      {formatUsd(org.providerCents)}
                    </td>
                    <td
                      data-num=""
                      className={
                        org.marginCents < 0
                          ? "px-3 py-3 text-right font-semibold text-destructive"
                          : "px-3 py-3 text-right font-semibold text-ok"
                      }
                    >
                      {formatUsd(org.marginCents)} ({org.marginPercent}%)
                    </td>
                    <td className="px-5 py-3 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        <Button size="sm" variant="ghost" disabled={busy} onClick={() => onSupportView(org)}>
                          <Eye className="size-3.5" aria-hidden="true" />
                          Support View
                        </Button>
                        {org.suspended ? (
                          <Button size="sm" variant="outline" disabled={busy} onClick={() => onReinstate(org)}>
                            Reinstate
                          </Button>
                        ) : (
                          <Button size="sm" variant="danger" disabled={busy} onClick={() => onSuspend(org)}>
                            Suspend
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

interface KeysTabProps {
  readonly dealKeys: readonly DealKey[];
  readonly busy: boolean;
  readonly onOpenNewKey: () => void;
  readonly onRevokeKey: (code: string) => void;
}

function StaffKeysTab({ dealKeys, busy, onOpenNewKey, onRevokeKey }: KeysTabProps) {
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <span className="text-xs text-muted-foreground">
          {dealKeys.filter((k) => k.status === "Active").length} active deal keys
        </span>
        <Button size="sm" variant="primary" onClick={onOpenNewKey}>
          <Plus className="size-3.5" aria-hidden="true" />
          Issue deal key
        </Button>
      </div>

      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-border bg-muted/40 text-xs text-muted-foreground">
                <th className="px-5 py-2.5 font-medium">Code</th>
                <th className="px-3 py-2.5 font-medium">Terms</th>
                <th className="px-3 py-2.5 text-right font-medium">Uses left</th>
                <th className="px-3 py-2.5 font-medium">Status</th>
                <th className="px-5 py-2.5 text-right font-medium">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {dealKeys.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-5 py-6 text-center text-xs text-muted-foreground">
                    No deal keys issued yet.
                  </td>
                </tr>
              ) : (
                dealKeys.map((key) => (
                  <tr key={key.code}>
                    <td className="px-5 py-3">
                      <div className="flex flex-col">
                        <code className="font-mono text-xs font-semibold text-foreground">{key.code}</code>
                        <span className="text-xs text-muted-foreground">{key.label}</span>
                      </div>
                    </td>
                    <td className="px-3 py-3 text-xs text-muted-foreground">
                      {key.kind === "Unlimited"
                        ? `Free usage up to ${formatUsd(key.allowanceCents, false)}/mo`
                        : `${key.percent}% off plan & markup`}
                    </td>
                    <td data-num="" className="px-3 py-3 text-right text-xs text-foreground">
                      {key.usesLeft} / {key.maxUses}
                    </td>
                    <td className="px-3 py-3">
                      <Badge variant={key.status === "Active" ? "ok" : "secondary"}>{key.status}</Badge>
                    </td>
                    <td className="px-5 py-3 text-right">
                      {key.status === "Active" ? (
                        <Button size="sm" variant="ghost" disabled={busy} onClick={() => onRevokeKey(key.code)}>
                          Revoke
                        </Button>
                      ) : (
                        <span className="text-xs text-muted-foreground">—</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

interface CleanupTabProps {
  readonly events: readonly CleanupSaving[];
  readonly busy: boolean;
  readonly onSweep: () => void;
}

function StaffCleanupTab({ events, busy, onSweep }: CleanupTabProps) {
  const totalCleanupCents = events.reduce((sum, row) => sum + row.savedCents, 0);
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-col">
          <span className="text-sm font-semibold text-foreground">
            Global container reaper · {formatUsd(totalCleanupCents)} saved
          </span>
          <span className="text-xs text-muted-foreground">
            Reaps idle containers across organizations and flags unowned provider resources older than 24h.
          </span>
        </div>
        <Button size="sm" variant="primary" disabled={busy} onClick={onSweep}>
          <RefreshCw className="size-3.5" aria-hidden="true" />
          Run global sweep
        </Button>
      </div>

      <Card className="divide-y divide-border overflow-hidden">
        {events.length === 0 ? (
          <CardContent className="p-5 text-xs text-muted-foreground">
            No cleanup events logged yet. Run a global sweep to inspect idle containers.
          </CardContent>
        ) : (
          events.map((ev) => (
            <div key={ev.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 text-xs">
              <div className="flex flex-col">
                <span className="font-medium text-foreground">{ev.reason}</span>
                <span className="font-mono text-muted-foreground">
                  {ev.containerId} · {ev.ownerEmail} · {formatAgo(ev.cleanedAt)}
                </span>
              </div>
              <span data-num="" className="font-semibold text-ok">
                +{formatUsd(ev.savedCents)} saved
              </span>
            </div>
          ))
        )}
      </Card>
    </div>
  );
}

const ADMIN_TABS = ["organizations", "keys", "cleanup"] as const;

export function AdminScreen({ snapshot, store }: ScreenProps) {
  const [fallbackTab, setFallbackTab] = useState("organizations");
  const [query, setQuery] = useState("");
  const [newKeyOpen, setNewKeyOpen] = useState(false);
  const [keyCode, setKeyCode] = useState("VC-PARTNER-50");
  const [keyLabel, setKeyLabel] = useState("Partner launch key");
  const [keyKind, setKeyKind] = useState<DealKeyKind>("Percent");
  const [keyPercent, setKeyPercent] = useState("50");
  const [keyAllowanceDollars, setKeyAllowanceDollars] = useState("50");
  const [keyMaxUses, setKeyMaxUses] = useState("25");

  const routeSub = snapshot.route.sub;
  const tab =
    routeSub && ADMIN_TABS.includes(routeSub as (typeof ADMIN_TABS)[number])
      ? routeSub
      : fallbackTab;

  if (!snapshot.auth.user?.isStaff) {
    return (
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 p-6">
        <Alert variant="destructive" className="flex items-center gap-2">
          <ShieldAlert className="size-4" aria-hidden="true" />
          Staff Console is restricted to VibeCloud staff accounts.
        </Alert>
        <div>
          <Button variant="primary" onClick={() => store.navigate("projects")}>
            Back to Projects
          </Button>
        </div>
      </div>
    );
  }

  const handleIssueKey = () => {
    const cleanCode = keyCode.trim().toUpperCase();
    const cleanLabel = keyLabel.trim() || "Deal key";
    if (cleanCode.length < 4) return;
    setNewKeyOpen(false);
    void store.issueDealKey({
      code: cleanCode,
      kind: keyKind,
      percent: keyKind === "Percent" ? Math.min(100, Math.max(1, Number.parseInt(keyPercent, 10) || 50)) : 0,
      allowanceCents:
        keyKind === "Unlimited" ? Math.max(500, Math.round((Number.parseFloat(keyAllowanceDollars) || 50) * 100)) : 0,
      label: cleanLabel,
      maxUses: Math.max(1, Number.parseInt(keyMaxUses, 10) || 1),
      expiresAt: null,
    });
  };

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-5 p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold tracking-tight text-foreground">Staff Console</h2>
          <p className="text-xs text-muted-foreground">
            Monitor margin health, issue/revoke Deal Keys, open read-only Support View (audited), and run global
            cleanup sweeps.
          </p>
        </div>
      </div>

      <Tabs
        value={tab}
        onValueChange={(next) => {
          setFallbackTab(next);
          store.navigate("admin", { sub: next });
        }}
        className="flex flex-col gap-4"
      >
        <TabsList className="w-fit">
          <TabsTrigger value="organizations">Organizations</TabsTrigger>
          <TabsTrigger value="keys">Keys</TabsTrigger>
          <TabsTrigger value="cleanup">Cleanup</TabsTrigger>
        </TabsList>

        <TabsContent value="organizations">
          <StaffOrgsTab
            orgs={snapshot.adminOrgs}
            supportViewOrgId={snapshot.auth.supportViewOrgId}
            busy={snapshot.busy}
            query={query}
            onQueryChange={setQuery}
            onSupportView={(org) => {
              void store.enterSupportView(org.orgId);
            }}
            onSuspend={(org) => {
              store.openPasskeyStepUp({
                title: `Suspend ${org.name}`,
                detail: "Stops containers and sessions immediately. Production stays live; members can read and pay.",
                actionLabel: `Suspend ${org.name}`,
                onConfirm: async () => {
                  await store.suspendOrg(org.orgId, "Suspended from Staff Console");
                },
              });
            }}
            onReinstate={(org) => {
              void store.reinstateOrg(org.orgId);
            }}
          />
        </TabsContent>

        <TabsContent value="keys">
          <StaffKeysTab
            dealKeys={snapshot.adminDealKeys}
            busy={snapshot.busy}
            onOpenNewKey={() => setNewKeyOpen(true)}
            onRevokeKey={(code) => {
              void store.revokeDealKey(code);
            }}
          />
        </TabsContent>

        <TabsContent value="cleanup">
          <StaffCleanupTab
            events={snapshot.adminCleanup}
            busy={snapshot.busy}
            onSweep={() => {
              void store.reapGlobalCleanup();
            }}
          />
        </TabsContent>
      </Tabs>

      <NativeDialog
        open={newKeyOpen}
        onOpenChange={setNewKeyOpen}
        title="Issue new deal key"
        description="Percent keys discount plan fee and markup only (never provider cost). Unlimited keys grant monthly provider allowance."
      >
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            handleIssueKey();
          }}
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1">
              <Label htmlFor="admin-key-code">Code</Label>
              <Input
                id="admin-key-code"
                className="font-mono"
                value={keyCode}
                onChange={(event) => setKeyCode(event.target.value)}
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="admin-key-label">Label</Label>
              <Input id="admin-key-label" value={keyLabel} onChange={(event) => setKeyLabel(event.target.value)} />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div className="flex flex-col gap-1">
              <Label htmlFor="admin-key-kind">Kind</Label>
              <Select
                id="admin-key-kind"
                value={keyKind}
                onChange={(event) => setKeyKind(event.target.value as DealKeyKind)}
              >
                <option value="Percent">Percent off</option>
                <option value="Unlimited">Free usage</option>
              </Select>
            </div>
            {keyKind === "Percent" ? (
              <div className="flex flex-col gap-1">
                <Label htmlFor="admin-key-percent">Percent off (1-100)</Label>
                <Input
                  id="admin-key-percent"
                  inputMode="numeric"
                  value={keyPercent}
                  onChange={(event) => setKeyPercent(event.target.value)}
                />
              </div>
            ) : (
              <div className="flex flex-col gap-1">
                <Label htmlFor="admin-key-allowance">Monthly allowance (USD)</Label>
                <Input
                  id="admin-key-allowance"
                  inputMode="decimal"
                  value={keyAllowanceDollars}
                  onChange={(event) => setKeyAllowanceDollars(event.target.value)}
                />
              </div>
            )}
            <div className="flex flex-col gap-1">
              <Label htmlFor="admin-key-uses">Max uses</Label>
              <Input
                id="admin-key-uses"
                inputMode="numeric"
                value={keyMaxUses}
                onChange={(event) => setKeyMaxUses(event.target.value)}
              />
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setNewKeyOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary">
              Issue key
            </Button>
          </div>
        </form>
      </NativeDialog>
    </div>
  );
}
