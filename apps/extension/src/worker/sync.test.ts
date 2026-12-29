import "fake-indexeddb/auto";
import type { VaultItemDocument } from "@kryvex/types";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { installFakeChrome } from "../../tests/support/fakeChrome";

type Raw = Record<string, unknown>;

/** A tiny Firestore that applies the real revision rule. */
const server = vi.hoisted(() => ({
  docs: new Map<string, Raw>(),
  clock: 1_000,
  reachable: true,
  /** The write arrives but its confirmation is lost on the way back. */
  loseAnswer: false,
  /** Writes made while offline; Firestore sends them once it reconnects. */
  queued: [] as (() => void)[],
  listeners: [] as { since: Date | null; next: (docs: Raw[]) => void }[],
  user: null as { uid: string } | null,
}));

vi.mock("./services", () => ({
  getServices: () => ({ firestore: {}, auth: { currentUser: server.user } }),
}));
vi.mock("@kryvex/firebase/extension", () => {
  const write = async (_db: unknown, _uid: string, id: string, doc: Raw) => {
    // Firestore shows the change to local listeners before sending it.
    for (const { next } of server.listeners) {
      next([{ ...doc, updatedAt: null }]);
    }
    if (!server.reachable) {
      await new Promise<void>((resolve) => server.queued.push(resolve));
    }
    const current = server.docs.get(id);
    const allowed =
      !current || doc.revision === (current.revision as number) + 1;
    if (!allowed) throw { code: "permission-denied" };
    server.docs.set(id, {
      ...doc,
      updatedAt: { seconds: (server.clock += 10), nanoseconds: 0 },
    });
    if (server.loseAnswer) throw { code: "unavailable" };
  };
  return {
    createVaultItem: write,
    updateVaultItem: write,
    fetchVaultItemFromServer: async (_db: unknown, _uid: string, id: string) =>
      server.docs.get(id),
    fetchVaultItemsFromServer: async () => {
      if (!server.reachable) throw { code: "unavailable" };
      return [...server.docs.values()];
    },
    isConnectionError: (error: { code?: string }) =>
      error.code === "unavailable",
    subscribeToVaultItemChanges: (
      _db: unknown,
      _uid: string,
      since: Date | null,
      next: (docs: Raw[]) => void,
    ) => {
      const listener = { since, next };
      server.listeners.push(listener);
      return () => {
        server.listeners = server.listeners.filter((one) => one !== listener);
      };
    },
  };
});

const {
  localStore,
  resumeSync,
  retryDelayMinutes,
  retryPending,
  saveItem,
  startListening,
  stopListening,
  syncEverything,
  SYNC_RETRY_ALARM,
  timestampMillis,
  unsyncedCounts,
} = await import("./sync");

let browser: ReturnType<typeof installFakeChrome>;
let uid = "";
let online = true;
let testNumber = 0;

const version = (text: string) => ({
  v: 1 as const,
  alg: "AES-256-GCM" as const,
  nonce: `nonce-${text}`,
  ciphertext: text,
});
const doc = (
  id: string,
  revision: number,
  text = "mine",
): VaultItemDocument => ({
  id,
  ownerId: uid,
  type: "login",
  revision,
  createdAt: null,
  updatedAt: null,
  deleted: false,
  favorite: false,
  wrappedItemKey: version("key"),
  encryptedData: version(text),
  attachmentRefs: [],
});
const onServer = (id: string, revision: number, text: string) =>
  server.docs.set(id, {
    ...doc(id, revision, text),
    updatedAt: { seconds: (server.clock += 10), nanoseconds: 0 },
  });
function goOffline() {
  online = false;
  server.reachable = false;
}
function reconnect() {
  online = true;
  server.reachable = true;
  server.queued.splice(0).forEach((send) => send());
}
const settled = () => new Promise((resolve) => setTimeout(resolve, 30));

beforeEach(() => {
  browser = installFakeChrome();
  stopListening();
  uid = `user-${(testNumber += 1)}`;
  server.user = { uid };
  online = true;
  Object.assign(server, { reachable: true, loseAnswer: false, queued: [] });
  server.docs.clear();
  server.listeners = [];
  vi.stubGlobal("navigator", {
    get onLine() {
      return online;
    },
  });
});

