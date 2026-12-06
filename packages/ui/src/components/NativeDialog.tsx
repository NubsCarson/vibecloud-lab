import type { ReactNode } from "react";
import { X } from "lucide-react";
import { cn, focusRing } from "../lib/cn.ts";

export interface NativeDialogProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly title: string;
  readonly description?: string;
  readonly size?: "sm" | "md" | "lg";
  readonly children: ReactNode;
  readonly className?: string;
}

function sizeWidthClass(size: NonNullable<NativeDialogProps["size"]>): string {
  if (size === "sm") return "max-w-md";
  if (size === "lg") return "max-w-2xl";
  return "max-w-lg";
}

export function NativeDialog({
  open,
  onOpenChange,
  title,
  description,
  size = "md",
  children,
  className,
}: NativeDialogProps) {
  if (!open) return null;

  const dialogRef = (node: HTMLDialogElement | null) => {
    if (!node) return;
    if (!node.open) {
      if (typeof node.showModal === "function") {
        try {
          node.showModal();
        } catch {
          node.setAttribute("open", "");
        }
      } else {
        node.setAttribute("open", "");
      }
    }
    return () => {
      if (node.open && typeof node.close === "function") {
        try {
          node.close();
        } catch {
          node.removeAttribute("open");
        }
      }
    };
  };

  return (
    <dialog
      ref={dialogRef}
      aria-label={title}
      onCancel={(event) => {
        event.preventDefault();
        onOpenChange(false);
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onOpenChange(false);
        }
      }}
      className={cn(
        "fixed inset-0 m-auto w-full rounded-xl border border-border bg-card p-0 text-card-foreground shadow-lg backdrop:bg-foreground/40",
        sizeWidthClass(size),
        className,
      )}
    >
      <div className="flex max-h-dvh flex-col overflow-hidden">
        <div className="flex items-start justify-between gap-3 border-b border-border px-5 py-4">
          <div className="flex min-w-0 flex-col gap-0.5">
            <h2 className="text-base font-semibold tracking-tight text-foreground">{title}</h2>
            {description && <p className="text-xs text-muted-foreground">{description}</p>}
          </div>
          <button
            type="button"
            aria-label={`Close ${title}`}
            onClick={() => onOpenChange(false)}
            className={cn(
              focusRing,
              "inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground",
            )}
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>
        <div className="overflow-y-auto px-5 py-4">{children}</div>
      </div>
    </dialog>
  );
}
