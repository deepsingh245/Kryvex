"use client";

import { useEffect, useRef, useState } from "react";
import {
  Check,
  Copy,
  KeyRound,
  MoreHorizontal,
  Pin,
  Star,
  Trash2,
  User,
} from "lucide-react";
import { cn, getItemTypeIcon } from "@kryvex/ui";
import type { DecryptedVaultItem } from "@kryvex/vault";
import {
  formatUpdated,
  getCopyablePassword,
  getCopyableUsername,
  getItemHost,
  getItemSubtitle,
} from "./itemMeta";
import { useCopyToClipboard } from "./useCopyToClipboard";

interface CredentialTableProps {
  items: DecryptedVaultItem[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onToggleFavorite: (id: string) => void;
  onTogglePin?: ((id: string) => void) | undefined;
  onRequestDelete?: ((id: string) => void) | undefined;
  clipboardClearSeconds?: number | undefined;
}

const ACTION_BUTTON =
  "flex h-8 w-8 items-center justify-center rounded-md text-text-muted transition-colors hover:bg-surface-2 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

const MENU_ITEM =
  "flex min-h-10 w-full items-center gap-2.5 rounded-md px-3 text-left text-sm text-foreground transition-colors hover:bg-surface-2 focus-visible:bg-surface-2 focus-visible:outline-none";

function ItemIcon({ type }: { type: DecryptedVaultItem["type"] }) {
  const Icon = getItemTypeIcon(type);
  return (
    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
      {/* eslint-disable-next-line react-hooks/static-components */}
      <Icon className="h-4 w-4" strokeWidth={1.75} />
    </span>
  );
}

function CredentialActions({
  item,
  title,
  username,
  password,
  copiedKey,
  copy,
  onTogglePin,
  onToggleFavorite,
  onRequestDelete,
}: {
  item: DecryptedVaultItem;
  title: string;
  username: string | null;
  password: string | null;
  copiedKey: string | null;
  copy: (key: string, value: string) => Promise<void>;
  onTogglePin?: ((id: string) => void) | undefined;
  onToggleFavorite: (id: string) => void;
  onRequestDelete?: ((id: string) => void) | undefined;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: PointerEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <div
      ref={rootRef}
      className="relative"
      onClick={(event) => event.stopPropagation()}
    >
      <button
        type="button"
        aria-label={`More actions for ${title}`}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className={ACTION_BUTTON}
      >
        {copiedKey === `u:${item.id}` || copiedKey === `p:${item.id}` ? (
          <Check className="h-4 w-4 text-success" />
        ) : (
          <MoreHorizontal className="h-4 w-4" />
        )}
      </button>
      {open && (
        <div
          role="menu"
          aria-label={`Actions for ${title}`}
          className="absolute right-0 top-full z-20 mt-1 w-48 rounded-lg border border-border bg-card p-1 shadow-lg"
        >
          {!item.decryptFailed && onTogglePin && (
            <button
              type="button"
              role="menuitem"
              className={MENU_ITEM}
              onClick={() => {
                onTogglePin(item.id);
                setOpen(false);
              }}
            >
              <Pin className="h-4 w-4 text-text-secondary" />
              {item.content.pinned ? "Unpin" : "Pin to top"}
            </button>
          )}
          {username && (
            <button
              type="button"
              role="menuitem"
              className={MENU_ITEM}
              onClick={() => {
                void copy(`u:${item.id}`, username);
                setOpen(false);
              }}
            >
              <User className="h-4 w-4 text-text-secondary" />
              Copy username
            </button>
          )}
          {password && (
            <button
              type="button"
              role="menuitem"
              className={MENU_ITEM}
              onClick={() => {
                void copy(`p:${item.id}`, password);
                setOpen(false);
              }}
            >
              <KeyRound className="h-4 w-4 text-text-secondary" />
              Copy password
            </button>
          )}
          <button
            type="button"
            role="menuitem"
            className={MENU_ITEM}
            onClick={() => {
              onToggleFavorite(item.id);
              setOpen(false);
            }}
          >
            <Star className="h-4 w-4 text-text-secondary" />
            {item.favorite ? "Unfavorite" : "Favorite"}
          </button>
          {onRequestDelete && (
            <button
              type="button"
              role="menuitem"
              className={cn(MENU_ITEM, "text-destructive")}
              onClick={() => {
                onRequestDelete(item.id);
                setOpen(false);
              }}
            >
              <Trash2 className="h-4 w-4" />
              Delete
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * Desktop/tablet credential table. Passwords are never rendered here — the
 * quick action copies straight to the clipboard (auto-cleared) and the detail
 * pane reveals them behind SecretField's masked-by-default control.
 */
export function CredentialTable({
  items,
  selectedId,
  onSelect,
  onToggleFavorite,
  onTogglePin,
  onRequestDelete,
  clipboardClearSeconds,
}: CredentialTableProps) {
  const { copy, copiedKey } = useCopyToClipboard(clipboardClearSeconds);

  return (
    <div className="rounded-2xl border border-border bg-card shadow-sm">
      <table className="w-full table-fixed border-collapse text-left text-sm">
        <thead>
          <tr className="border-b border-border bg-surface-2/60 text-xs uppercase tracking-wide text-text-muted">
            <th scope="col" className="px-4 py-3 font-medium">
              Name
            </th>
            <th
              scope="col"
              className="hidden w-48 px-3 py-3 font-medium xl:table-cell"
            >
              Website
            </th>
            <th
              scope="col"
              className="hidden w-28 px-3 py-3 font-medium lg:table-cell"
            >
              Updated
            </th>
            <th scope="col" className="w-14 px-3 py-3 text-right">
              <span className="sr-only">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {items.map((item) => {
            const selected = item.id === selectedId;
            const title = item.decryptFailed
              ? "Unable to decrypt"
              : item.content.title;
            const username = getCopyableUsername(item);
            const password = getCopyablePassword(item);
            return (
              <tr
                key={item.id}
                aria-selected={selected}
                onClick={() => onSelect(item.id)}
                className={cn(
                  "group cursor-pointer transition-colors",
                  selected ? "bg-primary/10" : "hover:bg-surface-2/60",
                )}
              >
                <td className="px-4 py-2.5">
                  <div className="flex min-w-0 items-center gap-3">
                    <ItemIcon type={item.type} />
                    <div className="min-w-0">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelect(item.id);
                        }}
                        className="block max-w-full truncate rounded font-medium text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        {title}
                      </button>
                      <p className="truncate text-xs text-text-secondary">
                        {getItemSubtitle(item)}
                      </p>
                    </div>
                  </div>
                </td>
                <td className="hidden truncate px-3 py-2.5 text-text-secondary xl:table-cell">
                  {getItemHost(item) ?? "—"}
                </td>
                <td className="hidden px-3 py-2.5 text-xs text-text-muted lg:table-cell">
                  {formatUpdated(item.updatedAt)}
                </td>
                <td className="px-3 py-2.5">
                  <div className="flex items-center justify-end gap-0.5">
                    <CredentialActions
                      item={item}
                      title={title}
                      username={username}
                      password={password}
                      copiedKey={copiedKey}
                      copy={copy}
                      onTogglePin={onTogglePin}
                      onToggleFavorite={onToggleFavorite}
                      onRequestDelete={onRequestDelete}
                    />
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="flex items-center gap-1.5 border-t border-border px-4 py-2 text-xs text-text-muted">
        <Copy className="h-3 w-3" aria-hidden="true" />
        Copied values are cleared from your clipboard automatically.
      </p>
    </div>
  );
}
