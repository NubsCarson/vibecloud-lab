import { useState, type ReactNode } from "react";
import { cn } from "../lib/cn.ts";

export interface PopoverProps {
  readonly trigger: (props: {
    readonly open: boolean;
    readonly toggle: () => void;
    readonly close: () => void;
  }) => ReactNode;
  readonly children: (props: { readonly close: () => void }) => ReactNode;
  readonly align?: "start" | "end";
  readonly side?: "bottom" | "top";
  readonly className?: string;
}

export function Popover({
  trigger,
  children,
  align = "end",
  side = "bottom",
  className,
}: PopoverProps) {
  const [open, setOpen] = useState(false);

  const containerRef = (node: HTMLDivElement | null) => {
    if (!node || !open || typeof document === "undefined") return;
    const onPointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && !node.contains(event.target)) {
        setOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  };

  return (
    <div ref={containerRef} className="relative inline-flex min-w-0">
      {trigger({
        open,
        toggle: () => setOpen((prev) => !prev),
        close: () => setOpen(false),
      })}
      {open && (
        <div
          role="dialog"
          className={cn(
            "absolute z-50 min-w-52 rounded-lg border border-border bg-popover p-1 text-popover-foreground shadow-md",
            align === "start" ? "left-0" : "right-0",
            side === "top" ? "bottom-full mb-1.5" : "top-full mt-1.5",
            className,
          )}
        >
          {children({ close: () => setOpen(false) })}
        </div>
      )}
    </div>
  );
}
