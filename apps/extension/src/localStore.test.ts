import "fake-indexeddb/auto";
import { beginLocalWrite, confirmLocalWrite } from "@kryvex/sync";
import type { VaultItemDocument } from "@kryvex/types";
import { describe, expect, it } from "vitest";
import { createExtensionLocalStore } from "./localStore";

const envelope = {
  v: 1 as const,
  alg: "AES-256-GCM" as const,
  nonce: "n",
  ciphertext: "c",
};
const doc = (id: string, revision = 0): VaultItemDocument => ({
  id,
  ownerId: "user",
  type: "login",
  revision,
  createdAt: null,
  updatedAt: null,
  deleted: false,
  favorite: false,
  wrappedItemKey: envelope,
  encryptedData: envelope,
  attachmentRefs: [],
});
const begin = (id: string) => ({
  put: [doc(id)],
  change: (state: Parameters<typeof beginLocalWrite>[0]) =>
    beginLocalWrite(state, id, -1, doc(id), "create"),
});

describe("extension local store", () => {
  it("never loses an update when many happen at once", async () => {
    const store = createExtensionLocalStore();
    const ids = Array.from({ length: 40 }, (_, index) => `item-${index}`);
    await Promise.all(
      ids.map((id) => {
        const { put, change } = begin(id);
        return store.update("race", ({ state }) => ({
          state: change(state),
          put,
        }));
      }),
    );
    const { state } = await store.getSync("race");
    expect(Object.keys(state.pendingWrites).sort()).toEqual([...ids].sort());

    await Promise.all(
      ids.map((id) =>
        store.update("race", ({ state: current }) => ({
          state: confirmLocalWrite(current, id),
        })),
      ),
    );
    expect((await store.getSync("race")).state.pendingWrites).toEqual({});
    expect(await store.getItems("race")).toHaveLength(40);
  });

  it("stores all of a change or none of it", async () => {
    const store = createExtensionLocalStore();
    const leaking = { ...doc("bad"), password: "plaintext" };
    await expect(
      store.update("atomic", ({ state }) => ({ state, put: [leaking] })),
    ).rejects.toThrow(/plaintext credential field/);
    expect(await store.getItems("atomic")).toEqual([]);
    await store.update("atomic", ({ state }) => ({ state, put: [doc("ok")] }));
    expect(await store.getItems("atomic")).toHaveLength(1);
  });

  it("removes everything of one account and nothing of another", async () => {
    const store = createExtensionLocalStore();
    for (const uid of ["leaving", "staying"]) {
      await store.update(uid, ({ state }) => ({
        state,
        put: [doc("a")],
        cursor: { changedSince: 5, fullSyncAt: 6 },
      }));
      await store.putNeverSites(uid, envelope);
    }
    await store.clear("leaving");
    expect(await store.getItems("leaving")).toEqual([]);
    expect(await store.getNeverSites("leaving")).toBeUndefined();
    expect((await store.getSync("leaving")).cursor).toEqual({
      changedSince: null,
      fullSyncAt: null,
    });
    expect(await store.getItems("staying")).toHaveLength(1);
    expect(await store.getNeverSites("staying")).toEqual(envelope);
  });
});
