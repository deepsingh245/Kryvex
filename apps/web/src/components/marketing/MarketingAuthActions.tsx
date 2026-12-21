"use client";

import Link from "next/link";
import { buttonVariants, cn } from "@kryvex/ui";

const GHOST_LINK =
  "inline-flex h-11 items-center rounded-md px-3 text-sm font-medium text-text-secondary transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

/**
 * Public header actions stay independent of vault state, so marketing never
 * loads the Firebase and cryptography bundles. The sign-in route redirects
 * an already unlocked session to the vault.
 */
export function MarketingAuthActions() {
  return (
    <>
      <Link href="/sign-in" prefetch={false} className={GHOST_LINK}>
        Sign in
      </Link>
      <Link
        href="/sign-up"
        prefetch={false}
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
