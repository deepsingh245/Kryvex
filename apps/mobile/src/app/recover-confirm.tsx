import { useState } from "react";
import { useRouter } from "expo-router";
import { ScrollView } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { secureLogger } from "@kryvex/security";
import { masterPasswordSchema } from "@kryvex/validation";
import { Button } from "@/components/Button";
import { PasswordRequirements } from "@/components/PasswordRequirements";
import { SecretField } from "@/components/SecretField";
import { TextField } from "@/components/TextField";
import { AuthShell, TextLink } from "@/components/layout/AuthShell";
import { FormMessage } from "@/components/ui/primitives";
import { yieldToUi } from "@/lib/yieldToUi";
import { makeStyles } from "@/providers/ThemeProvider";
import { EmergencyKit } from "@/components/EmergencyKit";
import { parseOobCode } from "@/lib/recoveryLink";
import { useVault } from "@/providers/VaultProvider";

/**
 * Step 2 of docs/RECOVERY.md §3, on-device: the pasted email link (proof of
 * inbox control) + the Recovery Key (proof of kit possession) + a new master
 * password. Mirrors apps/web's /recover/confirm.
 */
export default function RecoverConfirmScreen() {
  const { recoverVault } = useVault();
  const router = useRouter();
  const styles = useStyles();
  const [linkInput, setLinkInput] = useState("");
  const [recoveryKeyInput, setRecoveryKeyInput] = useState("");
  const [newMasterPassword, setNewMasterPassword] = useState("");
  const [confirmMasterPassword, setConfirmMasterPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [newRecoveryKey, setNewRecoveryKey] = useState<string | null>(null);

  async function handleSubmit() {
    setError(null);
    const oobCode = parseOobCode(linkInput);
    if (!oobCode) {
      setError("Paste the full link from the recovery email.");
      return;
    }
    if (!recoveryKeyInput.trim()) {
      setError("Enter your Recovery Key.");
      return;
    }
    const parsedPassword = masterPasswordSchema.safeParse(newMasterPassword);
    if (!parsedPassword.success) {
      setError(parsedPassword.error.issues[0]?.message ?? "Invalid password.");
      return;
    }
    if (newMasterPassword !== confirmMasterPassword) {
      setError("Passwords do not match.");
      return;
    }

    setSubmitting(true);
    await yieldToUi();
    try {
      const { recoveryKey } = await recoverVault(
        oobCode,
        recoveryKeyInput,
        newMasterPassword,
      );
      setRecoveryKeyInput("");
      setNewMasterPassword("");
      setConfirmMasterPassword("");
      setNewRecoveryKey(recoveryKey);
    } catch (err) {
      secureLogger.error("Vault recovery failed");
      setError(
        err instanceof Error
          ? err.message
          : "Recovery failed. Please try again.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  if (newRecoveryKey) {
    return (
      <SafeAreaView style={styles.root}>
        <ScrollView contentContainerStyle={styles.kitContainer}>
          <FormMessage tone="success">
            Your vault is recovered. Your old Emergency Kit no longer works —
            save this new one.
          </FormMessage>
          <EmergencyKit
            recoveryKey={newRecoveryKey}
            onContinue={() => router.replace("/")}
          />
        </ScrollView>
      </SafeAreaView>
    );
  }

  return (
    <AuthShell
      title="Reset with your Recovery Key"
      subtitle="Paste the link from the recovery email, enter your Recovery Key, then choose a new master password."
      footer={
        <TextLink onPress={() => router.replace("/sign-in")}>
          Back to sign in
        </TextLink>
      }
    >
      <TextField
        label="Recovery email link"
        value={linkInput}
        onChange={setLinkInput}
        type="url"
      />
      <SecretField
        label="Recovery Key"
        value={recoveryKeyInput}
        onChange={setRecoveryKeyInput}
        copyable={false}
      />
      <SecretField
        label="New master password"
        value={newMasterPassword}
        onChange={setNewMasterPassword}
        copyable={false}
      />
      <PasswordRequirements password={newMasterPassword} />
      <SecretField
        label="Confirm new master password"
        value={confirmMasterPassword}
        onChange={setConfirmMasterPassword}
        copyable={false}
      />

      {error && <FormMessage>{error}</FormMessage>}

      <Button
        variant="primary"
        onPress={() => void handleSubmit()}
        loading={submitting}
      >
        {submitting ? "Recovering…" : "Recover vault"}
      </Button>
    </AuthShell>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.background },
  kitContainer: { flexGrow: 1, justifyContent: "center", padding: 20, gap: 14 },
}));
