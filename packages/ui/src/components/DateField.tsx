"use client";

import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { Label } from "./ui/label";

export interface DateFieldProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
}

function validDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year!, month! - 1, day!));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month! - 1 &&
    date.getUTCDate() === day
  );
}

function isoDate(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

export function DateField({ label, value, onChange }: DateFieldProps) {
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const [draft, setDraft] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState(() =>
    validDate(value) ? new Date(`${value}T12:00:00`) : new Date(),
  );

  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  const first = new Date(month.getFullYear(), month.getMonth(), 1);
  const offset = first.getDay();
  const days = Array.from(
    { length: 42 },
    (_, index) =>
      new Date(first.getFullYear(), first.getMonth(), index - offset + 1),
  );
  const monthLabel = new Intl.DateTimeFormat(undefined, {
    month: "long",
    year: "numeric",
  }).format(first);

  function choose(date: Date) {
    onChange(isoDate(date));
    setDraft(null);
    setOpen(false);
  }

  return (
    <div ref={root} className="relative flex flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <div className="flex h-11 items-center rounded-md border border-border-strong bg-surface shadow-sm focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/40">
        <input
          id={id}
          type="text"
          inputMode="numeric"
          value={draft ?? value}
          placeholder="YYYY-MM-DD"
          aria-label={label}
          onChange={(event) => {
            const next = event.target.value;
            if (!next || validDate(next)) {
              onChange(next);
              setDraft(null);
            } else setDraft(next);
          }}
          onBlur={() => {
            setDraft(null);
          }}
          className="h-full min-w-0 flex-1 bg-transparent px-3.5 text-sm text-foreground outline-none placeholder:text-text-muted"
        />
        <button
          type="button"
          aria-label={`Choose ${label.toLowerCase()}`}
          aria-expanded={open}
          aria-haspopup="dialog"
          onClick={() => {
            setMonth(
              validDate(value) ? new Date(`${value}T12:00:00`) : new Date(),
            );
            setOpen((current) => !current);
          }}
          className="mr-1 flex h-9 w-9 items-center justify-center rounded-md text-text-secondary hover:bg-surface-2 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <CalendarDays className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
      {open && (
        <div
          role="dialog"
          aria-label={`${label} calendar`}
          className="absolute left-0 top-full z-50 mt-1.5 w-[18rem] max-w-[calc(100vw-2rem)] rounded-lg border border-border bg-card p-3 text-foreground shadow-lg"
        >
          <div className="mb-3 flex items-center justify-between">
            <button
              type="button"
              aria-label="Previous month"
              onClick={() =>
                setMonth(new Date(first.getFullYear(), first.getMonth() - 1, 1))
              }
              className="rounded-md p-1.5 hover:bg-surface-2"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="text-sm font-medium">{monthLabel}</span>
            <button
              type="button"
              aria-label="Next month"
              onClick={() =>
                setMonth(new Date(first.getFullYear(), first.getMonth() + 1, 1))
              }
              className="rounded-md p-1.5 hover:bg-surface-2"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
          <div className="grid grid-cols-7 gap-0.5 text-center text-xs">
            {["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"].map((day) => (
              <span key={day} className="py-1 text-text-muted">
                {day}
              </span>
            ))}
            {days.map((day) => {
              const date = isoDate(day);
              return (
                <button
                  key={date}
                  type="button"
                  aria-label={date}
                  aria-pressed={date === value}
                  onClick={() => choose(day)}
                  className={`h-8 rounded-md hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${date === value ? "bg-primary text-primary-foreground hover:bg-primary-hover" : day.getMonth() === first.getMonth() ? "text-foreground" : "text-text-muted"}`}
                >
                  {day.getDate()}
                </button>
              );
            })}
          </div>
          <div className="mt-2 flex justify-between border-t border-border pt-2 text-xs">
            <button
              type="button"
              onClick={() => {
                onChange("");
                setDraft(null);
                setOpen(false);
              }}
              className="rounded px-2 py-1 text-text-secondary hover:bg-surface-2"
            >
              Clear
            </button>
            <button
              type="button"
              onClick={() => choose(new Date())}
              className="rounded px-2 py-1 font-medium text-primary hover:bg-primary/10"
            >
              Today
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
