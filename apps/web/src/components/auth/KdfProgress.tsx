"use client";

import { Progress } from "@kryvex/ui";

/**
 * Real progress for the slow step of sign-in/unlock (Argon2id key
 * derivation, run in a Web Worker). `null` before derivation starts — e.g.
 * while the KDF parameters are still being fetched.
 */
export function KdfProgress({ progress }: { progress: number | null }) {
  const pct = progress === null ? 0 : Math.round(progress * 100);
  const label =
    progress === null
      ? "Contacting Kryvex…"
      : progress < 1
        ? "Securing your vault…"
        : "Opening your vault…";
  return (
    <div className="flex flex-col gap-1.5" aria-live="polite">
      <div className="flex items-center justify-between text-xs text-text-secondary">
        <span>{label}</span>
        {progress !== null && progress < 1 && (
          <span className="font-mono tabular-nums">{pct}%</span>
        )}
      </div>
      <Progress
        value={pct}
        aria-label="Key derivation progress"
        indicatorClassName="bg-primary"
      />
    </div>
  );
}
