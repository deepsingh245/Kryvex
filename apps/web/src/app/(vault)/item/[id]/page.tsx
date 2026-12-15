"use client";

import { Calendar, Pencil, Pin, RefreshCw, Trash2 } from "lucide-react";
import { useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { secureLogger } from "@kryvex/security";
import { Button, buttonVariants, Dialog, ItemTypeBadge } from "@kryvex/ui";
import { BackLink } from "@/components/layout/BackLink";
import { formatItemDate } from "@/components/vault/dashboard/itemMeta";
import { ItemDetailBody } from "@/components/vault/ItemDetailBody";
import { FavoriteButton, ItemTile } from "@/components/vault/ItemRow";
import { useVaultItems } from "@/hooks/useVaultItems";
import { useVault } from "@/providers/VaultProvider";

// Gating (SIGNED_OUT/AUTHENTICATED_LOCKED redirects) now lives once in
// ../../layout.tsx, shared by every route in this group.
export default function ItemDetailPage() {
  const { settings } = useVault();
  const router = useRouter();
  const params = useParams<{ id: string }>();
  const { items, loading, toggleFavorite, togglePin, softDeleteItem } =
    useVaultItems();
  const [deleting, setDeleting] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (loading) {
    return (
      <main className="flex flex-1 flex-col items-center justify-center p-8">
        <p className="text-sm text-text-secondary">Loading…</p>
      </main>
    );
  }

  const item = items.find((i) => i.id === params.id);

  if (!item) {
    return (
      <main className="flex flex-1 flex-col items-center justify-center gap-4 p-8">
        <p className="text-sm text-text-secondary">Item not found.</p>
        <Link href="/" className="text-sm text-primary underline">
          Back to vault
        </Link>
      </main>
    );
  }

  async function handleDelete() {
    setDeleting(true);
    try {
      await softDeleteItem(item!.id);
      router.push("/");
    } catch (err) {
      secureLogger.error("Failed to delete item");
      setError(err instanceof Error ? err.message : "Failed to delete item.");
    } finally {
      setDeleting(false);
      setConfirmOpen(false);
    }
  }

  const created = formatItemDate(item.createdAt);
  const updated = formatItemDate(item.updatedAt);

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-4 pt-5 pb-6 sm:px-8 sm:py-8 lg:px-10">
      <div className="flex items-center justify-between gap-3">
        <BackLink href="/" label="Back to vault" />
        {!item.decryptFailed && (
          <Link
            href={`/item/${item.id}/edit`}
            className={buttonVariants({ variant: "secondary", size: "sm" })}
          >
            <Pencil className="h-4 w-4" strokeWidth={1.75} />
            Edit
          </Link>
        )}
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_240px] lg:items-start xl:grid-cols-[minmax(0,1fr)_280px]">
        <section className="min-w-0 space-y-5 lg:rounded-2xl lg:border lg:border-border lg:bg-card lg:p-6 lg:shadow-sm">
          <div className="flex items-center gap-3">
            <ItemTile item={item} size="lg" />
            <div className="min-w-0 flex-1">
              <h1 className="truncate text-xl font-semibold text-foreground lg:text-2xl">
                {item.decryptFailed ? "Unable to decrypt" : item.content.title}
              </h1>
              <div className="mt-1">
                <ItemTypeBadge type={item.type} />
              </div>
            </div>
            <FavoriteButton
              size="md"
              favorite={item.favorite}
              onToggle={() => void toggleFavorite(item.id)}
            />
            {!item.decryptFailed && (
              <Button
                variant="ghost"
                onClick={() => void togglePin(item.id)}
                aria-label={item.content.pinned ? "Unpin" : "Pin to top"}
              >
                <Pin
                  className="h-4 w-4"
                  fill={item.content.pinned ? "currentColor" : "none"}
                />
              </Button>
            )}
          </div>
          <ItemDetailBody
            item={item}
            clipboardClearSeconds={settings?.clipboardClearSeconds}
            wide
          />
        </section>

        <aside className="flex flex-col gap-4 lg:rounded-2xl lg:border lg:border-border lg:bg-card lg:p-5 lg:shadow-sm">
          {(created || updated) && (
            <dl className="grid grid-cols-[auto_1fr] items-center gap-x-4 gap-y-2.5 border-t border-border pt-4 text-sm lg:grid-cols-1 lg:gap-y-1 lg:border-0 lg:pt-0">
              {created && (
                <>
                  <dt className="flex items-center gap-2 text-text-secondary">
                    <Calendar className="h-4 w-4" strokeWidth={1.75} />
                    Created
                  </dt>
                  <dd className="text-foreground">{created}</dd>
                </>
              )}
              {updated && (
                <>
                  <dt className="flex items-center gap-2 text-text-secondary">
                    <RefreshCw className="h-4 w-4" strokeWidth={1.75} />
                    Updated
                  </dt>
                  <dd className="text-foreground">{updated}</dd>
                </>
              )}
            </dl>
          )}
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <div className="border-t border-border pt-4">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              className="border-destructive/50 text-destructive hover:border-destructive hover:bg-destructive/10"
              onClick={() => setConfirmOpen(true)}
            >
              <Trash2 className="h-4 w-4" strokeWidth={1.75} />
              Delete
            </Button>
          </div>
        </aside>
      </div>

      <Dialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title="Delete this item?"
        description="This cannot be undone from this device."
      >
        <div className="flex justify-end gap-2">
          <Button
            type="button"
            variant="secondary"
            onClick={() => setConfirmOpen(false)}
            disabled={deleting}
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant="destructive"
            onClick={() => void handleDelete()}
            disabled={deleting}
          >
            <Trash2 className="h-4 w-4" strokeWidth={1.75} />
            {deleting ? "Deleting…" : "Delete"}
          </Button>
        </div>
      </Dialog>
    </main>
  );
}
