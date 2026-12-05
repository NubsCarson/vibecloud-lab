import { useState } from "react";
import { Check, Copy, ExternalLink, Plus, Send } from "lucide-react";
import { Badge, Button, Card, Input, Label, Switch } from "@repo/ui";
import { activeProjectOf, buildVibeHash, mayPermission, type ScreenProps } from "../state/store.ts";

export function DesignScreen({ snapshot, store }: ScreenProps) {
  const { projectData, busy } = snapshot;
  const project = activeProjectOf(snapshot);
  const canBuild = mayPermission(snapshot, "Build");
  const [selectedVersionNum, setSelectedVersionNum] = useState<number | null>(null);
  const [selectedPinId, setSelectedPinId] = useState<string | null>(null);
  const [publishSummary, setPublishSummary] = useState("");
  const [copiedLink, setCopiedLink] = useState(false);

  if (!project) {
    return (
      <Card className="p-6 text-sm text-muted-foreground">
        Select a project to inspect prototype versions and client review feedback.
      </Card>
    );
  }

  const versions = projectData.designVersions;
  const currentVersion =
    versions.find((v) => v.versionNum === selectedVersionNum) ?? versions[0] ?? null;
  const reviewToken = projectData.designReviewToken ?? `${project.slug}-v${currentVersion?.versionNum ?? 1}`;
  const reviewHash = buildVibeHash("review", { token: reviewToken });
  const reviewUrl =
    typeof window !== "undefined" ? `${window.location.origin}/${reviewHash}` : reviewHash;
  const pins = currentVersion
    ? projectData.designPins.filter((p) => p.versionNum === currentVersion.versionNum)
    : projectData.designPins;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-xl font-semibold tracking-tight text-foreground">
            Design Review
          </h1>
          {versions.map((v) => (
            <Button
              key={v.id}
              variant={currentVersion?.versionNum === v.versionNum ? "primary" : "outline"}
              size="sm"
              onClick={() => setSelectedVersionNum(v.versionNum)}
            >
              <span className="font-mono">v{v.versionNum}</span>
            </Button>
          ))}
          {currentVersion?.approved && <Badge variant="ok">Approved</Badge>}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="outline" data-num="">
            {projectData.designViews} external views
          </Badge>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
                void navigator.clipboard.writeText(reviewUrl).catch(() => undefined);
              }
              setCopiedLink(true);
            }}
          >
            {copiedLink ? (
              <Check className="size-3.5 text-ok" aria-hidden="true" />
            ) : (
              <Copy className="size-3.5" aria-hidden="true" />
            )}
            <span>{copiedLink ? "Link copied" : "Copy client review link"}</span>
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => store.navigate("review", { token: reviewToken })}
          >
            <ExternalLink className="size-3.5" aria-hidden="true" />
            <span>Open client view</span>
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="flex flex-col gap-4 lg:col-span-2">
          <Card className="relative min-h-80 justify-between overflow-hidden bg-muted/40 p-5">
            <div className="flex items-center justify-between gap-2 border-b border-border pb-3">
              <div className="flex items-center gap-2">
                <span className="font-semibold text-foreground">{project.name}</span>
                {currentVersion && (
                  <Badge variant="secondary" className="font-mono">
                    v{currentVersion.versionNum}
                  </Badge>
                )}
              </div>
              <span className="text-xs text-muted-foreground">
                {currentVersion?.summary ?? "Interactive prototype preview"}
              </span>
            </div>

            <div className="grid flex-1 grid-cols-1 gap-3 py-4 sm:grid-cols-2">
              <div className="rounded-lg border border-border bg-card p-3.5">
                <span className="text-xs font-semibold text-foreground">Primary Workspace</span>
                <p className="mt-1 text-xs text-muted-foreground">
                  Live verified layout rendered from current checked branch. Clients click any
                  region on the share link to drop numbered review pins.
                </p>
              </div>
              <div className="rounded-lg border border-border bg-card p-3.5">
                <span className="text-xs font-semibold text-foreground">State &amp; Metrics</span>
                <p className="mt-1 text-xs text-muted-foreground">
                  {currentVersion?.approvedBy.length
                    ? `Approved by ${currentVersion.approvedBy.join(", ")}`
                    : "Awaiting client approval (zero open comments required)."}
                </p>
              </div>
            </div>

            {pins.map((pin) => (
              <button
                key={pin.id}
                type="button"
                data-pin=""
                data-pin-done={pin.state === "resolved" || pin.state === "no_change" ? "true" : "false"}
                aria-label={`Comment ${pin.num} by ${pin.reviewerName}`}
                aria-current={selectedPinId === pin.id ? "true" : undefined}
                style={{ left: `${Math.min(92, Math.max(8, pin.x))}%`, top: `${Math.min(88, Math.max(16, pin.y))}%` }}
                onClick={() => setSelectedPinId(pin.id)}
                className="cursor-pointer border-none"
              >
                {pin.num}
              </button>
            ))}
          </Card>

          {canBuild && (
            <Card className="gap-3 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Label htmlFor="design-share-switch">
                  Shareable zero-account client review link ({reviewHash})
                </Label>
                <Switch
                  id="design-share-switch"
                  checked={projectData.designShareEnabled}
                  onCheckedChange={() =>
                    void store.actDesign({ action: "toggle_share" })
                  }
                />
              </div>
              <form
                className="flex flex-wrap items-center gap-2"
                onSubmit={(event) => {
                  event.preventDefault();
                  void store
                    .actDesign({
                      action: "publish",
                      summary: publishSummary.trim() || "Updated prototype layout",
                    })
                    .then(() => setPublishSummary(""));
                }}
              >
                <Input
                  aria-label="New prototype version summary"
                  placeholder="Summary for next immutable version..."
                  value={publishSummary}
                  onChange={(event) => setPublishSummary(event.target.value)}
                  className="flex-1"
                />
                <Button type="submit" variant="primary" size="sm" loading={busy}>
                  <Plus className="size-3.5" aria-hidden="true" />
                  <span>Publish version</span>
                </Button>
              </form>
            </Card>
          )}
        </div>

        <div className="flex flex-col gap-3">
          <h2 className="text-sm font-semibold text-foreground">
            Client comments ({pins.length})
          </h2>
          {pins.length === 0 ? (
            <Card className="p-4 text-xs text-muted-foreground">
              No comments on this version yet. Share the client link — reviewers need zero account.
            </Card>
          ) : (
            pins.map((pin) => (
              <Card
                key={pin.id}
                className={
                  selectedPinId === pin.id
                    ? "gap-2 border-brand p-3.5"
                    : "gap-2 p-3.5"
                }
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Badge variant={pin.state === "resolved" ? "ok" : "brand"} className="font-mono">
                      #{pin.num}
                    </Badge>
                    <span className="text-xs font-semibold text-foreground">{pin.reviewerName}</span>
                  </div>
                  <Badge variant={pin.state === "open" ? "warn" : pin.state === "resolved" ? "ok" : "secondary"}>
                    {pin.state.replace(/_/g, " ")}
                  </Badge>
                </div>
                <p className="text-xs leading-relaxed text-foreground">{pin.body}</p>
                {canBuild && pin.state === "open" && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    <Button
                      variant="primary"
                      size="sm"
                      loading={busy}
                      onClick={() =>
                        void store.actDesign({ action: "send_to_agent", pinId: pin.id })
                      }
                    >
                      <Send className="size-3" aria-hidden="true" />
                      <span>Send to agent</span>
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      loading={busy}
                      onClick={() =>
                        void store.actDesign({ action: "no_change", pinId: pin.id })
                      }
                    >
                      No change needed
                    </Button>
                  </div>
                )}
              </Card>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
