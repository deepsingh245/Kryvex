import { openDB, type DBSchema, type IDBPDatabase } from "idb";
import { initialSyncState, type SyncState } from "@kryvex/sync";
import type { EncryptedEnvelope, VaultItemDocument } from "@kryvex/types";
import { assertEncryptedPersistenceValue } from "./persistenceGuard";

const DB_NAME = "kryvex-extension-cache";
const DB_VERSION = 2;

/** How far this browser has read the account's items from the server. */
export interface SyncCursor {
  /** Newest server `updatedAt` seen, in milliseconds. */
  changedSince: number | null;
  /** Last time every item was read, in milliseconds. */
  fullSyncAt: number | null;
}

interface StoredSync {
  uid: string;
  state: SyncState;
  cursor?: SyncCursor;
}

interface CacheSchema extends DBSchema {
  items: {
    key: string;
    value: { key: string; uid: string; doc: VaultItemDocument };
    indexes: { uid: string };
  };
  sync: { key: string; value: StoredSync };
  /** Per-account preferences, encrypted because hostnames reveal habits. */
  prefs: { key: string; value: { uid: string; neverSites: EncryptedEnvelope } };
}

let database: Promise<IDBPDatabase<CacheSchema>> | null = null;

function getDb(): Promise<IDBPDatabase<CacheSchema>> {
  database ??= openDB<CacheSchema>(DB_NAME, DB_VERSION, {
    upgrade(db, oldVersion) {
      if (oldVersion < 1) {
        const items = db.createObjectStore("items", { keyPath: "key" });
        items.createIndex("uid", "uid");
        db.createObjectStore("sync", { keyPath: "uid" });
      }
      if (oldVersion < 2) db.createObjectStore("prefs", { keyPath: "uid" });
    },
    // Let a newer version of the extension upgrade the database.
    blocking(_current, _blocked, event) {
      (event.target as IDBDatabase).close();
      database = null;
    },
    terminated() {
      database = null;
    },
  }).catch((error: unknown) => {
    database = null;
    throw error;
  });
  return database;
}

const itemKey = (uid: string, itemId: string) => `${uid}/${itemId}`;

export interface SyncSnapshot {
  state: SyncState;
  cached: VaultItemDocument[];
  cursor: SyncCursor;
}

export interface SyncChange {
  state: SyncState;
  /** Encrypted documents to store with the new state. */
  put?: VaultItemDocument[];
  /** Cached items to forget. */
  remove?: string[];
  cursor?: Partial<SyncCursor>;
}

export interface ExtensionLocalStore {
  getItems(uid: string): Promise<VaultItemDocument[]>;
  getSync(uid: string): Promise<{ state: SyncState; cursor: SyncCursor }>;
  /**
   * Reads the sync state, applies `change` and stores the result with its
   * documents in one transaction. IndexedDB runs overlapping write
   * transactions one after another, so concurrent saves, listener updates
   * and retries can never overwrite each other's bookkeeping, and a worker
   * stopped halfway leaves either everything or nothing.
   */
  update(
    uid: string,
    change: (current: SyncSnapshot) => SyncChange,
  ): Promise<SyncState>;
  getNeverSites(uid: string): Promise<EncryptedEnvelope | undefined>;
  putNeverSites(uid: string, neverSites: EncryptedEnvelope): Promise<void>;
  clear(uid: string): Promise<void>;
}

const emptyCursor: SyncCursor = { changedSince: null, fullSyncAt: null };

export function createExtensionLocalStore(): ExtensionLocalStore {
  return {
    async getItems(uid) {
      const db = await getDb();
      const records = await db.getAllFromIndex("items", "uid", uid);
      return records.map((record) => record.doc);
    },

    async getSync(uid) {
      const db = await getDb();
      const record = await db.get("sync", uid);
      return {
        state: record?.state ?? initialSyncState,
        cursor: record?.cursor ?? emptyCursor,
      };
    },

    async update(uid, change) {
      const db = await getDb();
      const tx = db.transaction(["items", "sync"], "readwrite");
      const items = tx.objectStore("items");
      const sync = tx.objectStore("sync");
      const [record, cached] = await Promise.all([
        sync.get(uid),
        items.index("uid").getAll(uid),
      ]);
      const cursor = record?.cursor ?? emptyCursor;
      try {
        const next = change({
          state: record?.state ?? initialSyncState,
          cached: cached.map((entry) => entry.doc),
          cursor,
        });
        const put = next.put ?? [];
        assertEncryptedPersistenceValue(put);
        assertEncryptedPersistenceValue(next.state);
        await Promise.all([
          ...put.map((doc) =>
            items.put({ key: itemKey(uid, doc.id), uid, doc }),
          ),
          ...(next.remove ?? []).map((id) => items.delete(itemKey(uid, id))),
          sync.put({
            uid,
            state: next.state,
            cursor: { ...cursor, ...next.cursor },
          }),
          tx.done,
        ]);
        return next.state;
      } catch (error) {
        tx.abort();
        await tx.done.catch(() => undefined);
        throw error;
      }
    },

    async getNeverSites(uid) {
      const db = await getDb();
      return (await db.get("prefs", uid))?.neverSites;
    },

    async putNeverSites(uid, neverSites) {
      const record = { uid, neverSites };
      assertEncryptedPersistenceValue(record);
      const db = await getDb();
      await db.put("prefs", record);
    },

    async clear(uid) {
      const db = await getDb();
      const tx = db.transaction(["items", "sync", "prefs"], "readwrite");
      const keys = await tx.objectStore("items").index("uid").getAllKeys(uid);
      await Promise.all([
        ...keys.map((key) => tx.objectStore("items").delete(key)),
        tx.objectStore("sync").delete(uid),
        tx.objectStore("prefs").delete(uid),
        tx.done,
      ]);
    },
  };
}
