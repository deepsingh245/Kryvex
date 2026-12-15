/**
 * Opt-in timing for the sign-in/unlock path. Enable by opening any page with
 * `?perf=1` (sticks for the tab via sessionStorage); results print as a
 * console table. Records durations and step names only — never inputs,
 * outputs, emails or key material.
 */

const FLAG_KEY = "kryvex-perf";
const PREFIX = "kryvex:";

interface Step {
  step: string;
  ms: number;
}

let steps: Step[] = [];
let runStart: number | null = null;

function enabled(): boolean {
  try {
    if (new URLSearchParams(window.location.search).get("perf") === "1") {
      sessionStorage.setItem(FLAG_KEY, "1");
    }
    return sessionStorage.getItem(FLAG_KEY) === "1";
  } catch {
    return false;
  }
}

/** Starts a new measured run (e.g. one sign-in attempt). */
export function perfStartRun(): void {
  steps = [];
  runStart = performance.now();
}

/** Times one awaited step of the current run. */
export async function perfStep<T>(step: string, work: () => Promise<T>) {
  const started = performance.now();
  try {
    return await work();
  } finally {
    const ms = performance.now() - started;
    steps.push({ step, ms: Math.round(ms) });
    try {
      performance.measure(`${PREFIX}${step}`, { start: started, duration: ms });
    } catch {
      // performance.measure with options is unavailable in some test envs.
    }
  }
}

/** Ends the run and prints the table when `?perf=1` is on. */
export function perfFinishRun(label: string): void {
  if (runStart === null) return;
  const total = Math.round(performance.now() - runStart);
  runStart = null;
  if (typeof window === "undefined" || !enabled()) return;
  // eslint-disable-next-line no-console -- opt-in (?perf=1) diagnostics; step names and durations only, never inputs or key material
  console.table([...steps, { step: `${label} (total)`, ms: total }]);
}
