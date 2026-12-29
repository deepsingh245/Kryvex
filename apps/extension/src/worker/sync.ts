/**
 * Encrypted items between this browser and Firestore. Only ciphertext passes
 * through here; nothing in this file ever holds the vault key.
 */
import {
  createVaultItem,
  fetchVaultItemFromServer,
  fetchVaultItemsFromServer,
  isConnectionError,
  subscribeToVaultItemChanges,
  updateVaultItem,
} from "@kryvex/firebase/extension";
import {
  applyRemoteDoc,
  beginLocalWrite,
  confirmLocalWrite,
  isSameWrite,
  rejectLocalWrite,
  type SyncState,
} from "@kryvex/sync";
import type { VaultItemDocument } from "@kryvex/types";
import { vaultItemDocumentSchema } from "@kryvex/validation";
import { offlineError } from "../errors";
import { createExtensionLocalStore } from "../localStore";
import type { ExtensionStatus, SaveResult } from "../messages";
import { shouldPersistRemoteDoc } from "../syncCachePolicy";
import { getServices } from "./services";

export const localStore = createExtensionLocalStore();

export const SYNC_RETRY_ALARM = "kryvex-sync-retry";
const LAST_SYNC_KEY = "kryvex-last-sync-v1";
const RETRY_COUNT_KEY = "kryvex-sync-retry-count-v1";
/** Firestore keeps waiting while offline; people should not have to. */
const ANSWER_TIMEOUT_MS = 8_000;
/** Re-read everything weekly so items purged on the server disappear here. */
const FULL_SYNC_INTERVAL_MS = 7 * 24 * 60 * 60_000;
/** Overlap when resuming, in case two changes share almost the same time. */
const RESUME_OVERLAP_MS = 60_000;

type WriteKind = "create" | "update";

function parseDocs(raw: Record<string, unknown>[]): VaultItemDocument[] {
  return raw.flatMap((value) => {
    const parsed = vaultItemDocumentSchema.safeParse(value);
    return parsed.success ? [parsed.data as VaultItemDocument] : [];
  });
}

/** Milliseconds of a Firestore timestamp, or null while it is still pending. */
export function timestampMillis(value: unknown): number | null {
  const seconds = (value as { seconds?: unknown } | null | undefined)?.seconds;
  if (typeof seconds !== "number") return null;
  const nanos = (value as { nanoseconds?: unknown }).nanoseconds;
  return seconds * 1000 + (typeof nanos === "number" ? nanos / 1_000_000 : 0);
}

function newestChange(docs: VaultItemDocument[]): number | null {
  const times = docs
    .map((doc) => timestampMillis(doc.updatedAt))
    .filter((time): time is number => time !== null);
  return times.length > 0 ? Math.max(...times) : null;
}

async function storeRemoteDocs(
  uid: string,
  docs: VaultItemDocument[],
  complete: boolean,
): Promise<void> {
  // An answer that arrives after signing out must not bring the cache back.
  if (getServices().auth.currentUser?.uid !== uid) return;
  const newest = newestChange(docs);
  await localStore.update(uid, (current) => {
    const { cached, cursor } = current;
    const cachedById = new Map(cached.map((doc) => [doc.id, doc]));
    let { state } = current;
    const put: VaultItemDocument[] = [];
    for (const doc of docs) {
      if (shouldPersistRemoteDoc(state, doc, cachedById.get(doc.id))) {
        put.push(doc);
      }
      state = applyRemoteDoc(state, doc);
    }
    const known = new Set(docs.map((doc) => doc.id));
    return {
      state,
      put,
      // Only a complete listing can prove that an item is gone for good.
      remove: complete
        ? cached
            .map((doc) => doc.id)
            .filter(
              (id) =>
                !known.has(id) &&
                !state.pendingWrites[id] &&
                !state.conflicts[id],
            )
        : [],
      cursor: {
        changedSince: Math.max(newest ?? 0, cursor.changedSince ?? 0) || null,
        ...(complete ? { fullSyncAt: Date.now() } : {}),
      },
    };
  });
}

