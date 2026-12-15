"use client";

import { ChevronRight, ShieldCheck } from "lucide-react";
import { useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { secureLogger } from "@kryvex/security";
import type { ItemContent } from "@kryvex/types";
import {
  getItemTypeIcon,
  ITEM_TYPE_LABELS,
  ItemForm,
  ItemTypeBadge,
} from "@kryvex/ui";
import { BackLink } from "@/components/layout/BackLink";
import { formatItemDate } from "@/components/vault/dashboard/itemMeta";
import { ItemTile } from "@/components/vault/ItemRow";
import { useIsDesktopUp } from "@/hooks/useMediaQuery";
import { useVaultItems } from "@/hooks/useVaultItems";
import { useVault } from "@/providers/VaultProvider";

// Gating (SIGNED_OUT/AUTHENTICATED_LOCKED redirects) now lives once in
// ../../layout.tsx, shared by every route in this group.
export default function EditItemPage() {
  const { settings } = useVault();
  const router = useRouter();
  const params = useParams<{ id: string }>();
  const { items, loading, updateItem } = useVaultItems();
  // lg and up get a real desktop layout; phones/tablets keep the stacked form.
  const isDesktop = useIsDesktopUp();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (loading) {
    return (
      <main className="flex flex-1 flex-col items-center justify-center p-8">
        <p className="text-sm text-text-secondary">Loading…</p>
      </main>
    );
  }

  const item = items.find((i) => i.id === params.id);

  if (!item || item.decryptFailed) {
    return (
      <main className="flex flex-1 flex-col items-center justify-center gap-4 p-8">
        <p className="text-sm text-text-secondary">
          {item
            ? "This item cannot be edited (unable to decrypt)."
            : "Item not found."}
        </p>
        <Link href="/" className="text-sm text-primary underline">
          Back to vault
        </Link>
      </main>
    );
  }

  async function handleSubmit(content: ItemContent) {
    setError(null);
    setSubmitting(true);
    try {
      await updateItem(item!.id, content);
      router.push(`/item/${item!.id}`);
    } catch (err) {
      secureLogger.error("Failed to update item");
      setError(err instanceof Error ? err.message : "Failed to save item.");
    } finally {
      setSubmitting(false);
    }
  }

  // getItemTypeIcon is a pure lookup over module-level Lucide components.
  const Icon = getItemTypeIcon(item.type);
  const title = item.content.title || "Untitled";
  const formProps = {
    type: item.type,
    existingTags: [
      ...new Set(
        items.flatMap((entry) =>
          !entry.deleted && !entry.decryptFailed ? entry.content.tags : [],
        ),
      ),
    ].sort((a, b) => a.localeCompare(b)),
    initialContent: item.content,
    onSubmit: (content: ItemContent) => void handleSubmit(content),
    onCancel: () => router.push(`/item/${item.id}`),
    submitting,
    submitError: error,
    clipboardClearSeconds: settings?.clipboardClearSeconds,
  };

  if (isDesktop) {
    const created = formatItemDate(item.createdAt);
    const updated = formatItemDate(item.updatedAt);
    return (
      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-8 py-8">
        <header className="flex flex-col gap-2 border-b border-border pb-5">
          <nav
            aria-label="Breadcrumb"
            className="flex min-w-0 items-center gap-1.5 text-sm text-text-secondary"
          >
            <Link href="/" className="transition-colors hover:text-foreground">
              Vault
            </Link>
            <ChevronRight className="h-3.5 w-3.5 shrink-0" aria-hidden />
            <Link
              href={`/item/${item.id}`}
              className="max-w-[32ch] truncate transition-colors hover:text-foreground"
            >
              {title}
            </Link>
            <ChevronRight className="h-3.5 w-3.5 shrink-0" aria-hidden />
            <span aria-current="page" className="text-foreground">
              Edit
            </span>
          </nav>
          <h1 className="text-2xl font-semibold text-foreground">
            Edit {ITEM_TYPE_LABELS[item.type]}
          </h1>
        </header>

        <ItemForm
          {...formProps}
          layout="desktop"
          aside={
            <div className="flex flex-col gap-4 rounded-lg border border-border bg-card p-4">
              <div className="flex items-center gap-3">
                <ItemTile item={item} />
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-foreground">
                    {title}
                  </p>
                  <div className="mt-1">
                    <ItemTypeBadge type={item.type} />
                  </div>
                </div>
              </div>
              {(created || updated) && (
                <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 border-t border-border pt-3 text-xs">
                  {created && (
                    <>
                      <dt className="text-text-muted">Created</dt>
                      <dd className="text-text-secondary">{created}</dd>
                    </>
                  )}
                  {updated && (
                    <>
                      <dt className="text-text-muted">Updated</dt>
                      <dd className="text-text-secondary">{updated}</dd>
                    </>
                  )}
                </dl>
              )}
              <p className="flex gap-2 border-t border-border pt-3 text-xs text-text-secondary">
                <ShieldCheck
                  className="mt-px h-3.5 w-3.5 shrink-0 text-success"
                  aria-hidden
                />
                Changes are encrypted on this device before they sync.
              </p>
            </div>
          }
        />
      </main>
    );
  }

  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-5 px-4 py-6 sm:px-8 sm:py-8">
      <BackLink href={`/item/${item.id}`} label="Back to item" />
      <header className="flex items-center gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
          {/* eslint-disable-next-line react-hooks/static-components */}
          <Icon className="h-5 w-5" strokeWidth={1.75} />
        </span>
        <div className="min-w-0">
          <p className="text-xs font-medium uppercase tracking-wide text-text-muted">
            Edit {ITEM_TYPE_LABELS[item.type]}
          </p>
          <h1 className="truncate text-xl font-semibold text-foreground">
            {title}
          </h1>
        </div>
      </header>
      <ItemForm {...formProps} />
    </main>
  );
}
