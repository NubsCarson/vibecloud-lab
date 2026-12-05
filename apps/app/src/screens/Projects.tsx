import { useState } from "react";
import { ArrowRight, ExternalLink, RotateCcw } from "lucide-react";
import { Alert, Badge, Button, Card, Input, StatusDot } from "@repo/ui";
import { formatUsd } from "../components/shell/format.ts";
import { mayPermission, type ScreenProps } from "../state/store.ts";

export function ProjectsScreen({ snapshot, store }: ScreenProps) {
  const { projects, deletedProjects, approvals, billing, org, auth, homePrompt, busy } = snapshot;
  const [promptDraft, setPromptDraft] = useState(homePrompt);
  const canBuild = mayPermission(snapshot, "Build");
  const canSeeUsage = mayPermission(snapshot, "SeeUsage");
  const canRestore = (auth.role === "Owner" || auth.role === "Admin") && !org?.suspended;
  const buildsPaused = Boolean(billing?.wallet.buildsPaused || org?.suspended);
  const pendingApprovals = approvals.filter((item) => item.status === "pending");

  return (
    <div className="flex flex-col gap-6">
      {buildsPaused && (
        <Alert variant="warn">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span>
              Builds are currently paused ({org?.suspended ? "organization suspended" : "spend cap or empty wallet"}).
              New projects start once builds resume.
            </span>
            {canSeeUsage && (
              <Button variant="primary" size="sm" onClick={() => store.navigate("usage")}>
                Open Billing
              </Button>
            )}
          </div>
        </Alert>
      )}

      {canBuild && (
        <form
          data-composer=""
          className="flex max-w-2xl flex-wrap items-center gap-2 rounded-lg border border-input bg-card p-2 shadow-sm"
          onSubmit={(event) => {
            event.preventDefault();
            const clean = promptDraft.trim();
            if (!clean || buildsPaused) return;
            void store
              .createProject({
                name: clean.slice(0, 48),
                prompt: clean,
                origin: "Prompted",
              })
              .then(() => setPromptDraft(""));
          }}
        >
          <Input
            aria-label="What do you want to build?"
            placeholder="What do you want to build?"
            value={promptDraft}
            disabled={buildsPaused || busy}
            onChange={(event) => setPromptDraft(event.target.value)}
            className="flex-1 border-none bg-transparent shadow-none focus-visible:outline-none"
          />
          <Button
            type="submit"
            variant="primary"
            size="sm"
            loading={busy}
            disabled={buildsPaused || promptDraft.trim().length === 0}
          >
            <span>Start</span>
            <ArrowRight className="size-3.5" aria-hidden="true" />
          </Button>
        </form>
      )}

      {pendingApprovals.length > 0 && (
        <section aria-labelledby="projects-waiting-heading" className="flex flex-col gap-2.5">
          <div className="flex items-center justify-between">
            <h2 id="projects-waiting-heading" className="text-sm font-semibold text-foreground">
              Waiting on you ({pendingApprovals.length})
            </h2>
            <Button variant="ghost" size="sm" onClick={() => store.setDrawer("bell")}>
              Review all
            </Button>
          </div>
          <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
            {pendingApprovals.slice(0, 2).map((item) => (
              <Card key={item.id} className="flex-row items-center justify-between gap-3 p-3.5">
                <div className="flex min-w-0 flex-col gap-0.5">
                  <span className="truncate text-xs font-semibold text-foreground">{item.title}</span>
                  <span className="truncate text-xs text-muted-foreground">{item.detail}</span>
                </div>
                <Button variant="outline" size="sm" onClick={() => store.setDrawer("bell")}>
                  Review
                </Button>
              </Card>
            ))}
          </div>
        </section>
      )}

      {projects.length === 0 ? (
        <Card className="p-6 text-sm text-muted-foreground">
          {canBuild
            ? "No projects yet. Describe what you want to build above to start your first project."
            : "No projects yet. Owners, Admins, and Developers start them."}
        </Card>
      ) : (
        <section aria-label="Organization projects" className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {projects.map((project) => (
            <Card key={project.id} className="justify-between gap-3 p-4 transition-colors hover:border-input">
              <div className="flex flex-col gap-2">
                <div className="flex items-start justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => void store.selectProject(project.id, "chat")}
                    className="min-w-0 cursor-pointer text-left text-sm font-semibold text-foreground hover:text-brand"
                  >
                    {project.name}
                  </button>
                  {project.waitingCount > 0 ? (
                    <Badge variant="warn">{project.waitingCount} waiting</Badge>
                  ) : project.runningCount > 0 ? (
                    <Badge variant="brand">{project.runningCount} running</Badge>
                  ) : (
                    <Badge variant="ok">Live</Badge>
                  )}
                </div>

                {project.clientName && (
                  <span className="text-xs text-muted-foreground">{project.clientName}</span>
                )}

                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  <StatusDot tone={project.spine.ship.tone} />
                  <span className="truncate">{project.spine.ship.label}</span>
                </div>

                {project.url && (
                  <a
                    href={`https://${project.url.replace(/^https?:\/\//, "")}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 truncate font-mono text-xs text-brand hover:underline"
                  >
                    <span className="truncate">{project.url}</span>
                    <ExternalLink className="size-3 shrink-0" aria-hidden="true" />
                  </a>
                )}
              </div>

              <div className="flex flex-col gap-2 border-t border-border pt-3">
                {canSeeUsage && (
                  <div className="flex items-center justify-between text-xs text-muted-foreground">
                    <span>This month</span>
                    <span className="font-medium text-foreground" data-num="">
                      {formatUsd(project.projectSpentCents)}
                    </span>
                  </div>
                )}
                <div className="flex flex-wrap items-center gap-1">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => void store.selectProject(project.id, "chat")}
                  >
                    Chat
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => void store.selectProject(project.id, "prd")}
                  >
                    PRD
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => void store.selectProject(project.id, "design")}
                  >
                    Design
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => void store.selectProject(project.id, "ship")}
                  >
                    Ship
                  </Button>
                </div>
              </div>
            </Card>
          ))}
        </section>
      )}

      {canRestore && deletedProjects.length > 0 && (
        <Card className="gap-3 p-4">
          <h2 className="text-xs font-semibold text-muted-foreground">
            Deleted ({deletedProjects.length} · kept 30 days)
          </h2>
          <ul className="flex flex-col gap-2">
            {deletedProjects.map((project) => (
              <li key={project.id} className="flex items-center justify-between gap-3 text-xs">
                <span className="truncate font-medium text-foreground">{project.name}</span>
                <div className="flex items-center gap-2">
                  <span className="text-muted-foreground">
                    {project.daysLeft ?? 30} days left
                  </span>
                  <Button
                    variant="outline"
                    size="sm"
                    loading={busy}
                    onClick={() => void store.restoreProject(project.id)}
                  >
                    <RotateCcw className="size-3" aria-hidden="true" />
                    <span>Restore</span>
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}
