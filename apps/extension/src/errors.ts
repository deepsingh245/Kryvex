export type ErrorCode =
  | "locked"
  | "offline"
  | "wrong-credentials"
  | "too-many-attempts"
  | "not-configured"
  | "expired"
  | "unsynced"
  | "popup-unavailable"
  | "extension-updated"
  | "failed";

/** An error whose message is safe to show and whose code the UI can act on. */
export class ExtensionError extends Error {
  constructor(
    readonly code: ErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "ExtensionError";
  }
}

export const lockedError = () =>
  new ExtensionError("locked", "Unlock Kryvex first.");

export const offlineError = () =>
  new ExtensionError(
    "offline",
    "Can’t reach Kryvex. Check your connection and try again.",
  );

/** Unknown errors stay generic: their text may describe internals. */
export function errorResponse(error: unknown): {
  ok: false;
  error: string;
  code: ErrorCode;
} {
  return error instanceof ExtensionError
    ? { ok: false, error: error.message, code: error.code }
    : {
        ok: false,
        error: "Kryvex could not do that. Try again.",
        code: "failed",
      };
}
