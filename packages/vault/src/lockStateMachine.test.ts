import { describe, expect, it } from "vitest";
import {
  initialLockState,
  initializingLockState,
  isAuthenticated,
  isUnlocked,
  lockStateReducer,
  type LockState,
} from "./lockStateMachine";

const user = { uid: "alice", email: "alice@example.com" };
const key = new Uint8Array([1, 2, 3]);
const vaultKey = new Uint8Array([4, 5, 6]);

const SIGNED_OUT: LockState = { status: "SIGNED_OUT" };
const INITIALIZING: LockState = { status: "INITIALIZING" };
const AUTHENTICATED_LOCKED: LockState = {
  status: "AUTHENTICATED_LOCKED",
  user,
};
const UNLOCKING: LockState = { status: "UNLOCKING", user };
const UNLOCKED: LockState = {
  status: "UNLOCKED",
  user,
  stretchedMasterKey: key,
  vaultEncryptionKey: vaultKey,
};
const LOCKING: LockState = { status: "LOCKING", user };

describe("lockStateReducer — valid transitions", () => {
  it("SIGNED_OUT + FIREBASE_SIGNED_IN -> AUTHENTICATED_LOCKED", () => {
    expect(
      lockStateReducer(SIGNED_OUT, { type: "FIREBASE_SIGNED_IN", user }),
    ).toEqual(AUTHENTICATED_LOCKED);
  });

  it("AUTHENTICATED_LOCKED + UNLOCK_REQUESTED -> UNLOCKING", () => {
    expect(
      lockStateReducer(AUTHENTICATED_LOCKED, { type: "UNLOCK_REQUESTED" }),
    ).toEqual(UNLOCKING);
  });

  it("UNLOCKING + UNLOCK_SUCCEEDED -> UNLOCKED", () => {
    expect(
      lockStateReducer(UNLOCKING, {
        type: "UNLOCK_SUCCEEDED",
        stretchedMasterKey: key,
        vaultEncryptionKey: vaultKey,
      }),
    ).toEqual(UNLOCKED);
  });

  it("UNLOCKING + UNLOCK_FAILED -> AUTHENTICATED_LOCKED", () => {
    expect(lockStateReducer(UNLOCKING, { type: "UNLOCK_FAILED" })).toEqual(
      AUTHENTICATED_LOCKED,
    );
  });

  it("UNLOCKED + LOCK_REQUESTED -> LOCKING", () => {
    // Dedicated buffers (not the shared `key`/`vaultKey` fixtures used
    // elsewhere in this file) since this transition wipes them in place —
    // see the next test, which asserts on that directly.
    const ownKey = new Uint8Array([1, 2, 3]);
    const ownVaultKey = new Uint8Array([4, 5, 6]);
    const unlocked: LockState = {
      status: "UNLOCKED",
      user,
      stretchedMasterKey: ownKey,
      vaultEncryptionKey: ownVaultKey,
    };
    expect(lockStateReducer(unlocked, { type: "LOCK_REQUESTED" })).toEqual(
      LOCKING,
    );
  });

  it("UNLOCKED + LOCK_REQUESTED wipes the outgoing key buffers", () => {
    const ownKey = new Uint8Array([1, 2, 3]);
    const ownVaultKey = new Uint8Array([4, 5, 6]);
    const unlocked: LockState = {
      status: "UNLOCKED",
      user,
      stretchedMasterKey: ownKey,
      vaultEncryptionKey: ownVaultKey,
    };
    lockStateReducer(unlocked, { type: "LOCK_REQUESTED" });
    expect(ownKey).toEqual(new Uint8Array(3));
    expect(ownVaultKey).toEqual(new Uint8Array(3));
  });

  it("LOCKING + LOCK_COMPLETED -> AUTHENTICATED_LOCKED", () => {
    expect(lockStateReducer(LOCKING, { type: "LOCK_COMPLETED" })).toEqual(
      AUTHENTICATED_LOCKED,
    );
  });

  it("INITIALIZING + FIREBASE_SIGNED_IN -> AUTHENTICATED_LOCKED", () => {
    expect(
      lockStateReducer(INITIALIZING, { type: "FIREBASE_SIGNED_IN", user }),
    ).toEqual(AUTHENTICATED_LOCKED);
  });

  it("INITIALIZING + FIREBASE_SIGNED_OUT -> SIGNED_OUT", () => {
    expect(
      lockStateReducer(INITIALIZING, { type: "FIREBASE_SIGNED_OUT" }),
    ).toEqual(SIGNED_OUT);
  });

  it("UNLOCKED + FIREBASE_SIGNED_OUT wipes the outgoing key buffers", () => {
    const ownKey = new Uint8Array([1, 2, 3]);
    const ownVaultKey = new Uint8Array([4, 5, 6]);
    lockStateReducer(
      {
        status: "UNLOCKED",
        user,
        stretchedMasterKey: ownKey,
        vaultEncryptionKey: ownVaultKey,
      },
      { type: "FIREBASE_SIGNED_OUT" },
    );
    expect(ownKey).toEqual(new Uint8Array(3));
    expect(ownVaultKey).toEqual(new Uint8Array(3));
  });

  it("FIREBASE_SIGNED_OUT wins from every state", () => {
    for (const state of [
      INITIALIZING,
      SIGNED_OUT,
      AUTHENTICATED_LOCKED,
      UNLOCKING,
      UNLOCKED,
      LOCKING,
    ]) {
      expect(lockStateReducer(state, { type: "FIREBASE_SIGNED_OUT" })).toEqual(
        SIGNED_OUT,
      );
    }
  });

  it("FIREBASE_SIGNED_IN is idempotent once past SIGNED_OUT", () => {
    for (const state of [AUTHENTICATED_LOCKED, UNLOCKING, UNLOCKED, LOCKING]) {
      expect(
        lockStateReducer(state, { type: "FIREBASE_SIGNED_IN", user }),
      ).toEqual(state);
    }
  });
});

