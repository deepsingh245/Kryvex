"use client";

import {
  Home,
  KeyRound,
  MoreHorizontal,
  Settings as SettingsIcon,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { cn, Sheet } from "@kryvex/ui";
import { SidebarNav } from "./Sidebar";

const TABS: {
  href: string;
  label: string;
  icon: LucideIcon;
  match: (path: string) => boolean;
}[] = [
  {
    href: "/",
    label: "Vault",
    icon: Home,
    match: (p) => p === "/" || p.startsWith("/item") || p === "/conflicts",
  },
  {
    href: "/generator",
    label: "Generator",
    icon: KeyRound,
    match: (p) => p.startsWith("/generator"),
  },
  {
    href: "/settings",
    label: "Settings",
    icon: SettingsIcon,
    match: (p) => p.startsWith("/settings"),
  },
];

function isTextEntry(el: EventTarget | null): boolean {
  if (!(el instanceof HTMLElement)) return false;
  if (el.isContentEditable || el instanceof HTMLTextAreaElement) return true;
  if (!(el instanceof HTMLInputElement)) return false;
  return !["button", "checkbox", "radio", "range", "submit", "file"].includes(
    el.type,
  );
}

/** Hidden while typing: the keyboard resizes the viewport and the bar would
 * otherwise sit on top of it, covering the field being edited. */
function useKeyboardOpen(): boolean {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const onFocusIn = (e: FocusEvent) => setOpen(isTextEntry(e.target));
    const onFocusOut = () => setOpen(false);
    document.addEventListener("focusin", onFocusIn);
    document.addEventListener("focusout", onFocusOut);
    return () => {
      document.removeEventListener("focusin", onFocusIn);
      document.removeEventListener("focusout", onFocusOut);
    };
  }, []);
  return open;
}

const ITEM_CLASS =
  "flex h-12 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-md text-[11px] font-medium transition-[color,background-color,transform] duration-150 ease-out active:scale-[0.96] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

/**
 * Full-screen editing flows hide the tab bar (as native apps do), which
 * also keeps it clear of the form's own sticky Save/Cancel bar.
 */
export function isTabBarHidden(pathname: string): boolean {
  return pathname === "/item/new" || /^\/item\/[^/]+\/edit$/.test(pathname);
}

/**
 * Bottom navigation for phones (below md), native-app style. Pads for the
 * gesture bar / three-button nav via the bottom safe-area inset; the vault
 * layout reserves matching space so content never scrolls underneath.
 */
export function MobileTabBar() {
  const pathname = usePathname();
  const keyboardOpen = useKeyboardOpen();
  const [moreOpen, setMoreOpen] = useState(false);

  if (isTabBarHidden(pathname)) return null;

  return (
    <>
      <nav
        aria-label="Primary"
        className={cn(
          "fixed inset-x-0 bottom-0 z-30 border-t border-border bg-background/90 px-2 pt-1.5 pb-[calc(0.375rem+var(--safe-bottom))] backdrop-blur-md supports-backdrop-filter:bg-background/75 md:hidden",
          keyboardOpen && "hidden",
        )}
      >
        <ul className="mx-auto flex max-w-md items-stretch gap-1">
          {TABS.map(({ href, label, icon: Icon, match }) => {
            const active = match(pathname);
            return (
              <li key={href} className="flex flex-1">
                <Link
                  href={href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    ITEM_CLASS,
                    active
                      ? "text-primary"
                      : "text-text-secondary hover:text-foreground",
                  )}
                >
                  <Icon className="h-5 w-5" strokeWidth={1.75} />
                  {label}
                </Link>
              </li>
            );
          })}
          <li className="flex flex-1">
            <button
              type="button"
              onClick={() => setMoreOpen(true)}
              aria-haspopup="dialog"
              aria-expanded={moreOpen}
              className={cn(
                ITEM_CLASS,
                "text-text-secondary hover:text-foreground",
              )}
            >
              <MoreHorizontal className="h-5 w-5" strokeWidth={1.75} />
              More
            </button>
          </li>
        </ul>
      </nav>

      <Sheet
        open={moreOpen}
        onOpenChange={setMoreOpen}
        title="More"
        side="bottom"
        closeLabel="Close more menu"
      >
        <nav
          aria-label="More"
          className="flex flex-col gap-6"
          onClick={(event) => {
            if ((event.target as HTMLElement).closest("a")) setMoreOpen(false);
          }}
        >
          <SidebarNav />
        </nav>
      </Sheet>
    </>
  );
}
