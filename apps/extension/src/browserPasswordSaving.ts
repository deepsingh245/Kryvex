/**
 * "Use Kryvex instead of Chrome": turns off Chrome's own offer to save
 * passwords, so only one prompt appears after a login.
 *
 * The `privacy` permission is optional and requested only when the user asks
 * for this. Holding it means the user wants it; switching it off gives both
 * the setting and the permission back. Chrome restores its own value if the
 * extension is disabled or removed. Passwords already stored in Chrome are
 * never read, changed or deleted, and Chrome may still fill those.
 */

export type BrowserSaving =
  /** Not asked for: Chrome behaves as it always did. */
  | "chrome"
  /** Chrome's prompt is off because of Kryvex. */
  | "kryvex"
  /** Off already, by the user's own choice in Chrome. */
  | "off"
  /** Decided by an organisation's policy. */
  | "managed"
  /** Another extension controls it. */
  | "other-extension";

const PERMISSION: chrome.permissions.Permissions = {
  permissions: ["privacy"],
};

const setting = () => chrome.privacy?.services?.passwordSavingEnabled;

export function describeSaving(details: {
  value: boolean;
  levelOfControl: string;
}): BrowserSaving {
  switch (details.levelOfControl) {
    case "controlled_by_this_extension":
      return "kryvex";
    case "controlled_by_other_extensions":
      return "other-extension";
    case "not_controllable":
      return "managed";
    default:
      return details.value ? "chrome" : "off";
  }
}

export async function browserSaving(): Promise<BrowserSaving> {
  if (!(await chrome.permissions.contains(PERMISSION))) return "chrome";
  const current = setting();
  if (!current) return "chrome";
  return describeSaving(await current.get({}));
}

/**
 * Applies the user's choice. Called by the worker when the permission is
 * granted (the popup may already have closed) and again on start-up.
 */
export async function applyKryvexSaving(): Promise<void> {
  if ((await browserSaving()) !== "chrome") return;
  if (!(await chrome.permissions.contains(PERMISSION))) return;
  await setting()?.set({ value: false, scope: "regular" });
}

/** Must be called directly from a click: Chrome requires a user gesture. */
export async function chooseKryvexSaving(): Promise<boolean> {
  const granted = await chrome.permissions.request(PERMISSION);
  if (granted) await applyKryvexSaving();
  return granted;
}

export async function restoreChromeSaving(): Promise<void> {
  await setting()?.clear({ scope: "regular" });
  await chrome.permissions.remove(PERMISSION);
}

export function isSavingPermission(
  permissions: chrome.permissions.Permissions,
): boolean {
  return permissions.permissions?.includes("privacy") === true;
}
