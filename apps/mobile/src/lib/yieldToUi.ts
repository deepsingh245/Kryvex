import { secureLogger } from "@kryvex/security";

/**
 * Lets React commit and the native side paint (e.g. a "Deriving key…"
 * spinner) before CPU-heavy synchronous work such as pure-JS Argon2id,
 * which otherwise blocks the JS thread before the busy state is shown.
 */
export function yieldToUi(): Promise<void> {
  return new Promise((resolve) => {
    requestAnimationFrame(() => setTimeout(resolve, 0));
  });
}

/** Dev-only timing for KDF-bound flows. Logs durations, never inputs. */
export function logDuration(label: string, startedAt: number): void {
  if (__DEV__) {
    secureLogger.info("perf", { label, ms: Date.now() - startedAt });
  }
}
