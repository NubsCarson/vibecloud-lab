import { Bell, Check, Cpu, Square, X } from "lucide-react";
import { Badge, Button, Card, ScrollArea, StatusDot } from "@repo/ui";
import type { VibeCloudSnapshot, VibeCloudStore } from "../../state/store.ts";
import { formatAgo, formatUsd } from "./format.ts";

export interface AppDrawersProps {
  readonly snapshot: VibeCloudSnapshot;
  readonly store: VibeCloudStore;
}

export function AppDrawers({ snapshot, store }: AppDrawersProps) {
  const { activeDrawer, projectData, approvals, auth, busy } = snapshot;

  if (activeDrawer !== "running" && activeDrawer !== "bell") {
    return null;
  }

  const pendingApprovals = approvals.filter((item) => item.status === "pending");
  const role = auth.role;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-foreground/35"
      onClick={(event) => {
        if (event.target === event.currentTarget) store.setDrawer(null);
      }}
    >
      <aside
        aria-label={activeDrawer === "running" ? "Running activity" : "Waiting on you"}
        className="flex h-full w-full max-w-md flex-col border-l border-border bg-card shadow-lg"
      >
        <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-3">
          <div className="flex items-center gap-2">
            {activeDrawer === "running" ? (
              <Cpu className="size-4 text-brand" aria-hidden="true" />
            ) : (
              <Bell className="size-4 text-warn" aria-hidden="true" />
            )}
            <h2 className="text-sm font-semibold text-foreground">
              {activeDrawer === "running"
                ? `${projectData.running.length} running`
                : `Waiting on you (${pendingApprovals.length})`}
            </h2>
          </div>
          <Button
            variant="ghost"
            size="icon"
            aria-label="Close drawer"
            onClick={() => store.setDrawer(null)}
          >
            <X className="size-4" aria-hidden="true" />
          </Button>
        </div>

        <ScrollArea className="min-h-0 flex-1 p-4">
          {activeDrawer === "running" ? (
            projectData.running.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                Nothing is running right now. Containers hibernate automatically after 10 minutes
                idle so you never pay for forgotten boxes.
              </p>
            ) : (
              <div className="flex flex-col gap-2.5">
                {projectData.running.map((item) => (
                  <Card key={item.id} className="gap-2 p-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2">
                        <StatusDot
                          tone={item.state === "run" ? "run" : item.state === "fail" ? "fail" : "ok"}
                          label={item.state}
                        />
                        <span className="truncate text-xs font-semibold text-foreground">
                          {item.label}
                        </span>
                      </div>
                      <span className="font-mono text-xs text-muted-foreground" data-num="">
                        {item.secs}s
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                      <span className="truncate font-mono">{item.whereLabel}</span>
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={busy}
                        onClick={() =>
                          void store.sendChatAction({
                            body: item.id,
                            mode: "build",
                            threadId: item.threadId,
                            action: "stop",
                          })
                        }
                      >
                        <Square className="size-3" aria-hidden="true" />
                        <span>Stop</span>
                      </Button>
                    </div>
                  </Card>
                ))}
              </div>
            )
          ) : pendingApprovals.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              Nothing waiting on you right now. Approvals expire automatically after 24 hours.
            </p>
          ) : (
            <div className="flex flex-col gap-3">
              {pendingApprovals.map((item) => {
                const canSettle = role != null && item.targetRoles.includes(role);
                return (
                  <Card key={item.id} className="gap-2.5 p-3.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex flex-col gap-0.5">
                        <span className="text-xs font-semibold text-foreground">{item.title}</span>
                        <span className="text-xs text-muted-foreground">{item.detail}</span>
                      </div>
                      <Badge variant="warn">{item.kind}</Badge>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                      <span>
                        {item.cents > 0 ? `${formatUsd(item.cents)} · ` : ""}
                        {formatAgo(item.createdAt)}
                      </span>
                      {canSettle ? (
                        <div className="flex items-center gap-1.5">
                          <Button
                            variant="ghost"
                            size="sm"
                            disabled={busy}
                            onClick={() => void store.decideApproval(item.id, "reject", false)}
                          >
                            Decline
                          </Button>
                          <Button
                            variant="primary"
                            size="sm"
                            disabled={busy}
                            onClick={() => {
                              if (item.requiresPasskey) {
                                store.openPasskeyStepUp({
                                  title: item.title,
                                  detail: item.detail,
                                  actionLabel: "Approve with passkey",
                                  onConfirm: async (verified) => {
                                    await store.decideApproval(item.id, "approve", verified);
                                  },
                                });
                              } else {
                                void store.decideApproval(item.id, "approve", false);
                              }
                            }}
                          >
                            <Check className="size-3.5" aria-hidden="true" />
                            <span>{item.requiresPasskey ? "Approve with passkey" : "Approve"}</span>
                          </Button>
                        </div>
                      ) : (
                        <span className="text-xs text-muted-foreground">
                          Needs {item.targetRoles.join(" or ")}
                        </span>
                      )}
                    </div>
                  </Card>
                );
              })}
            </div>
          )}
        </ScrollArea>
      </aside>
    </div>
  );
}
