import { useState } from "react";
import {
  AlertTriangle,
  ArrowUp,
  GitMerge,
  GitPullRequest,
  Play,
  RefreshCw,
  Sparkles,
} from "lucide-react";
import type { ChatThread, ThreadGroup } from "@repo/contracts";
import { Alert, Badge, Button, Card, Progress, StatusDot, Textarea } from "@repo/ui";
import { CheckStageBar } from "../components/shell/CheckStageBar.tsx";
import { formatAgo, formatUsd } from "../components/shell/format.ts";
import { activeProjectOf, mayPermission, type ScreenProps } from "../state/store.ts";

const GROUP_ORDER: ReadonlyArray<{ readonly key: ThreadGroup; readonly label: string }> = [
  { key: "needs_you", label: "Needs you" },
  { key: "working", label: "Working" },
  { key: "waiting_on_others", label: "Waiting on others" },
  { key: "done", label: "Done" },
];

function threadTone(thread: ChatThread): "ok" | "run" | "wait" | "fail" | "off" {
  if (thread.cantMerge || thread.checksFailed) return "fail";
  if (thread.stage === "working") return "run";
  if (thread.stage === "waiting" || thread.stage === "review") return "wait";
  if (thread.merged || thread.checksPassed) return "ok";
  return "off";
}

