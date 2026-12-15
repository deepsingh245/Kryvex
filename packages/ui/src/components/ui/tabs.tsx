"use client";

import * as React from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "../../lib/utils";

export interface TabItem<T extends string> {
  value: T;
  label: string;
  icon?: LucideIcon;
}

export interface TabsProps<T extends string> {
  /** Shared prefix for tab/panel ids — pair panels via tabPanelProps(). */
  idBase: string;
  value: T;
  onValueChange: (value: T) => void;
  items: readonly TabItem<T>[];
  "aria-label": string;
  className?: string;
}

export function tabPanelProps(idBase: string, value: string) {
  return {
    role: "tabpanel" as const,
    id: `${idBase}-panel-${value}`,
    "aria-labelledby": `${idBase}-tab-${value}`,
    tabIndex: 0,
  };
}

/**
 * WAI-ARIA tablist with roving focus (Left/Right/Home/End). Underline-free
 * pill style; scrolls horizontally on narrow screens rather than wrapping.
 */
export function Tabs<T extends string>({
  idBase,
  value,
  onValueChange,
  items,
  className,
  ...props
}: TabsProps<T>) {
  const refs = React.useRef<(HTMLButtonElement | null)[]>([]);

  function onKeyDown(e: React.KeyboardEvent, index: number) {
    const last = items.length - 1;
    const target =
      e.key === "ArrowRight"
        ? index === last
          ? 0
          : index + 1
        : e.key === "ArrowLeft"
          ? index === 0
            ? last
            : index - 1
          : e.key === "Home"
            ? 0
            : e.key === "End"
              ? last
              : null;
    if (target === null) return;
    e.preventDefault();
    onValueChange(items[target]!.value);
    refs.current[target]?.focus();
  }

  return (
    <div
      role="tablist"
      aria-label={props["aria-label"]}
      className={cn(
        "flex min-w-0 gap-0.5 overflow-x-auto rounded-lg border border-border p-0.5 [scrollbar-width:none]",
        className,
      )}
    >
      {items.map(({ value: v, label, icon: Icon }, index) => {
        const selected = v === value;
        return (
          <button
            key={v}
            ref={(el) => {
              refs.current[index] = el;
            }}
            type="button"
            role="tab"
            id={`${idBase}-tab-${v}`}
            aria-selected={selected}
            aria-controls={`${idBase}-panel-${v}`}
            tabIndex={selected ? 0 : -1}
            onClick={() => onValueChange(v)}
            onKeyDown={(e) => onKeyDown(e, index)}
            className={cn(
              "flex h-8 shrink-0 items-center gap-1.5 rounded-md px-3 text-sm font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              selected
                ? "bg-primary text-primary-foreground"
                : "text-text-secondary hover:text-foreground",
            )}
          >
            {Icon && <Icon className="h-4 w-4" strokeWidth={1.75} />}
            {label}
          </button>
        );
      })}
    </div>
  );
}
