import type { ComponentProps } from "react";
import { cn, focusRing } from "../lib/cn.ts";

export type SelectProps = ComponentProps<"select">;

export function Select({ className, ...props }: SelectProps) {
  return (
    <select
      className={cn(
        focusRing,
        "flex h-9 w-full min-w-0 cursor-pointer rounded-md border border-input bg-card px-2.5 py-1.5 text-sm text-foreground transition-colors disabled:cursor-not-allowed disabled:opacity-50",
        className,
      )}
      {...props}
    />
  );
}
