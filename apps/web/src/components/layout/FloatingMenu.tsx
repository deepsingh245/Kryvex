"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

export const FLOATING_MENU_ITEM =
  "flex min-h-10 w-full items-center gap-2.5 rounded-md px-3 text-left text-sm text-foreground transition-colors hover:bg-surface-2 focus-visible:bg-surface-2 focus-visible:outline-none";

/** One floating surface for vault actions, sidebar actions, and account menus. */
export function FloatingMenu({
  open,
  onOpenChange,
  label,
  trigger,
  children,
  placement = "bottom",
  width = 192,
  role = "menu",
  fullWidth = false,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  label: string;
  trigger: ReactNode;
  children: ReactNode;
  placement?: "top" | "bottom";
  width?: number;
  role?: "menu" | "dialog";
  fullWidth?: boolean;
}) {
  const anchor = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState({ top: 0, left: 0, ready: false });

  useEffect(() => {
    if (!open) return;
    function place() {
      const rect = anchor.current?.getBoundingClientRect();
      const height = panel.current?.offsetHeight ?? 0;
      if (!rect) return;
      const spaceBelow = window.innerHeight - rect.bottom;
      const above =
        placement === "top" ||
        (spaceBelow < height + 12 && rect.top > spaceBelow);
      setPosition({
        top: Math.max(
          8,
          Math.min(
            window.innerHeight - height - 8,
            above ? rect.top - height - 6 : rect.bottom + 6,
          ),
        ),
        left: Math.max(
          8,
          Math.min(window.innerWidth - width - 8, rect.right - width),
        ),
        ready: true,
      });
    }
    function outside(event: PointerEvent) {
      const target = event.target as Node;
      if (!anchor.current?.contains(target) && !panel.current?.contains(target))
        onOpenChange(false);
    }
    function escape(event: KeyboardEvent) {
      if (event.key === "Escape") onOpenChange(false);
    }
    place();
    window.addEventListener("resize", place);
    document.addEventListener("scroll", place, true);
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      window.removeEventListener("resize", place);
      document.removeEventListener("scroll", place, true);
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open, onOpenChange, placement, width]);

  return (
    <div
      ref={anchor}
      className={fullWidth ? "relative min-w-0 w-full" : "relative shrink-0"}
      onClick={(event) => event.stopPropagation()}
    >
      {trigger}
      {open &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={panel}
            role={role}
            aria-label={label}
            style={{
              position: "fixed",
              top: position.top,
              left: position.left,
              width,
              visibility: position.ready ? "visible" : "hidden",
            }}
            className="z-50 rounded-lg border border-border bg-card p-1 shadow-lg"
          >
            {children}
          </div>,
          document.body,
        )}
    </div>
  );
}
