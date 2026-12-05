import { cn } from "../lib/cn.ts";

export type StatusTone = "ok" | "run" | "wait" | "fail" | "off";

export interface StatusDotProps {
  readonly tone: StatusTone;
  readonly label?: string;
  readonly className?: string;
}

function dotToneClass(tone: StatusTone): string {
  if (tone === "ok") return "bg-ok";
  if (tone === "run") return "bg-brand motion-safe:animate-pulse";
  if (tone === "wait") return "bg-warn";
  if (tone === "fail") return "bg-destructive";
  return "border border-input bg-transparent";
}

export function StatusDot({ tone, label, className }: StatusDotProps) {
  return (
    <span
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      className={cn("inline-block size-2 shrink-0 rounded-full", dotToneClass(tone), className)}
    />
  );
}
