/**
 * Password-based key derivation for Kryvex — see
 * docs/CRYPTOGRAPHIC_ARCHITECTURE.md §1-2 for the full key hierarchy and
 * §4.1 for how this feeds the prelogin/sign-in flow.
 *
 * Pure-JS Argon2id (no WASM, no native module) so this runs identically on
 * apps/web and apps/mobile (plain Expo Go, no `expo prebuild` yet — see
 * PLAN.md's Phase 7/10 scope). This is slower than a native/WASM binding;
 * that tradeoff is deliberate for now and documented in the Phase 2 plan —
 * revisit once native tooling lands.
 */

import { argon2idAsync } from "@noble/hashes/argon2.js";
import { hkdf } from "@noble/hashes/hkdf.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, randomBytes } from "@noble/hashes/utils.js";
import type { KdfParams } from "@kryvex/types";
import { wipeBytes } from "./wipe";

export type { KdfParams };

/**
 * Phase 2 default policy — not yet per-platform-tuned (mobile's pure-JS
 * Argon2id will be noticeably slower than web's at this cost). Revisit once
 * real devices can be benchmarked. Never rely on @noble/hashes' own default
 * (1 GiB memory) — always pass params explicitly.
 */
export const DEFAULT_KDF_PARAMS: KdfParams = {
  memoryKiB: 65536, // 64 MiB
  iterations: 3,
  parallelism: 1,
  version: 0x13,
};

/** Never Math.random() — see docs/SECURITY_THREAT_MODEL.md §7. */
export function generateKdfSalt(): Uint8Array {
  return randomBytes(16);
}

export async function deriveKdfMaterial(
  masterPassword: string,
  salt: Uint8Array,
  params: KdfParams,
  /** Reports 0..1 completion; purely informational, never sees key material. */
  onProgress?: (progress: number) => void,
): Promise<{ masterKey: Uint8Array }> {
  const masterKey = await argon2idAsync(masterPassword, salt, {
    t: params.iterations,
    m: params.memoryKiB,
    p: params.parallelism,
    version: params.version,
    dkLen: 32,
    asyncTick: 10,
    ...(onProgress ? { onProgress } : {}),
  });
  return { masterKey };
}

// Distinct HKDF `info` strings provide domain separation between the two
// outputs of the same masterKey — see docs/CRYPTOGRAPHIC_ARCHITECTURE.md §2.
const STRETCH_INFO = new TextEncoder().encode("kryvex-stretch-v1");
const AUTH_INFO = new TextEncoder().encode("kryvex-firebase-auth-v1");
const BIOMETRIC_INFO = new TextEncoder().encode("kryvex-biometric-wrap-v1");
const BACKUP_INFO = new TextEncoder().encode("kryvex-backup-v1");

/** Password-scoped backup key, domain-separated from auth and vault keys. */
export async function deriveBackupKey(
  password: string,
  salt: Uint8Array,
  params: KdfParams = DEFAULT_KDF_PARAMS,
): Promise<Uint8Array> {
  if (
    params.memoryKiB < DEFAULT_KDF_PARAMS.memoryKiB ||
    params.iterations < DEFAULT_KDF_PARAMS.iterations ||
    params.parallelism < 1 ||
    params.version !== DEFAULT_KDF_PARAMS.version ||
    params.memoryKiB > 262144 ||
    params.iterations > 10 ||
    params.parallelism > 4
  ) {
    throw new Error("Unsupported backup KDF parameters.");
  }
  const { masterKey } = await deriveKdfMaterial(password, salt, params);
  try {
    return hkdf(sha256, masterKey, undefined, BACKUP_INFO, 32);
  } finally {
    wipeBytes(masterKey);
  }
}

export interface AuthAndStretchedKey {
  /** Hex-encoded — sent to Firebase Auth as the account "password." Never the master password itself. */
  authSecret: string;
  /** Kept in memory only (see the UNLOCKED lock state) — wraps the Vault Encryption Key starting Phase 3. */
  stretchedMasterKey: Uint8Array;
}

// Deliberately does NOT wipe `masterKey` itself — mutating a caller's
// input as a side effect would be surprising for what's otherwise a pure
// derivation function (and this same masterKey may legitimately be
// re-derived-from/reused by a caller, e.g. this file's own determinism
// test). Callers that own a masterKey they're truly done with should call
// wipeBytes(masterKey) themselves once they've called this — see
// apps/web/src/providers/VaultProvider.tsx for the real call sites.
export function deriveAuthAndStretchedKey(
  masterKey: Uint8Array,
): AuthAndStretchedKey {
  const stretchedMasterKey = hkdf(
    sha256,
    masterKey,
    undefined,
    STRETCH_INFO,
    32,
  );
  const authKeyBytes = hkdf(sha256, masterKey, undefined, AUTH_INFO, 32);
  const authSecret = bytesToHex(authKeyBytes);
  // The intermediate authKeyBytes buffer, unlike masterKey, is genuinely
  // never needed again by anyone once hex-encoded — safe to wipe here.
  wipeBytes(authKeyBytes);
  return { authSecret, stretchedMasterKey };
}

/**
 * Derives the AES-256 key that wraps the Vault Encryption Key for biometric
 * unlock, from the secret a platform authenticator releases via the WebAuthn
 * PRF extension after user verification — see
 * docs/CRYPTOGRAPHIC_ARCHITECTURE.md §2/§7. The PRF output is already a
 * uniformly random 32-byte secret, so HKDF (distinct `info`, so it can never
 * collide with the password-derived keys above) is all that's needed.
 */
export function deriveBiometricWrapKey(prfOutput: Uint8Array): Uint8Array {
  if (prfOutput.length < 32) {
    throw new Error("deriveBiometricWrapKey: PRF output must be >= 32 bytes.");
  }
  return hkdf(sha256, prfOutput, undefined, BIOMETRIC_INFO, 32);
}
