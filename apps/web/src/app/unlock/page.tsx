"use client";

import { Lock } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { secureLogger } from "@kryvex/security";
import { Button } from "@kryvex/ui";
import { AuthCard } from "@/components/auth/AuthCard";
import { AuthPageShell } from "@/components/auth/AuthPageShell";
import { BiometricUnlockButton } from "@/components/auth/BiometricUnlockButton";
import { KdfProgress } from "@/components/auth/KdfProgress";
import { PasswordInput } from "@/components/auth/PasswordInput";
import { hasBiometricEnrollment } from "@/lib/biometric";
import { prewarmKdfWorker } from "@/lib/kdfClient";
import { nextFromLocation, withNextParam } from "@/lib/nextPath";
import { unlockErrorMessage } from "@/lib/unlockMessages";
import { useVault } from "@/providers/VaultProvider";

/**
 * Screen 03 — Unlock Vault. See KRYVEX_UI_README.md §22 ("should feel
 * faster and calmer than onboarding — an everyday screen"). unlock()/
 * redirect logic is unchanged from the previous implementation.
 */
export default function UnlockPage() {
  const { state, unlock, unlockWithBiometric, signOut } = useVault();
  const router = useRouter();
  const [masterPassword, setMasterPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [biometricEnrolled, setBiometricEnrolled] = useState(false);
  const [biometricBusy, setBiometricBusy] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const uid =
    state.status === "AUTHENTICATED_LOCKED" || state.status === "UNLOCKING"
      ? state.user.uid
      : null;

  useEffect(() => {
    prewarmKdfWorker();
  }, []);

  useEffect(() => {
    if (state.status === "SIGNED_OUT") {
      router.replace(withNextParam("/sign-in", nextFromLocation()));
    }
    if (state.status === "UNLOCKED") router.replace(nextFromLocation());
  }, [state.status, router]);

  useEffect(() => {
    if (!uid) return;
    let cancelled = false;
    void hasBiometricEnrollment(uid).then((enrolled) => {
      if (!cancelled) setBiometricEnrolled(enrolled);
    });
    return () => {
      cancelled = true;
    };
  }, [uid]);

  async function handleBiometric() {
    setError(null);
    setBiometricBusy(true);
    try {
      await unlockWithBiometric();
      router.replace(nextFromLocation());
    } catch {
      secureLogger.error("Biometric unlock failed");
      setError("Biometric unlock failed. Use your master password instead.");
    } finally {
      setBiometricBusy(false);
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (submitting) return;
    setError(null);
    if (!masterPassword.trim()) {
      setError("Enter your master password.");
      return;
    }
    setSubmitting(true);
    setProgress(null);
    try {
      await unlock(masterPassword, setProgress);
      router.replace(nextFromLocation());
    } catch (err) {
      secureLogger.error("Unlock failed");
      setError(unlockErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  const user =
    state.status === "AUTHENTICATED_LOCKED" || state.status === "UNLOCKING"
      ? state.user
      : null;

  return (
    <AuthPageShell context="unlock">
      <AuthCard
        icon={Lock}
        title="Unlock Your Vault"
        description="Enter your master password to access your secure vault."
      >
        <form
          onSubmit={handleSubmit}
          className="flex flex-col gap-5"
          noValidate
        >
          {user && (
            <p className="-mt-2 text-center text-sm text-text-secondary">
              Signed in as {user.email}
            </p>
          )}

          <PasswordInput
            label="Master password"
            autoComplete="current-password"
            autoFocus
            required
            value={masterPassword}
            onChange={(e) => setMasterPassword(e.target.value)}
            error={error ?? undefined}
          />

          <Button type="submit" size="lg" disabled={submitting}>
            {submitting ? "Unlocking…" : "Unlock"}
          </Button>

          {submitting && <KdfProgress progress={progress} />}

          <Link
            href="/recover"
            className="text-center text-sm text-text-secondary underline-offset-4 transition-colors hover:text-foreground hover:underline"
          >
            Forgot password?
          </Link>

          {biometricEnrolled && (
            <div className="mt-1 flex justify-center">
              <BiometricUnlockButton
                onClick={() => void handleBiometric()}
                busy={biometricBusy}
              />
            </div>
          )}

          {/* The only way off a locked session on a shared device; same
              hardened signOut as Settings. The effect above then routes to
              /sign-in. */}
          <button
            type="button"
            onClick={() => void signOut()}
            disabled={submitting}
            className="mx-auto min-h-11 rounded-md px-3 text-sm text-text-secondary underline-offset-4 transition-colors hover:text-foreground hover:underline"
          >
            Use a different account
          </button>
        </form>
      </AuthCard>
    </AuthPageShell>
  );
}
