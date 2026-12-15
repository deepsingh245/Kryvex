"use client";

import {
  Check,
  Bell,
  ClipboardClock,
  EyeOff,
  Fingerprint,
  Lock,
  LogOut,
  Palette,
  Settings as SettingsIcon,
  ShieldCheck,
  SlidersHorizontal,
  type LucideIcon,
} from "lucide-react";
import {
  useEffect,
  useId,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import { secureLogger } from "@kryvex/security";
import {
  Button,
  cn,
  Dialog,
  Select,
  Switch,
  Tabs,
  tabPanelProps,
  type TabItem,
} from "@kryvex/ui";
import { PasswordInput } from "@/components/auth/PasswordInput";
import { BackLink } from "@/components/layout/BackLink";
import { PageHero } from "@/components/layout/PageHero";
import { ThemeSelector } from "@/components/layout/ThemeToggle";
import { useOnlineStatus } from "@/hooks/useOnlineStatus";
import { hasBiometricEnrollment, isBiometricSupported } from "@/lib/biometric";
import { useVault } from "@/providers/VaultProvider";

const AUTO_LOCK_OPTIONS = [1, 5, 15, 30, 60];
const CLIPBOARD_CLEAR_OPTIONS = [10, 30, 60, 120];

type SettingsTab = "general" | "security" | "appearance";
const TABS: readonly TabItem<SettingsTab>[] = [
  { value: "general", label: "General", icon: SlidersHorizontal },
  { value: "security", label: "Security", icon: ShieldCheck },
  { value: "appearance", label: "Appearance", icon: Palette },
];

function SettingBlock({
  icon: Icon,
  htmlFor,
  title,
  children,
}: {
  icon: LucideIcon;
  htmlFor: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-2">
      <label
        htmlFor={htmlFor}
        className="flex items-center gap-2.5 text-sm font-medium text-foreground"
      >
        <Icon
          className="h-5 w-5 text-text-secondary"
          strokeWidth={1.75}
          aria-hidden="true"
        />
        {title}
      </label>
      {children}
    </div>
  );
}

function ActionCard({
  icon: Icon,
  iconClassName,
  title,
  titleId,
  description,
  children,
}: {
  icon: LucideIcon;
  iconClassName?: string;
  title: string;
  titleId?: string;
  description: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="flex items-center gap-3 rounded-lg border border-border bg-card p-4">
      <Icon
        className={iconClassName ?? "h-5 w-5 shrink-0 text-text-secondary"}
        strokeWidth={1.75}
        aria-hidden="true"
      />
      <div className="min-w-0 flex-1">
        <p id={titleId} className="text-sm font-medium text-foreground">
          {title}
        </p>
        <p className="mt-0.5 text-sm text-text-secondary">{description}</p>
      </div>
      {children}
    </div>
  );
}

// Gating (SIGNED_OUT/AUTHENTICATED_LOCKED redirects) now lives once in
// ../layout.tsx, shared by every route in this group.
export default function SettingsPage() {
  const {
    state,
    settings,
    updateSettings,
    enableBiometric,
    disableBiometric,
    lock,
    signOut,
  } = useVault();
  const online = useOnlineStatus();
  const autoLockId = useId();
  const clipboardId = useId();
  const passwordReminderId = useId();
  const tabsId = useId();
  const biometricLabelId = useId();
  const [tab, setTab] = useState<SettingsTab>("general");
  const [logOutOpen, setLogOutOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  // Lazy initial state, not a synchronous setState-in-effect: by the time
  // this page renders (only reachable once ../layout.tsx confirms
  // UNLOCKED), `settings` is already populated by VaultProvider's
  // unlock/signIn/signUp — see its own comments on why that ordering holds.
  const [autoLockMinutes, setAutoLockMinutes] = useState(
    () => settings?.autoLockMinutes ?? 5,
  );
  const [clipboardClearSeconds, setClipboardClearSeconds] = useState(
    () => settings?.clipboardClearSeconds ?? 30,
  );
  const [passwordChangeRemindersEnabled, setPasswordChangeRemindersEnabled] =
    useState(() => settings?.passwordChangeRemindersEnabled ?? false);
  const [lockOnBackground, setLockOnBackground] = useState(
    () => settings?.lockOnBackground ?? true,
  );
  const [lockOnBackgroundBusy, setLockOnBackgroundBusy] = useState(false);
  const [securityError, setSecurityError] = useState<string | null>(null);
  const lockOnBackgroundLabelId = useId();
  const [biometricSupported, setBiometricSupported] = useState(false);
  const [biometricEnrolled, setBiometricEnrolled] = useState(false);
  const [biometricDialogOpen, setBiometricDialogOpen] = useState(false);
  const [biometricPassword, setBiometricPassword] = useState("");
  const [biometricError, setBiometricError] = useState<string | null>(null);
  const [biometricBusy, setBiometricBusy] = useState(false);
  const uid = state.status === "UNLOCKED" ? state.user.uid : null;

  useEffect(() => {
    let cancelled = false;
    void isBiometricSupported().then((ok) => {
      if (!cancelled) setBiometricSupported(ok);
    });
    if (uid) {
      void hasBiometricEnrollment(uid).then((enrolled) => {
        if (!cancelled) setBiometricEnrolled(enrolled);
      });
    }
    return () => {
      cancelled = true;
    };
  }, [uid]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSaved(false);
    setSubmitting(true);
    try {
      await updateSettings({
        autoLockMinutes,
        clipboardClearSeconds,
        passwordChangeRemindersEnabled,
        biometricUnlockEnabled: settings?.biometricUnlockEnabled ?? false,
      });
      setSaved(true);
    } catch (err) {
      secureLogger.error("Failed to save settings");
      setError(err instanceof Error ? err.message : "Failed to save settings.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleEnableBiometric(e: FormEvent) {
    e.preventDefault();
    setBiometricError(null);
    setBiometricBusy(true);
    try {
      await enableBiometric(biometricPassword);
      setBiometricEnrolled(true);
      setBiometricDialogOpen(false);
      setBiometricPassword("");
    } catch (err) {
      secureLogger.error("Failed to enable biometric unlock");
      setBiometricError(
        err instanceof Error
          ? err.message
          : "Couldn't enable biometric unlock.",
      );
    } finally {
      setBiometricBusy(false);
    }
  }

  async function handleDisableBiometric() {
    setBiometricError(null);
    setBiometricBusy(true);
    try {
      await disableBiometric();
      setBiometricEnrolled(false);
    } catch (err) {
      secureLogger.error("Failed to disable biometric unlock");
      setBiometricError(
        err instanceof Error
          ? err.message
          : "Couldn't disable biometric unlock.",
      );
    } finally {
      setBiometricBusy(false);
    }
  }

  async function handleLockOnBackgroundToggle(next: boolean) {
    setSecurityError(null);
    setLockOnBackground(next);
    setLockOnBackgroundBusy(true);
    try {
      await updateSettings({ lockOnBackground: next });
    } catch {
      secureLogger.error("Failed to save lock-on-background setting");
      setLockOnBackground(!next);
      setSecurityError("Couldn't save that setting. Please try again.");
    } finally {
      setLockOnBackgroundBusy(false);
    }
  }

  function handleBiometricToggle(next: boolean) {
    setBiometricError(null);
    if (next) setBiometricDialogOpen(true);
    else void handleDisableBiometric();
  }

  async function handleLogOut() {
    setLoggingOut(true);
    try {
      // The (vault) layout sends the now signed-out user to /sign-in.
      await signOut();
    } catch {
      secureLogger.error("Log out failed");
      setLoggingOut(false);
    }
  }

  const biometricAvailable = biometricSupported || biometricEnrolled;
  const savedAutoLock = settings?.autoLockMinutes ?? 5;

  return (
    <main className="mx-auto flex w-full max-w-screen-xl flex-1 flex-col gap-6 px-4 pt-5 pb-6 sm:px-8 sm:py-8 lg:px-10">
      <div className="flex items-center justify-between gap-3">
        <BackLink href="/" label="Back to vault" />
        <Button
          type="button"
          variant="secondary"
          className="border-destructive/50 text-destructive hover:border-destructive hover:bg-destructive/10"
          onClick={() => setLogOutOpen(true)}
        >
          <LogOut className="h-4 w-4" strokeWidth={1.75} />
          Log Out
        </Button>
      </div>

      <PageHero
        icon={SettingsIcon}
        title="Settings"
        subtitle="Customize your vault experience."
      />

      <div className="grid min-w-0 gap-8 lg:grid-cols-[220px_minmax(0,1fr)]">
        <aside
          aria-label="Settings sections"
          className="hidden self-start rounded-xl border border-border bg-card p-2 lg:block"
        >
          {TABS.map(({ value, label, icon: Icon }) => (
            <button
              key={value}
              type="button"
              onClick={() => setTab(value)}
              aria-current={tab === value ? "page" : undefined}
              className={cn(
                "flex min-h-11 w-full items-center gap-3 rounded-md px-3 text-left text-sm",
                tab === value
                  ? "bg-primary/10 font-medium text-primary"
                  : "text-text-secondary hover:bg-surface-2 hover:text-foreground",
              )}
            >
              {Icon && <Icon className="h-4 w-4" />}
              {label}
            </button>
          ))}
        </aside>
        <div className="min-w-0 max-w-3xl space-y-6">
          <Tabs
            idBase={tabsId}
            aria-label="Settings sections"
            value={tab}
            onValueChange={setTab}
            items={TABS}
            className="self-start lg:hidden"
          />

          {tab === "general" && (
            <form
              {...tabPanelProps(tabsId, "general")}
              onSubmit={handleSubmit}
              className="flex flex-col gap-5 outline-none"
            >
              <SettingBlock
                icon={Lock}
                htmlFor={autoLockId}
                title="Lock after inactivity"
              >
                <Select
                  id={autoLockId}
                  value={autoLockMinutes}
                  onChange={(value) => setAutoLockMinutes(Number(value))}
                >
                  {AUTO_LOCK_OPTIONS.map((minutes) => (
                    <option key={minutes} value={minutes}>
                      {minutes} {minutes === 1 ? "minute" : "minutes"}
                    </option>
                  ))}
                </Select>
              </SettingBlock>

              <SettingBlock
                icon={Bell}
                htmlFor={passwordReminderId}
                title="180-day password reminders"
              >
                <p className="text-sm text-text-secondary">
                  Show a reminder in your unlocked vault when a saved login or
                  email password has not changed for 180 days.
                </p>
                <Switch
                  id={passwordReminderId}
                  checked={passwordChangeRemindersEnabled}
                  onCheckedChange={setPasswordChangeRemindersEnabled}
                  aria-label="180-day password reminders"
                />
              </SettingBlock>

              <SettingBlock
                icon={ClipboardClock}
                htmlFor={clipboardId}
                title="Clear clipboard after"
              >
                <Select
                  id={clipboardId}
                  value={clipboardClearSeconds}
                  onChange={(value) => setClipboardClearSeconds(Number(value))}
                >
                  {CLIPBOARD_CLEAR_OPTIONS.map((seconds) => (
                    <option key={seconds} value={seconds}>
                      {seconds} seconds
                    </option>
                  ))}
                </Select>
              </SettingBlock>

              {error && (
                <p role="alert" className="text-sm text-destructive">
                  {error}
                </p>
              )}
              {saved && !error && (
                <p role="status" className="text-sm text-success">
                  Settings saved.
                </p>
              )}

              <Button
                type="submit"
                variant="primary"
                className="w-full sm:w-auto sm:self-start"
                disabled={submitting}
              >
                <Check className="h-4 w-4" strokeWidth={2} />
                {submitting ? "Saving…" : "Save Changes"}
              </Button>
            </form>
          )}

          {tab === "security" && (
            <div
              {...tabPanelProps(tabsId, "security")}
              className="flex flex-col gap-3 outline-none"
            >
              <ActionCard
                icon={EyeOff}
                title="Lock when leaving the app"
                titleId={lockOnBackgroundLabelId}
                description={
                  lockOnBackground
                    ? "Locks the vault as soon as you switch to another app or browser tab."
                    : `Stays unlocked when you switch away; still locks after ${savedAutoLock} ${savedAutoLock === 1 ? "minute" : "minutes"} of inactivity.`
                }
              >
                <Switch
                  aria-labelledby={lockOnBackgroundLabelId}
                  checked={lockOnBackground}
                  disabled={lockOnBackgroundBusy}
                  onCheckedChange={(next) =>
                    void handleLockOnBackgroundToggle(next)
                  }
                  className="-my-1.5"
                />
              </ActionCard>
              {securityError && (
                <p role="alert" className="text-sm text-destructive">
                  {securityError}
                </p>
              )}

              <ActionCard
                icon={Fingerprint}
                iconClassName="h-5 w-5 shrink-0 text-primary"
                title="Biometric unlock"
                titleId={biometricLabelId}
                description={
                  !biometricAvailable
                    ? "Not available: this browser or device doesn’t support secure biometric unlock. Your master password always works."
                    : biometricEnrolled
                      ? "Enabled on this device. Logging out removes it."
                      : "Unlock this device with your fingerprint or face instead of typing the master password."
                }
              >
                <Switch
                  aria-labelledby={biometricLabelId}
                  checked={biometricEnrolled}
                  disabled={!biometricAvailable || biometricBusy}
                  onCheckedChange={handleBiometricToggle}
                  className="-my-1.5"
                />
              </ActionCard>
              {biometricError && !biometricDialogOpen && (
                <p role="alert" className="text-sm text-destructive">
                  {biometricError}
                </p>
              )}

              <ActionCard
                icon={Lock}
                title="Lock vault now"
                description="Stays signed in; unlock with your master password."
              >
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => lock("manual")}
                >
                  Lock
                </Button>
              </ActionCard>
            </div>
          )}

          {tab === "appearance" && (
            <div
              {...tabPanelProps(tabsId, "appearance")}
              className="flex flex-col gap-3 outline-none"
            >
              <p className="flex items-center gap-2.5 text-sm font-medium text-foreground">
                <Palette
                  className="h-5 w-5 text-text-secondary"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                Theme
              </p>
              <ThemeSelector />
              <p className="text-sm text-text-secondary">
                Applies immediately on this device.
              </p>
            </div>
          )}
        </div>
      </div>

      <Dialog
        open={logOutOpen}
        onOpenChange={setLogOutOpen}
        title="Log out of Kryvex?"
        description="You'll need your email and master password to sign in again. Biometric unlock and this device's encrypted vault cache are removed."
      >
        {!online && (
          <p className="mb-4 rounded-lg border border-warning/30 bg-warning/10 px-3 py-2 text-sm text-foreground">
            You&apos;re offline — changes that haven&apos;t synced yet will be
            lost.
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button
            type="button"
            variant="secondary"
            onClick={() => setLogOutOpen(false)}
            disabled={loggingOut}
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant="destructive"
            onClick={() => void handleLogOut()}
            disabled={loggingOut}
          >
            <LogOut className="h-4 w-4" strokeWidth={1.75} />
            {loggingOut ? "Logging out…" : "Log out"}
          </Button>
        </div>
      </Dialog>

      <Dialog
        open={biometricDialogOpen}
        onOpenChange={setBiometricDialogOpen}
        title="Enable biometric unlock"
        description="Confirm your master password, then approve the biometric prompt."
      >
        <form
          onSubmit={(e) => void handleEnableBiometric(e)}
          className="flex flex-col gap-4"
        >
          <PasswordInput
            label="Master password"
            autoComplete="current-password"
            autoFocus
            required
            value={biometricPassword}
            onChange={(e) => setBiometricPassword(e.target.value)}
            error={biometricError ?? undefined}
          />
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setBiometricDialogOpen(false)}
              disabled={biometricBusy}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={biometricBusy}>
              {biometricBusy ? "Enabling…" : "Enable"}
            </Button>
          </div>
        </form>
      </Dialog>
    </main>
  );
}
