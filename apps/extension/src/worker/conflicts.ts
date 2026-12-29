/** Ciphertext-only hand-off of sync conflicts to the Kryvex web app. */
import { dismissConflict, type SyncConflict } from "@kryvex/sync";
import { kryvexWebOrigin } from "../config";
import { ExtensionError } from "../errors";
import {
  clearConflictHandoff,
  getConflictHandoff,
  storeConflictHandoff,
  type ConflictHandoff,
} from "../session";
import { authUser } from "./account";
import type { PageContext } from "./credentials";
import { localStore } from "./sync";

const HANDOFF_TTL_MS = 10 * 60_000;

export async function openConflicts(): Promise<void> {
  const user = await authUser();
  if (!user) throw new ExtensionError("failed", "Sign in first.");
  const tab = await chrome.tabs.create({
    url: `${kryvexWebOrigin}/conflicts?source=extension`,
    active: true,
  });
  if (typeof tab.id !== "number") {
    throw new ExtensionError("failed", "Unable to open Kryvex.");
  }
  await storeConflictHandoff({
    tabId: tab.id,
    uid: user.uid,
    expiresAt: Date.now() + HANDOFF_TTL_MS,
  });
}

/** Only the tab this extension opened, still on the exact Kryvex origin. */
async function trustedHandoff(page: PageContext): Promise<ConflictHandoff> {
  const [handoff, user] = await Promise.all([getConflictHandoff(), authUser()]);
  if (
    handoff &&
    user?.uid === handoff.uid &&
    handoff.tabId === page.tabId &&
    new URL(page.url).origin === kryvexWebOrigin
  ) {
    return handoff;
  }
  await clearConflictHandoff();
  throw new ExtensionError(
    "failed",
    "Conflict handoff is not available on this page.",
  );
}

export async function pullConflict(
  page: PageContext,
  requestedId?: string,
): Promise<SyncConflict | null> {
  const { uid } = await trustedHandoff(page);
  const { state } = await localStore.getSync(uid);
  return requestedId
    ? (state.conflicts[requestedId] ?? null)
    : (Object.values(state.conflicts)[0] ?? null);
}

export async function acknowledgeConflict(
  page: PageContext,
  conflictId: string,
): Promise<void> {
  const { uid } = await trustedHandoff(page);
  await localStore.update(uid, ({ state }) => ({
    state: dismissConflict(state, conflictId),
  }));
}
