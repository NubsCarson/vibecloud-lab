import { useState } from "react";
import type { ApprovalKind, NotificationChannel, NotificationPrefs } from "@repo/contracts";
import {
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
  Select,
  Switch,
} from "@repo/ui";
import { Bell, KeyRound, Laptop, Lock, Plus, Shield } from "lucide-react";
import { formatAgo, formatUsd } from "../components/shell/format.ts";
import type { ScreenProps, ThemePreference } from "../state/store.ts";

const HOURS = Array.from({ length: 24 }, (_, idx) => `${String(idx).padStart(2, "0")}:00`);

const LOCKED_APPROVALS: readonly { readonly kind: ApprovalKind; readonly label: string }[] = [
  { kind: "ProductionDeploy", label: "Production deploys" },
  { kind: "DatabaseRestore", label: "Database restores" },
  { kind: "StoreSubmission", label: "App Store & Play submissions" },
];

const CONFIGURABLE_APPROVALS: readonly { readonly kind: ApprovalKind; readonly label: string }[] = [
  { kind: "DesktopRelease", label: "Desktop releases" },
  { kind: "Deletion", label: "Project or organization deletions" },
  { kind: "EditSecrets", label: "Encrypted secret changes" },
  { kind: "SecondAccountSwitch", label: "Switching to a second same-vendor agent account" },
];

const DEFAULT_PREFS: NotificationPrefs = {
  userId: "" as NotificationPrefs["userId"],
  channels: [
    { channel: "Push", paired: false, targetAddress: null },
    { channel: "Telegram", paired: false, targetAddress: null },
    { channel: "Email", paired: true, targetAddress: null },
  ],
  quietHoursEnabled: false,
  quietHoursStart: "22:00",
  quietHoursEnd: "08:00",
  urgentKinds: ["ProductionDeploy", "SpendOverLimit"],
  passkeyKinds: [
    "ProductionDeploy",
    "DatabaseRestore",
    "StoreSubmission",
    "DesktopRelease",
    "Deletion",
    "EditSecrets",
    "SpendOverLimit",
  ],
  spendApprovalThresholdCents: 500,
};

interface PasskeysSectionProps {
  readonly snapshot: ScreenProps["snapshot"];
  readonly store: ScreenProps["store"];
  readonly onOpenAddPasskey: () => void;
}

function PasskeysAndDevicesSection({ snapshot, store, onOpenAddPasskey }: PasskeysSectionProps) {
  return (
    <section className="flex flex-col gap-3" aria-label="Passkeys and devices">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
          <KeyRound className="size-4" aria-hidden="true" />
          Passkeys ({snapshot.auth.passkeys.length})
        </div>
        <Button size="sm" variant="primary" onClick={onOpenAddPasskey}>
          <Plus className="size-3.5" aria-hidden="true" />
          Add passkey
        </Button>
      </div>

      <Card className="divide-y divide-border overflow-hidden">
        {snapshot.auth.passkeys.length === 0 ? (
          <CardContent className="p-5 text-xs text-muted-foreground">
            No passkeys registered yet. Add one to approve production deploys, restores, and store submissions.
          </CardContent>
        ) : (
          snapshot.auth.passkeys.map((pk) => (
            <div key={pk.id} className="flex items-center justify-between gap-2 px-5 py-3 text-sm">
              <div className="flex flex-col">
                <span className="font-medium text-foreground">{pk.label}</span>
                <span className="font-mono text-xs text-muted-foreground">
                  {pk.credId} · added {formatAgo(pk.createdAt)}
                </span>
              </div>
              <Badge variant="ok">Active</Badge>
            </div>
          ))
        )}
      </Card>

      <Card className="divide-y divide-border overflow-hidden">
        <CardHeader className="px-5 py-3">
          <div className="flex items-center gap-2">
            <Laptop className="size-4" aria-hidden="true" />
            <CardTitle>Paired devices &amp; sessions</CardTitle>
          </div>
        </CardHeader>
        {snapshot.sessions.length === 0 ? (
          <CardContent className="p-5 text-xs text-muted-foreground">Current browser session active.</CardContent>
        ) : (
          snapshot.sessions.map((session) => (
            <div key={session.id} className="flex items-center justify-between gap-2 px-5 py-3 text-sm">
              <div className="flex flex-col">
                <span className="font-medium text-foreground">{session.deviceLabel}</span>
                <span className="text-xs text-muted-foreground">
                  {session.current ? "This device" : `Expires ${new Date(session.expiresAt).toLocaleDateString()}`}
                </span>
              </div>
              {session.current ? (
                <Button size="sm" variant="ghost" onClick={() => void store.logout()}>
                  Sign out
                </Button>
              ) : (
                <Badge variant="outline">Active</Badge>
              )}
            </div>
          ))
        )}
      </Card>
    </section>
  );
}

