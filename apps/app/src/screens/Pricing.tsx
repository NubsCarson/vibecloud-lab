import { useState } from "react";
import { BILLING_CONSTANTS, type PriceListRow } from "@repo/contracts";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Separator,
} from "@repo/ui";
import { Check, Download } from "lucide-react";
import { formatUsd } from "../components/shell/format.ts";
import { mayPermission, type ScreenProps } from "../state/store.ts";

interface PresetEstimate {
  readonly id: string;
  readonly name: string;
  readonly cadence: string;
  readonly providerCents: number;
  readonly summary: string;
}

const PRESET_ESTIMATES: readonly PresetEstimate[] = [
  {
    id: "first-version",
    name: "First version",
    cadence: "to build",
    providerCents: 422,
    summary: "60 container hrs · 40 check runs · 20 Apple build min · 5 GB cache",
  },
  {
    id: "small-app",
    name: "Small app",
    cadence: "a month",
    providerCents: 218,
    summary: "1M requests · 1 GB DB · 10 GB R2 files · 1 custom domain",
  },
  {
    id: "busy-app",
    name: "Busy app",
    cadence: "a month",
    providerCents: 4650,
    summary: "50M requests · 8 GB DB · 200 GB R2 files · 1 custom domain",
  },
];

const PUBLIC_PRICE_LIST: readonly PriceListRow[] = [
  { group: "Think", item: "Your agent subscription or API key", unit: "unlimited", providerUsd: 0, via: "Your vendor", ownInference: true },
  { group: "Think", item: "Pay-as-you-go inference (optional)", unit: "vendor list price", providerUsd: null, via: "Provider API" },
  { group: "Build", item: "Machine (4 vCPU, 8 GB)", unit: "per hour", providerUsd: 0.036, via: "Cloud container" },
  { group: "Build", item: "Check machine (8 vCPU, 16 GB)", unit: "per hour", providerUsd: 0.072, via: "Cloud container" },
  { group: "Build", item: "Apple macOS build runner", unit: "per minute", providerUsd: 0.08, via: "Hosted macOS" },
  { group: "Build", item: "Windows build runner", unit: "per minute", providerUsd: 0.008, via: "Hosted Windows" },
  { group: "Build", item: "Turborepo Remote Cache v8", unit: "per GB-month", providerUsd: 0.015, via: "Cloudflare R2" },
  { group: "Run", item: "Worker requests", unit: "per million", providerUsd: 0.3, via: "Cloudflare Workers" },
  { group: "Run", item: "SQLite Durable Object storage", unit: "per GB-month", providerUsd: 0.2, via: "Cloudflare DO" },
  { group: "Run", item: "Custom domain", unit: "per month", providerUsd: 0.1, via: "Cloudflare" },
  { group: "Service", item: "Managed Postgres CPU", unit: "per vCPU-month", providerUsd: 20, via: "Railway" },
  { group: "Service", item: "Managed Postgres Memory", unit: "per GB-month", providerUsd: 10, via: "Railway" },
];

function formatUnitUsd(usd: number): string {
  const str = usd.toFixed(4).replace(/0+$/, "");
  const [whole, dec = ""] = str.split(".");
  return `$${whole}.${dec.padEnd(2, "0")}`;
}

