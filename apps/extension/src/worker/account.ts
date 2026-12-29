/** Sign-in, unlock, lock and sign-out: custody of the vault key. */
import {
  decryptBytes,
  deriveAuthAndStretchedKey,
  deriveKdfMaterial,
  hexToBytes,
  wipeBytes,
} from "@kryvex/crypto";
import {
  fetchUserProfileDocument,
  isConnectionError,
  isRateLimitError,
  isWrongAuthSecretError,
  reauthenticateWithAuthSecretExtension,
  resolveKdfParamsForEmail,
  signInWithAuthSecretExtension,
  signOutKryvexExtension,
  subscribeUserProfileDocument,
} from "@kryvex/firebase/extension";
import type { EncryptedEnvelope } from "@kryvex/types";
import {
  encryptedEnvelopeSchema,
  userProfileSettingsSchema,
} from "@kryvex/validation";
import { z } from "zod";
import { isExtensionConfigured } from "../config";
import { ExtensionError, lockedError, offlineError } from "../errors";
import type { ExtensionStatus } from "../messages";
import {
  DEFAULT_AUTO_LOCK_MINUTES,
  DEFAULT_CLIPBOARD_CLEAR_SECONDS,
  clearUnlockedSession,
  forgetAllDrafts,
  getUnlockedSession,
  storeUnlockedSession,
  type UnlockedSession,
} from "../session";
import { getServices } from "./services";
import {
  lastSync,
  localStore,
  resumeSync,
  stopListening,
  syncEverything,
  unsyncedCounts,
} from "./sync";

const derivationSchema = z.object({
  kdfSalt: z.string().min(1),
  kdfParams: z.object({
    memoryKiB: z.number().int().positive(),
    iterations: z.number().int().positive(),
    parallelism: z.number().int().positive(),
    version: z.number().int().nonnegative(),
  }),
});
type Derivation = z.infer<typeof derivationSchema>;

const preloginSchema = derivationSchema.extend({
  pendingCredentialChange: derivationSchema.optional(),
});

const profileSchema = derivationSchema.extend({
  protectedVaultKey: encryptedEnvelopeSchema,
  // Broken preferences must never keep someone out of their own vault.
  settings: userProfileSettingsSchema.optional().catch(undefined),
  credentialEpoch: z.number().int().nonnegative().catch(0).default(0),
  pendingCredentialChange: derivationSchema
    .extend({ protectedVaultKey: encryptedEnvelopeSchema })
    .optional(),
});
type Profile = z.infer<typeof profileSchema>;

const wrongCredentials = (message: string) =>
  new ExtensionError("wrong-credentials", message);

/** Turns Firebase's errors into something a person can act on. */
function explain(error: unknown, wrongMessage: string): ExtensionError {
  if (error instanceof ExtensionError) return error;
  if (!navigator.onLine || isConnectionError(error)) return offlineError();
  if (isRateLimitError(error)) {
    return new ExtensionError(
      "too-many-attempts",
      "Too many attempts. Wait a few minutes and try again.",
    );
  }
  return isWrongAuthSecretError(error)
    ? wrongCredentials(wrongMessage)
    : new ExtensionError(
        "failed",
        "Kryvex could not open your vault. Try again.",
      );
}

async function fetchProfile(uid: string): Promise<Profile> {
  const raw = await fetchUserProfileDocument(getServices().firestore, uid);
  const profile = profileSchema.safeParse(raw);
  if (!profile.success) {
    throw new ExtensionError(
      "failed",
      "Your Kryvex account is not fully set up. Finish in the web app first.",
    );
  }
  return profile.data;
}

async function deriveKeys(masterPassword: string, source: Derivation) {
  const { masterKey } = await deriveKdfMaterial(
    masterPassword,
    hexToBytes(source.kdfSalt),
    source.kdfParams,
  );
  try {
    return deriveAuthAndStretchedKey(masterKey);
  } finally {
    wipeBytes(masterKey);
  }
}

/** The vault key, or null when this password does not open the envelope. */
function unwrap(
  stretchedMasterKey: Uint8Array,
  envelope: EncryptedEnvelope,
): Uint8Array | null {
  try {
    return decryptBytes(stretchedMasterKey, envelope);
  } catch {
    return null;
  }
}

/**
 * `usingPending`: opened with a new master password whose change has not been
 * completed in the profile. This extension leaves that to the web and mobile
 * apps and never writes to the profile: it takes a Firestore transaction,
 * which cannot run in an extension worker (it needs XMLHttpRequest), and
 * anything weaker could overwrite a newer key envelope.
 */
