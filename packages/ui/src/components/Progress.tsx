import type { ComponentProps } from "react";
import * as ProgressPrimitive from "@radix-ui/react-progress";
import { cn } from "../lib/cn.ts";

export type ProgressProps = Omit<ComponentProps<typeof ProgressPrimitive.Root>, "children"> & {
  readonly value?: number | null;
  readonly max?: number;
  readonly tone?: "default" | "ok" | "warn" | "destructive" | "brand";
};

function toneBarClass(tone: NonNullable<ProgressProps["tone"]>): string {
  if (tone === "ok") return "bg-ok";
  if (tone === "warn") return "bg-warn";
  if (tone === "destructive") return "bg-destructive";
  if (tone === "brand") return "bg-brand";
  return "bg-foreground";
}

export function Progress({
  value,
  max = 100,
  tone = "default",
  className,
  ...props
}: ProgressProps) {
  const safeMax = max > 0 ? max : 100;
  const done = value == null ? null : max > 0 ? Math.min(Math.max(value, 0), max) : 0;
  const ratio = done === null || max <= 0 ? 0 : done / max;
  return (
    <ProgressPrimitive.Root
      value={done}
      max={safeMax}
      className={cn("h-1.5 w-full overflow-hidden rounded-full bg-muted", className)}
      {...props}
    >
      <ProgressPrimitive.Indicator
        className={cn(
          "size-full origin-left rounded-full transition-transform",
          toneBarClass(tone),
          done === null && "animate-pulse",
        )}
        style={done === null ? undefined : { transform: `scaleX(${ratio})` }}
      />
    </ProgressPrimitive.Root>
  );
}
