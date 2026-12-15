"use client";

import { X } from "lucide-react";
import { useId, useState, type KeyboardEvent } from "react";
import { Label } from "./ui/label";

export interface TagsInputProps {
  label: string;
  values: string[];
  onChange: (values: string[]) => void;
  placeholder?: string;
  suggestions?: string[];
}

// Shared by ItemContentBase.tags and LoginContent.websites — both are
// plain string lists edited as removable chips.
export function TagsInput({
  label,
  values,
  onChange,
  placeholder,
  suggestions = [],
}: TagsInputProps) {
  const [draft, setDraft] = useState("");
  const [focused, setFocused] = useState(false);
  const [active, setActive] = useState(0);
  const [navigated, setNavigated] = useState(false);
  const inputId = useId();
  const matches = suggestions.filter(
    (tag) =>
      !values.some(
        (value) => value.toLocaleLowerCase() === tag.toLocaleLowerCase(),
      ) && tag.toLocaleLowerCase().includes(draft.trim().toLocaleLowerCase()),
  );

  function select(value: string) {
    if (
      !values.some(
        (tag) => tag.toLocaleLowerCase() === value.toLocaleLowerCase(),
      )
    ) {
      onChange([...values, value]);
    }
    setDraft("");
    setActive(0);
    setNavigated(false);
  }

  function commit() {
    const trimmed = draft.trim();
    if (trimmed)
      select(
        matches.find(
          (tag) => tag.toLocaleLowerCase() === trimmed.toLocaleLowerCase(),
        ) ?? trimmed,
      );
    else setDraft("");
  }

  function handleKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown" && matches.length) {
      e.preventDefault();
      setActive((index) => (index + 1) % matches.length);
      setNavigated(true);
      return;
    }
    if (e.key === "ArrowUp" && matches.length) {
      e.preventDefault();
      setActive((index) => (index - 1 + matches.length) % matches.length);
      setNavigated(true);
      return;
    }
    if (e.key === "Escape") {
      setFocused(false);
      return;
    }
    if (e.key === "Enter" || e.key === ",") {
      e.preventDefault();
      if (e.key === "Enter" && focused && navigated && matches.length)
        select(matches[Math.min(active, matches.length - 1)]!);
      else commit();
    }
  }

  function remove(value: string) {
    onChange(values.filter((v) => v !== value));
  }

  return (
    <div className="relative flex flex-col gap-1.5">
      <Label htmlFor={inputId}>{label}</Label>
      <div className="flex flex-wrap items-center gap-1.5 rounded-md border border-border-strong bg-surface px-3 py-2 shadow-sm focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/40">
        {values.map((value) => (
          <span
            key={value}
            className="flex items-center gap-1 rounded-full bg-surface-2 py-1 pl-2.5 pr-1.5 text-xs font-medium text-text-secondary"
          >
            {value}
            <button
              type="button"
              onClick={() => remove(value)}
              aria-label={`Remove ${value}`}
              className="rounded-full p-0.5 text-text-muted transition-colors hover:bg-border-strong hover:text-foreground"
            >
              <X className="h-3 w-3" strokeWidth={2} />
            </button>
          </span>
        ))}
        <input
          id={inputId}
          value={draft}
          placeholder={placeholder}
          onChange={(e) => {
            setDraft(e.target.value);
            setActive(0);
            setNavigated(false);
          }}
          onKeyDown={handleKeyDown}
          onFocus={() => setFocused(true)}
          onBlur={() => {
            setFocused(false);
            commit();
          }}
          role={suggestions.length ? "combobox" : undefined}
          aria-autocomplete={suggestions.length ? "list" : undefined}
          aria-expanded={
            suggestions.length ? focused && matches.length > 0 : undefined
          }
          aria-controls={
            suggestions.length ? `${inputId}-suggestions` : undefined
          }
          className="min-w-24 flex-1 bg-transparent text-sm text-foreground outline-none placeholder:text-text-muted"
        />
      </div>
      {focused && matches.length > 0 && (
        <div
          id={`${inputId}-suggestions`}
          role="listbox"
          aria-label={`Existing ${label.toLowerCase()}`}
          className="absolute left-0 right-0 top-full z-50 mt-1 max-h-48 overflow-y-auto rounded-md border border-border bg-card p-1 shadow-lg"
        >
          {matches.map((tag, index) => (
            <button
              key={tag}
              type="button"
              role="option"
              aria-selected={index === active}
              onPointerDown={(event) => event.preventDefault()}
              onClick={() => select(tag)}
              className={
                index === active
                  ? "flex w-full rounded-sm bg-primary/15 px-3 py-2 text-left text-sm text-primary"
                  : "flex w-full rounded-sm px-3 py-2 text-left text-sm text-foreground hover:bg-surface-2"
              }
            >
              {tag}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
