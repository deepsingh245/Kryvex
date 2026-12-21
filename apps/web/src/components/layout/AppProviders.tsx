"use client";

import { useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";

const VaultProvider = dynamic(() =>
  import("@/providers/VaultProvider").then((module) => module.VaultProvider),
);
const ThemedToaster = dynamic(() =>
  import("@/components/layout/ThemedToaster").then(
    (module) => module.ThemedToaster,
  ),
);

/** The public landing page needs neither Firebase nor decrypted vault state. */
export function AppProviders({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [enteredApp, setEnteredApp] = useState(pathname !== "/welcome");

  // Keep the provider mounted after app navigation so returning to /welcome
  // never drops an unlocked session or its lock timer just to show marketing.
  if (pathname !== "/welcome" && !enteredApp) setEnteredApp(true);

  if (pathname === "/welcome" && !enteredApp) return children;

  return (
    <VaultProvider>
      {children}
      <ThemedToaster />
    </VaultProvider>
  );
}
