import { useEffect, useState } from "react";
import { Redirect, useRouter } from "expo-router";
import { secureLogger } from "@kryvex/security";
import { Button } from "@/components/Button";
import { SecretField } from "@/components/SecretField";
import { AuthShell, TextLink } from "@/components/layout/AuthShell";
import { FormMessage } from "@/components/ui/primitives";
import { hasBiometricEnrollment } from "@/lib/biometric";
import { logDuration, yieldToUi } from "@/lib/yieldToUi";
import { useVault } from "@/providers/VaultProvider";

export default function UnlockScreen() {
  const { state, unlock, unlockWithBiometric, signOut } = useVault();
  const router = useRouter();
  const [masterPassword, setMasterPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [biometricEnrolled, setBiometricEnrolled] = useState(false);
  const [biometricBusy, setBiometricBusy] = useState(false);

  const uid =
    state.status === "AUTHENTICATED_LOCKED" || state.status === "UNLOCKING"
      ? state.user.uid
      : null;

  useEffect(() => {
    if (state.status === "UNLOCKED") router.replace("/");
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

  if (state.status === "SIGNED_OUT") return <Redirect href="/sign-in" />;

  async function handleSubmit() {
    if (submitting) return;
    setError(null);
    if (!masterPassword.trim()) {
      setError("Enter your master password.");
      return;
    }
    setSubmitting(true);
    await yieldToUi();
    const startedAt = Date.now();
    try {
      await unlock(masterPassword);
      logDuration("unlock (KDF + unwrap)", startedAt);
      router.replace("/");
    } catch {
      secureLogger.error("Unlock failed");
      setError("Incorrect master password.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleBiometric() {
    setError(null);
    setBiometricBusy(true);
    try {
      await unlockWithBiometric();
      router.replace("/");
    } catch {
      secureLogger.error("Biometric unlock failed");
      setError(
        "Fingerprint unlock failed. Use your master password, then enable it again in Settings if needed.",
      );
    } finally {
      setBiometricBusy(false);
    }
  }

  const user =
    state.status === "AUTHENTICATED_LOCKED" || state.status === "UNLOCKING"
      ? state.user
      : null;

  return (
    <AuthShell
      title="Unlock your vault"
      subtitle={user ? `Signed in as ${user.email}` : undefined}
      footer={
        <>
          <TextLink onPress={() => router.push("/recover")}>
            Forgot master password?
          </TextLink>
          <TextLink onPress={() => void signOut()}>
            Use a different account
          </TextLink>
        </>
      }
    >
      <SecretField
        label="Master password"
        value={masterPassword}
        onChange={setMasterPassword}
        copyable={false}
        autoFocus={!biometricEnrolled}
        onSubmitEditing={() => void handleSubmit()}
      />
      {error && <FormMessage>{error}</FormMessage>}
      <Button
        variant="primary"
        icon="unlock"
        onPress={() => void handleSubmit()}
        loading={submitting}
        disabled={biometricBusy}
      >
        {submitting ? "Deriving key…" : "Unlock"}
      </Button>
      {biometricEnrolled && (
        <Button
          icon="smartphone"
          onPress={() => void handleBiometric()}
          loading={biometricBusy}
          disabled={submitting}
        >
          {biometricBusy ? "Waiting for fingerprint…" : "Use fingerprint"}
        </Button>
      )}
    </AuthShell>
  );
}