/* ---- Sending changes ---- */

const inFlight = new Map<string, Promise<SaveResult>>();

/** Applies a change only while this exact write is still the pending one. */
function whilePending(
  doc: VaultItemDocument,
  change: (state: SyncState) => SyncState,
) {
  return ({ state }: { state: SyncState }) => {
    const pending = state.pendingWrites[doc.id];
    return {
      state:
        pending && isSameWrite(pending.localDoc, doc) ? change(state) : state,
    };
  };
}

async function settleRejected(
  uid: string,
  doc: VaultItemDocument,
): Promise<SaveResult> {
  const { firestore } = getServices();
  const [server] = parseDocs(
    [await fetchVaultItemFromServer(firestore, uid, doc.id)].filter(
      (value) => value !== undefined,
    ),
  );
  if (!server) return "pending";

  if (server.revision < doc.revision - 1 && !isSameWrite(server, doc)) {
    // The server is behind the version this edit was based on, so an earlier
    // edit of ours never arrived and nobody else changed the item. Re-send
    // on top of what the server has instead of inventing a conflict.
    const rebased = { ...doc, revision: server.revision + 1 };
    let replaced = false;
    await localStore.update(uid, ({ state }) => {
      const pending = state.pendingWrites[doc.id];
      if (!pending || !isSameWrite(pending.localDoc, doc)) return { state };
      replaced = true;
      return {
        state: beginLocalWrite(
          state,
          doc.id,
          server.revision,
          rebased,
          "update",
        ),
        put: [rebased],
      };
    });
    return replaced ? sendWrite(uid, rebased, "update") : "pending";
  }

  const state = await localStore.update(
    uid,
    whilePending(doc, (current) => rejectLocalWrite(current, doc.id, server)),
  );
  return state.conflicts[doc.id] ? "conflict" : "synced";
}

function sendWrite(
  uid: string,
  doc: VaultItemDocument,
  kind: WriteKind,
): Promise<SaveResult> {
  const key = `${uid}/${doc.id}/${doc.revision}/${doc.encryptedData.nonce}`;
  const running = inFlight.get(key);
  if (running) return running;

  const { firestore } = getServices();
  const write = kind === "create" ? createVaultItem : updateVaultItem;
  const sent = write(
    firestore,
    uid,
    doc.id,
    doc as unknown as Record<string, unknown>,
  )
    .then(async (): Promise<SaveResult> => {
      await localStore.update(
        uid,
        whilePending(doc, (state) => confirmLocalWrite(state, doc.id)),
      );
      return "synced";
    })
    .catch(async (error: unknown): Promise<SaveResult> => {
      if ((error as { code?: unknown }).code !== "permission-denied") {
        return "pending";
      }
      return settleRejected(uid, doc).catch(() => "pending" as const);
    })
    .finally(() => inFlight.delete(key));
  inFlight.set(key, sent);
  return sent;
}

function answerWithin(
  sent: Promise<SaveResult>,
  milliseconds: number,
): Promise<SaveResult> {
  if (!navigator.onLine) return Promise.resolve("pending");
  return Promise.race([
    sent,
    new Promise<SaveResult>((resolve) =>
      setTimeout(() => resolve("pending"), milliseconds),
    ),
  ]);
}

/**
 * Stores an encrypted change locally first, then sends it. Answers "pending"
 * promptly when the server cannot be reached; the change is already safe on
 * this device and a retry alarm delivers it later, even while locked.
 */
export async function saveItem(
  uid: string,
  doc: VaultItemDocument,
  kind: WriteKind,
): Promise<SaveResult> {
  await localStore.update(uid, ({ state }) => ({
    state: beginLocalWrite(state, doc.id, doc.revision - 1, doc, kind),
    put: [doc],
  }));
  const result = await answerWithin(
    sendWrite(uid, doc, kind),
    ANSWER_TIMEOUT_MS,
  );
  if (result === "pending") await scheduleRetry(true);
  return result;
}

/** Minutes to wait before the next attempt: 1, 2, 4 … up to 30. */
export function retryDelayMinutes(attempt: number): number {
  return Math.min(2 ** Math.max(0, attempt), 30);
}

