"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowDownUp, Check, ChevronDown, Plus, Upload } from "lucide-react";
import Link from "next/link";
import { buttonVariants, cn } from "@kryvex/ui";

function useDismiss(open: boolean, close: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (!ref.current?.contains(event.target as Node)) close();
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open, close]);
  return ref;
}

export function AddMenu({ addHref }: { addHref: string }) {
  const [open, setOpen] = useState(false);
  const ref = useDismiss(open, () => setOpen(false));
  return (
    <div ref={ref} className="relative shrink-0">
      <button
        type="button"
        aria-label="Add"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className={buttonVariants({ variant: "primary", className: "gap-1.5" })}
      >
        <Plus className="h-4 w-4" />
        Add
        <ChevronDown className="h-3.5 w-3.5" />
      </button>
      {open && (
        <div
          role="menu"
          aria-label="Add"
          className="absolute right-0 top-full z-40 mt-2 w-44 rounded-lg border border-border bg-card p-1 shadow-lg"
        >
          <Link
            role="menuitem"
            href={addHref}
            onClick={() => setOpen(false)}
            className="flex min-h-10 items-center gap-2 rounded-md px-3 text-sm text-foreground hover:bg-surface-2"
          >
            <Plus className="h-4 w-4" />
            New item
          </Link>
          <Link
            role="menuitem"
            href="/import"
            onClick={() => setOpen(false)}
            className="flex min-h-10 items-center gap-2 rounded-md px-3 text-sm text-foreground hover:bg-surface-2"
          >
            <Upload className="h-4 w-4" />
            Import
          </Link>
        </div>
      )}
    </div>
  );
}

export type SortKey = "recent" | "name";

export function SortMenu({
  value,
  onChange,
}: {
  value: SortKey;
  onChange: (value: SortKey) => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useDismiss(open, () => setOpen(false));
  return (
    <div ref={ref} className="relative shrink-0">
      <button
        type="button"
        aria-label={`Sort items: ${value === "recent" ? "Recently updated" : "Name A to Z"}`}
        title="Sort items"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="flex h-10 w-10 items-center justify-center rounded-md border border-border bg-surface text-text-secondary hover:bg-surface-2 hover:text-foreground"
      >
        <ArrowDownUp className="h-4.5 w-4.5" />
      </button>
      {open && (
        <div
          role="menu"
          aria-label="Sort items"
          className="absolute right-0 top-full z-40 mt-2 w-48 rounded-lg border border-border bg-card p-1 shadow-lg"
        >
          {(
            [
              ["recent", "Recently updated"],
              ["name", "Name (A–Z)"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="menuitemradio"
              aria-checked={value === key}
              onClick={() => {
                onChange(key);
                setOpen(false);
              }}
              className={cn(
                "flex min-h-10 w-full items-center justify-between rounded-md px-3 text-left text-sm hover:bg-surface-2",
                value === key ? "text-primary" : "text-foreground",
              )}
            >
              {label}
              {value === key && <Check className="h-4 w-4" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
