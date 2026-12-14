/**
 * Non-secret account/profile document — see docs/DATA_MODEL.md §4.
 * Created at signup with a subset of fields (uid/email/kdfSalt/kdfParams/
 * createdAt/settings); protectedVaultKey is added starting Phase 3, once a
 * Vault Encryption Key exists to wrap. The profile document is updated, not
 * recreated, when that happens.
 */

export interface EncryptedEnvelope {
  v: 1;
  alg: "AES-256-GCM";
  nonce: string;
  ciphertext: string;
}

export interface KdfParams {
  memoryKiB: number;
  iterations: number;
  parallelism: number;
  version: number;
}

export interface UserProfileSettings {
  autoLockMinutes: number;
  clipboardClearSeconds: number;
  biometricUnlockEnabled: boolean;
  /**
   * Lock as soon as the app/tab is hidden (switching apps or tabs). Optional
   * so profiles written before it existed stay valid; absent means `true`,
   * the original always-on behavior.
   */
  lockOnBackground?: boolean | undefined;
  passwordChangeRemindersEnabled?: boolean | undefined;
}

export interface UserProfileDocument {
  uid: string;
  email: string;
  kdfSalt: string;
  kdfParams: KdfParams;
  protectedVaultKey?: EncryptedEnvelope;
  protectedVaultKeyByRecovery?: EncryptedEnvelope;
  createdAt: unknown; // Firestore Timestamp — typed precisely once read/write serialization is finalized
  settings: UserProfileSettings;
  /** Encrypted navigation preferences; absent means the built-in layout. */
  sidebarLayout?: EncryptedEnvelope;
  sidebarLayoutRevision?: number;
  /** VEK-encrypted name and optional contact phone. */
  personalDetails?: EncryptedEnvelope;
  personalDetailsRevision?: number;
  /** Increments after a master-password change to invalidate device unlocks. */
  credentialEpoch?: number;
  /** Allows an interrupted Auth credential update to be completed safely. */
  pendingCredentialChange?: {
    kdfSalt: string;
    kdfParams: KdfParams;
    protectedVaultKey: EncryptedEnvelope;
  };
}
