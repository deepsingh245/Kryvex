"use client";

import {
  createContext,
  useContext,
  useEffect,
  useReducer,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  DEFAULT_KDF_PARAMS,
  bytesToHex,
  decryptBytes,
  deriveAuthAndStretchedKey,
  encryptBytes,
  generateKdfSalt,
  generateKey,
  hexToBytes,
  wipeBytes,
  type KdfParams,
} from "@kryvex/crypto";
import {
  confirmVaultRecovery,
  createUserProfileDocument,
  fetchUserProfileDocument,
  finishCredentialChange,
  initializeKryvexFirebase,
  isWrongAuthSecretError,
  observeAuthState,
  reauthenticateWithAuthSecret,
  reloadAuthenticatedUser,
  requestVerifiedEmailChange,
  resolveKdfParamsForEmail,
  resolveRecoveryEnvelopeForEmail,
  signInWithAuthSecret,
  signOutKryvex,
  signUpWithAuthSecret,
  stageCredentialChange,
  updateAuthSecret,
  updateUserProfileDocument,
  subscribeUserProfileDocument,
  verifyRecoveryCode,
  type KryvexFirebaseServices,
} from "@kryvex/firebase";
import { autoLock } from "@kryvex/security";
import type { EncryptedEnvelope, UserProfileSettings } from "@kryvex/types";
import { userProfileSettingsSchema } from "@kryvex/validation";
import {
  formatRecoveryKey,
  initializingLockState,
  lockStateReducer,
  parseRecoveryKey,
  type LockState,
} from "@kryvex/vault";
import {
  clearAllBiometric,
  clearBiometric,
  enrollBiometric,
  unlockWithBiometric as unlockWithBiometricKey,
} from "@/lib/biometric";
import {
  webFirebaseAppCheckOptions,
  webFirebaseConfig,
  webFirebaseEmulatorEnv,
} from "@/lib/firebaseConfig";
import {
  deriveKdfMaterialOffThread as deriveKdfMaterial,
  type KdfProgressHandler,
} from "@/lib/kdfClient";
import { createIndexedDbItemStore } from "@/lib/localItemStore";
import { perfFinishRun, perfStartRun, perfStep } from "@/lib/perf";
import {
  UNLOCK_CHANGE_NOT_FINISHED,
  UNLOCK_CHANGE_UNCONFIRMED,
  UNLOCK_CHANGE_USE_NEW,
} from "@/lib/unlockMessages";

const DEFAULT_SETTINGS: UserProfileSettings = {
  autoLockMinutes: 5,
  clipboardClearSeconds: 30,
  biometricUnlockEnabled: false,
  lockOnBackground: true,
  passwordChangeRemindersEnabled: false,
};

const MINUTES_TO_MS = 60_000;

// Lazily initialized, client-only. Next.js still renders this "use client"
// component once on the server for the initial HTML — calling
// initializeKryvexFirebase() from the render body would run it there too,
// before window/IndexedDB exist. Every call site below is inside an effect
// or an async method invoked from a user action (both client-only).
function getServices(): KryvexFirebaseServices {
  return initializeKryvexFirebase(
    webFirebaseConfig,
    webFirebaseEmulatorEnv,
    webFirebaseAppCheckOptions,
  );
}

interface KdfParamsRecord {
  kdfSalt: string;
  kdfParams: KdfParams;
  protectedVaultKey?: EncryptedEnvelope;
  settings?: unknown;
  credentialEpoch?: number;
  pendingCredentialChange?:
    | {
        kdfSalt: string;
        kdfParams: KdfParams;
        protectedVaultKey: EncryptedEnvelope;
      }
    | undefined;
}

// Never trust the settings sub-object structurally — same precedent every
// other Firestore read in this file already follows for kdfParams/
// protectedVaultKey. A malformed/missing settings object just means the
// caller's hardcoded DEFAULT_SETTINGS fallback stays in effect; it never
// blocks sign-in/unlock.
function parseSettings(raw: unknown): UserProfileSettings | undefined {
  const parsed = userProfileSettingsSchema.safeParse(raw);
  return parsed.success ? parsed.data : undefined;
}

interface RecoveryEnvelopeRecord {
  protectedVaultKeyByRecovery?: EncryptedEnvelope;
}

