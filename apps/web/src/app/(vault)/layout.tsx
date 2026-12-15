"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { cn, Skeleton } from "@kryvex/ui";
import { isTabBarHidden, MobileTabBar } from "@/components/layout/MobileTabBar";
import { MobileTopBar } from "@/components/layout/MobileTopBar";
import { OfflineBanner } from "@/components/layout/OfflineBanner";
import { Sidebar } from "@/components/layout/Sidebar";
import { withNextParam } from "@/lib/nextPath";
import { useVault } from "@/providers/VaultProvider";

function currentPath(): string {
  return `${window.location.pathname}${window.location.search}`;
}

/** Placeholder shell while auth state resolves — same geometry as the real
 * one, so nothing jumps when the vault appears. */
function ShellSkeleton() {
  return (
    <div
      className="vault-shell flex min-h-dvh flex-col"
      aria-busy="true"
      aria-label="Loading your vault"
    >
      <div className="border-b border-border/70 pt-(--safe-top) md:hidden">
        <div className="h-14" />
      </div>
      <div className="mx-auto flex w-full max-w-2xl flex-col gap-3 px-4 py-6">
        <Skeleton className="h-10 w-2/3 rounded-lg" />
        <Skeleton className="h-11 w-full rounded-full" />
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-16 w-full rounded-lg" />
        ))}
      </div>
    </div>
  );
}

/**
 * Shared shell for every authenticated route (Vault Home, Item Detail/Edit/
 * New, Generator, Settings, Conflicts): desktop sidebar; on phones a sticky
 * top bar, bottom tab bar and safe-area padding (KRYVEX_UI_README.md §16).
 * Also the single auth gate for the group. It waits while the session is
 * INITIALIZING so a refresh never bounces a signed-in user, and passes the
 * current page as `next` so sign-in/unlock can return to it.
 */
export default function VaultLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { state, signedOutExplicitly } = useVault();
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (state.status === "SIGNED_OUT") {
      router.replace(
        signedOutExplicitly
          ? "/sign-in"
          : withNextParam("/sign-in", currentPath()),
      );
    }
    if (state.status === "AUTHENTICATED_LOCKED") {
      router.replace(withNextParam("/unlock", currentPath()));
    }
  }, [state.status, signedOutExplicitly, router]);

  if (state.status !== "UNLOCKED") return <ShellSkeleton />;

  return (
    <div className="vault-shell flex min-h-dvh">
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <MobileTopBar />
        <OfflineBanner />
        <div
          className={cn(
            "flex-1 md:pb-0",
            isTabBarHidden(pathname)
              ? "pb-(--safe-bottom)"
              : "pb-[calc(var(--mobile-tab-bar-height)+var(--safe-bottom))]",
          )}
        >
          {children}
        </div>
        <MobileTabBar />
      </div>
    </div>
  );
}
