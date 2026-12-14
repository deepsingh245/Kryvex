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
  Settings as SettingsIcon,
  Shield,
  Star,
  StickyNote,
  Tag,
  User,
  Wand2,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { cn } from "@kryvex/ui";
import type { SidebarLink } from "@kryvex/vault";
import { Logo } from "@/components/brand/Logo";
import { useSidebarLayout } from "@/hooks/useSidebarLayout";
import { useVault } from "@/providers/VaultProvider";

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
  typeFilter,
  viewId,
}: {
  link: SidebarLink;
  onHome: boolean;
  typeFilter: string | null;
  viewId: string | null;
}) {
  if (link.kind === "tag") {
    return (
      <NavLink
        href={`/?view=${encodeURIComponent(link.id)}`}
        active={onHome && viewId === link.id}
        icon={Tag}
      >
        {link.value}
      </NavLink>
    );
  }
  const category = CATEGORIES.find((item) => item.type === link.value);
  if (!category) return null;
  return (
    <NavLink
      href={`/?type=${category.type}`}
      active={onHome && !viewId && typeFilter === category.type}
      icon={category.icon}
    >
      {category.label}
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
  const { lock, signOut } = useVault();
  const { layout } = useSidebarLayout();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const onHome = pathname === "/";
  const favoritesOnly = searchParams.get("favorites") === "true";
  const typeFilter = searchParams.get("type");
  const viewId = searchParams.get("view");

  return (
    <>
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

      <div className="flex flex-col gap-1">
        <p className="px-3 pb-1 text-xs font-medium uppercase tracking-wide text-text-muted">
          Quick access
        </p>
        {layout.links.map((link) => (
          <SidebarItemLink
            key={link.id}
            link={link}
            onHome={onHome}
            typeFilter={typeFilter}
            viewId={viewId}
          />
        ))}
      </div>

      {layout.groups.map((group) => (
        <div key={group.id} className="flex flex-col gap-1">
          <p className="px-3 pb-1 text-xs font-medium uppercase tracking-wide text-text-muted">
            {group.name}
          </p>
          {group.links.map((link) => (
            <SidebarItemLink
              key={link.id}
              link={link}
              onHome={onHome}
              typeFilter={typeFilter}
              viewId={viewId}
            />
          ))}
        </div>
      ))}

      <div className="mt-auto flex flex-col gap-1 border-t border-border pt-3">
        <NavLink
          href="/sidebar"
          active={pathname.startsWith("/sidebar")}
          icon={Layers}
        >
          Customize sidebar
        </NavLink>
        <NavLink
          href="/settings"
          active={pathname.startsWith("/settings")}
          icon={SettingsIcon}
        >
          Settings
        </NavLink>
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
        <button
          type="button"
          onClick={() => void signOut()}
          className="flex min-h-11 items-center gap-2.5 rounded-md px-3 py-2 text-sm font-medium text-destructive transition-colors hover:bg-destructive/10 md:min-h-9"
        >
          <LogOut className="h-4 w-4 shrink-0" strokeWidth={1.75} />
          Log out
        </button>
      </div>
    </>
  );
}

export function Sidebar() {
  return (
    <aside className="vault-sidebar hidden w-64 shrink-0 flex-col gap-6 border-r border-border px-4 py-6 md:flex">
      <div className="px-1">
        <Logo markSize={28} />
      </div>
      <nav className="flex flex-1 flex-col gap-6">
        <SidebarNav />
      </nav>
    </aside>
  );
}