export type LockReason = "manual" | "timeout" | "background";

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

interface VaultContextValue {
  state: LockState;
  settings: UserProfileSettings | undefined;
  /** True after the user pressed Log Out (vs. a session that just ended). */
  signedOutExplicitly: boolean;
  signUp: (
    email: string,
    masterPassword: string,
  ) => Promise<{ recoveryKey: string }>;
  /**
   * Starts the prelogin KDF-parameter lookup for an email ahead of submit so
   * the Cloud Function round trip overlaps with typing the password.
   */
  prefetchKdfParams: (email: string) => void;
  signIn: (
    email: string,
    masterPassword: string,
    onProgress?: KdfProgressHandler,
  ) => Promise<void>;
  unlock: (
    masterPassword: string,
    onProgress?: KdfProgressHandler,
  ) => Promise<void>;
  /** Unlocks using the device biometric enrolled via enableBiometric. */
  unlockWithBiometric: () => Promise<void>;
  /** Re-verifies the master password, then enrolls this device's biometric. */
  enableBiometric: (masterPassword: string) => Promise<void>;
  disableBiometric: () => Promise<void>;
  lock: (reason?: LockReason) => void;
  recoverVault: (
    oobCode: string,
    recoveryKeyInput: string,
    newMasterPassword: string,
  ) => Promise<{ recoveryKey: string }>;
  updateSettings: (patch: Partial<UserProfileSettings>) => Promise<void>;
  changeMasterPassword?: (
    currentPassword: string,
    newPassword: string,
  ) => Promise<void>;
  requestEmailChange?: (
    currentPassword: string,
    newEmail: string,
  ) => Promise<void>;
  refreshAccountEmail?: () => Promise<string>;
  signOut: () => Promise<void>;
}

const VaultContext = createContext<VaultContextValue | null>(null);

