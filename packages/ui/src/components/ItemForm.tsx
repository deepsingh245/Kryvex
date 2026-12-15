"use client";

import { Plus, Sparkles, Trash2 } from "lucide-react";
import {
  useEffect,
  useId,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import type { CustomField, ItemContent, ItemType } from "@kryvex/types";
import { itemContentSchema } from "@kryvex/validation";
import { ITEM_TYPE_FIELD_CONFIG, type ItemFieldConfig } from "../fieldConfig";
import { cn } from "../lib/utils";
import { BooleanField } from "./BooleanField";
import { Button } from "./ui/button";
import { CopyableTextField } from "./CopyableTextField";
import { CustomFieldsEditor } from "./CustomFieldsEditor";
import { DateField } from "./DateField";
import { Input } from "./ui/input";
import { MultilineField } from "./MultilineField";
import { PasswordGeneratorPanel } from "./PasswordGeneratorPanel";
import { SecretField } from "./SecretField";
import { TagsInput } from "./TagsInput";
import { TextField } from "./TextField";

export interface ItemFormProps {
  type: ItemType;
  initialContent?: ItemContent;
  onSubmit: (content: ItemContent) => void;
  onCancel: () => void;
  submitting?: boolean;
  clipboardClearSeconds?: number | undefined;
  /** Error from the caller's save attempt (e.g. a failed write), shown in
   * the same spot as validation errors, right above the action bar. */
  submitError?: string | null | undefined;
  /**
   * "stacked" (default): single column with a sticky bottom action bar —
   * phones/tablets. "desktop": two-column fields plus a sticky side panel
   * holding `aside` and the Save/Cancel actions, with Ctrl/Cmd+S to save.
   */
  layout?: "stacked" | "desktop";
  /** Desktop only: summary content shown above the actions in the side panel. */
  aside?: ReactNode;
  existingTags?: string[];
}

// Field kinds that need the full row in the desktop two-column grid.
const WIDE_KINDS = new Set<ItemFieldConfig["kind"]>([
  "multiline",
  "multiUrl",
  "codeList",
  "boolean",
]);

interface RecoveryCode {
  code: string;
  used: boolean;
}

function defaultFixedValue(kind: ItemFieldConfig["kind"]): unknown {
  switch (kind) {
    case "multiUrl":
      return [] as string[];
    case "codeList":
      return [] as RecoveryCode[];
    case "boolean":
      return false;
    default:
      return "";
  }
}

function initFixedFields(
  type: ItemType,
  initialContent: ItemContent | undefined,
): Record<string, unknown> {
  const config = ITEM_TYPE_FIELD_CONFIG[type];
  const fields: Record<string, unknown> = {};
  for (const field of config) {
    const existing = initialContent
      ? (initialContent as unknown as Record<string, unknown>)[field.key]
      : undefined;
    fields[field.key] = existing ?? defaultFixedValue(field.kind);
  }
  return fields;
}

/**
 * Generic, data-driven Add/Edit form — one implementation shared by every
 * ItemType rather than a hand-built form per type, driven by
 * ITEM_TYPE_FIELD_CONFIG (see ../fieldConfig.ts). Validates the assembled
 * content against @kryvex/validation's itemContentSchema on submit; the
 * caller (apps/web) is responsible for encryption/persistence.
 */
export function ItemForm({
  type,
  initialContent,
  onSubmit,
  onCancel,
  submitting,
  clipboardClearSeconds,
  submitError,
  layout = "stacked",
  aside,
  existingTags = [],
}: ItemFormProps) {
  const desktop = layout === "desktop";
  const formRef = useRef<HTMLFormElement>(null);
  const [isMac] = useState(
    () =>
      typeof navigator !== "undefined" &&
      /Mac|iPhone|iPad/.test(navigator.platform),
  );
  const [title, setTitle] = useState(initialContent?.title ?? "");
  const [passwordChangedOn, setPasswordChangedOn] = useState(
    initialContent?.type === "login" || initialContent?.type === "email"
      ? (initialContent.passwordChangedOn ?? "")
      : "",
  );
  // Only rendered/submitted for type === "governmentId" — the one
  // deliberate exception to every other type's "no standalone Notes
  // field" rule (see GovernmentIdContent's doc comment in @kryvex/types).
  const [notes, setNotes] = useState(initialContent?.notes ?? "");
  const [tags, setTags] = useState<string[]>(initialContent?.tags ?? []);
  const [customFields, setCustomFields] = useState<CustomField[]>(
    initialContent?.customFields ?? [],
  );
  const [fixedFields, setFixedFields] = useState<Record<string, unknown>>(() =>
    initFixedFields(type, initialContent),
  );
  const [showGenerator, setShowGenerator] = useState(false);
  // Tags/Custom Fields start collapsed behind a button for a quick empty
  // entry, but auto-expand when editing an item that already has data —
  // never hide existing content behind an extra click.
  const [showTags, setShowTags] = useState(
    () => (initialContent?.tags?.length ?? 0) > 0,
  );
  const [showCustomFields, setShowCustomFields] = useState(
    () => (initialContent?.customFields?.length ?? 0) > 0,
  );
  const [error, setError] = useState<string | null>(null);

  // In-memory only — drives the "Unsaved changes" hint; never persisted.
  function snapshot() {
    return JSON.stringify([
      title,
      notes,
      tags,
      customFields,
      fixedFields,
      passwordChangedOn,
    ]);
  }
  const [initialSnapshot] = useState(snapshot);

  const config = ITEM_TYPE_FIELD_CONFIG[type];

  // Desktop convention: Ctrl/Cmd+S saves (and stops the browser's own
  // "Save page" dialog). Keyboard-driven, so deliberately no animation.
  useEffect(() => {
    if (!desktop) return;
    function onKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        if (!submitting) formRef.current?.requestSubmit();
      }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [desktop, submitting]);

  function updateFixed(key: string, value: unknown) {
    setFixedFields((prev) => ({ ...prev, [key]: value }));
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    // Spread initialContent FIRST: it carries fields that exist on this
    // type's ItemContent but aren't part of ITEM_TYPE_FIELD_CONFIG at all
    // (e.g. AttachmentItemContent.attachmentId, since image/pdf/file items
    // have an empty fixed-field list — it's an internal reference, never
    // user-edited — see fieldConfig.ts's header comment). This is also why
    // an existing item's `notes` survives untouched even though this form
    // no longer has a Notes field of its own (removed per product
    // feedback — Custom Fields' multiline option already covers free
    // text): notes just isn't part of the fields spread after, so it's
    // never overwritten. Every field this form actually edits
    // (title/tags/customFields/fixedFields) is spread after, so it always
    // wins over whatever initialContent had.
    const candidate = {
      ...(initialContent ?? {}),
      type,
      title,
      tags,
      customFields,
      ...(type === "governmentId" ? { notes: notes || undefined } : {}),
      ...fixedFields,
      ...(type === "login" || type === "email"
        ? { passwordChangedOn: passwordChangedOn || undefined }
        : {}),
    };

    const parsed = itemContentSchema.safeParse(candidate);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Invalid item.");
      return;
    }
    onSubmit(parsed.data);
  }

  function renderFixedField(field: ItemFieldConfig) {
    const value = fixedFields[field.key];

    switch (field.kind) {
      case "secret": {
        const stringValue = typeof value === "string" ? value : "";
        return (
          <div key={field.key} className="flex flex-col gap-2">
            <SecretField
              label={field.label}
              value={stringValue}
              required={field.required}
              onChange={(v) => updateFixed(field.key, v)}
              clipboardClearSeconds={clipboardClearSeconds}
            />
            {type === "login" && field.key === "password" && (
              <div className="flex flex-col gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  className="self-start"
                  onClick={() => setShowGenerator((s) => !s)}
                >
                  <Sparkles className="h-4 w-4" strokeWidth={1.75} />
                  {showGenerator ? "Hide generator" : "Generate password"}
                </Button>
                {showGenerator && (
                  <PasswordGeneratorPanel
                    onUse={(generated) => {
                      updateFixed(field.key, generated);
                      setShowGenerator(false);
                    }}
                    clipboardClearSeconds={clipboardClearSeconds}
                  />
                )}
              </div>
            )}
          </div>
        );
      }
      case "multiline":
        return (
          <MultilineField
            key={field.key}
            label={field.label}
            value={typeof value === "string" ? value : ""}
            onChange={(v) => updateFixed(field.key, v)}
          />
        );
      case "copyText":
        return (
          <CopyableTextField
            key={field.key}
            label={field.label}
            value={typeof value === "string" ? value : ""}
            required={field.required}
            onChange={(v) => updateFixed(field.key, v)}
          />
        );
      case "boolean":
        return (
          <BooleanField
            key={field.key}
            label={field.label}
            checked={value === true}
            onChange={(v) => updateFixed(field.key, v)}
          />
        );
      case "date":
        return (
          <DateField
            key={field.key}
            label={field.label}
            value={typeof value === "string" ? value : ""}
            onChange={(v) => updateFixed(field.key, v)}
          />
        );
      case "multiUrl":
        return (
          <TagsInput
            key={field.key}
            label={field.label}
            values={Array.isArray(value) ? (value as string[]) : []}
            onChange={(v) => updateFixed(field.key, v)}
            placeholder="Add a URL and press Enter"
          />
        );
      case "codeList": {
        const codes = Array.isArray(value) ? (value as RecoveryCode[]) : [];
        return (
          <div key={field.key} className="flex flex-col gap-2 text-sm">
            <span className="font-medium text-foreground">{field.label}</span>
            {codes.map((code, index) => (
              <div
                key={index}
                className="flex items-center gap-2 rounded-md border border-border bg-surface-2 p-2"
              >
                <Input
                  value={code.code}
                  onChange={(e) => {
                    const next = [...codes];
                    next[index] = { ...next[index]!, code: e.target.value };
                    updateFixed(field.key, next);
                  }}
                  className="h-9 flex-1 font-mono text-sm"
                />
                <label className="flex items-center gap-1.5 text-xs text-text-secondary">
                  <input
                    type="checkbox"
                    checked={code.used}
                    onChange={(e) => {
                      const next = [...codes];
                      next[index] = {
                        ...next[index]!,
                        used: e.target.checked,
                      };
                      updateFixed(field.key, next);
                    }}
                    className="h-3.5 w-3.5 rounded border-border-strong accent-primary"
                  />
                  Used
                </label>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() =>
                    updateFixed(
                      field.key,
                      codes.filter((_, i) => i !== index),
                    )
                  }
                >
                  <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                </Button>
              </div>
            ))}
            <Button
              type="button"
              variant="secondary"
              size="sm"
              className="self-start"
              onClick={() =>
                updateFixed(field.key, [...codes, { code: "", used: false }])
              }
            >
              <Plus className="h-4 w-4" strokeWidth={1.75} />
              Add code
            </Button>
          </div>
        );
      }
      case "url":
      case "email":
      case "number":
      case "text":
      default:
        return (
          <TextField
            key={field.key}
            label={field.label}
            value={typeof value === "string" ? value : ""}
            type={
              field.kind === "url"
                ? "url"
                : field.kind === "email"
                  ? "email"
                  : field.kind === "number"
                    ? "number"
                    : "text"
            }
            required={field.required}
            onChange={(v) => updateFixed(field.key, v)}
          />
        );
    }
  }

  const dirty = snapshot() !== initialSnapshot;
  const shownError = error ?? submitError ?? null;

  // Desktop puts short fields side by side; long-form ones take the row.
  function cell(key: string, wide: boolean, node: ReactNode) {
    if (!desktop) return node;
    return (
      <div key={key} className={wide ? "col-span-2" : "col-span-1"}>
        {node}
      </div>
    );
  }

  const details = (
    <FormSection
      title="Details"
      bodyClassName={
        desktop ? "grid grid-cols-2 gap-x-5 gap-y-4" : "flex flex-col gap-4"
      }
    >
      {cell(
        "title",
        true,
        <TextField label="Title" value={title} required onChange={setTitle} />,
      )}
      {type === "governmentId" &&
        cell(
          "notes",
          true,
          <MultilineField
            label="Notes"
            value={notes}
            onChange={setNotes}
            rows={3}
          />,
        )}
      {config.map((field) =>
        cell(
          field.key,
          WIDE_KINDS.has(field.kind) ||
            (field.key === "password" && showGenerator),
          renderFixedField(field),
        ),
      )}
      {(type === "login" || type === "email") &&
        cell(
          "passwordChangedOn",
          false,
          <DateField
            label="Password last changed (optional)"
            value={passwordChangedOn}
            onChange={setPasswordChangedOn}
          />,
        )}
    </FormSection>
  );

  const organize = (
    <FormSection
      title="Organize"
      description="Optional — tags and any extra fields you want to keep with this item."
    >
      {showTags && (
        <TagsInput
          label="Tags"
          values={tags}
          onChange={setTags}
          suggestions={existingTags}
          placeholder="Add a tag and press Enter"
        />
      )}
      {showCustomFields && (
        <CustomFieldsEditor
          fields={customFields}
          onChange={setCustomFields}
          clipboardClearSeconds={clipboardClearSeconds}
        />
      )}
      {(!showTags || !showCustomFields) && (
        <div className="flex flex-wrap gap-2">
          {!showTags && (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setShowTags(true)}
            >
              <Plus className="h-4 w-4" strokeWidth={1.75} />
              Add tags
            </Button>
          )}
          {!showCustomFields && (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setShowCustomFields(true)}
            >
              <Plus className="h-4 w-4" strokeWidth={1.75} />
              Add custom field
            </Button>
          )}
        </div>
      )}
    </FormSection>
  );

  const errorBlock = shownError && (
    <p
      role="alert"
      className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
    >
      {shownError}
    </p>
  );

  const status = (
    <p
      aria-live="polite"
      className="flex min-w-0 items-center gap-2 truncate text-xs font-medium text-text-secondary"
    >
      {dirty ? (
        <>
          <span
            aria-hidden
            className="h-1.5 w-1.5 shrink-0 rounded-full bg-warning"
          />
          Unsaved changes
        </>
      ) : initialContent ? (
        "No changes yet"
      ) : null}
    </p>
  );

  const saveButton = (
    <Button
      type="submit"
      variant="primary"
      disabled={submitting}
      className={cn(desktop && "w-full")}
    >
      {submitting ? "Saving…" : "Save"}
    </Button>
  );
  const cancelButton = (
    <Button
      type="button"
      variant={desktop ? "secondary" : "ghost"}
      onClick={onCancel}
      disabled={submitting}
      className={cn(desktop && "w-full")}
    >
      Cancel
    </Button>
  );

  if (desktop) {
    return (
      <form
        ref={formRef}
        onSubmit={handleSubmit}
        noValidate
        className="grid grid-cols-[minmax(0,1fr)_20rem] items-start gap-8"
      >
        <div className="flex min-w-0 flex-col gap-5">
          {details}
          {organize}
        </div>
        <aside className="sticky top-6 flex flex-col gap-4">
          {aside}
          <div className="flex flex-col gap-3 rounded-lg border border-border bg-card p-4">
            {status}
            {errorBlock}
            {saveButton}
            {cancelButton}
            <p className="text-center text-xs text-text-muted">
              Press{" "}
              <kbd className="rounded border border-border bg-surface-2 px-1.5 py-0.5 font-mono text-[11px] text-text-secondary">
                {isMac ? "⌘S" : "Ctrl+S"}
              </kbd>{" "}
              to save
            </p>
          </div>
        </aside>
      </form>
    );
  }

  return (
    // noValidate: we show our own itemContentSchema-driven error message
    // (below) rather than the browser's native required-field tooltip —
    // without this, native constraint validation silently blocks the
    // submit event before handleSubmit (and our error message) ever runs.
    <form
      ref={formRef}
      onSubmit={handleSubmit}
      noValidate
      className="flex flex-col gap-4"
    >
      {details}
      {organize}
      {errorBlock}

      {/* Sticky so Save/Cancel stay reachable on long forms instead of
          sitting below the fold. */}
      <div className="sticky bottom-[max(1rem,calc(var(--safe-bottom,0px)+0.5rem))] z-10 mt-2 flex items-center justify-between gap-3 rounded-lg border border-border bg-card/90 px-4 py-3 shadow-md backdrop-blur supports-backdrop-filter:bg-card/75">
        {status}
        <div className="flex shrink-0 gap-2">
          {cancelButton}
          {saveButton}
        </div>
      </div>
    </form>
  );
}

function FormSection({
  title,
  description,
  bodyClassName = "flex flex-col gap-4",
  children,
}: {
  title: string;
  description?: string;
  bodyClassName?: string;
  children: ReactNode;
}) {
  const headingId = useId();
  return (
    <section
      aria-labelledby={headingId}
      className="flex flex-col gap-4 rounded-lg border border-border bg-card p-4 sm:p-5"
    >
      <div className="flex flex-col gap-0.5">
        <h2
          id={headingId}
          className="text-xs font-semibold uppercase tracking-wide text-text-muted"
        >
          {title}
        </h2>
        {description && (
          <p className="text-xs text-text-secondary">{description}</p>
        )}
      </div>
      <div className={bodyClassName}>{children}</div>
    </section>
  );
}
