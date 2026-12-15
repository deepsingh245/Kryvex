"use client";

import { Check, Copy, Info, RefreshCw, RotateCw } from "lucide-react";
import { useId, useState } from "react";
import {
  DEFAULT_GENERATOR_OPTIONS,
  generatePassword,
  type GeneratePasswordOptions,
} from "@kryvex/password-generator";
import { clipboard as clipboardModule } from "@kryvex/security";
import { cn } from "../lib/utils";
import { Button } from "./ui/button";
import { Card } from "./ui/card";
import { IconButton } from "./ui/icon-button";

export interface PasswordGeneratorPanelProps {
  // Present when embedded (e.g. in the Login form's password SecretField);
  // omitted on the standalone /generator route.
  onUse?: (password: string) => void;
  clipboardClearSeconds?: number | undefined;
}

const browserClipboard: clipboardModule.ClipboardIO = {
  write: (text) => navigator.clipboard.writeText(text),
  read: () => navigator.clipboard.readText(),
};

const DEFAULT_CLIPBOARD_CLEAR_SECONDS = 30;
const COPY_ANNOUNCEMENT_MS = 2000;
const MIN_LENGTH = 8;
const MAX_LENGTH = 128;

const CHARSET_TOGGLES: {
  key: keyof Pick<
    GeneratePasswordOptions,
    "includeLowercase" | "includeUppercase" | "includeDigits" | "includeSymbols"
  >;
  label: string;
}[] = [
  { key: "includeLowercase", label: "a-z" },
  { key: "includeUppercase", label: "A-Z" },
  { key: "includeDigits", label: "0-9" },
  { key: "includeSymbols", label: "!@#" },
];

function clampLength(n: number) {
  if (!Number.isFinite(n)) return DEFAULT_GENERATOR_OPTIONS.length;
  return Math.min(MAX_LENGTH, Math.max(MIN_LENGTH, Math.round(n)));
}

