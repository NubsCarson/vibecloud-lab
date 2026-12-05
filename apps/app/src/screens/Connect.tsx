import { useState } from "react";
import { Check, Copy, Terminal } from "lucide-react";
import type { AgentVendor } from "@repo/contracts";
import { Alert, Badge, Button, Card, Input, Label } from "@repo/ui";
import { vendorShortMark } from "../components/shell/format.ts";
import type { ScreenProps } from "../state/store.ts";

const VENDORS: readonly AgentVendor[] = ["Claude", "Codex", "Antigravity", "Grok Build", "Muse"];

function vendorSlug(vendor: AgentVendor): string {
  return vendor.toLowerCase().replace(/\s+/g, "-");
}

export function ConnectScreen({ snapshot, store }: ScreenProps) {
  const initialVendor =
    VENDORS.find(
      (v) =>
        v.toLowerCase() === (snapshot.route.params.agent ?? "").toLowerCase() ||
        vendorSlug(v) === (snapshot.route.params.agent ?? "").toLowerCase(),
    ) ?? "Claude";

  const [vendor, setVendor] = useState<AgentVendor>(initialVendor);
  const [userCode, setUserCode] = useState("VIBE-4821");
  const [copied, setCopied] = useState(false);
  const [confirmedMsg, setConfirmedMsg] = useState<string | null>(null);

  const cliCommand = `pnpm cli connect ${vendorSlug(vendor)}`;

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-6 py-4 sm:py-8">
      <div className="flex flex-col gap-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">Use your agent</h1>
          <Badge variant="ok">+$0 VibeCloud fee</Badge>
        </div>
        <p className="text-xs leading-relaxed text-muted-foreground">
          Connect your existing subscription via a 15-minute device code. VibeCloud never stores
          your vendor login credentials and never sends keep-alive prompts.
        </p>
      </div>

      <div role="radiogroup" aria-label="Choose agent vendor" className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        {VENDORS.map((item) => {
          const selected = vendor === item;
          return (
            <button
              key={item}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => {
                setVendor(item);
                setConfirmedMsg(null);
              }}
              className={
                selected
                  ? "flex cursor-pointer flex-col items-center gap-1.5 rounded-lg border border-brand bg-card p-3 text-xs font-medium text-foreground shadow-sm"
                  : "flex cursor-pointer flex-col items-center gap-1.5 rounded-lg border border-border bg-card p-3 text-xs text-muted-foreground hover:border-input hover:text-foreground"
              }
            >
              <span className="inline-flex size-7 items-center justify-center rounded-md bg-muted font-mono text-xs font-semibold text-foreground">
                {vendorShortMark(item)}
              </span>
              <span className="truncate">{item}</span>
            </button>
          );
        })}
      </div>

      <Card className="gap-4 p-5">
        <div className="flex flex-col gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
            <Terminal className="size-4 text-muted-foreground" aria-hidden="true" />
            <span>1. Run in your terminal</span>
          </div>
          <div className="flex items-center justify-between gap-2 rounded-md border border-border bg-muted px-3 py-2 font-mono text-xs text-foreground">
            <code className="truncate">{cliCommand}</code>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
                  void navigator.clipboard.writeText(cliCommand).catch(() => undefined);
                }
                setCopied(true);
              }}
            >
              {copied ? (
                <Check className="size-3.5 text-ok" aria-hidden="true" />
              ) : (
                <Copy className="size-3.5" aria-hidden="true" />
              )}
              <span>{copied ? "Copied" : "Copy"}</span>
            </Button>
          </div>
        </div>

        <form
          className="flex flex-col gap-3 border-t border-border pt-4"
          onSubmit={(event) => {
            event.preventDefault();
            const clean = userCode.trim().toUpperCase();
            if (!clean) return;
            void store.confirmDeviceCode(clean, vendor).then((res) => {
              if (res.ok) setConfirmedMsg(res.message);
            });
          }}
        >
          <Label htmlFor="connect-device-code">2. Enter the 8-character device code</Label>
          <div className="flex flex-wrap items-center gap-2">
            <Input
              id="connect-device-code"
              value={userCode}
              onChange={(event) => setUserCode(event.target.value)}
              placeholder="XXXX-XXXX"
              className="max-w-52 font-mono uppercase"
            />
            <Button type="submit" variant="primary" size="md" loading={snapshot.busy}>
              Confirm {vendor}
            </Button>
          </div>
        </form>

        {confirmedMsg && (
          <Alert variant="ok">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span>{confirmedMsg}</span>
              <Button variant="outline" size="sm" onClick={() => store.navigate("projects")}>
                Open Projects
              </Button>
            </div>
          </Alert>
        )}
      </Card>
    </div>
  );
}
