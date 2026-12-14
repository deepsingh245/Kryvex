"use client";

import { ExternalLink, MoreHorizontal, Pencil, Pin, Star } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import {
  cn,
  getItemTypeIcon,
  IconButton,
  iconButtonClasses,
  ITEM_TYPE_LABELS,
} from "@kryvex/ui";
import type { DecryptedVaultItem } from "@kryvex/vault";
import { ITEM_TILE_CLASS } from "./itemTypeStyle";

/**
 * Non-secret context line under an item's title. Never a password, key,
 * PIN or card number — only what's safe to show on a list at a glance.
 */
export function itemSubtitle(item: DecryptedVaultItem): string | undefined {
  if (item.decryptFailed) return undefined;
  const c = item.content;
  switch (c.type) {
    case "login":
      return c.username || c.websites[0] || undefined;
    case "email":
      return c.email || undefined;
    case "identity":
      return c.fullName || c.email || undefined;
    case "card":
      return c.cardholderName || c.brand || undefined;
    case "apiKey":
    case "recoveryCodes":
      return c.service || undefined;
    default:
      return undefined;
  }
}

export function ItemTile({
  item,
  size = "md",
}: {
  item: Pick<DecryptedVaultItem, "type">;
  size?: "md" | "lg";
}) {
  // getItemTypeIcon is a pure lookup over module-level Lucide components.
  const Icon = getItemTypeIcon(item.type);
  return (
    <span
      className={cn(
        "flex shrink-0 items-center justify-center rounded-lg",
        size === "lg" ? "h-12 w-12" : "h-10 w-10",
        ITEM_TILE_CLASS,
      )}
    >
      {/* eslint-disable-next-line react-hooks/static-components */}
      <Icon
        className={size === "lg" ? "h-5 w-5" : "h-4.5 w-4.5"}
        strokeWidth={1.75}
      />
    </span>
  );
}

export function FavoriteButton({
  favorite,
  onToggle,
  size = "sm",
}: {
  favorite: boolean;
  onToggle: () => void;
  size?: "sm" | "md";
}) {
  return (
    <IconButton
      size={size}
      onClick={onToggle}
      aria-label={favorite ? "Unfavorite" : "Favorite"}
      aria-pressed={favorite}
      className={cn(favorite && "text-warning hover:text-warning")}
    >
      <Star
        className="h-4.5 w-4.5"
        strokeWidth={1.75}
        fill={favorite ? "currentColor" : "none"}
      />
    </IconButton>
  );
}

/** "…" menu with Edit / Open for a list row. Closes on outside tap or Esc. */
function ItemActionsMenu({
  item,
  title,
  onTogglePin,
}: {
  item: DecryptedVaultItem;
  title: string;
  onTogglePin?: (() => void) | undefined;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function onPointerDown(e: PointerEvent) {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const menuItem =
    "flex min-h-11 items-center gap-2.5 rounded-md px-3 text-sm font-medium text-foreground transition-colors hover:bg-surface-2 focus-visible:bg-surface-2 focus-visible:outline-none";

  return (
    <div ref={rootRef} className="relative">
      <IconButton
        size="sm"
        aria-label={`More actions for ${title}`}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        <MoreHorizontal className="h-4.5 w-4.5" strokeWidth={1.75} />
      </IconButton>
      {open && (
        <div
          role="menu"
          aria-label={`Actions for ${title}`}
          className="absolute right-0 top-full z-20 mt-1 w-44 origin-top-right rounded-lg border border-border bg-card p-1 shadow-lg transition-[opacity,transform] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] starting:scale-95 starting:opacity-0"
        >
          {!item.decryptFailed && (
            <button
              role="menuitem"
              type="button"
              className={menuItem}
              onClick={() => {
                onTogglePin?.();
                setOpen(false);
              }}
            >
              <Pin className="h-4 w-4 text-text-secondary" strokeWidth={1.75} />
              {item.content.pinned ? "Unpin" : "Pin to top"}
            </button>
          )}
          {!item.decryptFailed && (
            <Link
              role="menuitem"
              href={`/item/${item.id}/edit`}
              className={menuItem}
            >
              <Pencil
                className="h-4 w-4 text-text-secondary"
                strokeWidth={1.75}
              />
              Edit
            </Link>
          )}
          <Link role="menuitem" href={`/item/${item.id}`} className={menuItem}>
            <ExternalLink
              className="h-4 w-4 text-text-secondary"
              strokeWidth={1.75}
            />
            Open
          </Link>
        </div>
      )}
    </div>
  );
}

/**
 * The top of an item row/card: tile, title, subtitle, type label and the
 * trailing actions. Tapping the title area opens the item; the trailing
 * actions are separate targets so "open" and "edit" never get confused.
 * `actions="edit"` shows a direct pencil (All-at-once cards);
 * `actions="menu"` a "…" menu with Edit/Open (One-by-one rows).
 */
export function ItemRowHeader({
  item,
  onToggleFavorite,
  onTogglePin,
  actions,
  showSubtitle = true,
}: {
  item: DecryptedVaultItem;
  onToggleFavorite: () => void;
  onTogglePin?: (() => void) | undefined;
  actions: "edit" | "menu";
  /** Off when the same value is already shown as a field below. */
  showSubtitle?: boolean;
}) {
  const title = item.decryptFailed ? "Unable to decrypt" : item.content.title;
  const subtitle = showSubtitle ? itemSubtitle(item) : undefined;

  return (
    <div className="flex items-center gap-3">
      <Link
        href={`/item/${item.id}`}
        className="-m-1 flex min-w-0 flex-1 items-center gap-3 rounded-lg p-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <ItemTile item={item} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium text-foreground">
            {title}
          </span>
          {subtitle && (
            <span className="block truncate text-xs text-text-secondary">
              {subtitle}
            </span>
          )}
        </span>
      </Link>
      <div className="flex shrink-0 flex-col items-end">
        <span className="pr-1 text-[10px] font-semibold uppercase tracking-wider text-text-muted">
          {ITEM_TYPE_LABELS[item.type]}
        </span>
        <div className="flex items-center">
          <FavoriteButton
            favorite={item.favorite}
            onToggle={onToggleFavorite}
          />
          {!item.decryptFailed && onTogglePin && actions === "edit" && (
            <IconButton
              size="sm"
              onClick={onTogglePin}
              aria-label={item.content.pinned ? "Unpin" : "Pin to top"}
              aria-pressed={item.content.pinned === true}
            >
              <Pin
                className="h-4 w-4"
                fill={item.content.pinned ? "currentColor" : "none"}
              />
            </IconButton>
          )}
          {actions === "edit" ? (
            !item.decryptFailed && (
              <Link
                href={`/item/${item.id}/edit`}
                aria-label={`Edit ${title}`}
                className={iconButtonClasses("ghost", "sm")}
              >
                <Pencil className="h-4 w-4" strokeWidth={1.75} />
              </Link>
            )
          ) : (
            <ItemActionsMenu
              item={item}
              title={title}
              onTogglePin={onTogglePin}
            />
          )}
        </div>
      </div>
    </div>
  );
}