async function beginSession(
  user: { uid: string; email: string },
  profile: Profile,
  usingPending: boolean,
  vaultEncryptionKey: Uint8Array,
): Promise<void> {
  try {
    await storeUnlockedSession({
      uid: user.uid,
      email: user.email,
      vaultEncryptionKey,
      autoLockMinutes:
        profile.settings?.autoLockMinutes ?? DEFAULT_AUTO_LOCK_MINUTES,
      clipboardClearSeconds:
        profile.settings?.clipboardClearSeconds ??
        DEFAULT_CLIPBOARD_CLEAR_SECONDS,
      // Completing the change adds one; that alone must not lock this session.
      credentialEpoch: profile.credentialEpoch + (usingPending ? 1 : 0),
    });
  } finally {
    wipeBytes(vaultEncryptionKey);
  }
  // With nothing cached yet, wait so the first list is not empty. Otherwise
  // the cache is good enough to start with while changes arrive.
  const { cursor } = await localStore.getSync(user.uid);
  const syncing = cursor.fullSyncAt
    ? resumeSync(user.uid)
    : syncEverything(user.uid);
  if (cursor.fullSyncAt) void syncing.catch(() => undefined);
  else await syncing.catch(() => undefined);
  watchAccount(user.uid);
}

export async function authUser(): Promise<{
  uid: string;
  email: string;
} | null> {
  const { auth } = getServices();
  await auth.authStateReady();
  const user = auth.currentUser;
  return user ? { uid: user.uid, email: user.email ?? "" } : null;
}

export async function signIn(
  email: string,
  masterPassword: string,
): Promise<void> {
  const wrong = "That email and master password don’t match.";
  const { auth, functions } = getServices();
  try {
    if (!navigator.onLine) throw offlineError();
    const raw = await resolveKdfParamsForEmail(functions, email);
    // Unknown accounts get the same answer as a wrong password.
    if (raw === null) throw wrongCredentials(wrong);
    const prelogin = preloginSchema.parse(raw);

    // A master-password change started elsewhere may not have finished, so
    // either password can be the current one (same order as web and mobile).
    const candidates: Derivation[] = [
      ...(prelogin.pendingCredentialChange
        ? [prelogin.pendingCredentialChange]
        : []),
      prelogin,
    ];
    let rejected: unknown;
    for (const candidate of candidates) {
      const { authSecret, stretchedMasterKey } = await deriveKeys(
        masterPassword,
        candidate,
      );
      try {
        const user = await signInWithAuthSecretExtension(
          auth,
          email,
          authSecret,
        );
        const profile = await fetchProfile(user.uid);
        const pending = profile.pendingCredentialChange;
        const usingPending = pending?.kdfSalt === candidate.kdfSalt;
        const vaultKey = unwrap(
          stretchedMasterKey,
          usingPending ? pending!.protectedVaultKey : profile.protectedVaultKey,
        );
        if (!vaultKey) {
          throw new ExtensionError(
            "failed",
            "Signed in, but this vault could not be decrypted.",
          );
        }
        await beginSession(user, profile, usingPending, vaultKey);
        return;
      } catch (error) {
        if (!isWrongAuthSecretError(error)) throw error;
        rejected = error;
      } finally {
        wipeBytes(stretchedMasterKey);
      }
    }
    throw rejected;
  } catch (error) {
    throw explain(error, wrong);
  }
}

export async function unlock(masterPassword: string): Promise<void> {
  const wrong = "That master password is not right.";
  const { auth } = getServices();
  try {
    const user = await authUser();
    if (!user) throw new ExtensionError("failed", "Sign in again to continue.");
    if (!navigator.onLine) throw offlineError();
    const profile = await fetchProfile(user.uid);
    const pending = profile.pendingCredentialChange;

    const current = await deriveKeys(masterPassword, profile);
    const currentKey = unwrap(
      current.stretchedMasterKey,
      profile.protectedVaultKey,
    );
    wipeBytes(current.stretchedMasterKey);
    if (currentKey && !pending) {
      await beginSession(user, profile, false, currentKey);
      return;
    }
    if (!pending) throw wrongCredentials(wrong);

    // A password change was staged but not finished. Opening an envelope only
    // proves the password was typed correctly; Firebase decides which of the
    // two is live (same rule as web and mobile).
    let secret = current.authSecret;
    let vaultKey = currentKey;
    if (!vaultKey) {
      const next = await deriveKeys(masterPassword, pending);
      vaultKey = unwrap(next.stretchedMasterKey, pending.protectedVaultKey);
      secret = next.authSecret;
      wipeBytes(next.stretchedMasterKey);
      if (!vaultKey) throw wrongCredentials(wrong);
    }
    const usingPending = !currentKey;
    try {
      await reauthenticateWithAuthSecretExtension(auth, secret);
    } catch (error) {
      wipeBytes(vaultKey);
      if (!isWrongAuthSecretError(error)) throw error;
      throw wrongCredentials(
        usingPending
          ? "Your password change did not finish. Use your previous master password."
          : "Your master password was changed. Use the new one.",
      );
    }
    await beginSession(user, profile, usingPending, vaultKey);
  } catch (error) {
    throw explain(error, wrong);
  }
}