function ThreadSidebar({
  threads,
  selectedThreadId,
  onSelect,
}: {
  readonly threads: readonly ChatThread[];
  readonly selectedThreadId: string | null;
  readonly onSelect: (id: string) => void;
}) {
  return (
    <aside className="flex flex-col gap-4 rounded-lg border border-border bg-card p-3 lg:w-72 lg:shrink-0">
      <div className="flex items-center justify-between px-1">
        <span className="text-xs font-semibold text-foreground">Threads ({threads.length})</span>
      </div>
      {threads.length === 0 ? (
        <p className="px-1 text-xs text-muted-foreground">
          Send a message in Build mode to start your first thread.
        </p>
      ) : (
        <div className="flex flex-col gap-4">
          {GROUP_ORDER.map((group) => {
            const items = threads.filter((t) => t.group === group.key);
            if (items.length === 0) return null;
            return (
              <div key={group.key} className="flex flex-col gap-1">
                <span className="px-1.5 text-xs font-medium text-muted-foreground">
                  {group.label}
                </span>
                {items.map((thread) => {
                  const selected = thread.id === selectedThreadId;
                  return (
                    <button
                      key={thread.id}
                      type="button"
                      aria-current={selected ? "page" : undefined}
                      onClick={() => onSelect(thread.id)}
                      className={
                        selected
                          ? "flex w-full cursor-pointer flex-col gap-1 rounded-md bg-accent px-2 py-2 text-left"
                          : "flex w-full cursor-pointer flex-col gap-1 rounded-md px-2 py-2 text-left hover:bg-muted"
                      }
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="flex min-w-0 items-center gap-1.5 text-xs font-medium text-foreground">
                          <StatusDot tone={threadTone(thread)} />
                          <span className="truncate">{thread.title}</span>
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-1 text-xs text-muted-foreground">
                        <span className="truncate font-mono">{thread.branch}</span>
                        {thread.cantMerge ? (
                          <Badge variant="destructive">Can&apos;t merge</Badge>
                        ) : thread.checksFailed ? (
                          <Badge variant="warn">Checks failed</Badge>
                        ) : thread.merged ? (
                          <Badge variant="ok">Merged</Badge>
                        ) : (
                          <span className="font-mono" data-num="">
                            +{thread.diffAdd}/-{thread.diffDel}
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            );
          })}
        </div>
      )}
    </aside>
  );
}

function ThreadNextActionStrip({
  thread,
  canBuild,
  buildsPaused,
  busy,
  onAction,
}: {
  readonly thread: ChatThread | null;
  readonly canBuild: boolean;
  readonly buildsPaused: boolean;
  readonly busy: boolean;
  readonly onAction: (action: "rebase" | "retry" | "merge", body: string) => void;
}) {
  if (!thread) return null;
  if (thread.cantMerge) {
    return (
      <Card className="flex-row flex-wrap items-center justify-between gap-3 border-destructive p-3.5">
        <div className="flex items-center gap-2 text-xs text-destructive">
          <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />
          <span>
            <strong>Can&apos;t merge:</strong> main moved ahead of{" "}
            <span className="font-mono">{thread.branch}</span>. Rebase to re-run checks.
          </span>
        </div>
        {canBuild && (
          <Button
            variant="primary"
            size="sm"
            loading={busy}
            onClick={() => onAction("rebase", "Rebase on main")}
          >
            <GitPullRequest className="size-3.5" aria-hidden="true" />
            <span>Rebase on main</span>
          </Button>
        )}
      </Card>
    );
  }
  if (thread.checksFailed) {
    return (
      <Card className="flex-row flex-wrap items-center justify-between gap-3 border-warn p-3.5">
        <span className="text-xs text-foreground">
          Checks failed on <span className="font-mono">{thread.branch}</span>. Send failure
          evidence back to the agent thread.
        </span>
        {canBuild && (
          <Button
            variant="primary"
            size="sm"
            loading={busy}
            disabled={buildsPaused}
            onClick={() => onAction("retry", "Retry after check failure")}
          >
            <RefreshCw className="size-3.5" aria-hidden="true" />
            <span>Retry thread</span>
          </Button>
        )}
      </Card>
    );
  }
  if (thread.checksPassed && !thread.merged) {
    return (
      <Card className="flex-row flex-wrap items-center justify-between gap-3 border-ok/40 p-3.5">
        <span className="text-xs text-foreground">
          All 10 checks passed on <span className="font-mono">{thread.branch}</span>. Ready to
          merge to <span className="font-mono">main</span> ($0 manual merge).
        </span>
        {canBuild && (
          <Button
            variant="primary"
            size="sm"
            loading={busy}
            onClick={() => onAction("merge", "Merge to main")}
          >
            <GitMerge className="size-3.5" aria-hidden="true" />
            <span>Merge to main</span>
          </Button>
        )}
      </Card>
    );
  }
  return null;
}

function ChatComposer({
  mode,
  draft,
  busy,
  buildsPaused,
  onModeChange,
  onDraftChange,
  onSubmit,
}: {
  readonly mode: "plan" | "build";
  readonly draft: string;
  readonly busy: boolean;
  readonly buildsPaused: boolean;
  readonly onModeChange: (next: "plan" | "build") => void;
  readonly onDraftChange: (value: string) => void;
  readonly onSubmit: () => void;
}) {
  return (
    <form
      data-composer=""
      className="flex flex-col gap-2 rounded-lg border border-input bg-card p-3 focus-within:border-ring"
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit();
      }}
    >
      <Textarea
        aria-label="Project chat prompt"
        rows={2}
        value={draft}
        disabled={busy}
        onChange={(event) => onDraftChange(event.target.value)}
        placeholder={
          mode === "plan"
            ? "Discuss requirements, edge cases, or PRD updates..."
            : "Describe a change, or start with '/goal ...' or '/swarm ...' to split tasks..."
        }
        className="border-none bg-transparent p-1 shadow-none focus-visible:outline-none"
      />
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2">
        <div role="group" aria-label="Composer mode" className="inline-flex rounded-md bg-muted p-0.5">
          <button
            type="button"
            aria-pressed={mode === "plan"}
            onClick={() => onModeChange("plan")}
            className={
              mode === "plan"
                ? "cursor-pointer rounded-sm bg-card px-2.5 py-1 text-xs font-medium text-foreground shadow-sm"
                : "cursor-pointer rounded-sm px-2.5 py-1 text-xs text-muted-foreground hover:text-foreground"
            }
          >
            Plan
          </button>
          <button
            type="button"
            aria-pressed={mode === "build"}
            onClick={() => onModeChange("build")}
            className={
              mode === "build"
                ? "cursor-pointer rounded-sm bg-card px-2.5 py-1 text-xs font-medium text-foreground shadow-sm"
                : "cursor-pointer rounded-sm px-2.5 py-1 text-xs text-muted-foreground hover:text-foreground"
            }
          >
            Build
          </button>
        </div>
        <Button
          type="submit"
          variant="primary"
          size="sm"
          loading={busy}
          disabled={draft.trim().length === 0 || (mode === "build" && buildsPaused)}
        >
          <ArrowUp className="size-3.5" aria-hidden="true" />
          <span>{mode === "plan" ? "Ask" : "Send"}</span>
        </Button>
      </div>
    </form>
  );
}

export function ChatScreen({ snapshot, store }: ScreenProps) {
  const { projectData, billing, org, busy } = snapshot;
  const project = activeProjectOf(snapshot);
  const [mode, setMode] = useState<"plan" | "build">("build");
  const [draft, setDraft] = useState("");

  if (!project) {
    return (
      <Card className="p-6 text-sm text-muted-foreground">
        Select a project from the left rail to open its coordinator chat.
      </Card>
    );
  }

  const canBuild = mayPermission(snapshot, "Build");
  const canSeeUsage = mayPermission(snapshot, "SeeUsage");
  const buildsPaused = Boolean(billing?.wallet.buildsPaused || org?.suspended);
  const selectedThread =
    projectData.threads.find((t) => t.id === projectData.selectedThreadId) ??
    projectData.threads[0] ??
    null;
  const visibleMessages = selectedThread
    ? projectData.messages.filter((m) => m.threadId === selectedThread.id)
    : projectData.messages;
  const latestCheck =
    (selectedThread
      ? projectData.checks.find((c) => c.threadId === selectedThread.id)
      : null) ??
    projectData.checks[0] ??
    null;
  const readyToMergeCount = projectData.threads.filter(
    (t) => t.checksPassed && !t.merged && !t.cantMerge,
  ).length;

  const submitPrompt = () => {
    const clean = draft.trim();
    if (!clean || busy || !canBuild) return;
    const isSwarm = mode === "build" && /^\/(goal|swarm)\b/i.test(clean);
    setDraft("");
    void store.sendChatAction({
      body: clean,
      mode,
      threadId: selectedThread?.id,
      action: isSwarm ? "swarm" : "message",
    });
  };

  return (
    <div className="flex flex-col gap-4 lg:flex-row">
      <ThreadSidebar
        threads={projectData.threads}
        selectedThreadId={selectedThread?.id ?? null}
        onSelect={(id) => store.selectThread(id)}
      />

      <div className="flex min-w-0 flex-1 flex-col gap-4">
        {projectData.goal && (
          <Card className="gap-3 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Sparkles className="size-4 text-brand" aria-hidden="true" />
                <span className="text-sm font-semibold text-foreground">
                  Swarm goal · {projectData.goal.phase}
                </span>
                <Badge variant="outline" data-num="">
                  Parallel cap {projectData.goal.limit}
                </Badge>
              </div>
              {readyToMergeCount > 0 && canBuild && !buildsPaused && !project.mirroredRepo && (
                <Button
                  variant="outline"
                  size="sm"
                  loading={busy}
                  onClick={() =>
                    void store.sendChatAction({ body: "", mode: "build", action: "merge_all" })
                  }
                >
                  <GitMerge className="size-3.5" aria-hidden="true" />
                  <span>Merge all ready ({readyToMergeCount})</span>
                </Button>
              )}
            </div>
            <p className="text-xs text-muted-foreground">{projectData.goal.text}</p>
            <div className="flex items-center gap-3">
              <Progress
                value={projectData.goal.doneCount}
                max={Math.max(1, projectData.goal.totalCount)}
                tone="brand"
                aria-label="Swarm goal task progress"
              />
              <span className="shrink-0 font-mono text-xs text-muted-foreground" data-num="">
                {projectData.goal.doneCount}/{projectData.goal.totalCount} threads
              </span>
            </div>
          </Card>
        )}

        <Card className="gap-3 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-col gap-0.5">
              <h2 className="text-sm font-semibold text-foreground">
                {selectedThread ? selectedThread.title : project.name}
              </h2>
              {selectedThread && (
                <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                  <span className="font-mono">{selectedThread.branch}</span>
                  <span>·</span>
                  <span>{selectedThread.ownerEmail}</span>
                  {canSeeUsage && selectedThread.costCents > 0 && (
                    <>
                      <span>·</span>
                      <span data-num="">{formatUsd(selectedThread.costCents)}</span>
                    </>
                  )}
                </div>
              )}
            </div>
            {canBuild && (
              <Button
                variant="outline"
                size="sm"
                loading={busy}
                disabled={buildsPaused}
                onClick={() =>
                  void store.runChecks({
                    threadId: selectedThread?.id,
                    trustedMain: selectedThread?.merged ?? false,
                  })
                }
              >
                <Play className="size-3.5" aria-hidden="true" />
                <span>Run 10-stage checks</span>
              </Button>
            )}
          </div>

          {latestCheck && (
            <div className="flex flex-col gap-2 rounded-lg border border-border bg-muted/40 p-3">
              <CheckStageBar
                stages={latestCheck.stages.map((s) => ({
                  id: `${latestCheck.id}-${s.key}`,
                  label: s.label,
                  status: s.reused ? "reused" : s.status,
                  durationSecs: s.durationSecs,
                }))}
              />
              {latestCheck.evidenceText && (
                <Alert variant="destructive" className="py-2 text-xs">
                  <strong>{latestCheck.evidenceKind}:</strong> {latestCheck.evidenceText}
                </Alert>
              )}
            </div>
          )}
        </Card>

        <div className="flex flex-col gap-3">
          {visibleMessages.length === 0 ? (
            <Card className="p-5 text-xs text-muted-foreground">
              No messages on this thread yet. Switch between Plan and Build below, or type{" "}
              <span className="font-mono">/goal ...</span> to split parallel tasks across a swarm.
            </Card>
          ) : (
            visibleMessages.map((msg) => (
              <article
                key={msg.id}
                className={
                  msg.sender === "me"
                    ? "ml-auto max-w-2xl rounded-lg border border-brand/25 bg-accent px-3.5 py-2.5 text-sm text-foreground"
                    : "flex flex-col gap-1.5 rounded-lg border border-border bg-card px-3.5 py-2.5 text-sm text-foreground"
                }
              >
                <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                  <span className="font-medium">
                    {msg.sender === "me" ? "You" : msg.sender === "system" ? "VibeCloud" : "Agent"}
                  </span>
                  <span>{formatAgo(msg.createdAt)}</span>
                </div>
                <p className="leading-relaxed whitespace-pre-wrap">{msg.body}</p>
              </article>
            ))
          )}
        </div>

        <ThreadNextActionStrip
          thread={selectedThread}
          canBuild={canBuild}
          buildsPaused={buildsPaused}
          busy={busy}
          onAction={(action, body) =>
            void store.sendChatAction({
              body,
              mode: "build",
              threadId: selectedThread?.id,
              action,
            })
          }
        />

        {canBuild && (
          <ChatComposer
            mode={mode}
            draft={draft}
            busy={busy}
            buildsPaused={buildsPaused}
            onModeChange={setMode}
            onDraftChange={setDraft}
            onSubmit={submitPrompt}
          />
        )}
      </div>
    </div>
  );
}
