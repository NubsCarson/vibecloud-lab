import { useState } from "react";
import {
  AGENT_VENDOR_VALUES,
  AGENT_WAY_VALUES,
  type AgentVendor,
  type AgentWay,
  type ConnectedAgent,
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
  Select,
  StatusDot,
} from "@repo/ui";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { formatUsd, vendorShortMark } from "../components/shell/format.ts";
import type { ScreenProps } from "../state/store.ts";

const WAY_LABELS: Readonly<Record<AgentWay, { readonly name: string; readonly billingNote: string }>> = {
  local: {
    name: "Your computer",
    billingNote: "$0 VibeCloud markup — runs on your own subscription",
  },
  box: {
    name: "Your cloud box",
    billingNote: "$0 inference markup — cloud container billed while awake",
  },
  key: {
    name: "Your API key",
    billingNote: "$0 VibeCloud markup — billed directly by your vendor",
  },
  metered: {
    name: "Pay as you go",
    billingNote: "Vendor list price + 20% markup up to your personal monthly limit",
  },
};

function formatResetWindow(resetsMin: number): string {
  if (resetsMin < 60) return `${Math.max(1, Math.round(resetsMin))}m`;
  const hrs = Math.floor(resetsMin / 60);
  if (hrs < 24) return `${hrs}h ${Math.round(resetsMin % 60)}m`;
  return `${Math.floor(hrs / 24)}d ${hrs % 24}h`;
}

function windowTone(ratio: number): "default" | "warn" | "destructive" {
  if (ratio >= 1) return "destructive";
  if (ratio >= 0.75) return "warn";
  return "default";
}

interface AgentRowProps {
  readonly agent: ConnectedAgent;
  readonly index: number;
  readonly total: number;
  readonly suspended: boolean;
  readonly busy: boolean;
  readonly onMove: (dir: -1 | 1) => void;
  readonly onEditCap: () => void;
  readonly onDisconnect: () => void;
}

function AgentRow({
  agent,
  index,
  total,
  suspended,
  busy,
  onMove,
  onEditCap,
  onDisconnect,
}: AgentRowProps) {
  const wayInfo = WAY_LABELS[agent.way];
  const isZeroBilling = agent.way !== "metered";

  return (
    <li className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex min-w-0 items-center gap-3">
        <div className="flex size-9 shrink-0 items-center justify-center rounded-md border border-border bg-muted font-mono text-xs font-semibold text-foreground">
          {vendorShortMark(agent.vendor)}
        </div>
        <div className="flex min-w-0 flex-col gap-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="truncate text-sm font-semibold text-foreground">{agent.label}</span>
            <Badge variant={isZeroBilling ? "ok" : "secondary"}>
              {isZeroBilling ? "$0 VibeCloud billing" : "PAYG +20%"}
            </Badge>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <StatusDot tone={agent.active ? "ok" : "off"} label={agent.active ? "Active" : "Paused"} />
            <span>{agent.vendor}</span>
            <span>·</span>
            <span>
              {wayInfo.name} ({agent.deviceName}
              {agent.keyLast4 ? ` · ••••${agent.keyLast4}` : ""})
            </span>
          </div>
        </div>
      </div>

      <div className="flex flex-col gap-2 sm:w-64">
        {agent.windows.length > 0 ? (
          agent.windows.map((win) => (
            <div key={win.name} className="flex flex-col gap-1">
              <div className="flex items-center justify-between text-xs">
                <span className="text-muted-foreground">{win.name}</span>
                <span data-num="" className="text-foreground">
                  {Math.round(win.usedRatio * 100)}% · resets {formatResetWindow(win.resetsMin)}
                </span>
              </div>
              <Progress
                value={Math.round(win.usedRatio * 100)}
                max={100}
                tone={windowTone(win.usedRatio)}
                aria-label={`${agent.label} ${win.name} usage`}
              />
            </div>
          ))
        ) : (
          <div className="flex flex-col gap-1">
            <div className="flex items-center justify-between text-xs">
              <span className="text-muted-foreground">Personal monthly limit</span>
              <span data-num="" className="text-foreground">
                {formatUsd(agent.keySpendCents)} / {formatUsd(agent.keyCapCents, false)}
              </span>
            </div>
            <Progress
              value={agent.keySpendCents}
              max={Math.max(1, agent.keyCapCents)}
              tone={windowTone(agent.keyCapCents > 0 ? agent.keySpendCents / agent.keyCapCents : 0)}
              aria-label={`${agent.label} monthly limit`}
            />
          </div>
        )}
      </div>

      <div className="flex items-center justify-end gap-1">
        {(agent.way === "key" || agent.way === "metered") && !suspended && (
          <Button size="sm" variant="ghost" disabled={busy} onClick={onEditCap}>
            Limit
          </Button>
        )}
        <Button
          size="icon"
          variant="ghost"
          aria-label={`Move ${agent.label} up`}
          disabled={suspended || busy || index === 0}
          onClick={() => onMove(-1)}
        >
          <ArrowUp className="size-3.5" aria-hidden="true" />
        </Button>
        <Button
          size="icon"
          variant="ghost"
          aria-label={`Move ${agent.label} down`}
          disabled={suspended || busy || index === total - 1}
          onClick={() => onMove(1)}
        >
          <ArrowDown className="size-3.5" aria-hidden="true" />
        </Button>
        <Button
          size="icon"
          variant="ghost"
          aria-label={`Disconnect ${agent.label}`}
          disabled={suspended || busy}
          onClick={onDisconnect}
        >
          <Trash2 className="size-3.5 text-destructive" aria-hidden="true" />
        </Button>
      </div>
    </li>
  );
}