/* ---- Lock ---- */

type LockListener = () => void;
let onLocked: LockListener = () => undefined;

/** Lets the worker tell open pages whenever the vault locks, for any reason. */
export function whenLocked(listener: LockListener): void {
  onLocked = listener;
}

export async function lock(): Promise<void> {
  stopListening();
  stopWatchingAccount();
  await clearUnlockedSession();
  onLocked();
}

let stopProfile: (() => void) | null = null;
let watchedUid: string | null = null;

function stopWatchingAccount(): void {
  stopProfile?.();
  stopProfile = null;
  watchedUid = null;
}

/** Locks as soon as the master password is changed on another device. */
export function watchAccount(uid: string): void {
  if (watchedUid === uid) return;
  stopWatchingAccount();
  watchedUid = uid;
  stopProfile = subscribeUserProfileDocument(
    getServices().firestore,
    uid,
    (data) => {
      const epoch =
        typeof data.credentialEpoch === "number" ? data.credentialEpoch : 0;
      void getUnlockedSession().then(async (session) => {
        if (!session) return;
        wipeBytes(session.vaultEncryptionKey);
        if (session.uid === uid && epoch > session.credentialEpoch) {
          await lock();
        }
      });
    },
    stopWatchingAccount,
  );
}

/**
 * The unlocked session if it belongs to the signed-in user. The caller owns
 * the returned key and must wipe it; prefer withSession().
 */
async function currentSession(): Promise<UnlockedSession | null> {
  const session = await getUnlockedSession();
  if (!session) return null;
  const user = await authUser();
  if (user?.uid === session.uid) return session;
  wipeBytes(session.vaultEncryptionKey);
  await lock();
  return null;
}

/** Runs a task with the vault key and wipes that copy afterwards. */
export async function withSession<T>(
  task: (session: UnlockedSession) => Promise<T>,
): Promise<T> {
  const session = await currentSession();
  if (!session) throw lockedError();
  try {
    return await task(session);
  } finally {
    wipeBytes(session.vaultEncryptionKey);
  }
}

/**
 * Signs out and removes everything this browser stored for the account.
 * Refuses while logins exist only here, unless the user accepted losing them.
 */
export async function signOut(discardUnsynced: boolean): Promise<void> {
  const user = await authUser();
  if (user) {
    const { pendingCount, conflictCount } = await unsyncedCounts(user.uid);
    if (pendingCount + conflictCount > 0 && !discardUnsynced) {
      throw new ExtensionError(
        "unsynced",
        "Some logins have not been synced yet.",
      );
    }
  }
  await forgetAllDrafts();
  await lock();
  // Before clearing, so a sync that is still running cannot store anything.
  await signOutKryvexExtension(getServices().auth);
  if (user) await localStore.clear(user.uid);
}

export async function accountStatus(): Promise<ExtensionStatus> {
  const none = { conflictCount: 0, pendingCount: 0, lastSync: null };
  if (!isExtensionConfigured) return { state: "NOT_CONFIGURED", ...none };
  const user = await authUser();
  if (!user) return { state: "SIGNED_OUT", ...none };
  const session = await currentSession();
  if (session) wipeBytes(session.vaultEncryptionKey);
  return {
    state: session ? "UNLOCKED" : "LOCKED",
    email: user.email,
    ...(await unsyncedCounts(user.uid)),
    lastSync: await lastSync(),
  };
}

/** Picks up where the worker left off after Chrome restarted it. */
export async function resumeSession(): Promise<void> {
  const session = await currentSession();
  if (!session) return;
  wipeBytes(session.vaultEncryptionKey);
  watchAccount(session.uid);
  await resumeSync(session.uid);
}
