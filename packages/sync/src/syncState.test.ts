import type { VaultItemDocument } from "@kryvex/types";
import { describe, expect, it } from "vitest";
import {
  applyRemoteDoc,
  beginLocalWrite,
  confirmLocalWrite,
  dismissConflict,
  importConflict,
  initialSyncState,
  isSameWrite,
  rejectLocalWrite,
} from "./syncState";

function envelope(
  overrides: Partial<VaultItemDocument> = {},
): VaultItemDocument {
  return {
    id: "item1",
    ownerId: "alice",
    type: "login",
    revision: 0,
    updatedAt: null,
    createdAt: null,
    deleted: false,
    favorite: false,
    wrappedItemKey: { v: 1, alg: "AES-256-GCM", nonce: "n", ciphertext: "c" },
    encryptedData: { v: 1, alg: "AES-256-GCM", nonce: "n", ciphertext: "c" },
    attachmentRefs: [],
    ...overrides,
  };
}

/** Another device's edit: same item, necessarily different ciphertext. */
function otherDevice(
  overrides: Partial<VaultItemDocument> = {},
): VaultItemDocument {
  return envelope({
    encryptedData: {
      v: 1,
      alg: "AES-256-GCM",
      nonce: "other-nonce",
      ciphertext: "other-ciphertext",
    },
    ...overrides,
  });
}

describe("isSameWrite", () => {
  it("ignores server timestamps but nothing else", () => {
    const write = envelope({ revision: 1 });
    expect(isSameWrite(write, { ...write, updatedAt: { seconds: 1 } })).toBe(
      true,
    );
    expect(isSameWrite(write, { ...write, revision: 2 })).toBe(false);
    expect(isSameWrite(write, { ...write, favorite: true })).toBe(false);
    expect(isSameWrite(write, { ...write, deleted: true })).toBe(false);
    expect(isSameWrite(write, { ...write, attachmentRefs: ["a"] })).toBe(false);
    expect(isSameWrite(write, otherDevice({ revision: 1 }))).toBe(false);
  });
});

describe("beginLocalWrite / confirmLocalWrite", () => {
  it("marks an item pending, then synced on confirm", () => {
    const local = envelope({ revision: 1 });
    let state = beginLocalWrite(initialSyncState, "item1", 0, local, "update");
    expect(state.status.item1).toBe("pending");

    state = confirmLocalWrite(state, "item1");
    expect(state.status.item1).toBe("synced");
    expect(state.pendingWrites.item1).toBeUndefined();
  });
});

describe("rejectLocalWrite", () => {
  it("records a conflict when a pending write is rejected", () => {
    const local = envelope({ revision: 1 });
    const server = envelope({ revision: 2 });
    let state = beginLocalWrite(initialSyncState, "item1", 0, local, "update");
    state = rejectLocalWrite(state, "item1", server);

    expect(state.status.item1).toBe("conflict");
    expect(state.pendingWrites.item1).toBeUndefined();
    expect(state.conflicts.item1).toEqual({
      itemId: "item1",
      localDoc: local,
      serverDoc: server,
    });
  });

  it("confirms instead when the server already holds this exact write", () => {
    const local = envelope({ revision: 1 });
    let state = beginLocalWrite(initialSyncState, "item1", 0, local, "update");
    state = rejectLocalWrite(state, "item1", {
      ...local,
      updatedAt: { seconds: 1 },
    });

    expect(state.status.item1).toBe("synced");
    expect(state.pendingWrites.item1).toBeUndefined();
    expect(state.conflicts.item1).toBeUndefined();
  });

  it("still reports a conflict when another device won the same revision", () => {
    const local = envelope({ revision: 1 });
    const server = otherDevice({ revision: 1 });
    let state = beginLocalWrite(initialSyncState, "item1", 0, local, "update");
    state = rejectLocalWrite(state, "item1", server);

    expect(state.status.item1).toBe("conflict");
    expect(state.conflicts.item1?.serverDoc).toEqual(server);
  });

  it("is a no-op when there is no pending write for the item", () => {
    const server = envelope({ revision: 2 });
    const state = rejectLocalWrite(initialSyncState, "item1", server);
    expect(state).toEqual(initialSyncState);
  });
});

