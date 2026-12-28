import { useEffect, useState } from "react";
import { Redirect } from "expo-router";
import { ScrollView, Text, View } from "react-native";
import {
  saveEncryptedPersonalDetails,
  subscribeUserProfileDocument,
} from "@kryvex/firebase";
import { secureLogger } from "@kryvex/security";
import { emailSchema, masterPasswordSchema } from "@kryvex/validation";
import { decryptPersonalDetails, encryptPersonalDetails } from "@kryvex/vault";
import { Button } from "@/components/Button";
import { PasswordRequirements } from "@/components/PasswordRequirements";
import { SecretField } from "@/components/SecretField";
import { TextField } from "@/components/TextField";
import { TopBar } from "@/components/layout/TopBar";
import { Card, FormMessage, SectionHeader } from "@/components/ui/primitives";
import { getMobileFirebaseServices } from "@/lib/firebaseServices";
import { yieldToUi } from "@/lib/yieldToUi";
import { makeStyles } from "@/providers/ThemeProvider";
import { useVault } from "@/providers/VaultProvider";

type Busy = "details" | "email" | "refresh" | "password" | null;

/**
 * Profile & account — RN counterpart of web's /profile. Name and phone are
 * encrypted under the VEK before they leave the phone; email changes go
 * through Firebase verification; a master-password change re-wraps the VEK
 * (see VaultProvider.changeMasterPassword) and locks the vault afterwards.
 */
