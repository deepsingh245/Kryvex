"use client";

import Link from "next/link";
import { buttonVariants, cn } from "@kryvex/ui";
import { useVault } from "@/providers/VaultProvider";

const GHOST_LINK =
  "inline-flex h-11 items-center rounded-md px-3 text-sm font-medium text-text-secondary transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

/**
 * Account actions in the public header. Always visible at every width —
 * after a session ends on a phone, signing back in must be one tap away.
 */
export function MarketingAuthActions() {
  const { state } = useVault();

  if (state.status === "UNLOCKED") {
    return (
      <Link
        href="/"
        className={buttonVariants({ variant: "primary", size: "sm" })}
      >
        Open vault
      </Link>
    );
  }

  if (state.status === "AUTHENTICATED_LOCKED" || state.status === "UNLOCKING") {
    return (
      <Link
        href="/unlock"
        className={buttonVariants({ variant: "primary", size: "sm" })}
      >
        Unlock
      </Link>
    );
  }

  return (
    <>
      <Link href="/sign-in" className={GHOST_LINK}>
        Sign in
      </Link>
      <Link
        href="/sign-up"
        className={buttonVariants({
          variant: "primary",
          size: "sm",
          className: "whitespace-nowrap",
        })}
      >
        <span className="sm:hidden">Get started</span>
        <span className={cn("hidden sm:inline")}>Create a free vault</span>
      </Link>
    </>
  );
}