export function VaultProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(lockStateReducer, initializingLockState);
  // Kept as local React state here, not part of the shared @kryvex/vault
  // LockState — same reasoning as `lock()`: avoids touching the reducer
  // apps/mobile also depends on.
  const [settings, setSettings] = useState<UserProfileSettings | undefined>(
    undefined,
  );
  const [signedOutExplicitly, setSignedOutExplicitly] = useState(false);
  const credentialEpoch = useRef<number | null>(null);

  // Salt/params only (what the prelogin endpoint already returns), keyed by
  // normalized email. Cleared once used and on sign-out.
  const kdfPrefetch = useRef(
    new Map<string, Promise<KdfParamsRecord | null>>(),
  );

  // Profile read started as soon as the vault locks, so unlock usually
  // doesn't wait on Firestore. See unlock() for the stale-profile retry.
  const lockedProfile = useRef<{
    uid: string;
    promise: Promise<KdfParamsRecord | undefined>;
  } | null>(null);

  // Set synchronously (before the sign-up/sign-in await) so it's already
  // populated by the time onAuthStateChanged's listener fires below,
  // regardless of exact timing between Firebase's internal auth-state
  // update and our own awaited call resolving. Lets a fresh sign-up/sign-in
  // skip straight to UNLOCKED using the key already in hand, instead of
  // making the user type their master password a second time.
  // resolveVaultKey unifies signUp (already has the VEK, nothing to fetch)
  // and signIn (must fetch+unwrap protectedVaultKey, which requires the
  // authenticated uid the listener callback receives) behind one shape.
  const pendingUnlock = useRef<{
    stretchedMasterKey: Uint8Array;
    resolveVaultKey: (uid: string) => Promise<Uint8Array>;
  } | null>(null);

  useEffect(() => {
    const services = getServices();
    return observeAuthState(services.auth, (user) => {
      if (!user) {
        credentialEpoch.current = null;
        dispatch({ type: "FIREBASE_SIGNED_OUT" });
        return;
      }
      dispatch({ type: "FIREBASE_SIGNED_IN", user });
      setSignedOutExplicitly(false);
      const pending = pendingUnlock.current;
      if (pending) {
        pendingUnlock.current = null;
        dispatch({ type: "UNLOCK_REQUESTED" });
        pending
          .resolveVaultKey(user.uid)
          .then((vaultEncryptionKey) => {
            dispatch({
              type: "UNLOCK_SUCCEEDED",
              stretchedMasterKey: pending.stretchedMasterKey,
              vaultEncryptionKey,
            });
          })
          .catch(() => {
            dispatch({ type: "UNLOCK_FAILED" });
          });
      }
    });
  }, []);

  const lockedUid =
    state.status === "AUTHENTICATED_LOCKED" ? state.user.uid : null;
  useEffect(() => {
    if (!lockedUid) return;
    if (lockedProfile.current?.uid === lockedUid) return;
    const promise = fetchUserProfileDocument(
      getServices().firestore,
      lockedUid,
    ) as Promise<KdfParamsRecord | undefined>;
    // Unlock re-fetches on failure; an unhandled rejection here is noise.
    promise.catch(() => undefined);
    lockedProfile.current = { uid: lockedUid, promise };
  }, [lockedUid]);

  const unlockedUid = state.status === "UNLOCKED" ? state.user.uid : null;
  useEffect(() => {
    if (!unlockedUid || credentialEpoch.current === null) return;
    return subscribeUserProfileDocument(
      getServices().firestore,
      unlockedUid,
      (profile) => {
        const current =
          typeof profile.credentialEpoch === "number"
            ? profile.credentialEpoch
            : 0;
        if (
          credentialEpoch.current !== null &&
          current !== credentialEpoch.current
        )
          lock("manual");
      },
      () => undefined,
    );
  }, [unlockedUid]);

  function lock(reason?: LockReason) {
    // Key-buffer wiping on lock lives in packages/vault's lockStateReducer
    // itself (LOCK_REQUESTED), not here — it always has the true current
    // state as its own argument, so it can't go stale the way a value
    // captured in this component closure could.
    dispatch(
      reason ? { type: "LOCK_REQUESTED", reason } : { type: "LOCK_REQUESTED" },
    );
    dispatch({ type: "LOCK_COMPLETED" });
  }

  // Auto-lock: active only while unlocked. Resets on any activity signal;
  // locks immediately on tab-hidden (build spec §19's "background" case)
  // unless the user turned that off, and after the inactivity timeout.
  const lockOnBackground =
    settings?.lockOnBackground ?? DEFAULT_SETTINGS.lockOnBackground ?? true;
  useEffect(() => {
    if (state.status !== "UNLOCKED") return;

    const timeoutMs =
      (settings?.autoLockMinutes ?? DEFAULT_SETTINGS.autoLockMinutes) *
      MINUTES_TO_MS;
    const timer = autoLock.createInactivityTimer(timeoutMs, () => {
      lock("timeout");
    });
    let lastActivity = Date.now();

    function handleActivity() {
      lastActivity = Date.now();
      timer.reset();
    }
    function handleVisibilityChange() {
      if (document.visibilityState === "hidden") {
        if (lockOnBackground) lock("background");
        return;
      }
      // Back in view with background-lock off. Phones freeze timers in
      // hidden pages, so the inactivity timer may never have fired: enforce
      // the timeout by wall-clock time since the last real activity.
      if (Date.now() - lastActivity >= timeoutMs) lock("timeout");
    }

    window.addEventListener("mousemove", handleActivity);
    window.addEventListener("keydown", handleActivity);
    window.addEventListener("click", handleActivity);
    window.addEventListener("touchstart", handleActivity);
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      timer.cancel();
      window.removeEventListener("mousemove", handleActivity);
      window.removeEventListener("keydown", handleActivity);
      window.removeEventListener("click", handleActivity);
      window.removeEventListener("touchstart", handleActivity);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [state.status, settings?.autoLockMinutes, lockOnBackground]);

  function lookupKdfParams(email: string): Promise<KdfParamsRecord | null> {
    const key = normalizeEmail(email);
    let request = kdfPrefetch.current.get(key);
    if (!request) {
      request = resolveKdfParamsForEmail(
        getServices().functions,
        email,
      ) as Promise<KdfParamsRecord | null>;
      kdfPrefetch.current.set(key, request);
      // A failed lookup must not stick around and poison the next attempt.
      request.catch(() => kdfPrefetch.current.delete(key));
    }
    return request;
  }

  async function verifyCurrentMaster(
    masterPassword: string,
  ): Promise<{ profile: KdfParamsRecord; authSecret: string }> {
    if (state.status !== "UNLOCKED") throw new Error("Vault is locked.");
    const profile = (await fetchUserProfileDocument(
      getServices().firestore,
      state.user.uid,
    )) as KdfParamsRecord | undefined;
    if (!profile?.protectedVaultKey || profile.pendingCredentialChange)
      throw new Error("Account credentials are being updated. Sign in again.");
    const { masterKey } = await deriveKdfMaterial(
      masterPassword,
      hexToBytes(profile.kdfSalt),
      profile.kdfParams,
    );
    const { authSecret, stretchedMasterKey } =
      deriveAuthAndStretchedKey(masterKey);
    wipeBytes(masterKey);
    try {
      const verifiedKey = decryptBytes(
        stretchedMasterKey,
        profile.protectedVaultKey,
      );
      wipeBytes(verifiedKey);
    } catch {
      throw new Error("Incorrect master password.");
    } finally {
      wipeBytes(stretchedMasterKey);
    }
    return { profile, authSecret };
  }

  const value: VaultContextValue = {
    state,
    settings,
    signedOutExplicitly,

    prefetchKdfParams(email) {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return;
      void lookupKdfParams(email).catch(() => undefined);
    },

    async signUp(email, masterPassword) {
      const services = getServices();
      const salt = generateKdfSalt();
      const { masterKey } = await deriveKdfMaterial(
        masterPassword,
        salt,
        DEFAULT_KDF_PARAMS,
      );
      const { authSecret, stretchedMasterKey } =
        deriveAuthAndStretchedKey(masterKey);
      wipeBytes(masterKey);
      const vaultEncryptionKey = generateKey();
      const protectedVaultKey = encryptBytes(
        stretchedMasterKey,
        vaultEncryptionKey,
      );
      // Recovery Key — see docs/RECOVERY.md §2. A second, independent
      // wrapping of the same VEK; never transmitted or stored unwrapped,
      // shown to the user exactly once by the caller (sign-up page).
      const recoveryKeyBytes = generateKey();
      const protectedVaultKeyByRecovery = encryptBytes(
        recoveryKeyBytes,
        vaultEncryptionKey,
      );
      pendingUnlock.current = {
        stretchedMasterKey,
        resolveVaultKey: async () => {
          credentialEpoch.current = 0;
          return vaultEncryptionKey;
        },
      };

      const user = await signUpWithAuthSecret(services.auth, email, authSecret);
      await createUserProfileDocument(services.firestore, user.uid, {
        email,
        kdfSalt: bytesToHex(salt),
        kdfParams: DEFAULT_KDF_PARAMS,
        protectedVaultKey,
        protectedVaultKeyByRecovery,
        settings: DEFAULT_SETTINGS,
      });
      setSettings(DEFAULT_SETTINGS);
      // onAuthStateChanged (registered above) picks this up and auto-unlocks.
      return { recoveryKey: formatRecoveryKey(recoveryKeyBytes) };
    },

    async signIn(email, masterPassword, onProgress) {
      const services = getServices();
      perfStartRun();
      try {
        const params = await perfStep("getKdfParams", () =>
          lookupKdfParams(email),
        );
        kdfPrefetch.current.delete(normalizeEmail(email));
        if (!params) {
          // Same generic message as a wrong password — never reveal which.
          throw new Error("Invalid email or password.");
        }
        const candidates = params.pendingCredentialChange
          ? [params.pendingCredentialChange, params]
          : [params];
        let signedIn = false;
        for (const candidate of candidates) {
          const { masterKey } = await perfStep("argon2id", () =>
            deriveKdfMaterial(
              masterPassword,
              hexToBytes(candidate.kdfSalt),
              candidate.kdfParams,
              onProgress,
            ),
          );
          const { authSecret, stretchedMasterKey } =
            deriveAuthAndStretchedKey(masterKey);
          wipeBytes(masterKey);
          pendingUnlock.current = {
            stretchedMasterKey,
            resolveVaultKey: async (uid) => {
              const profile = (await perfStep("profileRead", () =>
                fetchUserProfileDocument(services.firestore, uid),
              )) as KdfParamsRecord | undefined;
              if (!profile?.protectedVaultKey)
                throw new Error("Unable to decrypt vault item.");
              const usingPending =
                profile.pendingCredentialChange?.kdfSalt === candidate.kdfSalt;
              const envelope = usingPending
                ? profile.pendingCredentialChange!.protectedVaultKey
                : profile.protectedVaultKey;
              const vaultKey = decryptBytes(stretchedMasterKey, envelope);
              if (profile.pendingCredentialChange) {
                await finishCredentialChange(
                  services.firestore,
                  uid,
                  profile.pendingCredentialChange.kdfSalt,
                  usingPending,
                );
              }
              setSettings(parseSettings(profile.settings));
              credentialEpoch.current =
                (profile.credentialEpoch ?? 0) + (usingPending ? 1 : 0);
              perfFinishRun("sign-in");
              return vaultKey;
            },
          };
          try {
            await perfStep("firebaseSignIn", () =>
              signInWithAuthSecret(services.auth, email, authSecret),
            );
            signedIn = true;
            break;
          } catch {
            pendingUnlock.current = null;
            wipeBytes(stretchedMasterKey);
          }
        }
        if (!signedIn) throw new Error("Invalid email or password.");
      } catch (err) {
        perfFinishRun("sign-in (failed)");
        throw err;
      }
    },

    async unlock(masterPassword, onProgress) {
      if (state.status !== "AUTHENTICATED_LOCKED") return;
      const services = getServices();
      const { user } = state;
      const freshProfile = () =>
        perfStep(
          "profileRead",
          () =>
            fetchUserProfileDocument(services.firestore, user.uid) as Promise<
              KdfParamsRecord | undefined
            >,
        );
      const deriveKeys = async (
        params: Pick<KdfParamsRecord, "kdfSalt" | "kdfParams">,
      ) => {
        const { masterKey } = await perfStep("argon2id", () =>
          deriveKdfMaterial(
            masterPassword,
            hexToBytes(params.kdfSalt),
            params.kdfParams,
            onProgress,
          ),
        );
        const keys = deriveAuthAndStretchedKey(masterKey);
        wipeBytes(masterKey);
        return keys;
      };
      let primaryAuthSecret = "";
      const deriveStretched = async (params: KdfParamsRecord) => {
        const keys = await deriveKeys(params);
        primaryAuthSecret = keys.authSecret;
        return keys.stretchedMasterKey;
      };

      dispatch({ type: "UNLOCK_REQUESTED" });
      perfStartRun();
      try {
        const prefetched =
          lockedProfile.current?.uid === user.uid
            ? lockedProfile.current.promise
            : null;
        let fromPrefetch = prefetched !== null;
        let profile = await (prefetched ?? freshProfile()).catch(() => {
          fromPrefetch = false;
          return freshProfile();
        });
        if (!profile?.protectedVaultKey) throw new Error("Profile not found.");

        let stretchedMasterKey = await deriveStretched(profile);
        // Local AEAD unwrap is the authoritative "wrong password" signal —
        // a tag mismatch throws. No need to re-authenticate against Firebase
        // on every unlock; AUTHENTICATED_LOCKED implies a signed-in user.
        let vaultEncryptionKey: Uint8Array;
        try {
          vaultEncryptionKey = decryptBytes(
            stretchedMasterKey,
            profile.protectedVaultKey,
          );
        } catch (err) {
          if (profile.pendingCredentialChange) {
            const pending = profile.pendingCredentialChange;
            wipeBytes(stretchedMasterKey);
            const pendingKeys = await deriveKeys(pending);
            stretchedMasterKey = pendingKeys.stretchedMasterKey;
            try {
              vaultEncryptionKey = decryptBytes(
                stretchedMasterKey,
                pending.protectedVaultKey,
              );
              // Matching the pending wrap only proves the user knows the new
              // password, not that Firebase Auth ever accepted it (the change
              // may have failed after staging). Promote only once Auth
              // confirms; promoting otherwise leaves Firestore on the new
              // salt while Auth keeps the old secret, so neither password
              // can sign in again.
              try {
                await reauthenticateWithAuthSecret(
                  services.auth,
                  pendingKeys.authSecret,
                );
              } catch (authError) {
                wipeBytes(vaultEncryptionKey);
                if (isWrongAuthSecretError(authError)) {
                  // Auth still holds the old secret: the change never
                  // happened. Drop it so the old password keeps working.
                  await finishCredentialChange(
                    services.firestore,
                    user.uid,
                    pending.kdfSalt,
                    false,
                  );
                  lockedProfile.current = null;
                  throw new Error(UNLOCK_CHANGE_NOT_FINISHED, {
                    cause: authError,
                  });
                }
                throw new Error(UNLOCK_CHANGE_UNCONFIRMED, {
                  cause: authError,
                });
              }
              await finishCredentialChange(
                services.firestore,
                user.uid,
                pending.kdfSalt,
                true,
              );
              profile = {
                ...profile,
                ...profile.pendingCredentialChange,
                pendingCredentialChange: undefined,
              };
              setSettings(parseSettings(profile.settings));
              credentialEpoch.current = (profile.credentialEpoch ?? 0) + 1;
              lockedProfile.current = null;
              perfFinishRun("unlock");
              dispatch({
                type: "UNLOCK_SUCCEEDED",
                stretchedMasterKey,
                vaultEncryptionKey,
              });
              return;
            } catch (pendingError) {
              wipeBytes(stretchedMasterKey);
              throw pendingError;
            }
          }
          // The prefetched profile may predate a recovery/password change
          // made on another device. Only if the salt actually changed is a
          // second derivation warranted; otherwise it's a wrong password.
          wipeBytes(stretchedMasterKey);
          if (!fromPrefetch) throw err;
          const latest = await freshProfile();
          if (
            !latest?.protectedVaultKey ||
            latest.kdfSalt === profile.kdfSalt
          ) {
            throw err;
          }
          profile = latest;
          stretchedMasterKey = await deriveStretched(latest);
          vaultEncryptionKey = decryptBytes(
            stretchedMasterKey,
            latest.protectedVaultKey,
          );
        }
        if (profile.pendingCredentialChange) {
          try {
            await reauthenticateWithAuthSecret(
              services.auth,
              primaryAuthSecret,
            );
          } catch (authError) {
            wipeBytes(vaultEncryptionKey);
            wipeBytes(stretchedMasterKey);
            if (isWrongAuthSecretError(authError)) {
              throw new Error(UNLOCK_CHANGE_USE_NEW, { cause: authError });
            }
            throw new Error(UNLOCK_CHANGE_UNCONFIRMED, { cause: authError });
          }
          await finishCredentialChange(
            services.firestore,
            user.uid,
            profile.pendingCredentialChange.kdfSalt,
            false,
          );
        }
        setSettings(parseSettings(profile.settings));
        credentialEpoch.current = profile.credentialEpoch ?? 0;
        lockedProfile.current = null;
        perfFinishRun("unlock");
        dispatch({
          type: "UNLOCK_SUCCEEDED",
          stretchedMasterKey,
          vaultEncryptionKey,
        });
      } catch (err) {
        perfFinishRun("unlock (failed)");
        dispatch({ type: "UNLOCK_FAILED" });
        throw err;
      }
    },

    async unlockWithBiometric() {
      if (state.status !== "AUTHENTICATED_LOCKED") return;
      const { user } = state;
      dispatch({ type: "UNLOCK_REQUESTED" });
      try {
        const services = getServices();
        // Biometric replaces only the master-password prompt — the vault
        // key comes from the device-local PRF-wrapped envelope, and the
        // profile is still read for settings. stretchedMasterKey isn't
        // available without the password; nothing downstream of UNLOCKED
        // needs it beyond holding it (see lockStateReducer), so an empty
        // buffer stands in rather than weakening the type.
        const profile = (await fetchUserProfileDocument(
          services.firestore,
          user.uid,
        )) as KdfParamsRecord | undefined;
        if (!profile) throw new Error("Profile is unavailable.");
        const vaultEncryptionKey = await unlockWithBiometricKey(
          user.uid,
          profile.credentialEpoch ?? 0,
        );
        setSettings(parseSettings(profile?.settings));
        credentialEpoch.current = profile.credentialEpoch ?? 0;
        dispatch({
          type: "UNLOCK_SUCCEEDED",
          stretchedMasterKey: new Uint8Array(32),
          vaultEncryptionKey,
        });
      } catch (err) {
        dispatch({ type: "UNLOCK_FAILED" });
        throw err;
      }
    },

    async enableBiometric(masterPassword) {
      if (state.status !== "UNLOCKED") throw new Error("Vault is locked.");
      const services = getServices();
      const { user, vaultEncryptionKey } = state;
      const profile = (await fetchUserProfileDocument(
        services.firestore,
        user.uid,
      )) as KdfParamsRecord | undefined;
      if (!profile?.protectedVaultKey) throw new Error("Profile not found.");
      const { masterKey } = await deriveKdfMaterial(
        masterPassword,
        hexToBytes(profile.kdfSalt),
        profile.kdfParams,
      );
      const { stretchedMasterKey } = deriveAuthAndStretchedKey(masterKey);
      wipeBytes(masterKey);
      try {
        // Fail-closed password check: AEAD tag mismatch throws.
        const verifiedVaultKey = decryptBytes(
          stretchedMasterKey,
          profile.protectedVaultKey,
        );
        wipeBytes(verifiedVaultKey);
      } catch {
        throw new Error("Incorrect master password.");
      } finally {
        wipeBytes(stretchedMasterKey);
      }
      await enrollBiometric(
        user.uid,
        user.email,
        vaultEncryptionKey,
        profile.credentialEpoch ?? 0,
      );
      await value.updateSettings({ biometricUnlockEnabled: true });
    },

    async disableBiometric() {
      if (state.status !== "UNLOCKED") throw new Error("Vault is locked.");
      await clearBiometric(state.user.uid);
      await value.updateSettings({ biometricUnlockEnabled: false });
    },

    lock,

    async recoverVault(oobCode, recoveryKeyInput, newMasterPassword) {
      const services = getServices();
      // Firebase's oobCode is what actually proves control of the email
      // inbox — see docs/RECOVERY.md §3. verifyRecoveryCode throws if the
      // link is expired/already used/invalid.
      const email = await verifyRecoveryCode(services.auth, oobCode);

      const envelope = (await resolveRecoveryEnvelopeForEmail(
        services.functions,
        email,
      )) as RecoveryEnvelopeRecord | null;
      if (!envelope?.protectedVaultKeyByRecovery) {
        throw new Error("Recovery isn't available for this account.");
      }

      // Second, independent proof: possession of the Recovery Key itself.
      // A tag mismatch (wrong key) throws the same generic message
      // decryptBytes already uses — fail-closed, same precedent as unlock.
      const recoveryKeyBytes = parseRecoveryKey(recoveryKeyInput);
      const vaultEncryptionKey = decryptBytes(
        recoveryKeyBytes,
        envelope.protectedVaultKeyByRecovery,
      );

      const newSalt = generateKdfSalt();
      const { masterKey } = await deriveKdfMaterial(
        newMasterPassword,
        newSalt,
        DEFAULT_KDF_PARAMS,
      );
      const { authSecret: newAuthSecret, stretchedMasterKey } =
        deriveAuthAndStretchedKey(masterKey);
      wipeBytes(masterKey);
      const protectedVaultKey = encryptBytes(
        stretchedMasterKey,
        vaultEncryptionKey,
      );

      // The used kit is spent — issue a fresh Recovery Key, per
      // docs/RECOVERY.md §3 step 5.
      const newRecoveryKeyBytes = generateKey();
      const protectedVaultKeyByRecovery = encryptBytes(
        newRecoveryKeyBytes,
        vaultEncryptionKey,
      );

      // Same pendingUnlock mechanism signUp/signIn already use — the VEK
      // is already in hand, so the observeAuthState listener registered
      // above auto-unlocks once signInWithAuthSecret below fires it,
      // without asking the user to type the new password a second time.
      pendingUnlock.current = {
        stretchedMasterKey,
        resolveVaultKey: async () => vaultEncryptionKey,
      };

      await confirmVaultRecovery(services.auth, oobCode, newAuthSecret);
      const user = await signInWithAuthSecret(
        services.auth,
        email,
        newAuthSecret,
      );
      await updateUserProfileDocument(services.firestore, user.uid, {
        kdfSalt: bytesToHex(newSalt),
        kdfParams: DEFAULT_KDF_PARAMS,
        protectedVaultKey,
        protectedVaultKeyByRecovery,
      });

      return { recoveryKey: formatRecoveryKey(newRecoveryKeyBytes) };
    },

    async updateSettings(patch) {
      if (state.status !== "UNLOCKED") {
        throw new Error("Vault is locked.");
      }
      const services = getServices();
      const next: UserProfileSettings = {
        ...(settings ?? DEFAULT_SETTINGS),
        ...patch,
      };
      await updateUserProfileDocument(services.firestore, state.user.uid, {
        settings: next,
      });
      setSettings(next);
    },

    async changeMasterPassword(currentPassword, newPassword) {
      if (state.status !== "UNLOCKED") throw new Error("Vault is locked.");
      const services = getServices();
      const { profile, authSecret } =
        await verifyCurrentMaster(currentPassword);
      await reauthenticateWithAuthSecret(services.auth, authSecret);
      const salt = generateKdfSalt();
      const { masterKey } = await deriveKdfMaterial(
        newPassword,
        salt,
        DEFAULT_KDF_PARAMS,
      );
      const { authSecret: newAuthSecret, stretchedMasterKey } =
        deriveAuthAndStretchedKey(masterKey);
      wipeBytes(masterKey);
      const pendingSalt = bytesToHex(salt);
      const pending = {
        kdfSalt: pendingSalt,
        kdfParams: DEFAULT_KDF_PARAMS,
        protectedVaultKey: encryptBytes(
          stretchedMasterKey,
          state.vaultEncryptionKey,
        ),
      };
      wipeBytes(stretchedMasterKey);
      await stageCredentialChange(
        services.firestore,
        state.user.uid,
        profile.kdfSalt,
        pending,
      );
      try {
        await updateAuthSecret(services.auth, newAuthSecret);
      } catch (error) {
        throw error;
      }
      try {
        await finishCredentialChange(
          services.firestore,
          state.user.uid,
          pendingSalt,
          true,
        );
      } finally {
        await clearBiometric(state.user.uid);
        lock("manual");
      }
    },

    async requestEmailChange(currentPassword, newEmail) {
      const { authSecret } = await verifyCurrentMaster(currentPassword);
      const services = getServices();
      await reauthenticateWithAuthSecret(services.auth, authSecret);
      await requestVerifiedEmailChange(services.auth, normalizeEmail(newEmail));
    },

    async refreshAccountEmail() {
      if (state.status !== "UNLOCKED") throw new Error("Vault is locked.");
      const services = getServices();
      const email = await reloadAuthenticatedUser(services.auth);
      if (email && email !== state.user.email) {
        await updateUserProfileDocument(services.firestore, state.user.uid, {
          email,
        });
      }
      return email;
    },

    async signOut() {
      const uid = "user" in state ? state.user.uid : null;
      setSignedOutExplicitly(true);
      // Key buffers are wiped by lockStateReducer on FIREBASE_SIGNED_OUT;
      // everything held outside the reducer is cleared here.
      const pending = pendingUnlock.current;
      pendingUnlock.current = null;
      if (pending) wipeBytes(pending.stretchedMasterKey);
      lockedProfile.current = null;
      kdfPrefetch.current.clear();
      setSettings(undefined);
      credentialEpoch.current = null;
      // Shared-device safety: a signed-out browser keeps neither a biometric
      // envelope nor this account's encrypted item cache. The cache is
      // cleared only after Firebase sign-out has stopped the item listener,
      // so a late snapshot can't write records back in between.
      await clearAllBiometric().catch(() => undefined);
      try {
        await signOutKryvex(getServices().auth);
      } finally {
        if (uid) {
          await createIndexedDbItemStore()
            .clear(uid)
            .catch(() => undefined);
        }
      }
    },
  };

  return (
    <VaultContext.Provider value={value}>{children}</VaultContext.Provider>
  );
}

export function useVault(): VaultContextValue {
  const ctx = useContext(VaultContext);
  if (!ctx) throw new Error("useVault must be used within VaultProvider");
  return ctx;
}
