import type { ComponentProps } from "react";
import { Loader2 } from "lucide-react";
import { cn } from "../lib/cn.ts";

export interface SpinnerProps extends ComponentProps<"span"> {
  readonly size?: "sm" | "md" | "lg";
}

export function Spinner({ size = "md", className, ...props }: SpinnerProps) {
  const sizeClass = size === "sm" ? "size-3.5" : size === "lg" ? "size-6" : "size-4";
  return (
    <span className={cn("inline-flex items-center justify-center", className)} {...props}>
      <Loader2 className={cn(sizeClass, "animate-spin text-muted-foreground")} aria-hidden="true" />
    </span>
  );
}
