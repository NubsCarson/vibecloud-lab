export type CheckStageVisual = "ok" | "run" | "fail" | "cut" | "reused" | "off";

export interface CheckStageItem {
  readonly id: string;
  readonly label: string;
  readonly status: CheckStageVisual;
  readonly durationSecs?: number;
}

const TEN_CHECK_STAGE_LABELS: readonly string[] = [
  "Set up",
  "Generate",
  "Model",
  "Simulate",
  "Replay",
  "Types",
  "Proofs",
  "Tests",
  "Click-through",
  "Deploy preview",
];

export interface CheckStageBarProps {
  readonly stages: readonly CheckStageItem[];
  readonly label?: string;
}

export function CheckStageBar({ stages, label = "10-stage check progress" }: CheckStageBarProps) {
  const normalized: readonly CheckStageItem[] =
    stages.length >= 10
      ? stages.slice(0, 10)
      : TEN_CHECK_STAGE_LABELS.map((stageLabel, idx) => {
          const found = stages[idx];
          return (
            found ?? {
              id: `stage-${stageLabel.toLowerCase().replace(/\s+/g, "-")}`,
              label: stageLabel,
              status: "off" as const,
            }
          );
        });

  const passedCount = normalized.filter(
    (s) => s.status === "ok" || s.status === "reused",
  ).length;
  const reusedCount = normalized.filter((s) => s.status === "reused").length;
  const failedStage = normalized.find((s) => s.status === "fail");

  return (
    <div className="flex flex-col gap-1.5">
      <div
        role="img"
        aria-label={`${label}: ${passedCount} of 10 passed${reusedCount > 0 ? `, ${reusedCount} reused from trusted cache` : ""}${failedStage ? `, failed at ${failedStage.label}` : ""}`}
        data-check-bar=""
      >
        {normalized.map((stage) => (
          <span
            key={stage.id}
            data-stage={stage.status}
            title={`${stage.label}: ${stage.status}${stage.durationSecs != null ? ` (${stage.durationSecs}s)` : ""}`}
          />
        ))}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <span data-num="">
          {passedCount}/10 stages
          {reusedCount > 0 ? ` · ${reusedCount} reused (cached $0)` : ""}
        </span>
        {failedStage && (
          <span className="font-medium text-destructive">Stopped at {failedStage.label}</span>
        )}
      </div>
    </div>
  );
}