export function AgentsScreen({ snapshot, store }: ScreenProps) {
  const [addOpen, setAddOpen] = useState(false);
  const [vendor, setVendor] = useState<AgentVendor>("Claude");
  const [way, setWay] = useState<AgentWay>("local");
  const [label, setLabel] = useState("Claude Max");
  const [deviceName, setDeviceName] = useState("MacBook Pro");
  const [capDollars, setCapDollars] = useState("25");
  const [capEditAgent, setCapEditAgent] = useState<ConnectedAgent | null>(null);
  const [capEditDollars, setCapEditDollars] = useState("25");

  const suspended = Boolean(snapshot.org?.suspended);
  const ordered = [...snapshot.agents].sort((a, b) => a.failoverOrder - b.failoverOrder);

  const handleMove = (index: number, dir: -1 | 1) => {
    const current = ordered[index];
    const target = ordered[index + dir];
    if (!current || !target) return;
    void store.updateAgent(current.id, { failoverOrder: target.failoverOrder });
  };

  const handleConnect = () => {
    const trimmed = label.trim() || `${vendor} (${WAY_LABELS[way].name})`;
    const parsedCap = Math.max(100, Math.round((Number.parseFloat(capDollars) || 25) * 100));
    setAddOpen(false);
    void store.connectAgent({
      vendor,
      way,
      label: trimmed,
      deviceName: deviceName.trim() || (way === "box" ? "Cloud box" : "Workstation"),
      ...(way === "key" || way === "metered" ? { keyCapCents: parsedCap } : {}),
    });
  };

  const handleSaveCap = () => {
    if (!capEditAgent) return;
    const nextCapCents = Math.max(100, Math.round((Number.parseFloat(capEditDollars) || 25) * 100));
    const targetId = capEditAgent.id;
    setCapEditAgent(null);
    void store.updateAgent(targetId, { keyCapCents: nextCapCents });
  };

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-5 p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold tracking-tight text-foreground">Your agents &amp; failover order</h2>
          <p className="text-xs text-muted-foreground">
            VibeCloud never stores your subscription logins. Own subscriptions and API keys incur $0 VibeCloud inference
            fees.
          </p>
        </div>
        {!suspended && (
          <Button variant="primary" size="sm" onClick={() => setAddOpen(true)}>
            <Plus className="size-3.5" aria-hidden="true" />
            Add an account
          </Button>
        )}
      </div>

      <Alert variant="info" className="text-xs">
        When an agent hits a rate-limit window, running turns finish uninterrupted and new work fails over in your
        order below. Switching to a second subscription of the same vendor always asks for your confirmation first.
      </Alert>

      <Card className="overflow-hidden">
        <CardHeader className="border-b border-border px-5 py-3">
          <CardTitle>Failover chain ({ordered.length})</CardTitle>
          <CardDescription>
            Supported vendors: {AGENT_VENDOR_VALUES.join(" · ")}
          </CardDescription>
        </CardHeader>
        {ordered.length === 0 ? (
          <CardContent className="p-6 text-sm text-muted-foreground">
            No agent accounts connected yet. Connect Claude, Codex, Antigravity, Grok Build, or Muse to start building.
          </CardContent>
        ) : (
          <ol className="divide-y divide-border" aria-label="Agent failover order">
            {ordered.map((agent, idx) => (
              <AgentRow
                key={agent.id}
                agent={agent}
                index={idx}
                total={ordered.length}
                suspended={suspended}
                busy={snapshot.busy}
                onMove={(dir) => handleMove(idx, dir)}
                onEditCap={() => {
                  setCapEditAgent(agent);
                  setCapEditDollars(String(Math.round(agent.keyCapCents / 100)));
                }}
                onDisconnect={() => {
                  void store.disconnectAgent(agent.id);
                }}
              />
            ))}
          </ol>
        )}
      </Card>

      <NativeDialog
        open={addOpen}
        onOpenChange={setAddOpen}
        title="Connect an agent account"
        description="Bring your own Claude, Codex, Antigravity, Grok Build, or Muse subscription ($0 VibeCloud billing) or set an optional PAYG limit."
      >
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            handleConnect();
          }}
        >
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="agent-vendor-select">Vendor</Label>
            <Select
              id="agent-vendor-select"
              value={vendor}
              onChange={(event) => {
                const next = event.target.value as AgentVendor;
                setVendor(next);
                setLabel(next);
              }}
            >
              {AGENT_VENDOR_VALUES.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </Select>
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="agent-way-select">How it runs</Label>
            <Select
              id="agent-way-select"
              value={way}
              onChange={(event) => setWay(event.target.value as AgentWay)}
            >
              {AGENT_WAY_VALUES.map((item) => (
                <option key={item} value={item}>
                  {WAY_LABELS[item].name} — {WAY_LABELS[item].billingNote}
                </option>
              ))}
            </Select>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="agent-label-input">Label</Label>
              <Input
                id="agent-label-input"
                value={label}
                onChange={(event) => setLabel(event.target.value)}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="agent-device-input">Device / location</Label>
              <Input
                id="agent-device-input"
                value={deviceName}
                onChange={(event) => setDeviceName(event.target.value)}
              />
            </div>
          </div>

          {(way === "key" || way === "metered") && (
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="agent-cap-input">Personal monthly limit (USD)</Label>
              <Input
                id="agent-cap-input"
                inputMode="decimal"
                value={capDollars}
                onChange={(event) => setCapDollars(event.target.value)}
              />
            </div>
          )}

          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setAddOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={snapshot.busy}>
              Connect {vendor}
            </Button>
          </div>
        </form>
      </NativeDialog>

      <NativeDialog
        open={capEditAgent !== null}
        onOpenChange={(open) => {
          if (!open) setCapEditAgent(null);
        }}
        title={capEditAgent ? `Monthly limit · ${capEditAgent.label}` : "Monthly limit"}
        description="Work stops on this key or PAYG account once your personal monthly cap is reached."
      >
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            handleSaveCap();
          }}
        >
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="agent-edit-cap-input">Personal monthly cap (USD)</Label>
            <Input
              id="agent-edit-cap-input"
              inputMode="decimal"
              value={capEditDollars}
              onChange={(event) => setCapEditDollars(event.target.value)}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setCapEditAgent(null)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary">
              Save limit
            </Button>
          </div>
        </form>
      </NativeDialog>
    </div>
  );
}