interface NotificationsSectionProps {
  readonly prefs: NotificationPrefs;
  readonly userEmail: string | null;
  readonly store: ScreenProps["store"];
  readonly onPair: (channel: NotificationChannel, currentAddress: string | null) => void;
}

function NotificationsSection({ prefs, userEmail, store, onPair }: NotificationsSectionProps) {
  return (
    <section className="flex flex-col gap-3" aria-label="Notifications and quiet hours">
      <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
        <Bell className="size-4" aria-hidden="true" />
        Notification channels &amp; quiet hours
      </div>

      <Card className="divide-y divide-border overflow-hidden">
        {prefs.channels.map((ch) => (
          <div key={ch.channel} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5">
            <div className="flex flex-col">
              <span className="text-sm font-medium text-foreground">{ch.channel}</span>
              <span className="text-xs text-muted-foreground">
                {ch.paired ? (ch.targetAddress ?? userEmail ?? "Paired") : "Not paired yet (10m one-time code)"}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <Badge variant={ch.paired ? "ok" : "outline"}>{ch.paired ? "Paired" : "Off"}</Badge>
              <Button size="sm" variant="outline" onClick={() => onPair(ch.channel, ch.targetAddress)}>
                {ch.paired ? "Update" : "Pair"}
              </Button>
            </div>
          </div>
        ))}

        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5">
          <div className="flex flex-col">
            <span className="text-sm font-medium text-foreground">Quiet hours</span>
            <span className="text-xs text-muted-foreground">
              Hold non-urgent notifications during quiet hours; urgent wallet/cap alerts still deliver.
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {prefs.quietHoursEnabled && (
              <>
                <Select
                  aria-label="Quiet hours start"
                  className="h-8 w-24 text-xs"
                  value={prefs.quietHoursStart}
                  onChange={(event) => void store.updatePrefs({ quietHoursStart: event.target.value })}
                >
                  {HOURS.map((h) => (
                    <option key={h} value={h}>
                      {h}
                    </option>
                  ))}
                </Select>
                <span className="text-xs text-muted-foreground">to</span>
                <Select
                  aria-label="Quiet hours end"
                  className="h-8 w-24 text-xs"
                  value={prefs.quietHoursEnd}
                  onChange={(event) => void store.updatePrefs({ quietHoursEnd: event.target.value })}
                >
                  {HOURS.map((h) => (
                    <option key={h} value={h}>
                      {h}
                    </option>
                  ))}
                </Select>
              </>
            )}
            <Switch
              aria-label="Quiet hours"
              checked={prefs.quietHoursEnabled}
              onCheckedChange={(checked) => void store.updatePrefs({ quietHoursEnabled: checked })}
            />
          </div>
        </div>
      </Card>
    </section>
  );
}

interface ApprovalMatrixSectionProps {
  readonly prefs: NotificationPrefs;
  readonly busy: boolean;
  readonly spendDollars: string;
  readonly onSpendDollarsChange: (next: string) => void;
  readonly onToggleKind: (kind: ApprovalKind, checked: boolean) => void;
  readonly onSaveSpend: () => void;
}

function ApprovalMatrixSection({
  prefs,
  busy,
  spendDollars,
  onSpendDollarsChange,
  onToggleKind,
  onSaveSpend,
}: ApprovalMatrixSectionProps) {
  return (
    <section className="flex flex-col gap-3" aria-label="Ask me first approval matrix">
      <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
        <Shield className="size-4" aria-hidden="true" />
        Ask me first (Passkey approval matrix)
      </div>

      <Card className="divide-y divide-border overflow-hidden">
        {LOCKED_APPROVALS.map((row) => (
          <div key={row.kind} className="flex items-center justify-between gap-3 px-5 py-3">
            <span className="text-sm text-foreground">{row.label}</span>
            <Badge variant="outline">
              <Lock className="size-3" aria-hidden="true" />
              Always
            </Badge>
          </div>
        ))}

        {CONFIGURABLE_APPROVALS.map((row) => (
          <div key={row.kind} className="flex items-center justify-between gap-3 px-5 py-3">
            <span className="text-sm text-foreground">{row.label}</span>
            <Switch
              aria-label={`Ask first for ${row.label}`}
              checked={prefs.passkeyKinds.includes(row.kind)}
              disabled={busy}
              onCheckedChange={(checked) => onToggleKind(row.kind, checked)}
            />
          </div>
        ))}

        <form
          className="flex flex-wrap items-center justify-between gap-3 px-5 py-3"
          onSubmit={(event) => {
            event.preventDefault();
            onSaveSpend();
          }}
        >
          <div className="flex flex-col">
            <Label htmlFor="prefs-spend-threshold">Any spend over (USD)</Label>
            <span className="text-xs text-muted-foreground">
              Current threshold: {formatUsd(prefs.spendApprovalThresholdCents, false)}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <Input
              id="prefs-spend-threshold"
              className="h-8 w-24 text-right"
              inputMode="decimal"
              value={spendDollars}
              onChange={(event) => onSpendDollarsChange(event.target.value)}
            />
            <Button type="submit" size="sm" variant="outline" disabled={busy}>
              Save
            </Button>
          </div>
        </form>
      </Card>
    </section>
  );
}