describe("lockStateReducer — invalid transitions return the state unchanged", () => {
  it("UNLOCK_REQUESTED is a no-op outside AUTHENTICATED_LOCKED", () => {
    for (const state of [
      INITIALIZING,
      SIGNED_OUT,
      UNLOCKING,
      UNLOCKED,
      LOCKING,
    ]) {
      expect(lockStateReducer(state, { type: "UNLOCK_REQUESTED" })).toEqual(
        state,
      );
    }
  });

  it("UNLOCK_SUCCEEDED is a no-op outside UNLOCKING", () => {
    for (const state of [SIGNED_OUT, AUTHENTICATED_LOCKED, UNLOCKED, LOCKING]) {
      expect(
        lockStateReducer(state, {
          type: "UNLOCK_SUCCEEDED",
          stretchedMasterKey: key,
          vaultEncryptionKey: vaultKey,
        }),
      ).toEqual(state);
    }
  });

  it("UNLOCK_FAILED is a no-op outside UNLOCKING", () => {
    for (const state of [SIGNED_OUT, AUTHENTICATED_LOCKED, UNLOCKED, LOCKING]) {
      expect(lockStateReducer(state, { type: "UNLOCK_FAILED" })).toEqual(state);
    }
  });

  it("LOCK_REQUESTED is a no-op outside UNLOCKED", () => {
    for (const state of [
      SIGNED_OUT,
      AUTHENTICATED_LOCKED,
      UNLOCKING,
      LOCKING,
    ]) {
      expect(lockStateReducer(state, { type: "LOCK_REQUESTED" })).toEqual(
        state,
      );
    }
  });

  it("LOCK_COMPLETED is a no-op outside LOCKING", () => {
    for (const state of [
      SIGNED_OUT,
      AUTHENTICATED_LOCKED,
      UNLOCKING,
      UNLOCKED,
    ]) {
      expect(lockStateReducer(state, { type: "LOCK_COMPLETED" })).toEqual(
        state,
      );
    }
  });
});

describe("initialLockState", () => {
  it("starts SIGNED_OUT", () => {
    expect(initialLockState).toEqual(SIGNED_OUT);
  });

  it("initializingLockState starts INITIALIZING", () => {
    expect(initializingLockState).toEqual(INITIALIZING);
  });
});

describe("isUnlocked / isAuthenticated", () => {
  it("isUnlocked is true only for UNLOCKED", () => {
    expect(isUnlocked(UNLOCKED)).toBe(true);
    for (const state of [
      SIGNED_OUT,
      AUTHENTICATED_LOCKED,
      UNLOCKING,
      LOCKING,
    ]) {
      expect(isUnlocked(state)).toBe(false);
    }
  });

  it("isAuthenticated is false only for SIGNED_OUT and INITIALIZING", () => {
    expect(isAuthenticated(SIGNED_OUT)).toBe(false);
    expect(isAuthenticated(INITIALIZING)).toBe(false);
    for (const state of [AUTHENTICATED_LOCKED, UNLOCKING, UNLOCKED, LOCKING]) {
      expect(isAuthenticated(state)).toBe(true);
    }
  });
});
