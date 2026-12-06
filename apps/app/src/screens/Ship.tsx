import { useState } from "react";
import {
  CheckCircle2,
  Database,
  Download,
  ExternalLink,
  Fingerprint,
  Globe,
  Package,
  RotateCcw,
  ShieldAlert,
  Smartphone,
} from "lucide-react";
import type {
  AppBuildPlatform,
  AppBuildTarget,
  ManagedBackendOverview,
  ManagedBackendProvisionResult,
} from "@repo/contracts";
import {
  Alert,
  Badge,
  Button,
  Card,
  Checkbox,
  StatusDot,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@repo/ui";
import { formatAgo, formatUsd } from "../components/shell/format.ts";
import { activeProjectOf, mayPermission, type ScreenProps } from "../state/store.ts";

const NATIVE_PLATFORMS: readonly AppBuildPlatform[] = ["ios", "android", "macos", "windows"];

function NativeTargetCard({
  target,
  canBuild,
  canApprove,
  busy,
  onToggleChecklist,
  onBuild,
  onSubmit,
  onTryDevice,
}: {
  readonly target: AppBuildTarget;
  readonly canBuild: boolean;
  readonly canApprove: boolean;
  readonly busy: boolean;
  readonly onToggleChecklist: (itemId: string) => void;
  readonly onBuild: () => void;
  readonly onSubmit: () => void;
  readonly onTryDevice: () => void;
}) {
  const readyToBuild =
    target.checklistRemaining === 0 && (target.hasSigningKey || target.shipsUnsigned);

  return (
    <Card className="gap-4 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Smartphone className="size-4 text-muted-foreground" aria-hidden="true" />
          <h3 className="text-sm font-semibold text-foreground uppercase">{target.platform}</h3>
          <Badge variant={target.state === "released" || target.state === "ready" ? "ok" : "secondary"}>
            {target.state}
          </Badge>
          {target.buildNumber > 0 && (
            <span className="font-mono text-xs text-muted-foreground" data-num="">
              build #{target.buildNumber}
            </span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {canBuild && (
            <Button variant="outline" size="sm" loading={busy} onClick={onTryDevice}>
              Try on device
            </Button>
          )}
          {canBuild && (
            <Button
              variant="outline"
              size="sm"
              loading={busy}
              disabled={!readyToBuild}
              onClick={onBuild}
            >
              Build
            </Button>
          )}
          {canApprove && (
            <Button
              variant="primary"
              size="sm"
              loading={busy}
              disabled={!readyToBuild}
              onClick={onSubmit}
            >
              <Fingerprint className="size-3.5" aria-hidden="true" />
              <span>Submit with passkey</span>
            </Button>
          )}
        </div>
      </div>

      {target.rejectionReason && (
        <Alert variant="destructive" className="py-2 text-xs">
          Store review feedback: {target.rejectionReason}
        </Alert>
      )}

      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <span>Release checklist</span>
          <span data-num="">
            {target.checklistRemaining === 0
              ? "Ready"
              : `${target.checklistRemaining} remaining`}
          </span>
        </div>
        <ul className="flex flex-col gap-1.5">
          {target.checklist.map((item) => (
            <li key={item.id} className="flex items-center gap-2 text-xs">
              <Checkbox
                id={`chk-${target.platform}-${item.id}`}
                checked={item.done}
                disabled={!canBuild || busy}
                onCheckedChange={() => onToggleChecklist(item.id)}
              />
              <label
                htmlFor={`chk-${target.platform}-${item.id}`}
                className={item.done ? "text-muted-foreground line-through" : "text-foreground"}
              >
                {item.label}
              </label>
            </li>
          ))}
        </ul>
      </div>
    </Card>
  );
}

function formatStorageSize(bytes: number): string {
  if (bytes >= 1_048_576) {
    return `${(bytes / 1_048_576).toFixed(1)} MB`;
  }
  if (bytes >= 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }
  return `${String(bytes)} B`;
}

function ManagedBackendSummaryCard({
  overview,
  provisioned,
  canBuild,
  busy,
  onProvision,
}: {
  readonly overview: ManagedBackendOverview | null;
  readonly provisioned: ManagedBackendProvisionResult | null;
  readonly canBuild: boolean;
  readonly busy: boolean;
  readonly onProvision: () => void;
}) {
  return (
    <Card className="gap-3 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <StatusDot tone={overview?.provisioned ? "ok" : "off"} />
          <h3 className="text-sm font-semibold text-foreground">Managed App Backend</h3>
          {overview?.keyHint && (
            <Badge variant="outline" className="font-mono text-xs">
              {overview.keyHint}
            </Badge>
          )}
        </div>
        {canBuild && (
          <Button variant="outline" size="sm" loading={busy} onClick={onProvision}>
            {overview?.provisioned ? "View backend keys" : "Provision backend"}
          </Button>
        )}
      </div>

      {overview ? (
        <div className="grid grid-cols-2 gap-2.5 text-xs md:grid-cols-4">
          <div className="flex flex-col gap-0.5 rounded-md border border-border bg-background p-2.5">
            <span className="text-muted-foreground">VibeDB</span>
            <span data-num="" className="font-semibold text-foreground">
              {overview.tables.length} tables · {overview.totalRows} rows
            </span>
          </div>
          <div className="flex flex-col gap-0.5 rounded-md border border-border bg-background p-2.5">
            <span className="text-muted-foreground">VibeAuth</span>
            <span data-num="" className="font-semibold text-foreground">
              {overview.userCount} end user{overview.userCount === 1 ? "" : "s"}
            </span>
          </div>
          <div className="flex flex-col gap-0.5 rounded-md border border-border bg-background p-2.5">
            <span className="text-muted-foreground">R2 Storage</span>
            <span data-num="" className="font-semibold text-foreground">
              {overview.storageObjectCount} obj · {formatStorageSize(overview.storageTotalBytes)}
            </span>
          </div>
          <div className="flex flex-col gap-0.5 rounded-md border border-border bg-background p-2.5">
            <span className="text-muted-foreground">VibeAI &amp; Checkout</span>
            <span data-num="" className="font-semibold text-foreground">
              {formatUsd(overview.aiUsage.totalCents)} AI · {formatUsd(overview.billing.revenueCents)} rev
            </span>
            <span data-num="" className="text-muted-foreground">
              {formatUsd(overview.aiUsage.providerCents)} provider +{" "}
              {formatUsd(overview.aiUsage.markupCents)} 20% markup
            </span>
          </div>
        </div>
      ) : (
        <p className="text-xs text-muted-foreground">
          Built-in VibeDB, VibeAuth, R2 Storage, 20% VibeAI gateway, and VibeBilling ready to provision in one click.
        </p>
      )}

      {provisioned && (
        <div className="rounded-md border border-border bg-muted/40 p-2.5 font-mono text-xs text-muted-foreground">
          <div className="text-foreground">VIBECLOUD_AI_BASE_URL={provisioned.aiBaseUrl}</div>
          <div>VIBECLOUD_DB_URL={provisioned.dbUrl}</div>
          <div>VIBECLOUD_AUTH_URL={provisioned.authUrl}</div>
        </div>
      )}
    </Card>
  );
}

function WebHostingSection({
  snapshot,
  store,
  canBuild,
  canApproveProd,
  onPromote,
}: {
  readonly snapshot: ScreenProps["snapshot"];
  readonly store: ScreenProps["store"];
  readonly canBuild: boolean;
  readonly canApproveProd: boolean;
  readonly onPromote: (simulateFail: boolean) => void;
}) {
  const { projectData, busy } = snapshot;
  const prodDeploys = projectData.deployments.filter((d) => d.env === "production");
  const liveProd = prodDeploys.find((d) => d.status === "live") ?? null;
  const previewDeploys = projectData.deployments.filter((d) => d.env === "preview");

  return (
    <div className="flex flex-col gap-5">
      <Card className="gap-4 p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex flex-col gap-1">
            <div className="flex items-center gap-2">
              <StatusDot tone={liveProd ? "ok" : "off"} />
              <h2 className="text-sm font-semibold text-foreground">Production Hosting</h2>
            </div>
            {liveProd ? (
              <a
                href={`https://${liveProd.liveUrl.replace(/^https?:\/\//, "")}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-mono text-sm text-brand hover:underline"
              >
                <span>{liveProd.liveUrl}</span>
                <ExternalLink className="size-3.5" aria-hidden="true" />
              </a>
            ) : (
              <span className="text-xs text-muted-foreground">Not promoted to production yet</span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {canBuild && (
              <Button
                variant="outline"
                size="sm"
                loading={busy}
                onClick={() => void store.deployPreview()}
              >
                Deploy preview
              </Button>
            )}
            {canApproveProd && (
              <>
                <Button
                  variant="outline"
                  size="sm"
                  loading={busy}
                  onClick={() => onPromote(true)}
                >
                  <ShieldAlert className="size-3.5" aria-hidden="true" />
                  <span>Simulate failed deploy</span>
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  loading={busy}
                  onClick={() => onPromote(false)}
                >
                  <Fingerprint className="size-3.5" aria-hidden="true" />
                  <span>Promote to production</span>
                </Button>
              </>
            )}
          </div>
        </div>

        {prodDeploys.length > 0 && (
          <div className="flex flex-col divide-y divide-border rounded-lg border border-border">
            {prodDeploys.map((deploy) => (
              <div
                key={deploy.id}
                className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <StatusDot
                    tone={
                      deploy.status === "live"
                        ? "ok"
                        : deploy.status === "failed"
                          ? "fail"
                          : "off"
                    }
                  />
                  <span className="font-mono font-semibold text-foreground">v{deploy.version}</span>
                  <span className="font-mono text-muted-foreground">{deploy.branch}</span>
                  <Badge
                    variant={
                      deploy.status === "live"
                        ? "ok"
                        : deploy.status === "failed"
                          ? "destructive"
                          : "secondary"
                    }
                  >
                    {deploy.status}
                  </Badge>
                  {deploy.failedReason && (
                    <span className="text-destructive">{deploy.failedReason}</span>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-muted-foreground">{formatAgo(deploy.createdAt)}</span>
                  {canApproveProd && deploy.status !== "live" && deploy.status !== "failed" && (
                    <Button
                      variant="ghost"
                      size="sm"
                      loading={busy}
                      onClick={() => void store.rollbackProduction(deploy.version)}
                    >
                      <RotateCcw className="size-3" aria-hidden="true" />
                      <span>Roll back</span>
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        <p className="text-xs text-muted-foreground">
          1-step rollback switches web code instantly and never rolls back the database. Failed
          production deploys leave live production and database untouched and spend their
          single-use approval.
        </p>
      </Card>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Card className="gap-3 p-4">
          <div className="flex items-center gap-2">
            <Database className="size-4 text-muted-foreground" aria-hidden="true" />
            <h3 className="text-sm font-semibold text-foreground">
              Database Restore Points (Copy-First)
            </h3>
          </div>
          {projectData.restorePoints.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              SQLite restore points are captured automatically before every migration and kept 30
              days.
            </p>
          ) : (
            <ul className="flex flex-col gap-2 text-xs">
              {projectData.restorePoints.map((rp) => (
                <li
                  key={rp.id}
                  className="flex items-center justify-between gap-2 rounded-md border border-border bg-background px-3 py-2"
                >
                  <span className="font-medium text-foreground">{rp.label}</span>
                  <span className="text-muted-foreground">{formatAgo(rp.createdAt)}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card className="gap-3 p-4">
          <div className="flex items-center gap-2">
            <Globe className="size-4 text-muted-foreground" aria-hidden="true" />
            <h3 className="text-sm font-semibold text-foreground">
              Custom Domains &amp; Previews
            </h3>
          </div>
          {projectData.domains.map((dom) => (
            <div
              key={dom.id}
              className="flex items-center justify-between gap-2 rounded-md border border-border bg-background px-3 py-2 text-xs"
            >
              <div className="flex flex-col">
                <span className="font-mono font-medium text-foreground">{dom.hostname}</span>
                <span className="text-muted-foreground">
                  {formatUsd(dom.monthlyProviderCents)} provider +{" "}
                  {formatUsd(dom.monthlyMarkupCents)} markup/mo
                </span>
              </div>
              <Badge variant={dom.status === "Serving" ? "ok" : "warn"}>{dom.status}</Badge>
            </div>
          ))}
          {previewDeploys.slice(0, 2).map((prev) => (
            <div
              key={prev.id}
              className="flex items-center justify-between gap-2 text-xs text-muted-foreground"
            >
              <span className="truncate font-mono">{prev.liveUrl}</span>
              <Badge variant="outline">Preview (7d)</Badge>
            </div>
          ))}
        </Card>
      </div>

      <ManagedBackendSummaryCard
        overview={projectData.backendOverview}
        provisioned={projectData.lastProvisionedBackend}
        canBuild={canBuild}
        busy={busy}
        onProvision={() => void store.provisionProjectBackend()}
      />

      {projectData.lastExport && (
        <Card className="gap-3 border-ok/40 p-4">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="size-4 text-ok" aria-hidden="true" />
            <h3 className="text-sm font-semibold text-foreground">
              1-Click Cloudflare Export Bundle Ready ({projectData.lastExport.files.length} files)
            </h3>
          </div>
          <p className="text-xs text-muted-foreground">
            Includes full git repo, production SQL dump, self-contained{" "}
            <span className="font-mono">alchemy.run.ts</span>,{" "}
            <span className="font-mono">.env.example</span> (names only — zero
            secret values), and deployment README.
          </p>
          <ul className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
            {projectData.lastExport.files.map((file) => (
              <li
                key={file.path}
                className="rounded-md border border-border bg-muted/40 px-2.5 py-1.5 font-mono text-xs text-foreground"
              >
                {file.path}
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}

export function ShipScreen({ snapshot, store }: ScreenProps) {
  const { projectData, approvals, busy } = snapshot;
  const project = activeProjectOf(snapshot);
  const [activeDest, setActiveDest] = useState("web");

  if (!project) {
    return (
      <Card className="p-6 text-sm text-muted-foreground">
        Select a project to manage Web previews, Production releases, native App Builds, and
        1-click Cloudflare export.
      </Card>
    );
  }

  const canBuild = mayPermission(snapshot, "Build");
  const canApproveProd = mayPermission(snapshot, "ApproveProduction");
  const liveProd =
    projectData.deployments.find((d) => d.env === "production" && d.status === "live") ?? null;
  const usableApproval = approvals.find(
    (a) =>
      a.kind === "ProductionDeploy" &&
      (a.status === "approved" || a.status === "pending") &&
      (a.projectId === project.id || a.projectId === null),
  );

  const launchPromote = (simulateFail: boolean) => {
    const runPromote = async (passkeyVerified: boolean) => {
      const approval =
        usableApproval ??
        (await store.requestApproval({
          projectId: project.id,
          kind: "ProductionDeploy",
          title: `Promote ${project.name} to production`,
          detail: "Verified 10-stage checked build ready for production",
        }));
      if (!approval) return;
      await store.promoteProduction({
        approvalId: approval.id,
        passkeyVerified,
        simulateFail,
      });
    };

    store.openPasskeyStepUp({
      title: simulateFail
        ? `Simulate failed production deploy (${project.name})`
        : `Promote ${project.name} to production`,
      detail: simulateFail
        ? "Proves failed deploy leaves live production and database untouched while spending the single-use approval."
        : "Passkey-verified single-use approval required for every production release.",
      actionLabel: "Approve with passkey",
      onConfirm: runPromote,
    });
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <h1 className="text-xl font-semibold tracking-tight text-foreground">Ship</h1>
          {liveProd && (
            <Badge variant="ok" className="font-mono">
              prod v{liveProd.version}
            </Badge>
          )}
        </div>
        <Button
          variant="outline"
          size="sm"
          loading={busy}
          onClick={() => void store.exportProjectBundle(project.id)}
        >
          <Download className="size-3.5" aria-hidden="true" />
          <span>1-Click Cloudflare Export</span>
        </Button>
      </div>

      <Tabs value={activeDest} onValueChange={setActiveDest} className="flex flex-col gap-4">
        <TabsList>
          <TabsTrigger value="web">
            <Globe className="size-3.5" aria-hidden="true" />
            <span>Web &amp; PWA</span>
          </TabsTrigger>
          <TabsTrigger value="apps">
            <Package className="size-3.5" aria-hidden="true" />
            <span>App Builds (iOS · Android · Desktop)</span>
          </TabsTrigger>
        </TabsList>

        <TabsContent value="web">
          <WebHostingSection
            snapshot={snapshot}
            store={store}
            canBuild={canBuild}
            canApproveProd={canApproveProd}
            onPromote={launchPromote}
          />
        </TabsContent>

        <TabsContent value="apps" className="flex flex-col gap-4">
          {NATIVE_PLATFORMS.map((platform) => {
            const target = projectData.buildTargets.find((t) => t.platform === platform);
            if (!target) return null;
            return (
              <NativeTargetCard
                key={platform}
                target={target}
                canBuild={canBuild}
                canApprove={canApproveProd}
                busy={busy}
                onToggleChecklist={(checklistItemId) =>
                  void store.triggerAppBuild({
                    platform,
                    action: "toggle_checklist",
                    checklistItemId,
                  })
                }
                onBuild={() => void store.triggerAppBuild({ platform, action: "build" })}
                onSubmit={() =>
                  store.openPasskeyStepUp({
                    title: `Submit ${project.name} (${platform.toUpperCase()})`,
                    detail:
                      "Every store submission requires passkey approval. Signing keys are released strictly during Signing.",
                    actionLabel: "Approve with passkey",
                    onConfirm: async (verified) => {
                      await store.triggerAppBuild({
                        platform,
                        action: "submit",
                        passkeyVerified: verified,
                      });
                    },
                  })
                }
                onTryDevice={() =>
                  void store.triggerAppBuild({ platform, action: "device_session" })
                }
              />
            );
          })}
          {projectData.deviceSessions.length > 0 && (
            <Card className="gap-2 p-4 text-xs">
              <h3 className="font-semibold text-foreground">
                Device Sessions (auto-close at 10m idle, recording saved)
              </h3>
              {projectData.deviceSessions.map((sess) => (
                <div key={sess.id} className="flex items-center justify-between gap-2 text-muted-foreground">
                  <span className="font-mono">
                    {sess.platform} · {sess.deviceKind}
                  </span>
                  <Badge variant={sess.state === "active" ? "brand" : "secondary"}>
                    {sess.state}
                  </Badge>
                </div>
              ))}
            </Card>
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}
