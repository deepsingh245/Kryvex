import { useState } from "react";
import { useRouter } from "expo-router";
import { signInFormSchema } from "@kryvex/validation";
import { secureLogger } from "@kryvex/security";
import { Button } from "@/components/Button";
import { SecretField } from "@/components/SecretField";
import { TextField } from "@/components/TextField";
import { AuthShell, TextLink } from "@/components/layout/AuthShell";
import { FormMessage } from "@/components/ui/primitives";
import { logDuration, yieldToUi } from "@/lib/yieldToUi";
import { useVault } from "@/providers/VaultProvider";

// Deliberately generic — never reveal whether the email or the password was
// wrong (see docs/CRYPTOGRAPHIC_ARCHITECTURE.md §4.1's email-enumeration note).
const GENERIC_ERROR = "Invalid email or password.";

export default function SignInScreen() {
  const { signIn } = useVault();
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [masterPassword, setMasterPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit() {
    if (submitting) return;
    setError(null);
    const parsed = signInFormSchema.safeParse({ email, masterPassword });
    if (!parsed.success) {
      setError(
        !email.trim() || !masterPassword
          ? "Enter your email and master password."
          : GENERIC_ERROR,
      );
      return;
    }
    setSubmitting(true);
    await yieldToUi();
    const startedAt = Date.now();
    try {
      await signIn(parsed.data.email, parsed.data.masterPassword);
      logDuration("sign-in (KDF + auth + unwrap)", startedAt);
      router.replace("/");
    } catch {
      secureLogger.error("Sign-in failed");
      setError(GENERIC_ERROR);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthShell
      title="Welcome back"
      subtitle="Sign in to unlock your encrypted vault."
      footer={
        <>
          <TextLink onPress={() => router.push("/sign-up")}>
            Need a vault? Create one
          </TextLink>
          <TextLink onPress={() => router.push("/recover")}>
            Forgot master password?
          </TextLink>
        </>
      }
    >
      <TextField
        label="Email"
        type="email"
        value={email}
        onChange={setEmail}
        autoFocus
      />
      <SecretField
        label="Master password"
        value={masterPassword}
        onChange={setMasterPassword}
        copyable={false}
        onSubmitEditing={() => void handleSubmit()}
      />
      {error && <FormMessage>{error}</FormMessage>}
      <Button
        variant="primary"
        onPress={() => void handleSubmit()}
        loading={submitting}
      >
        {submitting ? "Deriving key…" : "Sign in"}
      </Button>
      {submitting && (
        <FormMessage tone="muted">
          Your master password is stretched on this phone before anything is
          sent. This can take a few seconds.
        </FormMessage>
      )}
    </AuthShell>
  );
}
