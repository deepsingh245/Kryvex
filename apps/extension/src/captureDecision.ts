import type { LoginContent } from "@kryvex/types";
import type { CaptureKind } from "./messages";

export interface CapturedLogin {
  username: string;
  password: string;
  /** The old password, when a change form asked for it. Compared only. */
  currentPassword?: string | undefined;
  kind: CaptureKind;
  /** Kryvex has just created this password and nothing was sent yet. */
  created?: boolean | undefined;
}

export interface SavedLogin {
  id: string;
  username: string;
  password: string;
}

export interface CaptureDecision {
  mode: "unchanged" | "save" | "update" | "choose";
  /** Saved logins the capture could belong to. */
  candidateIds: string[];
}

/** Email addresses ignore case; other usernames may not. */
export function usernameKey(value: string): string {
  const trimmed = value.trim();
  return trimmed.includes("@") ? trimmed.toLowerCase() : trimmed;
}

function modeFor(password: string, saved: readonly SavedLogin[]) {
  if (saved.some((login) => login.password === password)) return "unchanged";
  if (saved.length === 0) return "save";
  return saved.length === 1 ? "update" : "choose";
}

/**
 * Decides which prompt, if any, a submitted login deserves, given the logins
 * already saved for exactly this hostname. Passwords are compared in memory
 * and never leave this function.
 */
export function decideCapture(
  captured: CapturedLogin,
  site: readonly SavedLogin[],
): CaptureDecision {
  const ids = (logins: readonly SavedLogin[]) => logins.map(({ id }) => id);
  const key = usernameKey(captured.username);

  if (key) {
    const account = site.filter(
      ({ username }) => usernameKey(username) === key,
    );
    if (account.length > 0) {
      return {
        mode: modeFor(captured.password, account),
        candidateIds: ids(account),
      };
    }
    // Saved earlier without a username: complete it instead of duplicating.
    const nameless = site.filter(
      ({ username, password }) =>
        !username.trim() && password === captured.password,
    );
    return nameless.length === 1
      ? { mode: "update", candidateIds: ids(nameless) }
      : { mode: "save", candidateIds: [] };
  }

  // No username on the form. The old password, if known, names the account.
  const byOldPassword = captured.currentPassword
    ? site.filter(({ password }) => password === captured.currentPassword)
    : [];
  const possible = byOldPassword.length > 0 ? byOldPassword : site;
  return {
    mode: modeFor(captured.password, possible),
    candidateIds: ids(possible),
  };
}

/**
 * Applies a captured password to an existing login without replacing the
 * user's title, tags, websites, custom fields, or other saved metadata.
 */
export function mergeCapturedLogin(
  existing: LoginContent,
  captured: LoginContent,
): LoginContent {
  return {
    ...existing,
    username: captured.username || existing.username,
    password: captured.password,
    passwordChangedOn:
      existing.password === captured.password
        ? existing.passwordChangedOn
        : new Date().toISOString().slice(0, 10),
  };
}