describe("applyRemoteDoc", () => {
  it("accepts as synced when there is no pending write", () => {
    const state = applyRemoteDoc(initialSyncState, envelope({ revision: 3 }));
    expect(state.status.item1).toBe("synced");
    expect(state.conflicts.item1).toBeUndefined();
  });

  it("is a no-op when the incoming doc is stale relative to a pending write's base", () => {
    const local = envelope({ revision: 1 });
    let state = beginLocalWrite(initialSyncState, "item1", 0, local, "update");
    state = applyRemoteDoc(state, envelope({ revision: 0 }));
    expect(state.status.item1).toBe("pending");
    expect(state.conflicts.item1).toBeUndefined();
  });

  it("detects a proactive conflict when another write already landed past our pending write's base", () => {
    const local = envelope({ revision: 1 });
    let state = beginLocalWrite(initialSyncState, "item1", 0, local, "update");
    const server = otherDevice({ revision: 1 }); // someone else's write also based on revision 0
    state = applyRemoteDoc(state, server);

    expect(state.status.item1).toBe("conflict");
    expect(state.pendingWrites.item1).toBeUndefined();
    expect(state.conflicts.item1).toEqual({
      itemId: "item1",
      localDoc: local,
      serverDoc: server,
    });
  });

  it("keeps our own echoed write pending, and never calls it a conflict", () => {
    const local = envelope({ revision: 1 });
    const begun = beginLocalWrite(
      initialSyncState,
      "item1",
      0,
      local,
      "update",
    );
    // Firestore's local echo arrives before the server has decided.
    const echoed = applyRemoteDoc(begun, { ...local, updatedAt: null });
    expect(echoed).toEqual(begun);

    // A later rejection must still surface the other device's version.
    const server = otherDevice({ revision: 1 });
    const rejected = rejectLocalWrite(echoed, "item1", server);
    expect(rejected.conflicts.item1).toEqual({
      itemId: "item1",
      localDoc: local,
      serverDoc: server,
    });
  });

  it("does not affect unrelated items' pending writes", () => {
    const local = envelope({ id: "item1", revision: 1 });
    let state = beginLocalWrite(initialSyncState, "item1", 0, local, "update");
    state = applyRemoteDoc(state, envelope({ id: "item2", revision: 5 }));
    expect(state.status.item2).toBe("synced");
    expect(state.status.item1).toBe("pending");
  });

  it("preserves an unresolved conflict while refreshing its server side", () => {
    const local = envelope({ revision: 1 });
    const firstServer = envelope({ revision: 2 });
    let state = beginLocalWrite(initialSyncState, "item1", 0, local, "update");
    state = rejectLocalWrite(state, "item1", firstServer);

    const newerServer = envelope({ revision: 3 });
    state = applyRemoteDoc(state, newerServer);

    expect(state.status.item1).toBe("conflict");
    expect(state.conflicts.item1).toEqual({
      itemId: "item1",
      localDoc: local,
      serverDoc: newerServer,
    });
  });
});

describe("dismissConflict", () => {
  it("clears a conflict and marks the item synced", () => {
    const local = envelope({ revision: 1 });
    const server = envelope({ revision: 2 });
    let state = beginLocalWrite(initialSyncState, "item1", 0, local, "update");
    state = rejectLocalWrite(state, "item1", server);
    state = dismissConflict(state, "item1");

    expect(state.status.item1).toBe("synced");
    expect(state.conflicts.item1).toBeUndefined();
  });
});

describe("importConflict", () => {
  it("records both encrypted sides and clears a same-item pending write", () => {
    const local = envelope({ revision: 2 });
    const server = envelope({ revision: 3 });
    const pending = beginLocalWrite(
      initialSyncState,
      "item1",
      1,
      local,
      "update",
    );

    const state = importConflict(pending, {
      itemId: "item1",
      localDoc: local,
      serverDoc: server,
    });

    expect(state.status.item1).toBe("conflict");
    expect(state.pendingWrites.item1).toBeUndefined();
    expect(state.conflicts.item1).toEqual({
      itemId: "item1",
      localDoc: local,
      serverDoc: server,
    });
  });
});
