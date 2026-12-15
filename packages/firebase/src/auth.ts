/**
 * Thin Firebase Auth wrappers. Parameters are named `authSecret` throughout
 * — never `password` — as a deliberate guardrail: this value must always be
 * the HKDF-derived output from packages/crypto's deriveAuthAndStretchedKey,
 * never the raw master password. See docs/CRYPTOGRAPHIC_ARCHITECTURE.md §4.
 */

import {
  confirmPasswordReset,
  createUserWithEmailAndPassword,
  EmailAuthProvider,
  onAuthStateChanged,
  reauthenticateWithCredential,
  reload,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut as firebaseSignOut,
  updatePassword,
  verifyBeforeUpdateEmail,
  verifyPasswordResetCode,
  type Auth,
  type User,
} from "firebase/auth";
import type { AuthenticatedUser } from "@kryvex/types";

function toKryvexUser(user: User): AuthenticatedUser {
  return { uid: user.uid, email: user.email ?? "" };
}

export async function signUpWithAuthSecret(
  auth: Auth,
  email: string,
  authSecret: string,
): Promise<AuthenticatedUser> {
  const cred = await createUserWithEmailAndPassword(auth, email, authSecret);
  return toKryvexUser(cred.user);
}

export async function signInWithAuthSecret(
  auth: Auth,
  email: string,
  authSecret: string,
): Promise<AuthenticatedUser> {
  const cred = await signInWithEmailAndPassword(auth, email, authSecret);
  return toKryvexUser(cred.user);
}

export async function signOutKryvex(auth: Auth): Promise<void> {
  await firebaseSignOut(auth);
}

export async function reauthenticateWithAuthSecret(
  auth: Auth,
  authSecret: string,
): Promise<void> {
  const user = auth.currentUser;
  if (!user?.email) throw new Error("Sign in again to continue.");
  await reauthenticateWithCredential(
    user,
    EmailAuthProvider.credential(user.email, authSecret),
  );
}

/**
 * True when Firebase rejected the credential itself (as opposed to a network
 * or rate-limit failure). Used to tell "this Auth secret is definitely not
 * the account's current one" apart from "couldn't check".
 */
export function isWrongAuthSecretError(error: unknown): boolean {
  const code = (error as { code?: unknown } | null)?.code;
  return (
    code === "auth/wrong-password" ||
    code === "auth/invalid-credential" ||
    code === "auth/invalid-login-credentials"
  );
}

export async function updateAuthSecret(
  auth: Auth,
  newAuthSecret: string,
): Promise<void> {
  if (!auth.currentUser) throw new Error("Sign in again to continue.");
  await updatePassword(auth.currentUser, newAuthSecret);
}

export async function requestVerifiedEmailChange(
  auth: Auth,
  newEmail: string,
): Promise<void> {
  if (!auth.currentUser) throw new Error("Sign in again to continue.");
  await verifyBeforeUpdateEmail(auth.currentUser, newEmail);
}

export async function reloadAuthenticatedUser(auth: Auth): Promise<string> {
  if (!auth.currentUser) throw new Error("Sign in again to continue.");
  await reload(auth.currentUser);
  return auth.currentUser.email ?? "";
}

/** Returns an unsubscribe function. */
export function observeAuthState(
  auth: Auth,
  onChange: (user: AuthenticatedUser | null) => void,
): () => void {
  return onAuthStateChanged(auth, (user) =>
    onChange(user ? toKryvexUser(user) : null),
  );
}

/**
 * Recovery flow — see docs/RECOVERY.md §3. Firebase's own oobCode-based
 * password reset is what actually lets the Auth credential (authSecret)
 * change when the user can't sign in normally (they forgot the master
 * password it's derived from) — this is a real security gate (proof of
 * email-inbox control), not a workaround, and is independent of the
 * Recovery-Key-unwraps-the-VEK check done elsewhere.
 */
export async function sendVaultRecoveryEmail(
  auth: Auth,
  email: string,
  continueUrl: string,
): Promise<void> {
  await sendPasswordResetEmail(auth, email, {
    url: continueUrl,
    handleCodeInApp: true,
  });
}

/** Returns the email address associated with the oobCode, or throws if expired/invalid. */
export async function verifyRecoveryCode(
  auth: Auth,
  oobCode: string,
): Promise<string> {
  return await verifyPasswordResetCode(auth, oobCode);
}

export async function confirmVaultRecovery(
  auth: Auth,
  oobCode: string,
  newAuthSecret: string,
): Promise<void> {
  await confirmPasswordReset(auth, oobCode, newAuthSecret);
}