export function PasswordGeneratorPanel({
  onUse,
  clipboardClearSeconds = DEFAULT_CLIPBOARD_CLEAR_SECONDS,
}: PasswordGeneratorPanelProps) {
  const [options, setOptions] = useState<GeneratePasswordOptions>(
    DEFAULT_GENERATOR_OPTIONS,
  );
  const [password, setPassword] = useState(() =>
    generatePassword(DEFAULT_GENERATOR_OPTIONS),
  );
  const [lengthDraft, setLengthDraft] = useState(
    String(DEFAULT_GENERATOR_OPTIONS.length),
  );
  const [error, setError] = useState<string | null>(null);
  const [justCopied, setJustCopied] = useState(false);
  const [showAmbiguousHelp, setShowAmbiguousHelp] = useState(false);
  const sliderId = useId();
  const ambiguousHelpId = useId();

  function regenerate(next: GeneratePasswordOptions = options) {
    try {
      setPassword(generatePassword(next));
      setError(null);
    } catch {
      // Every character set disabled — leave the last valid password
      // displayed rather than clearing it to an empty/invalid value, but
      // tell the user why nothing changed.
      setError("Enable at least one character set to generate a password.");
    }
  }

  function update(patch: Partial<GeneratePasswordOptions>) {
    const next = { ...options, ...patch };
    setOptions(next);
    regenerate(next);
  }

  function setLength(n: number) {
    const length = clampLength(n);
    setLengthDraft(String(length));
    if (length !== options.length) update({ length });
  }

  async function handleCopy() {
    try {
      await clipboardModule.copyWithAutoClear(
        browserClipboard,
        password,
        clipboardClearSeconds * 1000,
      );
      setJustCopied(true);
      setTimeout(() => setJustCopied(false), COPY_ANNOUNCEMENT_MS);
    } catch {
      setError("Unable to copy to the clipboard.");
    }
  }

  const fillPct =
    ((options.length - MIN_LENGTH) / (MAX_LENGTH - MIN_LENGTH)) * 100;

  return (
    <Card className="flex flex-col gap-5 p-4 sm:p-5">
      <div className="flex items-center gap-2">
        <output
          aria-label="Generated password"
          className="flex min-h-11 min-w-0 flex-1 items-center rounded-md border border-border bg-surface-2 px-3 py-2 font-mono text-sm break-all text-foreground select-all"
        >
          {password}
        </output>
        <IconButton
          variant="surface"
          aria-label="Regenerate"
          onClick={() => regenerate()}
        >
          <RotateCw className="h-4.5 w-4.5" strokeWidth={1.75} />
        </IconButton>
        <IconButton
          variant="surface"
          aria-label="Copy"
          onClick={() => void handleCopy()}
        >
          {justCopied ? (
            <Check className="h-4.5 w-4.5 text-success" strokeWidth={2} />
          ) : (
            <Copy className="h-4.5 w-4.5" strokeWidth={1.75} />
          )}
        </IconButton>
      </div>
      <span className="sr-only" role="status" aria-live="polite">
        {justCopied ? "Copied" : ""}
      </span>

      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}

      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-3">
          <label
            htmlFor={sliderId}
            className="text-sm font-medium text-foreground"
          >
            Length: {options.length}
          </label>
          <input
            type="number"
            inputMode="numeric"
            aria-label="Password length"
            min={MIN_LENGTH}
            max={MAX_LENGTH}
            value={lengthDraft}
            onChange={(e) => setLengthDraft(e.target.value)}
            onBlur={() => setLength(Number(lengthDraft))}
            onKeyDown={(e) => {
              if (e.key === "Enter") setLength(Number(lengthDraft));
            }}
            className="h-9 w-16 rounded-full border border-border bg-surface text-center font-mono text-sm text-foreground outline-none [appearance:textfield] focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/40 [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
          />
        </div>
        <input
          id={sliderId}
          type="range"
          min={MIN_LENGTH}
          max={MAX_LENGTH}
          value={options.length}
          onChange={(e) => setLength(Number(e.target.value))}
          style={{
            background: `linear-gradient(to right, var(--color-primary) ${fillPct}%, var(--color-surface-2) ${fillPct}%)`,
          }}
          className="h-2 w-full cursor-pointer appearance-none rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card [&::-moz-range-thumb]:h-6 [&::-moz-range-thumb]:w-6 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-0 [&::-moz-range-thumb]:bg-white [&::-moz-range-thumb]:shadow-md [&::-webkit-slider-thumb]:h-6 [&::-webkit-slider-thumb]:w-6 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-white [&::-webkit-slider-thumb]:shadow-md"
        />
      </div>

      <fieldset className="flex flex-col gap-2.5">
        <legend className="mb-2.5 text-sm font-medium text-foreground">
          Include characters
        </legend>
        <div className="grid grid-cols-4 gap-2">
          {CHARSET_TOGGLES.map(({ key, label }) => (
            <label
              key={key}
              className={cn(
                "flex h-10 cursor-pointer items-center justify-center gap-2 rounded-md border font-mono text-sm font-medium transition-colors duration-150 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring",
                options[key]
                  ? "border-primary/50 bg-primary/10 text-foreground"
                  : "border-border text-text-secondary hover:border-border-strong",
              )}
            >
              <input
                type="checkbox"
                checked={options[key]}
                onChange={(e) => update({ [key]: e.target.checked })}
                className="h-4.5 w-4.5 rounded accent-primary"
              />
              {label}
            </label>
          ))}
        </div>
        <div className="flex items-center gap-1">
          <label className="flex min-h-11 cursor-pointer items-center gap-2.5 text-sm text-foreground">
            <input
              type="checkbox"
              checked={options.excludeAmbiguous}
              onChange={(e) => update({ excludeAmbiguous: e.target.checked })}
              aria-describedby={showAmbiguousHelp ? ambiguousHelpId : undefined}
              className="h-4.5 w-4.5 rounded accent-primary"
            />
            Exclude ambiguous
          </label>
          <IconButton
            size="sm"
            aria-label="About excluding ambiguous characters"
            aria-expanded={showAmbiguousHelp}
            onClick={() => setShowAmbiguousHelp((s) => !s)}
          >
            <Info className="h-4 w-4" strokeWidth={1.75} />
          </IconButton>
        </div>
        {showAmbiguousHelp && (
          <p id={ambiguousHelpId} className="-mt-1 text-xs text-text-secondary">
            Leaves out look-alike characters such as 0/O and 1/l/I, so the
            password is easier to read and type by hand.
          </p>
        )}
      </fieldset>

      {onUse ? (
        <Button
          type="button"
          variant="primary"
          className="w-full"
          onClick={() => onUse(password)}
        >
          Use this password
        </Button>
      ) : (
        <Button
          type="button"
          variant="primary"
          className="w-full"
          onClick={() => regenerate()}
        >
          <RefreshCw className="h-4 w-4" strokeWidth={2} />
          Generate Password
        </Button>
      )}
    </Card>
  );
}
