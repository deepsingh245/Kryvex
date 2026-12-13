"use client";

import { KeyRound } from "lucide-react";
import { PasswordGeneratorPanel } from "@kryvex/ui";
import { BackLink } from "@/components/layout/BackLink";
import { PageHero } from "@/components/layout/PageHero";
import { useVault } from "@/providers/VaultProvider";

// Gating (SIGNED_OUT/AUTHENTICATED_LOCKED redirects) now lives once in
// ../layout.tsx, shared by every route in this group.
export default function GeneratorPage() {
  const { settings } = useVault();

  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-5 px-4 pt-5 pb-6 sm:px-8 sm:py-8">
      <BackLink href="/" label="Back to vault" />
      <PageHero
        icon={KeyRound}
        title="Password Generator"
        subtitle="Create strong, secure passwords instantly."
      />
      <PasswordGeneratorPanel
        clipboardClearSeconds={settings?.clipboardClearSeconds}
      />
    </main>
  );
}
