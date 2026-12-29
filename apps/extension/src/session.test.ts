import type { VaultItemDocument } from "@kryvex/types";
import { beforeEach, describe, expect, it } from "vitest";
import { installFakeChrome } from "../tests/support/fakeChrome";
import {
  AUTO_LOCK_ALARM,
  clearUnlockedSession,
  deleteEncryptedDraft,
  findDraftForTab,
  forgetAllDrafts,
  forgetTabDraft,
  getEncryptedDraft,
  getStepUsername,
  getUnlockedSession,
  hasUnlockedSession,
  isSessionExpired,
  noteLockedSubmit,
  peekLockedNotice,
  putEncryptedDraft,
  putStepUsername,
  settleLockedNotice,
  storeUnlockedSession,
  touchUnlockedSession,
  withoutExpired,
  type EncryptedCredentialDraft,
} from "./session";

let browser: ReturnType<typeof installFakeChrome>;
beforeEach(() => {
  browser = installFakeChrome();
});

const envelope = {
  v: 1 as const,
  alg: "AES-256-GCM" as const,
  nonce: "n",
  ciphertext: "c",
};

function draft(
  id: string,
  tabId: number,
  created = false,
): EncryptedCredentialDraft {
  return {
    id,
    uid: "user",
    tabId,
    origin: "https://shop.test",
    expiresAt: Date.now() + 60_000,
    kind: "signin",
    candidate: { id: `item-${id}` } as VaultItemDocument,
    candidateItemIds: [],
    mode: "save",
    created,
    sent: true,
  };
}

describe("expiry", () => {
  it("expires at or before the current instant, and for invalid times", () => {
    expect(isSessionExpired(100, 100)).toBe(true);
    expect(isSessionExpired(101, 100)).toBe(false);
    expect(isSessionExpired(Number.NaN, 100)).toBe(true);
    expect(isSessionExpired(Number.POSITIVE_INFINITY, 100)).toBe(true);
    expect(
      withoutExpired({ old: { expiresAt: 5 }, live: { expiresAt: 20 } }, 10),
    ).toEqual({ live: { expiresAt: 20 } });
  });
});

describe("unlocked session", () => {
  const session = {
    uid: "user",
    email: "me@kryvex.test",
    autoLockMinutes: 5,
    clipboardClearSeconds: 30,
    credentialEpoch: 2,
    vaultEncryptionKey: new Uint8Array([1, 2, 3]),
  };

  it("round-trips the key and arms the auto-lock alarm", async () => {
    await storeUnlockedSession(session);
    expect(await getUnlockedSession()).toMatchObject({
      uid: "user",
      credentialEpoch: 2,
      vaultEncryptionKey: new Uint8Array([1, 2, 3]),
    });
    expect(browser.alarms.has(AUTO_LOCK_ALARM)).toBe(true);
  });

  it("clears the key and all unfinished business on lock", async () => {
    await storeUnlockedSession(session);
    await putEncryptedDraft(draft("a", 1));
    await putStepUsername(1, { uid: "user", hostname: "shop.test", envelope });
    await clearUnlockedSession();
    expect(await hasUnlockedSession()).toBe(false);
    expect(await findDraftForTab(1)).toBeUndefined();
    expect(await getStepUsername(1, "user", "shop.test")).toBeUndefined();
    expect(browser.alarms.size).toBe(0);
  });

  it("keeps the only copy of a created password until signing out", async () => {
    await storeUnlockedSession(session);
    await putEncryptedDraft(draft("typed", 1));
    await putEncryptedDraft(draft("created", 2, true));
    await clearUnlockedSession();
    expect(await findDraftForTab(1)).toBeUndefined();
    expect((await findDraftForTab(2))?.id).toBe("created");
    await forgetAllDrafts();
    expect(await findDraftForTab(2)).toBeUndefined();
  });

  it("stays locked when something was still in progress", async () => {
    await storeUnlockedSession(session);
    await Promise.all([touchUnlockedSession(), clearUnlockedSession()]);
    expect(await hasUnlockedSession()).toBe(false);
    expect(browser.alarms.size).toBe(0);
    await touchUnlockedSession();
    expect(await hasUnlockedSession()).toBe(false);
  });
});

describe("save drafts", () => {
  it("offers only the latest attempt, whatever the ids sort like", async () => {
    // Chrome returns keys sorted, so "first in the map" used to be random:
    // a mistyped password could be offered instead of the correct one.
    for (const [wrong, right] of [
      ["a", "z"],
      ["z", "a"],
    ] as const) {
      await putEncryptedDraft(draft(wrong, 7));
      await putEncryptedDraft(draft(right, 7));
      expect((await findDraftForTab(7))?.id).toBe(right);
      expect(await getEncryptedDraft(7, wrong)).toBeUndefined();
    }
  });

  it("keeps tabs apart, for reading and for deleting", async () => {
    await Promise.all([
      putEncryptedDraft(draft("one", 1)),
      putEncryptedDraft(draft("two", 2)),
    ]);
    expect(await getEncryptedDraft(2, "one")).toBeUndefined();
    await deleteEncryptedDraft(2, "one");
    expect((await findDraftForTab(1))?.id).toBe("one");
    await deleteEncryptedDraft(1, "one");
    expect(await findDraftForTab(1)).toBeUndefined();
    expect((await findDraftForTab(2))?.id).toBe("two");
  });

  it("forgets an attempt that a newer one made worthless", async () => {
    await putEncryptedDraft(draft("mistyped", 1));
    await putEncryptedDraft(draft("two", 2));
    await forgetTabDraft(1);
    expect(await findDraftForTab(1)).toBeUndefined();
    expect((await findDraftForTab(2))?.id).toBe("two");
  });
});

describe("two-step username", () => {
  it("is returned only to the same tab, account and hostname", async () => {
    await putStepUsername(4, { uid: "user", hostname: "shop.test", envelope });
    expect(await getStepUsername(4, "user", "shop.test")).toEqual(envelope);
    expect(await getStepUsername(5, "user", "shop.test")).toBeUndefined();
    expect(await getStepUsername(4, "other", "shop.test")).toBeUndefined();
    expect(await getStepUsername(4, "user", "evil.test")).toBeUndefined();
  });
});

describe("locked notice", () => {
  it("is shown once per site and browser session", async () => {
    const notice = await noteLockedSubmit(1, "shop.test", "signin");
    expect(notice).toMatchObject({ hostname: "shop.test", kind: "signin" });
    expect(await peekLockedNotice(1)).toEqual(notice);
    await settleLockedNotice(1);
    expect(await peekLockedNotice(1)).toBeNull();
    expect(await noteLockedSubmit(1, "shop.test", "signin")).toBeNull();
    expect(await noteLockedSubmit(2, "bank.test", "signin")).not.toBeNull();
  });
});