export function PricingScreen({ snapshot, store }: ScreenProps) {
  const [selectedId, setSelectedId] = useState<string>("small-app");
  const preset = PRESET_ESTIMATES.find((item) => item.id === selectedId) ?? PRESET_ESTIMATES[1] ?? {
    id: "small-app",
    name: "Small app",
    cadence: "a month",
    providerCents: 218,
    summary: "1M requests · 1 GB DB · 10 GB R2 files · 1 custom domain",
  };
  const markupCents = Math.floor((preset.providerCents * BILLING_CONSTANTS.MARKUP_PERCENT) / 100);
  const usageTotalCents = preset.providerCents + markupCents;
  const coveredCents = Math.min(usageTotalCents, BILLING_CONSTANTS.INCLUDED_PER_BUILDER_CENTS);
  const netMonthlyCents = BILLING_CONSTANTS.BUILDER_SEAT_CENTS + Math.max(0, usageTotalCents - coveredCents);
  const canOpenBilling = snapshot.auth.authenticated && mayPermission(snapshot, "SeeUsage");

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-8 p-6">
      <div className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">
          Transparent dollar pricing. Zero credits.
        </h1>
        <p className="max-w-2xl text-sm text-muted-foreground">
          Every line on your bill shows the exact provider price and VibeCloud&apos;s flat{" "}
          {BILLING_CONSTANTS.MARKUP_PERCENT}% markup in separate columns. Bring your own coding agent subscription for
          $0 extra. Leave anytime with 1-click export.
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <Card className="flex flex-col justify-between p-6">
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <CardTitle className="text-base">Trial</CardTitle>
              <Badge variant="outline">No card required</Badge>
            </div>
            <div className="flex items-baseline gap-2">
              <span data-num="" className="text-3xl font-semibold text-foreground">
                $5
              </span>
              <span className="text-sm text-muted-foreground">of usage · 30 days</span>
            </div>
            <ul className="flex flex-col gap-1.5 text-sm text-muted-foreground">
              <li className="flex items-center gap-2">
                <Check className="size-4 text-ok" aria-hidden="true" />
                Granted once per verified email address
              </li>
              <li className="flex items-center gap-2">
                <Check className="size-4 text-ok" aria-hidden="true" />
                Connect Claude, Codex, Antigravity, Grok Build, or Muse at $0
              </li>
              <li className="flex items-center gap-2">
                <Check className="size-4 text-ok" aria-hidden="true" />
                Full 10-stage checks, previews, and client review links
              </li>
            </ul>
          </div>
          {!snapshot.auth.authenticated && (
            <div className="mt-5">
              <Button variant="primary" onClick={() => store.navigate("signin")}>
                Start free trial
              </Button>
            </div>
          )}
        </Card>

        <Card className="flex flex-col justify-between p-6">
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <CardTitle className="text-base">Builder</CardTitle>
              <Badge variant="ok">Billing &amp; Reviewer seats $0</Badge>
            </div>
            <div className="flex items-baseline gap-2">
              <span data-num="" className="text-3xl font-semibold text-foreground">
                $15
              </span>
              <span className="text-sm text-muted-foreground">per builder, a month</span>
            </div>
            <ul className="flex flex-col gap-1.5 text-sm text-muted-foreground">
              <li className="flex items-center gap-2">
                <Check className="size-4 text-ok" aria-hidden="true" />
                $5 of shared usage included per builder seat every month
              </li>
              <li className="flex items-center gap-2">
                <Check className="size-4 text-ok" aria-hidden="true" />
                Flat +{BILLING_CONSTANTS.MARKUP_PERCENT}% on hosting and builds (floored to the cent)
              </li>
              <li className="flex items-center gap-2">
                <Check className="size-4 text-ok" aria-hidden="true" />
                +$0 on your own agent subscription or API key
              </li>
              <li className="flex items-center gap-2">
                <Download className="size-4 text-ok" aria-hidden="true" />
                1-click leaving: full git repo, SQL dump, .env.example &amp; alchemy.run.ts
              </li>
            </ul>
          </div>
          <div className="mt-5">
            {canOpenBilling ? (
              <Button variant="outline" onClick={() => store.navigate("usage")}>
                Open Billing
              </Button>
            ) : !snapshot.auth.authenticated ? (
              <Button variant="outline" onClick={() => store.navigate("signin")}>
                Get started
              </Button>
            ) : null}
          </div>
        </Card>
      </div>

      <section className="grid gap-4 lg:grid-cols-2" aria-label="Cost estimator">
        <div className="flex flex-col gap-3">
          <h2 className="text-base font-semibold text-foreground">Estimate your bill</h2>
          <div className="grid gap-2 sm:grid-cols-3">
            {PRESET_ESTIMATES.map((item) => {
              const itemMarkup = Math.floor((item.providerCents * BILLING_CONSTANTS.MARKUP_PERCENT) / 100);
              const itemUsage = item.providerCents + itemMarkup;
              const itemNet =
                BILLING_CONSTANTS.BUILDER_SEAT_CENTS +
                Math.max(0, itemUsage - BILLING_CONSTANTS.INCLUDED_PER_BUILDER_CENTS);
              const active = item.id === preset.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setSelectedId(item.id)}
                  className={
                    active
                      ? "flex cursor-pointer flex-col gap-1 rounded-lg border-2 border-primary bg-card p-3 text-left"
                      : "flex cursor-pointer flex-col gap-1 rounded-lg border border-border bg-card p-3 text-left hover:bg-muted/50"
                  }
                >
                  <span className="text-xs font-medium text-foreground">{item.name}</span>
                  <span data-num="" className="text-lg font-semibold text-foreground">
                    {formatUsd(itemNet)}
                  </span>
                  <span className="text-xs text-muted-foreground">{item.cadence}</span>
                </button>
              );
            })}
          </div>
          <p className="text-xs text-muted-foreground">{preset.summary}</p>
        </div>

        <Card className="p-5">
          <CardHeader className="pb-3">
            <div className="flex items-baseline justify-between">
              <CardTitle>{preset.name} receipt</CardTitle>
              <span data-num="" className="text-2xl font-semibold text-foreground">
                {formatUsd(netMonthlyCents)}
              </span>
            </div>
            <CardDescription>1 builder seat + usage with provider &amp; markup split cleanly.</CardDescription>
          </CardHeader>
          <CardContent className="gap-2 text-sm">
            <div className="flex justify-between">
              <span className="text-muted-foreground">Provider price</span>
              <span data-num="" className="text-foreground">
                {formatUsd(preset.providerCents)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Markup ({BILLING_CONSTANTS.MARKUP_PERCENT}%)</span>
              <span data-num="" className="text-foreground">
                {formatUsd(markupCents)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Included usage credit</span>
              <span data-num="" className="text-ok">
                {formatUsd(-coveredCents)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Builder seat</span>
              <span data-num="" className="text-foreground">
                {formatUsd(BILLING_CONSTANTS.BUILDER_SEAT_CENTS)}
              </span>
            </div>
            <Separator className="my-1" />
            <div className="flex justify-between font-semibold">
              <span className="text-foreground">Total ({preset.cadence})</span>
              <span data-num="" className="text-foreground">
                {formatUsd(netMonthlyCents)}
              </span>
            </div>
          </CardContent>
        </Card>
      </section>

      <Card className="overflow-hidden">
        <CardHeader className="border-b border-border px-5 py-4">
          <CardTitle>Full price list</CardTitle>
          <CardDescription>You pay = provider price + {BILLING_CONSTANTS.MARKUP_PERCENT}% (floored to the cent). Own agent inference is always $0.00.</CardDescription>
        </CardHeader>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-border bg-muted/40 text-xs text-muted-foreground">
                <th className="px-5 py-2.5 font-medium">Item</th>
                <th className="px-3 py-2.5 text-right font-medium">Provider</th>
                <th className="px-3 py-2.5 text-right font-medium">Markup</th>
                <th className="px-5 py-2.5 text-right font-medium">You pay</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {PUBLIC_PRICE_LIST.map((row) => (
                <tr key={`${row.group}-${row.item}`}>
                  <td className="px-5 py-2.5">
                    <div className="flex flex-col">
                      <span className="font-medium text-foreground">{row.item}</span>
                      <span className="text-xs text-muted-foreground">
                        {row.group} · {row.unit} · {row.via}
                      </span>
                    </div>
                  </td>
                  <td data-num="" className="px-3 py-2.5 text-right whitespace-nowrap text-muted-foreground">
                    {row.ownInference
                      ? "Yours"
                      : row.providerUsd === null
                        ? "List price"
                        : formatUnitUsd(row.providerUsd)}
                  </td>
                  <td data-num="" className="px-3 py-2.5 text-right whitespace-nowrap text-muted-foreground">
                    {row.ownInference ? "$0.00" : `+${BILLING_CONSTANTS.MARKUP_PERCENT}%`}
                  </td>
                  <td data-num="" className="px-5 py-2.5 text-right font-medium whitespace-nowrap text-foreground">
                    {row.ownInference
                      ? "$0.00"
                      : row.providerUsd === null
                        ? `List +${BILLING_CONSTANTS.MARKUP_PERCENT}%`
                        : formatUnitUsd(row.providerUsd * (1 + BILLING_CONSTANTS.MARKUP_PERCENT / 100))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
