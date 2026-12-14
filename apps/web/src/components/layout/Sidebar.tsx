"use client";

import {
  Code2,
  CreditCard,
  Files,
  IdCard,
  KeyRound,
  Layers,
  Lock,
  LogOut,
  Mail,
  Pencil,
  Settings as SettingsIcon,
  Shield,
  Star,
  StickyNote,
  Tag,
  User,
  Wand2,
  ChevronDown,
  ChevronRight,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { cn } from "@kryvex/ui";
import type { SidebarLink } from "@kryvex/vault";
import { Logo } from "@/components/brand/Logo";
import { useSidebarLayout } from "@/hooks/useSidebarLayout";
import { useVault } from "@/providers/VaultProvider";
import { InlineSidebarEditor } from "@/components/sidebar/InlineSidebarEditor";
import { FloatingMenu, FLOATING_MENU_ITEM } from "./FloatingMenu";
import { decryptBytes } from "@kryvex/crypto";
import {
  initializeKryvexFirebase,
  subscribeUserProfileDocument,
} from "@kryvex/firebase";
import { encryptedEnvelopeSchema } from "@kryvex/validation";
import {
  webFirebaseAppCheckOptions,
  webFirebaseConfig,
  webFirebaseEmulatorEnv,
} from "@/lib/firebaseConfig";

const CATEGORIES: { label: string; type: string; icon: LucideIcon }[] = [
  { label: "Logins", type: "login", icon: KeyRound },
  { label: "Emails", type: "email", icon: Mail },
  { label: "Secure Notes", type: "secureNote", icon: StickyNote },
  { label: "Cards", type: "card", icon: CreditCard },
  { label: "Identities", type: "identity", icon: User },
  { label: "API Keys", type: "apiKey", icon: Code2 },
  { label: "Recovery Codes", type: "recoveryCodes", icon: Shield },
  { label: "Files", type: "files", icon: Files },
  { label: "Government IDs", type: "governmentId", icon: IdCard },
];

function SidebarItemLink({
  link,
  onHome,
  viewId,
}: {
  link: SidebarLink;
  onHome: boolean;
  viewId: string | null;
}) {
  if (link.kind === "tag") {
    return (
      <NavLink
        href={`/?view=${encodeURIComponent(link.id)}`}
        active={onHome && viewId === link.id}
        icon={Tag}
      >
        {link.label ?? link.value}
      </NavLink>
    );
  }
  const category = CATEGORIES.find((item) => item.type === link.value);
  if (!category) return null;
  return (
    <NavLink
      href={`/?view=${encodeURIComponent(link.id)}`}
      active={onHome && viewId === link.id}
      icon={category.icon}
    >
      {link.label ?? category.label}
    </NavLink>
  );
}

function NavLink({
  href,
  active,
  icon: Icon,
  children,
}: {
  href: string;
  active: boolean;
  icon: LucideIcon;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      className={cn(
        "flex min-h-11 items-center gap-2.5 rounded-md px-3 py-2 text-sm font-medium transition-colors md:min-h-9",
        active
          ? "bg-primary/10 text-primary"
          : "text-text-secondary hover:bg-surface-2 hover:text-foreground",
      )}
    >
      <Icon className="h-4 w-4 shrink-0" strokeWidth={1.75} />
      {children}
    </Link>
  );
}

export function SidebarNav() {
  const { lock, signOut, state } = useVault();
  const { layout } = useSidebarLayout();
  const [editing, setEditing] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [profileName, setProfileName] = useState("");
  const [profileEmail, setProfileEmail] = useState("");
  const [closedGroups, setClosedGroups] = useState<string[]>(() => {
    if (typeof window === "undefined") return [];
    try {
      const stored = JSON.parse(
        localStorage.getItem("kryvex-closed-sidebar-groups") ?? "[]",
      ) as unknown;
      return Array.isArray(stored)
        ? stored.filter((id): id is string => typeof id === "string")
        : [];
    } catch {
      return [];
    }
  });
  function toggleGroup(id: string) {
    setClosedGroups((current) => {
      const next = current.includes(id)
        ? current.filter((value) => value !== id)
        : [...current, id];
      try {
        localStorage.setItem(
          "kryvex-closed-sidebar-groups",
          JSON.stringify(next),
        );
      } catch {
        /* local state still works */
      }
      return next;
    });
  }
  const uid = state.status === "UNLOCKED" ? state.user.uid : null;
  const vaultKey =
    state.status === "UNLOCKED" ? state.vaultEncryptionKey : null;
  useEffect(() => {
    if (!uid || !vaultKey) return;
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
          if (typeof profile.email === "string") setProfileEmail(profile.email);
          if (!profile.personalDetails) {
            setProfileName("");
            return;
          }
          const raw = decryptBytes(
            vaultKey,
            encryptedEnvelopeSchema.parse(profile.personalDetails),
          );
          const details = JSON.parse(new TextDecoder().decode(raw)) as {
            name?: unknown;
          };
          setProfileName(typeof details.name === "string" ? details.name : "");
        } catch {
          setProfileName("");
        }
      },
      () => setProfileName(""),
    );
  }, [uid, vaultKey]);
  const displayName =
    (uid && profileName) ||
    (state.status === "UNLOCKED"
      ? ((profileEmail || state.user.email).split("@")[0] ?? "Account")
      : "Account");
  const displayEmail =
    state.status === "UNLOCKED" ? profileEmail || state.user.email : "";
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const onHome = pathname === "/";
  const favoritesOnly = searchParams.get("favorites") === "true";
  const typeFilter = searchParams.get("type");
  const viewId = searchParams.get("view");

  return (
    <>
      <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto">
        <div className="flex flex-col gap-1">
          <NavLink
            href="/"
            active={onHome && !favoritesOnly && !typeFilter && !viewId}
            icon={Layers}
          >
            All Items
          </NavLink>
          <NavLink
            href="/?favorites=true"
            active={onHome && favoritesOnly && !viewId}
            icon={Star}
          >
            Favorites
          </NavLink>
        </div>

        {editing ? (
          <InlineSidebarEditor onDone={() => setEditing(false)} />
        ) : (
          <div className="flex flex-col gap-1">
            <div className="flex items-center justify-between px-3 pb-1 text-xs font-medium uppercase tracking-wide text-text-muted">
              <span>Quick access</span>
              <button
                type="button"
                aria-label="Edit sidebar"
                title="Edit sidebar"
                onClick={() => setEditing(true)}
                className="rounded p-1 hover:bg-surface-2 hover:text-foreground"
              >
                <Pencil className="h-3.5 w-3.5" />
              </button>
            </div>
            {layout.links.map((link) => (
              <SidebarItemLink
                key={link.id}
                link={link}
                onHome={onHome}
                viewId={viewId}
              />
            ))}
          </div>
        )}

        {!editing &&
          layout.groups.map((group) => (
            <div key={group.id} className="flex flex-col gap-1">
              <button
                type="button"
                onClick={() => toggleGroup(group.id)}
                aria-expanded={!closedGroups.includes(group.id)}
                className="flex items-center gap-1 px-3 pb-1 text-left text-xs font-medium uppercase tracking-wide text-text-muted hover:text-foreground"
              >
                {closedGroups.includes(group.id) ? (
                  <ChevronRight className="h-3.5 w-3.5" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5" />
                )}
                {group.name}
              </button>
              {!closedGroups.includes(group.id) &&
                group.links.map((link) => (
                  <SidebarItemLink
                    key={link.id}
                    link={link}
                    onHome={onHome}
                    viewId={viewId}
                  />
                ))}
            </div>
          ))}
      </div>
      <div className="flex min-w-0 shrink-0 flex-col gap-1 border-t border-border pt-3">
        <NavLink
          href="/generator"
          active={pathname.startsWith("/generator")}
          icon={Wand2}
        >
          Generator
        </NavLink>
        <button
          type="button"
          onClick={() => lock("manual")}
          className="flex min-h-11 items-center gap-2.5 rounded-md px-3 py-2 text-sm font-medium text-text-secondary transition-colors hover:bg-surface-2 hover:text-foreground md:min-h-9"
        >
          <Lock className="h-4 w-4 shrink-0" strokeWidth={1.75} />
          Lock Vault
        </button>
        <FloatingMenu
          open={profileOpen}
          onOpenChange={setProfileOpen}
          placement="top"
          width={224}
          fullWidth
          label="Account actions"
          trigger={
            <button
              type="button"
              aria-label="Account menu"
              aria-haspopup="menu"
              aria-expanded={profileOpen}
              onClick={() => setProfileOpen(!profileOpen)}
              className="flex min-h-11 w-full min-w-0 items-center gap-2.5 rounded-md px-3 py-2 text-left text-sm text-foreground hover:bg-surface-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">
                {displayName.slice(0, 1).toUpperCase()}
              </span>
              <span className="flex min-w-0 flex-1 flex-col text-left leading-tight">
                <span className="truncate font-medium">{displayName}</span>
                <span className="truncate text-xs text-text-muted">
                  {displayEmail}
                </span>
              </span>
            </button>
          }
        >
          <Link
            role="menuitem"
            href="/profile"
            onClick={() => setProfileOpen(false)}
            className={FLOATING_MENU_ITEM}
          >
            <User className="h-4 w-4 text-text-secondary" />
            Profile
          </Link>
          <Link
            role="menuitem"
            href="/settings"
            onClick={() => setProfileOpen(false)}
            className={FLOATING_MENU_ITEM}
          >
            <SettingsIcon className="h-4 w-4 text-text-secondary" />
            Settings
          </Link>
          <button
            type="button"
            role="menuitem"
            onClick={() => void signOut()}
            className={cn(
              FLOATING_MENU_ITEM,
              "text-destructive hover:bg-destructive/10",
            )}
          >
            <LogOut className="h-4 w-4" />
            Log out
          </button>
        </FloatingMenu>
      </div>
    </>
  );
}

export function Sidebar() {
  return (
    <aside className="vault-sidebar sticky top-0 hidden h-dvh w-64 shrink-0 flex-col gap-6 border-r border-border px-4 py-6 md:flex">
      <div className="px-1">
        <Logo markSize={28} />
      </div>
      <nav className="flex min-h-0 flex-1 flex-col gap-6">
        <SidebarNav />
      </nav>
    </aside>
  );
}