async function scheduleRetry(first: boolean): Promise<void> {
  const stored = await chrome.storage.session.get(RETRY_COUNT_KEY);
  const attempt = first ? 0 : Number(stored[RETRY_COUNT_KEY] ?? 0) + 1;
  await chrome.storage.session.set({ [RETRY_COUNT_KEY]: attempt });
  await chrome.alarms.create(SYNC_RETRY_ALARM, {
    delayInMinutes: retryDelayMinutes(attempt),
  });
}

/** Delivers changes that have not reached the server yet. */
export async function retryPending(uid: string): Promise<void> {
  const { state } = await localStore.getSync(uid);
  const pending = Object.values(state.pendingWrites);
  if (pending.length === 0) {
    await chrome.alarms.clear(SYNC_RETRY_ALARM);
    return;
  }
  const results = await Promise.all(
    pending.map(({ localDoc, writeKind }) =>
      answerWithin(sendWrite(uid, localDoc, writeKind), ANSWER_TIMEOUT_MS),
    ),
  );
  if (results.includes("pending")) await scheduleRetry(false);
  else await chrome.alarms.clear(SYNC_RETRY_ALARM);
}

/* ---- Receiving changes ---- */

let stopItems: (() => void) | null = null;
let listeningTo: string | null = null;

export function stopListening(): void {
  stopItems?.();
  stopItems = null;
  listeningTo = null;
}

/**
 * Follows changes made on other devices. Chrome restarts this worker many
 * times an hour, so it resumes from the last change seen: attaching costs one
 * read, where re-reading the vault would cost one per item every time.
 */
export async function startListening(uid: string): Promise<void> {
  if (listeningTo === uid) return;
  stopListening();
  listeningTo = uid;
  const { cursor } = await localStore.getSync(uid);
  if (listeningTo !== uid) return;
  stopItems = subscribeToVaultItemChanges(
    getServices().firestore,
    uid,
    cursor.changedSince
      ? new Date(cursor.changedSince - RESUME_OVERLAP_MS)
      : null,
    (raw) => {
      void storeRemoteDocs(uid, parseDocs(raw), false).catch(() => undefined);
    },
    () => {
      // The encrypted cache stays usable; the next worker start retries.
      stopListening();
    },
  );
}

async function recordSync(ok: boolean): Promise<void> {
  await chrome.storage.session.set({
    [LAST_SYNC_KEY]: { at: Date.now(), ok },
  });
}

export async function lastSync(): Promise<ExtensionStatus["lastSync"]> {
  const stored = await chrome.storage.session.get(LAST_SYNC_KEY);
  return (stored[LAST_SYNC_KEY] as ExtensionStatus["lastSync"]) ?? null;
}

/** Reads every item from the server. Throws when it cannot be reached. */
export async function syncEverything(uid: string): Promise<void> {
  try {
    if (!navigator.onLine) throw offlineError();
    const raw = await fetchVaultItemsFromServer(getServices().firestore, uid);
    await storeRemoteDocs(uid, parseDocs(raw), true);
    await retryPending(uid);
    await startListening(uid);
    await recordSync(true);
  } catch (error) {
    await recordSync(false);
    throw isConnectionError(error) ? offlineError() : error;
  }
}

/** Brings the cache up to date with as few reads as possible. */
export async function resumeSync(uid: string): Promise<void> {
  const { cursor } = await localStore.getSync(uid);
  const stale =
    !cursor.fullSyncAt ||
    Date.now() - cursor.fullSyncAt > FULL_SYNC_INTERVAL_MS;
  if (stale) {
    await syncEverything(uid);
    return;
  }
  await startListening(uid);
  await retryPending(uid);
}

export async function unsyncedCounts(
  uid: string,
): Promise<{ pendingCount: number; conflictCount: number }> {
  const { state } = await localStore.getSync(uid);
  return {
    pendingCount: Object.keys(state.pendingWrites).length,
    conflictCount: Object.keys(state.conflicts).length,
  };
}
