import type { ComponentProps } from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "../lib/cn.ts";

const alertVariants = cva("rounded-lg border px-3.5 py-2.5 text-sm", {
  variants: {
    variant: {
      default: "border-border bg-muted/60 text-foreground",
      info: "border-info/30 bg-info/8 text-foreground",
      ok: "border-ok/35 bg-ok/8 text-foreground",
      warn: "border-warn/40 bg-warn/10 text-foreground",
      destructive: "border-destructive/40 bg-destructive/10 text-destructive",
    },
  },
  defaultVariants: {
    variant: "default",
  },
});

export type AlertProps = ComponentProps<"div"> & VariantProps<typeof alertVariants>;

export function Alert({ className, variant, ...props }: AlertProps) {
  return <div role="status" className={cn(alertVariants({ variant }), className)} {...props} />;
}
