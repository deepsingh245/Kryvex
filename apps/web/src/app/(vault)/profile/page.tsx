"use client";

import { useEffect, useState, type FormEvent } from "react";
import { UserRound, Mail, ShieldCheck } from "lucide-react";
import { decryptBytes, encryptBytes } from "@kryvex/crypto";
import {
  initializeKryvexFirebase,
  saveEncryptedPersonalDetails,
  subscribeUserProfileDocument,
} from "@kryvex/firebase";
import { Alert, Button, Input, Label } from "@kryvex/ui";
import { cn } from "@kryvex/ui";
import {
  emailSchema,
  encryptedEnvelopeSchema,
  masterPasswordSchema,
} from "@kryvex/validation";
import { PasswordInput } from "@/components/auth/PasswordInput";
import { BackLink } from "@/components/layout/BackLink";
import { PageHero } from "@/components/layout/PageHero";
import {
  webFirebaseAppCheckOptions,
  webFirebaseConfig,
  webFirebaseEmulatorEnv,
} from "@/lib/firebaseConfig";
import { useVault } from "@/providers/VaultProvider";

export default function ProfilePage() {
  const {
    state,
    changeMasterPassword,
    requestEmailChange,
    refreshAccountEmail,
  } = useVault();
  const uid = state.status === "UNLOCKED" ? state.user.uid : null;
  const key = state.status === "UNLOCKED" ? state.vaultEncryptionKey : null;
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [revision, setRevision] = useState(0);
  const [email, setEmail] = useState(
    state.status === "UNLOCKED" ? state.user.email : "",
  );
  const [newEmail, setNewEmail] = useState("");
  const [emailPassword, setEmailPassword] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [busy, setBusy] = useState<"details" | "email" | "password" | null>(
    null,
  );
  const [section, setSection] = useState<"details" | "email" | "password">(
    "details",
  );
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!uid || !key) return;
    const firestore = initializeKryvexFirebase(
      webFirebaseConfig,
      webFirebaseEmulatorEnv,
      webFirebaseAppCheckOptions,
    ).firestore;
    return subscribeUserProfileDocument(
      firestore,
      uid,
      (profile) => {
        try {
          if (profile.personalDetails) {
            const raw = decryptBytes(
              key,
              encryptedEnvelopeSchema.parse(profile.personalDetails),
            );
            const details = JSON.parse(new TextDecoder().decode(raw)) as {
              name?: unknown;
              phone?: unknown;
            };
            setName(typeof details.name === "string" ? details.name : "");
            setPhone(typeof details.phone === "string" ? details.phone : "");
          }
          setRevision(
            typeof profile.personalDetailsRevision === "number"
              ? profile.personalDetailsRevision
              : 0,
          );
        } catch {
          setError("Unable to read personal details.");
        }
      },
      () => setError("Unable to sync profile."),
    );
  }, [uid, key]);

  async function saveDetails(event: FormEvent) {
    event.preventDefault();
    if (!uid || !key) return;
    if (name.trim().length > 100 || phone.trim().length > 40) {
      setError("Name or phone is too long.");
      return;
    }
    setBusy("details");
    setError(null);
    setMessage(null);
    try {
      const firestore = initializeKryvexFirebase(
        webFirebaseConfig,
        webFirebaseEmulatorEnv,
        webFirebaseAppCheckOptions,
      ).firestore;
      const payload = new TextEncoder().encode(
        JSON.stringify({ name: name.trim(), phone: phone.trim() }),
      );
      await saveEncryptedPersonalDetails(
        firestore,
        uid,
        revision,
        encryptBytes(key, payload),
      );
      setRevision((current) => Math.max(current, revision + 1));
      setMessage("Personal details saved.");
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Could not save personal details.",
      );
    } finally {
      setBusy(null);
    }
  }

  async function changeEmail(event: FormEvent) {
    event.preventDefault();
    const parsed = emailSchema.safeParse(newEmail);
    if (!parsed.success) {
      setError("Enter a valid email address.");
      return;
    }
    setBusy("email");
    setError(null);
    setMessage(null);
    try {
      if (!requestEmailChange) throw new Error("Email change is unavailable.");
      await requestEmailChange(emailPassword, parsed.data);
      setEmailPassword("");
      setMessage(
        "Verification sent. Open the link in your new inbox, then refresh your email here.",
      );
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Could not request email change.",
      );
    } finally {
      setBusy(null);
    }
  }

  async function changePassword(event: FormEvent) {
    event.preventDefault();
    const parsed = masterPasswordSchema.safeParse(newPassword);
    if (!parsed.success) {
      setError(
        parsed.error.issues[0]?.message ?? "Choose a stronger password.",
      );
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("New passwords do not match.");
      return;
    }
    setBusy("password");
    setError(null);
    setMessage(null);
    try {
      if (!changeMasterPassword)
        throw new Error("Password change is unavailable.");
      await changeMasterPassword(currentPassword, newPassword);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setMessage(
        "Master password changed. Unlock again with the new password.",
      );
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Could not change master password.",
      );
    } finally {
      setBusy(null);
    }
  }

  return (
    <main className="mx-auto flex w-full max-w-screen-xl flex-col gap-6 px-4 py-6 sm:px-8 lg:px-10">
      <BackLink href="/" label="Back to vault" />
      <PageHero
        icon={UserRound}
        title="Profile"
        subtitle="Manage your details and account access."
      />
      {error && <Alert variant="destructive">{error}</Alert>}
      {message && <Alert>{message}</Alert>}
      <div className="grid min-w-0 gap-8 lg:grid-cols-[220px_minmax(0,1fr)]">
        <nav
          aria-label="Profile sections"
          className="flex gap-1 overflow-x-auto rounded-xl border border-border bg-card p-2 lg:self-start lg:flex-col lg:overflow-visible"
        >
          {(
            [
              { id: "details", label: "Personal details", icon: UserRound },
              { id: "email", label: "Email", icon: Mail },
              { id: "password", label: "Master password", icon: ShieldCheck },
            ] as const
          ).map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                setSection(id);
                setError(null);
                setMessage(null);
              }}
              aria-current={section === id ? "page" : undefined}
              className={cn(
                "flex min-h-10 shrink-0 items-center gap-2 rounded-md px-3 text-left text-sm lg:w-full",
                section === id
                  ? "bg-primary/10 font-medium text-primary"
                  : "text-text-secondary hover:bg-surface-2 hover:text-foreground",
              )}
            >
              <Icon className="h-4 w-4" />
              {label}
            </button>
          ))}
        </nav>
        <div className="min-w-0 max-w-3xl">
          {section === "details" && (
            <form
              onSubmit={(event) => void saveDetails(event)}
              className="space-y-4 rounded-xl border border-border bg-card p-5"
            >
              <h2 className="flex items-center gap-2 font-semibold">
                <UserRound className="h-5 w-5 text-primary" />
                Personal details
              </h2>
              <p className="text-sm text-text-secondary">
                Your name and phone are encrypted and visible only after
                unlocking the vault.
              </p>
              <div className="space-y-1.5">
                <Label htmlFor="profile-name">Name</Label>
                <Input
                  id="profile-name"
                  value={name}
                  maxLength={100}
                  onChange={(event) => setName(event.target.value)}
                  placeholder="Your name"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="profile-phone">Phone (optional)</Label>
                <Input
                  id="profile-phone"
                  type="tel"
                  value={phone}
                  maxLength={40}
                  onChange={(event) => setPhone(event.target.value)}
                  placeholder="Contact number"
                />
              </div>
              <Button type="submit" disabled={busy !== null}>
                Save details
              </Button>
            </form>
          )}
          {section === "email" && (
            <form
              onSubmit={(event) => void changeEmail(event)}
              className="space-y-4 rounded-xl border border-border bg-card p-5"
            >
              <h2 className="flex items-center gap-2 font-semibold">
                <Mail className="h-5 w-5 text-primary" />
                Email
              </h2>
              <p className="text-sm text-text-secondary">
                Current sign-in email: {email}
              </p>
              <div className="space-y-1.5">
                <Label htmlFor="profile-email">New email</Label>
                <Input
                  id="profile-email"
                  type="email"
                  autoComplete="email"
                  value={newEmail}
                  onChange={(event) => setNewEmail(event.target.value)}
                />
              </div>
              <PasswordInput
                label="Current master password"
                value={emailPassword}
                onChange={(event) => setEmailPassword(event.target.value)}
                autoComplete="current-password"
              />
              <div className="flex flex-wrap gap-2">
                <Button type="submit" disabled={busy !== null}>
                  Send verification
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  disabled={busy !== null}
                  onClick={() => {
                    if (refreshAccountEmail)
                      void refreshAccountEmail()
                        .then((value) => {
                          setEmail(value);
                          setMessage("Email status refreshed.");
                        })
                        .catch(() => setError("Could not refresh email."));
                  }}
                >
                  Refresh email
                </Button>
              </div>
            </form>
          )}
          {section === "password" && (
            <form
              onSubmit={(event) => void changePassword(event)}
              className="space-y-4 rounded-xl border border-border bg-card p-5"
            >
              <h2 className="flex items-center gap-2 font-semibold">
                <ShieldCheck className="h-5 w-5 text-primary" />
                Master password
              </h2>
              <p className="text-sm text-text-secondary">
                Changing this password also changes your sign-in credential.
                Other devices will need the new password before biometric unlock
                is available again.
              </p>
              <PasswordInput
                label="Current master password"
                value={currentPassword}
                onChange={(event) => setCurrentPassword(event.target.value)}
                autoComplete="current-password"
              />
              <PasswordInput
                label="New master password"
                value={newPassword}
                onChange={(event) => setNewPassword(event.target.value)}
                autoComplete="new-password"
              />
              <PasswordInput
                label="Confirm new master password"
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                autoComplete="new-password"
              />
              <Button type="submit" disabled={busy !== null}>
                Change master password
              </Button>
            </form>
          )}
        </div>
      </div>
    </main>
  );
}
