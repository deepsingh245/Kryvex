import type { SyncState } from "@kryvex/sync";
import type { VaultItemDocument } from "@kryvex/types";

/**
 * A stale remote snapshot must never replace the ciphertext for an unsynced
 * local edit. Newer remote data is retained because the sync state also keeps
 * the local envelope as the other side of the resulting conflict.
 *
 * Nor may it roll back a finished one: a full read that started before a save
 * can arrive after it, and the server never lowers a revision.
 */
export function shouldPersistRemoteDoc(
  state: SyncState,
  incoming: VaultItemDocument,
  cached?: VaultItemDocument,
): boolean {
  const pending = state.pendingWrites[incoming.id];
  if (pending) return incoming.revision > pending.baseRevision;
  return !cached || incoming.revision >= cached.revision;
}
