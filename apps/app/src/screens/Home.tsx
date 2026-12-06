import { ArrowRight, Check, Cloud, Globe, Laptop, Monitor, Smartphone } from "lucide-react";
import type { AgentVendor } from "@repo/contracts";
import { Button, Card, Textarea } from "@repo/ui";
import { vendorShortMark } from "../components/shell/format.ts";
import type { ScreenProps } from "../state/store.ts";

const VENDORS: readonly AgentVendor[] = ["Claude", "Codex", "Antigravity", "Grok Build", "Muse"];

const TARGET_PLATFORMS: ReadonlyArray<{
  readonly name: string;
  readonly icon: "globe" | "phone" | "laptop" | "monitor";
  readonly note?: string;
}> = [
  { name: "Web", icon: "globe", note: "Installable PWA" },
  { name: "iOS", icon: "phone" },
  { name: "Android", icon: "phone" },
  { name: "macOS", icon: "laptop" },
  { name: "Windows", icon: "monitor" },
];

function PlatformIcon({ kind }: { readonly kind: "globe" | "phone" | "laptop" | "monitor" }) {
  if (kind === "phone") return <Smartphone className="size-4 text-muted-foreground" aria-hidden="true" />;
  if (kind === "laptop") return <Laptop className="size-4 text-muted-foreground" aria-hidden="true" />;
  if (kind === "monitor") return <Monitor className="size-4 text-muted-foreground" aria-hidden="true" />;
  return <Globe className="size-4 text-muted-foreground" aria-hidden="true" />;
}

export function HomeScreen({ snapshot, store }: ScreenProps) {
  const { homePrompt, auth, busy } = snapshot;

  const handleStart = () => {
    const clean = homePrompt.trim();
    if (!clean) return;
    if (!auth.authenticated) {
      store.navigate("signin", { params: { mode: "join" } });
      return;
    }
    void store.createProject({
      name: clean.slice(0, 48),
      prompt: clean,
      origin: "Prompted",
    });
  };

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-12 py-4 sm:py-10">
      <section className="mx-auto flex w-full max-w-2xl flex-col gap-5 text-center">
        <h1 className="text-3xl font-semibold tracking-tight text-foreground sm:text-5xl">
          What do you want to build?
        </h1>
        <p className="mx-auto max-w-xl text-sm leading-relaxed text-muted-foreground">
          Bring your existing agent subscription, describe the product, and ship verified apps to
          Web, iOS, Android, macOS, and Windows — zero vendor consoles, dollars-only billing, and
          one-click export whenever you leave.
        </p>

        <form
          data-composer=""
          className="flex flex-col gap-2 rounded-xl border border-input bg-card p-3 text-left shadow-sm focus-within:border-ring"
          onSubmit={(event) => {
            event.preventDefault();
            handleStart();
          }}
        >
          <Textarea
            aria-label="What do you want to build?"
            placeholder="A booking page for my yoga studio with class passes and live attendance"
            rows={3}
            value={homePrompt}
            onChange={(event) => store.setHomePrompt(event.target.value)}
            className="border-none bg-transparent p-1 text-base shadow-none focus-visible:outline-none"
          />
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2">
            <span className="text-xs text-muted-foreground">
              $5 of usage for 30 days, no card required
            </span>
            <Button
              type="submit"
              variant="primary"
              size="md"
              loading={busy}
              disabled={homePrompt.trim().length === 0}
            >
              <span>Start</span>
              <ArrowRight className="size-4" aria-hidden="true" />
            </Button>
          </div>
        </form>

        <div className="flex flex-wrap items-center justify-center gap-2">
          <Button
            variant="outline"
            size="sm"
            loading={busy}
            onClick={() => void store.startDemoSession()}
          >
            Enter Tidewater Studio Sandbox
          </Button>
          <Button variant="ghost" size="sm" onClick={() => store.navigate("review", { token: "astoria-7fk2" })}>
            Preview zero-account Client Review link
          </Button>
        </div>
      </section>

      <section
        aria-label="From your agent or the browser to every platform"
        className="grid grid-cols-1 items-center gap-6 rounded-xl border border-border bg-card p-6 sm:grid-cols-3"
      >
        <ul aria-label="Connected agents" className="flex flex-col gap-2">
          {VENDORS.map((vendor) => (
            <li key={vendor} className="flex items-center justify-between sm:justify-end">
              <button
                type="button"
                onClick={() => store.navigate("connect", { params: { agent: vendor } })}
                className="inline-flex cursor-pointer items-center gap-2 text-sm text-foreground hover:text-brand"
              >
                <span>{vendor}</span>
                <span className="inline-flex size-6 items-center justify-center rounded-md bg-muted font-mono text-xs font-semibold">
                  {vendorShortMark(vendor)}
                </span>
              </button>
            </li>
          ))}
          <li className="flex items-center justify-between text-sm text-muted-foreground sm:justify-end">
            <span className="inline-flex items-center gap-2">
              <span>Browser</span>
              <Globe className="size-4" aria-hidden="true" />
            </span>
          </li>
        </ul>

        <div className="flex flex-col items-center gap-2 text-center">
          <div className="inline-flex size-16 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-sm">
            <Cloud className="size-7" aria-hidden="true" />
          </div>
          <span className="text-xs font-semibold text-foreground">VibeCloud</span>
          <span className="text-xs text-muted-foreground">
            Specs · Proofs · Previews · Hosting
          </span>
        </div>

        <ul aria-label="Target platforms" className="flex flex-col gap-2">
          {TARGET_PLATFORMS.map((target) => (
            <li key={target.name} className="flex items-center gap-2 text-sm text-foreground">
              <PlatformIcon kind={target.icon} />
              <span>{target.name}</span>
              {target.note && (
                <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                  <Check className="size-3 text-ok" aria-hidden="true" />
                  <span>{target.note}</span>
                </span>
              )}
            </li>
          ))}
        </ul>
      </section>

      <button
        type="button"
        onClick={() => store.navigate("pricing")}
        aria-label="Pricing overview: $15 per builder a month, +20% on hosting and builds, +$0 on your agent"
        className="grid w-full cursor-pointer grid-cols-1 gap-4 rounded-xl border border-border bg-card p-6 text-left transition-colors hover:border-input sm:grid-cols-3"
      >
        <div className="flex flex-col gap-1">
          <span className="text-2xl font-semibold tracking-tight text-foreground" data-num="">
            $15
          </span>
          <span className="text-xs text-muted-foreground">
            per builder, a month ($5 included usage)
          </span>
        </div>
        <div className="flex flex-col gap-1">
          <span className="text-2xl font-semibold tracking-tight text-foreground" data-num="">
            +20%
          </span>
          <span className="text-xs text-muted-foreground">
            flat markup on hosting &amp; builds, always shown separately
          </span>
        </div>
        <div className="flex flex-col gap-1">
          <span className="text-2xl font-semibold tracking-tight text-foreground" data-num="">
            +$0
          </span>
          <span className="text-xs text-muted-foreground">
            on your own agent subscription or API key
          </span>
        </div>
      </button>

      <Card className="flex-row flex-wrap items-center justify-between gap-3 p-4 text-xs text-muted-foreground">
        <span>
          Zero credits. Real integer cents. Leave anytime with full git repo, production SQL dump,
          self-contained <span className="font-mono">alchemy.run.ts</span>, and{" "}
          <span className="font-mono">.env.example</span>.
        </span>
        <button
          type="button"
          onClick={() => store.navigate("pricing")}
          className="cursor-pointer font-medium text-brand hover:underline"
        >
          See full price list
        </button>
      </Card>
    </div>
  );
}
