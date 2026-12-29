/** Error classification only — imports no Firebase entry point, so every client can share it. */

function codeOf(error: unknown): string {
  const code = (error as { code?: unknown } | null | undefined)?.code;
  return typeof code === "string" ? code : "";
}

/**
 * True when Firebase rejected the credential itself (as opposed to a network
 * or rate-limit failure). Used to tell "this Auth secret is definitely not
 * the account's current one" apart from "couldn't check".
 */
export function isWrongAuthSecretError(error: unknown): boolean {
  return [
    "auth/wrong-password",
    "auth/invalid-credential",
    "auth/invalid-login-credentials",
  ].includes(codeOf(error));
}

/** Too many recent attempts for this account or device. */
export function isRateLimitError(error: unknown): boolean {
  return [
    "auth/too-many-requests",
    "functions/resource-exhausted",
    "resource-exhausted",
  ].includes(codeOf(error));
}

/**
 * The service could not be reached. Callable Functions report a failed fetch
 * as "internal", which is why that code counts as a connection problem here.
 */
export function isConnectionError(error: unknown): boolean {
  return [
    "auth/network-request-failed",
    "functions/unavailable",
    "functions/deadline-exceeded",
    "functions/internal",
    "unavailable",
    "deadline-exceeded",
  ].includes(codeOf(error));
}
