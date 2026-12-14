/**
 * Unlock errors that are safe and useful to show verbatim. Every other unlock
 * failure is reported as a generic wrong-password message.
 */
export const UNLOCK_CHANGE_NOT_FINISHED =
  "Your master password change didn't finish. Unlock with your previous master password.";
export const UNLOCK_CHANGE_UNCONFIRMED =
  "Couldn't confirm your new master password. Check your connection and try again.";
export const UNLOCK_CHANGE_USE_NEW =
  "Your master password has changed. Unlock with your new master password.";

export function unlockErrorMessage(err: unknown): string {
  const message = err instanceof Error ? err.message : "";
  return message === UNLOCK_CHANGE_NOT_FINISHED ||
    message === UNLOCK_CHANGE_UNCONFIRMED ||
    message === UNLOCK_CHANGE_USE_NEW
    ? message
    : "Incorrect master password.";
}
