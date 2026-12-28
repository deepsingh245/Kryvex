import { useState } from "react";
import { useRouter } from "expo-router";
import { ScrollView } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { signUpFormSchema } from "@kryvex/validation";
import { secureLogger } from "@kryvex/security";
import { Button } from "@/components/Button";
import { EmergencyKit } from "@/components/EmergencyKit";
import { PasswordRequirements } from "@/components/PasswordRequirements";
import { SecretField } from "@/components/SecretField";
import { TextField } from "@/components/TextField";
import { AuthShell, TextLink } from "@/components/layout/AuthShell";
import { FormMessage } from "@/components/ui/primitives";
import { yieldToUi } from "@/lib/yieldToUi";
import { makeStyles } from "@/providers/ThemeProvider";
import { useVault } from "@/providers/VaultProvider";

export default function SignUpScreen() {
  const { signUp } = useVault();
  const router = useRouter();
  const styles = useStyles();
  const [email, setEmail] = useState("");
  const [masterPassword, setMasterPassword] = useState("");
  const [confirmMasterPassword, setConfirmMasterPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [recoveryKey, setRecoveryKey] = useState<string | null>(null);

  async function handleSubmit() {
    if (submitting) return;
    setError(null);
    const parsed = signUpFormSchema.safeParse({
      email,
      masterPassword,
      confirmMasterPassword,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Invalid input.");
      return;
    }
    setSubmitting(true);
    await yieldToUi();
    try {
      const result = await signUp(
        parsed.data.email,
        parsed.data.masterPassword,
      );
      // Show the Emergency Kit before leaving — docs/RECOVERY.md §2: it's
      // shown exactly once, here.
      setMasterPassword("");
      setConfirmMasterPassword("");
      setRecoveryKey(result.recoveryKey);
    } catch (err) {
      secureLogger.error("Sign-up failed");
      setError(
        err instanceof Error
          ? err.message
          : "Sign-up failed. Please try again.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  if (recoveryKey) {
    return (
      <SafeAreaView style={styles.root}>
        <ScrollView contentContainerStyle={styles.kitContainer}>
          <EmergencyKit
            recoveryKey={recoveryKey}
            onContinue={() => router.replace("/")}
          />
        </ScrollView>
      </SafeAreaView>
    );
  }

  return (
    <AuthShell
      title="Create your vault"
      subtitle="Your master password protects everything. After sign-up you'll get a one-time Recovery Key — the only way back in if you forget it."
      footer={
        <TextLink onPress={() => router.replace("/sign-in")}>
          Already have a vault? Sign in
        </TextLink>
      }
    >
      <TextField label="Email" type="email" value={email} onChange={setEmail} />
      <SecretField
        label="Master password"
        value={masterPassword}
        onChange={setMasterPassword}
        copyable={false}
      />
      <PasswordRequirements password={masterPassword} />
      <SecretField
        label="Confirm master password"
        value={confirmMasterPassword}
        onChange={setConfirmMasterPassword}
        copyable={false}
        onSubmitEditing={() => void handleSubmit()}
      />
      {error && <FormMessage>{error}</FormMessage>}
      <Button
        variant="primary"
        onPress={() => void handleSubmit()}
        loading={submitting}
      >
        {submitting ? "Creating vault…" : "Create vault"}
      </Button>
      {submitting && (
        <FormMessage tone="muted">
          Deriving your keys on this phone. This can take a few seconds.
        </FormMessage>
      )}
    </AuthShell>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.background },
  kitContainer: { flexGrow: 1, justifyContent: "center", padding: 20 },
}));
