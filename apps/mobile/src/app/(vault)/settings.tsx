import { useEffect, useState } from "react";
import { Redirect, useRouter } from "expo-router";
import { Pressable, ScrollView, Text, View } from "react-native";
import type { UserProfileSettings } from "@kryvex/types";
import { secureLogger } from "@kryvex/security";
import { BooleanField } from "@/components/BooleanField";
import { Button } from "@/components/Button";
import { EmergencyKit } from "@/components/EmergencyKit";
import { SecretField } from "@/components/SecretField";
import { LockButton } from "@/components/layout/HeaderActions";
import { TopBar } from "@/components/layout/TopBar";
import { Icon, type IconName } from "@/components/ui/Icon";
import { ConfirmDialog } from "@/components/ui/overlays";
import { Card, FormMessage, SectionHeader } from "@/components/ui/primitives";
import { hasBiometricEnrollment, isBiometricSupported } from "@/lib/biometric";
import {
  makeStyles,
  useTheme,
  type ThemePreference,
} from "@/providers/ThemeProvider";
import { useVault } from "@/providers/VaultProvider";
import { DEFAULT_SETTINGS } from "@/providers/vaultSettings";
import { radius } from "@/theme/tokens";

// Same option lists as apps/web's /settings.
const AUTO_LOCK_OPTIONS = [1, 5, 15, 30, 60];
const CLIPBOARD_CLEAR_OPTIONS = [10, 30, 60, 120];
const THEME_OPTIONS: { value: ThemePreference; label: string }[] = [
  { value: "system", label: "System" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
];

function Segmented<T extends string | number>({
  label,
  options,
  value,
  format,
  disabled,
  onSelect,
}: {
  label: string;
  options: T[];
  value: T;
  format: (v: T) => string;
  disabled?: boolean;
  onSelect: (v: T) => void;
}) {
  const styles = useStyles();
  return (
    <View style={styles.segmented} accessibilityRole="radiogroup">
      {options.map((option) => {
        const selected = option === value;
        return (
          <Pressable
            key={String(option)}
            style={[styles.segment, selected && styles.segmentSelected]}
            onPress={() => onSelect(option)}
            disabled={disabled}
            accessibilityRole="radio"
            accessibilityState={{ selected }}
            accessibilityLabel={`${label}: ${format(option)}`}
          >
            <Text
              style={[
                styles.segmentText,
                selected && styles.segmentTextSelected,
              ]}
            >
              {format(option)}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function NavRow({
  icon,
  label,
  description,
  onPress,
  destructive,
}: {
  icon: IconName;
  label: string;
  description?: string;
  onPress: () => void;
  destructive?: boolean;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  const tint = destructive ? colors.destructive : colors.foreground;
  return (
    <Pressable
      style={({ pressed }) => [styles.navRow, pressed && styles.navRowPressed]}
      onPress={onPress}
      accessibilityRole="button"
    >
      <View style={styles.navIcon}>
        <Icon
          name={icon}
          size={18}
          color={destructive ? colors.destructive : colors.primarySoft}
        />
      </View>
      <View style={styles.flex}>
        <Text style={[styles.navLabel, { color: tint }]}>{label}</Text>
        {description ? (
          <Text style={styles.navDescription}>{description}</Text>
        ) : null}
      </View>
      {!destructive && (
        <Icon name="chevron-right" size={18} color={colors.textMuted} />
      )}
    </Pressable>
  );
}

export default function SettingsScreen() {
  const {
    state,
    settings,
    updateSettings,
    enableBiometric,
    disableBiometric,
    regenerateRecoveryKey,
    signOut,
  } = useVault();
  const router = useRouter();
  const styles = useStyles();
  const { preference, setPreference } = useTheme();
  const [confirmSignOut, setConfirmSignOut] = useState(false);
  const [supported, setSupported] = useState(false);
  const [enrolled, setEnrolled] = useState(false);
  const [masterPassword, setMasterPassword] = useState("");
  const [recoveryPassword, setRecoveryPassword] = useState("");
  const [newRecoveryKey, setNewRecoveryKey] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const uid = state.status === "UNLOCKED" ? state.user.uid : null;
  const effective = settings ?? DEFAULT_SETTINGS;

  useEffect(() => {
    if (!uid) return;
    let cancelled = false;
    void Promise.all([
      isBiometricSupported(),
      hasBiometricEnrollment(uid),
    ]).then(([isSupported, isEnrolled]) => {
      if (!cancelled) {
        setSupported(isSupported);
        setEnrolled(isEnrolled);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [uid]);

  if (state.status === "SIGNED_OUT") return <Redirect href="/sign-in" />;
  if (state.status !== "UNLOCKED") return <Redirect href="/unlock" />;

  async function run(action: () => Promise<void>, failure: string) {
    setError(null);
    setBusy(true);
    try {
      await action();
    } catch (err) {
      secureLogger.error(failure);
      setError(err instanceof Error ? err.message : failure);
    } finally {
      setBusy(false);
    }
  }

  function handleSetting(patch: Partial<UserProfileSettings>) {
    void run(() => updateSettings(patch), "Couldn't save settings.");
  }

  function handleEnable() {
    if (!masterPassword) {
      setError("Enter your master password.");
      return;
    }
    void run(async () => {
      await enableBiometric(masterPassword);
      setEnrolled(true);
      setMasterPassword("");
    }, "Couldn't enable fingerprint unlock.");
  }

  function handleDisable() {
    void run(async () => {
      await disableBiometric();
      setEnrolled(false);
    }, "Couldn't disable fingerprint unlock.");
  }

  function handleRegenerate() {
    if (!recoveryPassword) {
      setError("Enter your master password.");
      return;
    }
    void run(async () => {
      const { recoveryKey } = await regenerateRecoveryKey(recoveryPassword);
      setRecoveryPassword("");
      setNewRecoveryKey(recoveryKey);
    }, "Couldn't create a Recovery Key.");
  }

  if (newRecoveryKey) {
    return (
      <View style={styles.root}>
        <TopBar title="Recovery Key" />
        <ScrollView contentContainerStyle={styles.container}>
          <EmergencyKit
            recoveryKey={newRecoveryKey}
            onContinue={() => setNewRecoveryKey(null)}
          />
        </ScrollView>
      </View>
    );
  }

  return (
    <View style={styles.root}>
      <TopBar title="Settings" right={<LockButton />} />
      <ScrollView
        contentContainerStyle={styles.container}
        keyboardShouldPersistTaps="handled"
      >
        {error && <FormMessage>{error}</FormMessage>}

        <Card style={styles.flushCard}>
          <View style={styles.account}>
            <Text style={styles.accountLabel}>Signed in as</Text>
            <Text style={styles.accountEmail} numberOfLines={1}>
              {state.user.email ?? "Unknown account"}
            </Text>
          </View>
          <NavRow
            icon="user"
            label="Profile & account"
            description="Name, phone, email and master password"
            onPress={() => router.push("/profile")}
          />
          <NavRow
            icon="upload-cloud"
            label="Import & backup"
            description="CSV import, encrypted .kryvex backups"
            onPress={() => router.push("/import")}
          />
        </Card>

        <Card>
          <SectionHeader title="Appearance" />
          <Segmented
            label="Theme"
            options={THEME_OPTIONS.map((o) => o.value)}
            value={preference}
            format={(v) => THEME_OPTIONS.find((o) => o.value === v)?.label ?? v}
            onSelect={setPreference}
          />
        </Card>

        <Card>
          <SectionHeader
            title="Auto-lock after inactivity"
            description="Also applies while Kryvex is in the background."
          />
          <Segmented
            label="Auto-lock"
            options={AUTO_LOCK_OPTIONS}
            value={effective.autoLockMinutes}
            format={(m) => `${m} min`}
            disabled={busy}
            onSelect={(autoLockMinutes) => handleSetting({ autoLockMinutes })}
          />
          <SectionHeader title="Clear copied secrets after" />
          <Segmented
            label="Clipboard clear"
            options={CLIPBOARD_CLEAR_OPTIONS}
            value={effective.clipboardClearSeconds}
            format={(s) => `${s}s`}
            disabled={busy}
            onSelect={(clipboardClearSeconds) =>
              handleSetting({ clipboardClearSeconds })
            }
          />
        </Card>

        <Card>
          <BooleanField
            label="180-day password reminders"
            description="Show due login and email passwords after you unlock the vault."
            checked={effective.passwordChangeRemindersEnabled ?? false}
            disabled={busy}
            onChange={(passwordChangeRemindersEnabled) =>
              handleSetting({ passwordChangeRemindersEnabled })
            }
          />
        </Card>

        <Card>
          <SectionHeader
            title="Fingerprint unlock"
            description={
              !supported && !enrolled
                ? "A strong fingerprint or face unlock is not enrolled on this device. Your master password always works."
                : enrolled
                  ? "Enabled on this phone. Signing out removes it."
                  : "Confirm your master password, then approve the biometric prompt. The vault key stays protected by the device Keystore."
            }
          />
          {enrolled ? (
            <Button onPress={handleDisable} loading={busy} icon="x-circle">
              Disable fingerprint
            </Button>
          ) : supported ? (
            <>
              <SecretField
                label="Master password for fingerprint unlock"
                value={masterPassword}
                onChange={setMasterPassword}
                copyable={false}
              />
              <Button variant="primary" onPress={handleEnable} loading={busy}>
                Enable fingerprint
              </Button>
            </>
          ) : null}
        </Card>

        <Card>
          <SectionHeader
            title="Recovery Key"
            description="Create a new Emergency Kit. If you already have one, it stops working — only the new key will recover your vault."
          />
          <SecretField
            label="Master password for Recovery Key"
            value={recoveryPassword}
            onChange={setRecoveryPassword}
            copyable={false}
          />
          <Button onPress={handleRegenerate} disabled={busy} icon="key">
            {busy ? "Working…" : "Create new Recovery Key"}
          </Button>
        </Card>

        <Card style={styles.flushCard}>
          <NavRow
            icon="log-out"
            label="Sign out"
            destructive
            onPress={() => setConfirmSignOut(true)}
          />
        </Card>
      </ScrollView>
      <ConfirmDialog
        visible={confirmSignOut}
        title="Sign out of Kryvex?"
        description="This removes fingerprint unlock and the encrypted offline copy from this phone. Your vault stays safe in your account."
        confirmLabel="Sign out"
        destructive
        onCancel={() => setConfirmSignOut(false)}
        onConfirm={() => {
          setConfirmSignOut(false);
          void signOut();
        }}
      />
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.background },
  container: { padding: 16, gap: 14, paddingBottom: 40 },
  flex: { flex: 1 },
  flushCard: { padding: 0, gap: 0, overflow: "hidden" },
  account: {
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: c.border,
    gap: 2,
  },
  accountLabel: { fontSize: 12, color: c.textMuted, fontWeight: "600" },
  accountEmail: { fontSize: 16, color: c.foreground, fontWeight: "600" },
  navRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  navRowPressed: { backgroundColor: c.surface2 },
  navIcon: {
    width: 34,
    height: 34,
    borderRadius: radius.md,
    backgroundColor: c.primaryTint,
    alignItems: "center",
    justifyContent: "center",
  },
  navLabel: { fontSize: 15, fontWeight: "600" },
  navDescription: { fontSize: 12, color: c.textSecondary, marginTop: 1 },
  segmented: {
    flexDirection: "row",
    backgroundColor: c.surface2,
    borderRadius: radius.md,
    padding: 3,
    gap: 3,
  },
  segment: {
    flex: 1,
    alignItems: "center",
    paddingVertical: 8,
    borderRadius: radius.md - 3,
  },
  segmentSelected: {
    backgroundColor: c.card,
    borderWidth: 1,
    borderColor: c.border,
  },
  segmentText: { fontSize: 13, fontWeight: "600", color: c.textSecondary },
  segmentTextSelected: { color: c.foreground },
}));