describe("saving", () => {
  it("does not report its own save as a conflict", async () => {
    await startListening(uid);
    expect(await saveItem(uid, doc("a", 0), "create")).toBe("synced");
    await settled();
    expect(await unsyncedCounts(uid)).toEqual({
      pendingCount: 0,
      conflictCount: 0,
    });
  });

  it("answers at once while offline, keeps the save, and delivers it later", async () => {
    await startListening(uid);
    goOffline();
    expect(await saveItem(uid, doc("a", 0), "create")).toBe("pending");
    await settled();
    // The local echo used to turn this into a conflict with itself.
    expect(await unsyncedCounts(uid)).toEqual({
      pendingCount: 1,
      conflictCount: 0,
    });
    expect((await localStore.getItems(uid)).map(({ id }) => id)).toEqual(["a"]);
    expect(browser.alarms.get(SYNC_RETRY_ALARM)).toEqual({ delayInMinutes: 1 });

    reconnect();
    await retryPending(uid);
    expect(await unsyncedCounts(uid)).toEqual({
      pendingCount: 0,
      conflictCount: 0,
    });
    expect(server.docs.get("a")).toMatchObject({ revision: 0 });
    expect(browser.alarms.has(SYNC_RETRY_ALARM)).toBe(false);
  });

  it("delivers a save made before Chrome stopped the worker", async () => {
    // A new worker has none of Firestore's queued writes, only our record.
    await localStore.update(uid, ({ state }) => ({
      state: {
        ...state,
        pendingWrites: {
          a: { baseRevision: -1, localDoc: doc("a", 0), writeKind: "create" },
        },
      },
      put: [doc("a", 0)],
    }));
    await retryPending(uid);
    expect(server.docs.get("a")).toMatchObject({ revision: 0 });
    expect((await unsyncedCounts(uid)).pendingCount).toBe(0);
  });

  it("recognises a save that arrived although its answer was lost", async () => {
    server.loseAnswer = true;
    expect(await saveItem(uid, doc("a", 0), "create")).toBe("pending");
    server.loseAnswer = false;
    await retryPending(uid);
    expect(await unsyncedCounts(uid)).toEqual({
      pendingCount: 0,
      conflictCount: 0,
    });
    expect(server.docs.get("a")).toMatchObject({ revision: 0 });
    expect(browser.alarms.has(SYNC_RETRY_ALARM)).toBe(false);
  });

  it("reports a real conflict and keeps both versions", async () => {
    onServer("a", 1, "another device");
    expect(await saveItem(uid, doc("a", 1), "update")).toBe("conflict");
    const { state } = await localStore.getSync(uid);
    expect(state.conflicts.a).toMatchObject({
      localDoc: { encryptedData: { ciphertext: "mine" } },
      serverDoc: { encryptedData: { ciphertext: "another device" } },
    });
  });

  it("sends an edit made on top of another unsent edit without a false conflict", async () => {
    // Revision 1 was made offline and never left; revision 2 builds on it.
    onServer("a", 0, "original");
    expect(await saveItem(uid, doc("a", 2, "latest"), "update")).toBe("synced");
    expect(server.docs.get("a")).toMatchObject({
      revision: 1,
      encryptedData: { ciphertext: "latest" },
    });
    expect((await localStore.getItems(uid))[0]).toMatchObject({ revision: 1 });
  });

  it("backs off between retries instead of hammering the server", () => {
    expect([0, 1, 2, 3, 4, 5, 20].map(retryDelayMinutes)).toEqual([
      1, 2, 4, 8, 16, 30, 30,
    ]);
  });
});

describe("receiving", () => {
  it("reads everything once, then only what changed", async () => {
    onServer("a", 0, "one");
    onServer("b", 0, "two");
    await resumeSync(uid);
    expect(await localStore.getItems(uid)).toHaveLength(2);
    const newest = timestampMillis(server.docs.get("b")!.updatedAt)!;
    expect(server.listeners[0]?.since?.getTime()).toBe(newest - 60_000);

    // Chrome restarts the worker: no second full read.
    stopListening();
    server.reachable = false;
    await resumeSync(uid);
    expect(server.listeners).toHaveLength(1);
    expect(server.listeners[0]?.since).not.toBeNull();
  });

  it("forgets items deleted for good, but never unsent ones", async () => {
    onServer("kept", 0, "x");
    onServer("purged", 0, "x");
    await syncEverything(uid);
    server.docs.delete("purged");
    goOffline();
    await saveItem(uid, doc("unsent", 0), "create");
    // Still unsent when the complete list arrives.
    online = true;
    server.reachable = true;
    const syncing = syncEverything(uid);
    await settled();
    const cached = await localStore.getItems(uid);
    expect(cached.map(({ id }) => id).sort()).toEqual(["kept", "unsent"]);
    reconnect();
    await syncing;
    expect(server.docs.has("unsent")).toBe(true);
  });

  it("stores nothing that arrives after signing out", async () => {
    onServer("late", 0, "x");
    const syncing = syncEverything(uid);
    server.user = null;
    await localStore.clear(uid);
    await syncing;
    expect(await localStore.getItems(uid)).toEqual([]);
  });

  it("says so when the server cannot be reached", async () => {
    server.reachable = false;
    await expect(syncEverything(uid)).rejects.toMatchObject({
      code: "offline",
    });
    online = false;
    await expect(syncEverything(uid)).rejects.toMatchObject({
      code: "offline",
    });
  });
});
