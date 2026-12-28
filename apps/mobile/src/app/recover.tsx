import { useState } from "react";
import { useRouter } from "expo-router";
import { secureLogger } from "@kryvex/security";
import { emailSchema } from "@kryvex/validation";
import { Button } from "@/components/Button";
import { TextField } from "@/components/TextField";
import { AuthShell, TextLink } from "@/components/layout/AuthShell";
import { FormMessage } from "@/components/ui/primitives";
import { useVault } from "@/providers/VaultProvider";

/**
 * Step 1 of docs/RECOVERY.md §3: request the recovery email. The link opens
 * apps/web's /recover/confirm; the user can finish there, or paste the link
 * into recover-confirm on this device.
 */
export default function RecoverScreen() {
  const { sendRecoveryEmail } = useVault();
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit() {
    if (submitting) return;
    const parsed = emailSchema.safeParse(email);
    if (!parsed.success) {
      setError("Enter a valid email address.");
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      await sendRecoveryEmail(parsed.data);
    } catch {
      // Never reveal whether the account exists — same posture as web.
      secureLogger.error("Failed to send recovery email");
    } finally {
      setSubmitting(false);
      setSent(true);
    }
  }

  const backToSignIn = (
    <TextLink onPress={() => router.replace("/sign-in")}>
      Back to sign in
    </TextLink>
  );

  if (sent) {
    return (
      <AuthShell
        title="Check your email"
        subtitle={`If an account exists for ${email.trim()}, we've sent a recovery link. Open it on any device to finish in the browser, or copy the link and paste it here.`}
        footer={backToSignIn}
      >
        <Button
          variant="primary"
          icon="link"
          onPress={() => router.push("/recover-confirm")}
        >
          I have the link — continue here
        </Button>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title="Recover your vault"
      subtitle="You'll need access to your email and your Emergency Kit's Recovery Key. Neither one alone is enough."
      footer={
        <>
          <TextLink onPress={() => router.push("/recover-confirm")}>
            Already have a recovery link?
          </TextLink>
          {backToSignIn}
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
      {error && <FormMessage>{error}</FormMessage>}
      <Button
        variant="primary"
        onPress={() => void handleSubmit()}
        disabled={!email.trim()}
        loading={submitting}
      >
        {submitting ? "Sending…" : "Send recovery email"}
      </Button>
    </AuthShell>
  );
}
