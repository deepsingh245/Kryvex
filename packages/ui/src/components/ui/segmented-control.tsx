"use client";

import type { LucideIcon } from "lucide-react";
import { cn } from "../../lib/utils";

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
  icon?: LucideIcon;
}

export interface SegmentedControlProps<T extends string> {
  value: T;
  onChange: (value: T) => void;
  options: readonly SegmentedOption<T>[];
  "aria-label": string;
  className?: string;
  /** Stretch segments to fill the container (default) or hug content. */
  fill?: boolean;
}

/**
 * Pill-shaped segmented control (view modes, theme). Toggle buttons with
 * aria-pressed; the active pill slides with a transform-only transition so
 * it stays smooth on low-end phones. Segments share equal width.
 */
export function SegmentedControl<T extends string>({
  value,
  onChange,
  options,
  className,
  fill = true,
  ...props
}: SegmentedControlProps<T>) {
  const index = Math.max(
    0,
    options.findIndex((o) => o.value === value),
  );
  return (
    <div
      role="group"
      aria-label={props["aria-label"]}
      className={cn(
        "relative isolate grid rounded-lg border border-border p-0.5",
        fill ? "w-full" : "w-fit",
        className,
      )}
      style={{
        gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))`,
      }}
    >
      <span
        aria-hidden="true"
        className="absolute inset-y-0.5 left-0.5 -z-10 rounded-md bg-primary transition-transform duration-200 ease-[cubic-bezier(0.23,1,0.32,1)]"
        style={{
          width: `calc((100% - 0.25rem) / ${options.length})`,
          transform: `translateX(${index * 100}%)`,
        }}
      />
      {options.map(({ value: v, label, icon: Icon }) => {
        const active = v === value;
        return (
          <button
            key={v}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(v)}
            className={cn(
              "flex h-8 min-w-0 items-center justify-center gap-1.5 rounded-md px-3 text-xs font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              active
                ? "text-primary-foreground"
                : "text-text-secondary hover:text-foreground",
            )}
          >
            {Icon && (
              <Icon className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
            )}
            <span className="truncate">{label}</span>
          </button>
        );
      })}
    </div>
  );
}