export default function ProfileScreen() {
  const {
    state,
    changeMasterPassword,
    requestEmailChange,
    refreshAccountEmail,
  } = useVault();
  const styles = useStyles();
  const uid = state.status === "UNLOCKED" ? state.user.uid : null;
  const key = state.status === "UNLOCKED" ? state.vaultEncryptionKey : null;
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [revision, setRevision] = useState(0);
  const [email, setEmail] = useState(
    state.status === "UNLOCKED" ? (state.user.email ?? "") : "",
  );
  const [newEmail, setNewEmail] = useState("");
  const [emailPassword, setEmailPassword] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [busy, setBusy] = useState<Busy>(null);
  const [message, setMessage] = useState<{
    section: string;
    text: string;
  } | null>(null);
  const [error, setError] = useState<{ section: string; text: string } | null>(
    null,
  );

  useEffect(() => {
    if (!uid || !key) return;
    return subscribeUserProfileDocument(
      getMobileFirebaseServices().firestore,
      uid,
      (profile) => {
        try {
          if (profile.personalDetails) {
            const details = decryptPersonalDetails(
              key,
              profile.personalDetails,
            );
            setName(details.name);
            setPhone(details.phone);
          }
          setRevision(
            typeof profile.personalDetailsRevision === "number"
              ? profile.personalDetailsRevision
              : 0,
          );
        } catch {
          setError({
            section: "details",
            text: "Unable to read personal details.",
          });
        }
      },
      () => setError({ section: "details", text: "Unable to sync profile." }),
    );
  }, [uid, key]);

  if (state.status === "SIGNED_OUT") return <Redirect href="/sign-in" />;
  if (state.status !== "UNLOCKED") return <Redirect href="/unlock" />;

  async function run(
    section: Exclude<Busy, null>,
    action: () => Promise<string>,
    failure: string,
  ) {
    setBusy(section);
    setError(null);
    setMessage(null);
    await yieldToUi();
    try {
      const text = await action();
      setMessage({ section, text });
    } catch (cause) {
      secureLogger.error(failure);
      setError({
        section,
        text: cause instanceof Error ? cause.message : failure,
      });
    } finally {
      setBusy(null);
    }
  }

  function saveDetails() {
    void run(
      "details",
      async () => {
        await saveEncryptedPersonalDetails(
          getMobileFirebaseServices().firestore,
          uid!,
          revision,
          encryptPersonalDetails(key!, { name, phone }),
        );
        setRevision((current) => Math.max(current, revision + 1));
        return "Personal details saved.";
      },
      "Could not save personal details.",
    );
  }

  function changeEmail() {
    const parsed = emailSchema.safeParse(newEmail);
    if (!parsed.success) {
      setError({ section: "email", text: "Enter a valid email address." });
      return;
    }
    if (!emailPassword) {
      setError({ section: "email", text: "Enter your master password." });
      return;
    }
    void run(
      "email",
      async () => {
        if (!requestEmailChange)
          throw new Error("Email change is unavailable.");
        await requestEmailChange(emailPassword, parsed.data);
        setEmailPassword("");
        return "Verification sent. Open the link in your new inbox, then tap Refresh email.";
      },
      "Could not request email change.",
    );
  }

  function refreshEmail() {
    void run(
      "refresh",
      async () => {
        if (!refreshAccountEmail) throw new Error("Unavailable.");
        const next = await refreshAccountEmail();
        setEmail(next);
        return next === email ? "Email unchanged." : "Email updated.";
      },
      "Could not refresh email.",
    );
  }

  function changePassword() {
    const parsed = masterPasswordSchema.safeParse(newPassword);
    if (!parsed.success) {
      setError({
        section: "password",
        text: parsed.error.issues[0]?.message ?? "Choose a stronger password.",
      });
      return;
    }
    if (newPassword !== confirmPassword) {
      setError({ section: "password", text: "New passwords do not match." });
      return;
    }
    void run(
      "password",
      async () => {
        if (!changeMasterPassword)
          throw new Error("Password change is unavailable.");
        await changeMasterPassword(currentPassword, newPassword);
        // On success the provider locks the vault and the gate redirects.
        return "Master password changed. Unlock again with the new password.";
      },
      "Could not change master password.",
    );
  }

  const status = (section: string) => (
    <>
      {error?.section === section && <FormMessage>{error.text}</FormMessage>}
      {message?.section === section && (
        <FormMessage tone="success">{message.text}</FormMessage>
      )}
    </>
  );

  return (
    <View style={styles.root}>
      <TopBar title="Profile & account" back />
      <ScrollView
        contentContainerStyle={styles.container}
        keyboardShouldPersistTaps="handled"
      >
        <Card>
          <SectionHeader
            title="Personal details"
            description="Encrypted on this phone with your vault key. Kryvex servers can't read them."
          />
          <TextField label="Name" value={name} onChange={setName} />
          <TextField label="Contact phone" value={phone} onChange={setPhone} />
          {status("details")}
          <Button
            variant="primary"
            onPress={saveDetails}
            loading={busy === "details"}
            disabled={busy !== null}
          >
            Save details
          </Button>
        </Card>

        <Card>
          <SectionHeader title="Email" />
          <Text style={styles.current}>{email}</Text>
          <TextField
            label="New email"
            type="email"
            value={newEmail}
            onChange={setNewEmail}
          />
          <SecretField
            label="Master password for email change"
            value={emailPassword}
            onChange={setEmailPassword}
            copyable={false}
          />
          {status("email")}
          {status("refresh")}
          <View style={styles.row}>
            <View style={styles.flex}>
              <Button
                onPress={refreshEmail}
                loading={busy === "refresh"}
                disabled={busy !== null}
                icon="refresh-cw"
              >
                Refresh email
              </Button>
            </View>
            <View style={styles.flex}>
              <Button
                variant="primary"
                onPress={changeEmail}
                loading={busy === "email"}
                disabled={busy !== null}
              >
                Send link
              </Button>
            </View>
          </View>
        </Card>

        <Card>
          <SectionHeader
            title="Master password"
            description="Your vault key is re-wrapped with the new password on this phone. Other devices lock and ask for it, and fingerprint unlock is turned off until you enable it again."
          />
          <SecretField
            label="Current master password"
            value={currentPassword}
            onChange={setCurrentPassword}
            copyable={false}
          />
          <SecretField
            label="New master password"
            value={newPassword}
            onChange={setNewPassword}
            copyable={false}
          />
          <PasswordRequirements password={newPassword} />
          <SecretField
            label="Confirm new master password"
            value={confirmPassword}
            onChange={setConfirmPassword}
            copyable={false}
          />
          {status("password")}
          <Button
            variant="primary"
            icon="shield"
            onPress={changePassword}
            loading={busy === "password"}
            disabled={busy !== null}
          >
            {busy === "password" ? "Re-encrypting…" : "Change master password"}
          </Button>
        </Card>
      </ScrollView>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.background },
  container: { padding: 16, gap: 14, paddingBottom: 40 },
  current: { fontSize: 15, fontWeight: "600", color: c.foreground },
  row: { flexDirection: "row", gap: 10 },
  flex: { flex: 1 },
}));
