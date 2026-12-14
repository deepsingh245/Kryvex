/**
 * users/{uid} profile document reads/writes. Returns `unknown` from
 * Firestore — this package never trusts data structurally; the caller
 * validates it (see @kryvex/validation) before treating it as a
 * UserProfileDocument. See docs/DATA_MODEL.md §4.
 */

import {
  doc,
  deleteField,
  getDoc,
  onSnapshot,
  runTransaction,
  serverTimestamp,
  setDoc,
  type Firestore,
  type Unsubscribe,
} from "firebase/firestore";
import type { EncryptedEnvelope, KdfParams } from "@kryvex/types";

export async function createUserProfileDocument(
  firestore: Firestore,
  uid: string,
  data: Record<string, unknown>,
): Promise<void> {
  await setDoc(doc(firestore, "users", uid), {
    uid,
    ...data,
    createdAt: serverTimestamp(),
  });
}

export async function fetchUserProfileDocument(
  firestore: Firestore,
  uid: string,
): Promise<unknown | undefined> {
  const snap = await getDoc(doc(firestore, "users", uid));
  return snap.exists() ? snap.data() : undefined;
}

export function subscribeUserProfileDocument(
  firestore: Firestore,
  uid: string,
  onNext: (data: Record<string, unknown>) => void,
  onError: (error: unknown) => void,
): Unsubscribe {
  return onSnapshot(
    doc(firestore, "users", uid),
    (snap) => {
      if (snap.exists()) onNext(snap.data());
    },
    onError,
  );
}

export class SidebarLayoutConflictError extends Error {
  constructor() {
    super("Sidebar layout changed on another device.");
    this.name = "SidebarLayoutConflictError";
  }
}

export async function saveEncryptedPersonalDetails(
  firestore: Firestore,
  uid: string,
  expectedRevision: number,
  encryptedDetails: EncryptedEnvelope,
): Promise<void> {
  const ref = doc(firestore, "users", uid);
  await runTransaction(firestore, async (transaction) => {
    const snap = await transaction.get(ref);
    if (!snap.exists()) throw new Error("Profile not found.");
    const current =
      typeof snap.data().personalDetailsRevision === "number"
        ? snap.data().personalDetailsRevision
        : 0;
    if (current !== expectedRevision)
      throw new Error(
        "Personal details changed on another device. Reload and try again.",
      );
    transaction.update(ref, {
      personalDetails: encryptedDetails,
      personalDetailsRevision: current + 1,
    });
  });
}

export async function stageCredentialChange(
  firestore: Firestore,
  uid: string,
  expectedSalt: string,
  pending: {
    kdfSalt: string;
    kdfParams: KdfParams;
    protectedVaultKey: EncryptedEnvelope;
  },
): Promise<void> {
  const ref = doc(firestore, "users", uid);
  await runTransaction(firestore, async (transaction) => {
    const snap = await transaction.get(ref);
    if (
      !snap.exists() ||
      snap.data().kdfSalt !== expectedSalt ||
      snap.data().pendingCredentialChange
    )
      throw new Error("Account credentials changed. Reload and try again.");
    transaction.update(ref, { pendingCredentialChange: pending });
  });
}

export async function finishCredentialChange(
  firestore: Firestore,
  uid: string,
  pendingSalt: string,
  promote: boolean,
): Promise<void> {
  const ref = doc(firestore, "users", uid);
  await runTransaction(firestore, async (transaction) => {
    const snap = await transaction.get(ref);
    if (!snap.exists()) throw new Error("Profile not found.");
    const data = snap.data();
    const pending = data.pendingCredentialChange;
    if (!pending || pending.kdfSalt !== pendingSalt) return;
    transaction.update(
      ref,
      promote
        ? {
            kdfSalt: pending.kdfSalt,
            kdfParams: pending.kdfParams,
            protectedVaultKey: pending.protectedVaultKey,
            pendingCredentialChange: deleteField(),
            credentialEpoch:
              (typeof data.credentialEpoch === "number"
                ? data.credentialEpoch
                : 0) + 1,
          }
        : { pendingCredentialChange: deleteField() },
    );
  });
}

/** Compare-and-swap the ciphertext only; Firestore never receives tag/group names. */
export async function saveEncryptedSidebarLayout(
  firestore: Firestore,
  uid: string,
  expectedRevision: number,
  encryptedLayout: EncryptedEnvelope,
): Promise<void> {
  const ref = doc(firestore, "users", uid);
  await runTransaction(firestore, async (transaction) => {
    const snap = await transaction.get(ref);
    if (!snap.exists()) throw new Error("Profile not found.");
    const revision = snap.data().sidebarLayoutRevision;
    const current = typeof revision === "number" ? revision : 0;
    if (current !== expectedRevision) throw new SidebarLayoutConflictError();
    transaction.update(ref, {
      sidebarLayout: encryptedLayout,
      sidebarLayoutRevision: current + 1,
    });
  });
}

/**
 * Merge-write onto an *existing* profile doc — unlike
 * createUserProfileDocument's plain (overwriting) setDoc, this never
 * clobbers fields it doesn't touch. Needed for future writes to an
 * already-created profile (e.g. key rotation re-wrapping protectedVaultKey
 * — see docs/CRYPTOGRAPHIC_ARCHITECTURE.md §8); not yet called by any flow
 * as of Phase 3, since signup writes protectedVaultKey in its initial
 * payload and unlock only reads.
 */
export async function updateUserProfileDocument(
  firestore: Firestore,
  uid: string,
  data: Record<string, unknown>,
): Promise<void> {
  await setDoc(doc(firestore, "users", uid), data, { merge: true });
}