export function PrefsScreen({ snapshot, store }: ScreenProps) {
  const prefs = snapshot.prefs ?? DEFAULT_PREFS;
  const [passkeyOpen, setPasskeyOpen] = useState(false);
  const [passkeyLabel, setPasskeyLabel] = useState("MacBook Pro Touch ID");
  const [pairChannelTarget, setPairChannelTarget] = useState<NotificationChannel | null>(null);
  const [pairAddress, setPairAddress] = useState("");
  const [spendDollars, setSpendDollars] = useState(String(prefs.spendApprovalThresholdCents / 100));

  const togglePasskeyKind = (kind: ApprovalKind, checked: boolean) => {
    const existing = new Set(prefs.passkeyKinds);
    if (checked) {
      existing.add(kind);
    } else {
      existing.delete(kind);
    }
    void store.updatePrefs({ passkeyKinds: [...existing] });
  };

  const handleSaveSpendThreshold = () => {
    const parsed = Number.parseFloat(spendDollars);
    if (!Number.isFinite(parsed) || parsed < 0) return;
    void store.updatePrefs({ spendApprovalThresholdCents: Math.round(parsed * 100) });
  };

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-6 p-6">
      <div>
        <h2 className="text-lg font-semibold tracking-tight text-foreground">Account preferences</h2>
        <p className="text-xs text-muted-foreground">
          Passkeys, paired devices, notification channels, quiet hours, and your Ask-me-first approval matrix.
        </p>
      </div>

      <PasskeysAndDevicesSection snapshot={snapshot} store={store} onOpenAddPasskey={() => setPasskeyOpen(true)} />

      <NotificationsSection
        prefs={prefs}
        userEmail={snapshot.auth.user?.email ?? null}
        store={store}
        onPair={(channel, currentAddress) => {
          setPairChannelTarget(channel);
          setPairAddress(currentAddress ?? "");
        }}
      />

      <ApprovalMatrixSection
        prefs={prefs}
        busy={snapshot.busy}
        spendDollars={spendDollars}
        onSpendDollarsChange={setSpendDollars}
        onToggleKind={togglePasskeyKind}
        onSaveSpend={handleSaveSpendThreshold}
      />

      <Card className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
        <div>
          <CardTitle>Appearance</CardTitle>
          <CardDescription>Choose light, dark, or match your system preference.</CardDescription>
        </div>
        <div className="flex items-center gap-1 rounded-lg bg-muted p-1">
          {(["system", "light", "dark"] as readonly ThemePreference[]).map((mode) => (
            <Button
              key={mode}
              size="sm"
              variant={snapshot.theme === mode ? "primary" : "ghost"}
              onClick={() => store.setTheme(mode)}
            >
              {mode[0]?.toUpperCase()}
              {mode.slice(1)}
            </Button>
          ))}
        </div>
      </Card>

      <NativeDialog
        open={passkeyOpen}
        onOpenChange={setPasskeyOpen}
        title="Register a passkey"
        description="Passkeys sign in and confirm production deploys, restores, and high-value spend."
      >
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (!passkeyLabel.trim()) return;
            const nextLabel = passkeyLabel.trim();
            setPasskeyOpen(false);
            void store.registerPasskey(nextLabel);
          }}
        >
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="prefs-passkey-label">Passkey label</Label>
            <Input
              id="prefs-passkey-label"
              value={passkeyLabel}
              onChange={(event) => setPasskeyLabel(event.target.value)}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setPasskeyOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={!passkeyLabel.trim()}>
              Create passkey
            </Button>
          </div>
        </form>
      </NativeDialog>

      <NativeDialog
        open={pairChannelTarget !== null}
        onOpenChange={(open) => {
          if (!open) setPairChannelTarget(null);
        }}
        title={pairChannelTarget ? `Pair ${pairChannelTarget}` : "Pair channel"}
        description="Deliver approvals and questions where you work. Risky actions still require passkey sign-off in a session."
      >
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (!pairChannelTarget || !pairAddress.trim()) return;
            const ch = pairChannelTarget;
            const addr = pairAddress.trim();
            setPairChannelTarget(null);
            void store.pairChannel(ch, addr);
          }}
        >
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="prefs-pair-address">Target handle / device / email</Label>
            <Input
              id="prefs-pair-address"
              placeholder={
                pairChannelTarget === "Telegram"
                  ? "@handle"
                  : pairChannelTarget === "Push"
                    ? "iPhone 16 Pro"
                    : "you@company.com"
              }
              value={pairAddress}
              onChange={(event) => setPairAddress(event.target.value)}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setPairChannelTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={!pairAddress.trim()}>
              Confirm pairing
            </Button>
          </div>
        </form>
      </NativeDialog>
    </div>
  );
}
