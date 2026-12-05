import { useState } from "react";
import { Check, Edit3, Play } from "lucide-react";
import type { PrdRuleStatus, PrdSyncState } from "@repo/contracts";
import { Badge, Button, Card, StatusDot, Textarea } from "@repo/ui";
import { activeProjectOf, mayPermission, type ScreenProps } from "../state/store.ts";

function syncLabel(syncState: PrdSyncState): { readonly label: string; readonly variant: "ok" | "warn" | "destructive" } {
  if (syncState === "InStep") return { label: "In step", variant: "ok" };
  if (syncState === "PrdAhead") return { label: "Story out of date", variant: "warn" };
  if (syncState === "SpecAhead") return { label: "PRD out of date", variant: "warn" };
  return { label: "Both moved", variant: "destructive" };
}

function ruleTone(status: PrdRuleStatus, checking: boolean): "ok" | "run" | "fail" | "off" {
  if (checking) return "run";
  if (status === "Proved" || status === "Tested") return "ok";
  if (status === "Failing") return "fail";
  return "off";
}

function ruleLabel(status: PrdRuleStatus, checking: boolean): string {
  if (checking) return "Checking";
  if (status === "Proved") return "Proved";
  if (status === "Tested") return "Tested";
  if (status === "Failing") return "Failing";
  return "Not checked";
}

export function PrdScreen({ snapshot, store }: ScreenProps) {
  const { projectData, busy } = snapshot;
  const project = activeProjectOf(snapshot);
  const canBuild = mayPermission(snapshot, "Build");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftBody, setDraftBody] = useState("");
  const [expandedRuleId, setExpandedRuleId] = useState<string | null>(null);

  if (!project) {
    return (
      <Card className="p-6 text-sm text-muted-foreground">
        Select a project to inspect its PRD sections, linked stories, and Quint/Dafny proofs.
      </Card>
    );
  }

  const allRules = projectData.prd.flatMap((sec) => sec.stories.flatMap((story) => story.rules));
  const provedCount = allRules.filter((r) => r.status === "Proved").length;
  const failingCount = allRules.filter((r) => r.status === "Failing").length;

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h1 className="text-xl font-semibold tracking-tight text-foreground">
            {project.name} · Product Requirements
          </h1>
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            {failingCount > 0 && (
              <span className="font-semibold text-destructive" data-num="">
                {failingCount} failing ·
              </span>
            )}
            <span data-num="">
              {provedCount} of {allRules.length} rules proved
            </span>
          </div>
        </div>
        {canBuild && (
          <Button
            variant="outline"
            size="sm"
            loading={busy}
            onClick={() => void store.runChecks({ trustedMain: true })}
          >
            <Play className="size-3.5" aria-hidden="true" />
            <span>Re-verify proofs</span>
          </Button>
        )}
      </div>

      {projectData.prd.length === 0 ? (
        <Card className="p-6 text-sm text-muted-foreground">
          No PRD sections yet. Start a prompt in Chat to draft the first requirement and linked
          story automatically.
        </Card>
      ) : (
        <div className="flex flex-col gap-5">
          {projectData.prd.map((section) => {
            const sync = syncLabel(section.syncState);
            const isEditing = editingId === section.id;
            return (
              <Card key={section.id} className="gap-4 p-5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-base font-semibold text-foreground">{section.title}</h2>
                    <span className="font-mono text-xs text-muted-foreground" data-num="">
                      v{section.version}
                    </span>
                    <Badge variant={sync.variant}>{sync.label}</Badge>
                  </div>
                  {canBuild && !isEditing && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setEditingId(section.id);
                        setDraftBody(section.bodyMd);
                      }}
                    >
                      <Edit3 className="size-3.5" aria-hidden="true" />
                      <span>Edit</span>
                    </Button>
                  )}
                </div>

                {isEditing ? (
                  <form
                    className="flex flex-col gap-2.5"
                    onSubmit={(event) => {
                      event.preventDefault();
                      void store.updatePrdSection(section.id, draftBody).then(() => {
                        setEditingId(null);
                      });
                    }}
                  >
                    <Textarea
                      aria-label={`Edit ${section.title}`}
                      rows={4}
                      value={draftBody}
                      onChange={(event) => setDraftBody(event.target.value)}
                    />
                    <div className="flex items-center justify-end gap-2">
                      <Button variant="ghost" size="sm" onClick={() => setEditingId(null)}>
                        Cancel
                      </Button>
                      <Button type="submit" variant="primary" size="sm" loading={busy}>
                        <Check className="size-3.5" aria-hidden="true" />
                        <span>Save section</span>
                      </Button>
                    </div>
                  </form>
                ) : (
                  <p className="text-sm leading-relaxed text-foreground whitespace-pre-wrap">
                    {section.bodyMd}
                  </p>
                )}

                {section.stories.length > 0 && (
                  <div className="flex flex-col divide-y divide-border rounded-lg border border-border bg-background">
                    {section.stories.map((story) => {
                      const storySync = syncLabel(story.syncState);
                      const storyProved = story.rules.filter((r) => r.status === "Proved").length;
                      const storyFailing = story.rules.filter((r) => r.status === "Failing").length;
                      return (
                        <div key={story.id} className="flex flex-col gap-2.5 p-3.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-xs font-semibold text-foreground">
                                {story.title}
                              </span>
                              <Badge variant={storySync.variant}>{storySync.label}</Badge>
                            </div>
                            <span className="text-xs text-muted-foreground" data-num="">
                              {storyFailing > 0 && (
                                <span className="font-semibold text-destructive">
                                  {storyFailing} failing ·{" "}
                                </span>
                              )}
                              {storyProved} of {story.rules.length} proved
                            </span>
                          </div>
                          <p className="text-xs text-muted-foreground">{story.bodyMd}</p>
                          <ul className="flex flex-col gap-1.5">
                            {story.rules.map((rule) => {
                              const open = expandedRuleId === rule.id;
                              return (
                                <li key={rule.id} className="flex flex-col gap-1">
                                  <button
                                    type="button"
                                    onClick={() => setExpandedRuleId(open ? null : rule.id)}
                                    className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-md px-2 py-1 text-left text-xs hover:bg-muted"
                                  >
                                    <span className="flex items-center gap-2 text-foreground">
                                      <StatusDot tone={ruleTone(rule.status, rule.checking)} />
                                      <span>{rule.heading}</span>
                                    </span>
                                    <span className="font-mono text-xs text-muted-foreground">
                                      {ruleLabel(rule.status, rule.checking)}
                                    </span>
                                  </button>
                                  {open && (
                                    <pre className="overflow-x-auto rounded-md bg-muted p-2.5 font-mono text-xs text-foreground">
                                      {rule.quintSource}
                                    </pre>
                                  )}
                                </li>
                              );
                            })}
                          </ul>
                        </div>
                      );
                    })}
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
