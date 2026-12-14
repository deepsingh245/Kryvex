"use client";

import { Menu } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Sheet } from "@kryvex/ui";
import { Logo } from "@/components/brand/Logo";
import { SidebarNav } from "./Sidebar";
import { ThemeToggle } from "./ThemeToggle";

/**
 * Phone header: [menu] [logo KRYVEX] ··· [theme]. Sticky, and padded for the
 * status-bar/notch inset so it reads as one surface with the system bar
 * (whose color is set to the same --background via theme-color).
 */
export function MobileTopBar() {
  const [open, setOpen] = useState(false);

  return (
    <header className="sticky top-0 z-30 border-b border-border/70 bg-background/90 pt-(--safe-top) backdrop-blur-md supports-backdrop-filter:bg-background/75 md:hidden">
      <div className="flex h-14 items-center gap-1 pr-[max(0.5rem,var(--safe-right))] pl-[max(0.5rem,var(--safe-left))]">
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Open menu"
          aria-haspopup="dialog"
          aria-expanded={open}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-text-secondary transition-[color,background-color,transform] duration-150 ease-out hover:bg-surface-2 hover:text-foreground active:scale-[0.96] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Menu className="h-5 w-5" strokeWidth={1.75} />
        </button>
        <Link
          href="/"
          aria-label="Kryvex — vault home"
          className="flex min-w-0 items-center rounded-md px-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Logo markSize={26} />
        </Link>
        <div className="flex-1" />
        <ThemeToggle size="touch" />
      </div>

      <Sheet
        open={open}
        onOpenChange={setOpen}
        title="Menu"
        closeLabel="Close menu"
      >
        <nav
          aria-label="Vault"
          className="flex flex-1 flex-col gap-6"
          onClick={(event) => {
            if ((event.target as HTMLElement).closest("a")) setOpen(false);
          }}
        >
          <SidebarNav />
        </nav>
      </Sheet>
    </header>
  );
}
