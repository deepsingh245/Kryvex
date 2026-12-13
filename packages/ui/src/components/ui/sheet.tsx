"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { cn } from "../../lib/utils";

export interface SheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  side?: "left" | "right" | "bottom";
  /** Accessible name of the close button. */
  closeLabel?: string;
  children?: React.ReactNode;
  className?: string;
}

const PANEL_BY_SIDE = {
  left: "inset-y-0 left-0 w-full max-w-xs pl-[max(1.25rem,var(--safe-left,0px))] pt-[max(1.25rem,var(--safe-top,0px))] pb-[max(1.25rem,var(--safe-bottom,0px))] starting:-translate-x-full",
  right:
    "inset-y-0 right-0 w-full max-w-xs pr-[max(1.25rem,var(--safe-right,0px))] pt-[max(1.25rem,var(--safe-top,0px))] pb-[max(1.25rem,var(--safe-bottom,0px))] starting:translate-x-full",
  bottom:
    "inset-x-0 bottom-0 max-h-[85dvh] rounded-t-xl border-t border-border pb-[max(1.25rem,var(--safe-bottom,0px))] starting:translate-y-full",
} as const;

/**
 * Hand-rolled slide-over panel — mobile nav drawer, "More" bottom sheet and
 * the tablet item-details panel (KRYVEX_UI_README.md §16). Same escape/
 * backdrop-close contract as Dialog. Locks page scroll while open and pads
 * for device safe areas (notch, gesture bar) in the installed PWA.
 */
export function Sheet({
  open,
  onOpenChange,
  title,
  side = "left",
  closeLabel = "Close",
  children,
  className,
}: SheetProps) {
  const titleId = React.useId();
  const panelRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    if (!open) return;
    const previousFocus = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    panelRef.current?.focus();

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onOpenChange(false);
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = previousOverflow;
      previousFocus?.focus?.();
    };
  }, [open, onOpenChange]);

  if (!open || typeof document === "undefined") return null;

  return createPortal(
    <div className="fixed inset-0 z-50">
      <div
        className="absolute inset-0 bg-black/60 transition-opacity duration-200 starting:opacity-0"
        onClick={() => onOpenChange(false)}
        aria-hidden="true"
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={cn(
          "absolute flex flex-col gap-4 overflow-y-auto overscroll-contain bg-surface p-5 shadow-lg outline-none transition-transform duration-300 ease-[cubic-bezier(0.32,0.72,0,1)]",
          PANEL_BY_SIDE[side],
          className,
        )}
      >
        {side === "bottom" && (
          <span
            aria-hidden="true"
            className="mx-auto -mt-2 h-1 w-10 shrink-0 rounded-full bg-border-strong"
          />
        )}
        <div className="flex items-center justify-between">
          <h2 id={titleId} className="text-sm font-semibold text-foreground">
            {title}
          </h2>
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            aria-label={closeLabel}
            className="-mr-2 flex h-10 w-10 items-center justify-center rounded-md text-text-secondary transition-colors hover:bg-surface-2 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <X className="h-4 w-4" strokeWidth={1.75} />
          </button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
}
