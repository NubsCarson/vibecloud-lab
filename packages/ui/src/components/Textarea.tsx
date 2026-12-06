import type { ComponentProps } from "react";
import { cn, focusRing } from "../lib/cn.ts";

export type TextareaProps = ComponentProps<"textarea">;

export function Textarea({ className, ...props }: TextareaProps) {
  return (
    <textarea
      className={cn(
        focusRing,
        "flex min-h-18 w-full min-w-0 resize-y rounded-md border border-input bg-card px-2.5 py-2 text-sm leading-relaxed text-foreground transition-colors placeholder:text-muted-foreground disabled:cursor-not-allowed disabled:opacity-50",
        className,
      )}
      {...props}
    />
  );
}
