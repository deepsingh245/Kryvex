"use client";

import { SlidersHorizontal, Vault as VaultIcon, X } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import {
  Alert,
  cn,
  EmptyState,
  IconButton,
  SearchInput,
  SegmentedControl,
  Sheet,
  Skeleton,
} from "@kryvex/ui";
import {
  isPasswordReminderDue,
  selectVisibleItems,
  sortPinnedItems,
} from "@kryvex/vault";
import { PageHero } from "@/components/layout/PageHero";
import { VaultDashboard } from "@/components/vault/dashboard/VaultDashboard";
import { useIsTabletUp } from "@/hooks/useMediaQuery";
import { ItemCard } from "@/components/vault/ItemCard";
import { PasswordReminderNotice } from "@/components/vault/PasswordReminderNotice";
import {
  AddMenu,
  SortMenu,
  type SortKey,
} from "@/components/vault/VaultActionMenus";
import { toDate } from "@/components/vault/dashboard/itemMeta";
import { TypeDenseList } from "@/components/vault/TypeDenseList";
import { useVaultItems } from "@/hooks/useVaultItems";
import { useSidebarLayout } from "@/hooks/useSidebarLayout";
import {
  useVaultViewPreference,
  type VaultView,
} from "@/hooks/useVaultViewPreference";
import { useVault } from "@/providers/VaultProvider";

const VIEW_OPTIONS: readonly { value: VaultView; label: string }[] = [
  { value: "dense", label: "All at once" },
  { value: "list", label: "One by one" },
];

const FILTER_CHIP =
  "flex min-h-10 items-center rounded-full border px-3.5 text-sm font-medium transition-colors";

const FILTER_LINKS: {
  label: string;
  href: string;
  active: (type: string | null, favorites: boolean) => boolean;
}[] = [
  { label: "All items", href: "/", active: (t, f) => !t && !f },
  { label: "Favorites", href: "/?favorites=true", active: (_t, f) => f },
  { label: "Logins", href: "/?type=login", active: (t) => t === "login" },
  { label: "Emails", href: "/?type=email", active: (t) => t === "email" },
  {
    label: "Secure Notes",
    href: "/?type=secureNote",
    active: (t) => t === "secureNote",
  },
  { label: "Cards", href: "/?type=card", active: (t) => t === "card" },
  {
    label: "Identities",
    href: "/?type=identity",
    active: (t) => t === "identity",
  },
  { label: "API Keys", href: "/?type=apiKey", active: (t) => t === "apiKey" },
  {
    label: "Recovery Codes",
    href: "/?type=recoveryCodes",
    active: (t) => t === "recoveryCodes",
  },
  {
    label: "Government IDs",
    href: "/?type=governmentId",
    active: (t) => t === "governmentId",
  },
  { label: "Files", href: "/?type=files", active: (t) => t === "files" },
];

const CATEGORY_HEADINGS: Record<string, string> = {
  login: "Logins",
  email: "Emails",
  secureNote: "Secure Notes",
  card: "Cards",
  identity: "Identities",
  apiKey: "API Keys",
  recoveryCodes: "Recovery Codes",
  files: "Files",
  governmentId: "Government IDs",
};

/**
 * Vault Home — renders the real item list (search/tag-filter/favorites via
 * @kryvex/vault's selectVisibleItems, an in-memory substring scan over
 * already-decrypted content — see docs/DATA_MODEL.md's search-index
 * decision). `favorites`/`type` come from the sidebar's nav links via the
 * URL (../layout.tsx renders the sidebar); `query`/tag pills stay local UI
 * state. Gating now lives once in ../layout.tsx.
 */
export default function Home() {
  const router = useRouter();
  const { settings } = useVault();
  const {
    items,
    loading,
    loadError,
    toggleFavorite,
    togglePin,
    softDeleteItem,
    conflicts,
  } = useVaultItems();
  const searchParams = useSearchParams();
  const { layout: sidebarLayout, loading: sidebarLoading } = useSidebarLayout();
  const favoritesOnly = searchParams.get("favorites") === "true";
  const viewId = searchParams.get("view");
  const savedLink = [
    ...sidebarLayout.links,
    ...sidebarLayout.groups.flatMap((group) => group.links),
  ].find((link) => link.id === viewId);
  const requestedType = searchParams.get("type");
  const typeFilter =
    requestedType === "all"
      ? null
      : (requestedType ??
        (savedLink?.kind === "category" ? savedLink.value : null));
  const savedTag = savedLink?.kind === "tag" ? savedLink.value : undefined;

  const isTabletUp = useIsTabletUp();

  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<SortKey>("recent");
  const [localTagFilter, setLocalTagFilter] = useState<string | undefined>();
  const tagFilter = savedTag ?? (viewId ? undefined : localTagFilter);
  const [filtersOpen, setFiltersOpen] = useState(false);
  function setTagFilter(tag: string | undefined) {
    setLocalTagFilter(tag);
    if (viewId) router.replace("/");
  }
  // Available for every category except the Files bucket (image/pdf/file
  // have nothing copyable inline). Persisted per device until the user
  // changes it — see useVaultViewPreference.
  const [view, setView] = useVaultViewPreference();
  const hasDenseView = typeFilter !== "files";

  const visible = useMemo(() => {
    if (viewId && sidebarLoading) return [];
    const base = selectVisibleItems(
      { items },
      { query, tagFilter, favoritesOnly },
    );
    const scoped =
      savedLink?.kind === "category"
        ? base.filter((item) =>
            savedLink.value === "files"
              ? ["image", "pdf", "file"].includes(item.type)
              : item.type === savedLink.value,
          )
        : base;
    if (!typeFilter) return sortPinnedItems(scoped);
    if (typeFilter === "files") {
      return sortPinnedItems(
        scoped.filter(
          (item) =>
            item.type === "image" ||
            item.type === "pdf" ||
            item.type === "file",
        ),
      );
    }
    return sortPinnedItems(scoped.filter((item) => item.type === typeFilter));
  }, [
    items,
    query,
    tagFilter,
    favoritesOnly,
    typeFilter,
    viewId,
    sidebarLoading,
    savedLink,
  ]);

  // Unfiltered, non-deleted items — the dashboard's summary counts.
  const allVisible = useMemo(() => selectVisibleItems({ items }, {}), [items]);
  const contextItems = useMemo(() => {
    if (savedLink?.kind === "tag") {
      return allVisible.filter(
        (item) =>
          !item.decryptFailed && item.content.tags.includes(savedLink.value),
      );
    }
    if (savedLink?.kind === "category") {
      return allVisible.filter((item) =>
        savedLink.value === "files"
          ? ["image", "pdf", "file"].includes(item.type)
          : item.type === savedLink.value,
      );
    }
    if (typeFilter && !favoritesOnly && !viewId) {
      return allVisible.filter((item) =>
        typeFilter === "files"
          ? ["image", "pdf", "file"].includes(item.type)
          : item.type === typeFilter,
      );
    }
    return allVisible;
  }, [allVisible, savedLink, typeFilter, favoritesOnly, viewId]);
  const reminderItems = useMemo(
    () =>
      settings?.passwordChangeRemindersEnabled
        ? allVisible.filter((item) => isPasswordReminderDue(item))
        : [],
    [allVisible, settings?.passwordChangeRemindersEnabled],
  );

  const allTags = useMemo(() => {
    const tags = new Set<string>();
    for (const item of contextItems) {
      if (!item.decryptFailed) {
        for (const tag of item.content.tags) tags.add(tag);
      }
    }
    return Array.from(tags).sort();
  }, [contextItems]);

  const heading =
    tagFilter && !typeFilter && !favoritesOnly
      ? (savedLink?.label ?? tagFilter)
      : favoritesOnly
        ? "Favorites"
        : typeFilter
          ? (savedLink?.label ?? CATEGORY_HEADINGS[typeFilter] ?? "Your vault")
          : "Your vault";

  // Tablet and desktop get the dashboard; below `md` the original
  // single-column list below is unchanged.
  if (isTabletUp) {
    return (
      <VaultDashboard
        heading={heading}
        allItems={allVisible}
        summaryItems={savedLink ? contextItems : allVisible}
        viewId={viewId}
        categoryType={
          savedLink?.kind === "category" ? savedLink.value : typeFilter
        }
        showSummaryTypes={!favoritesOnly}
        reminderItems={reminderItems}
        visible={visible}
        loading={loading || (Boolean(viewId) && sidebarLoading)}
        loadError={loadError}
        conflictCount={conflicts.length}
        query={query}
        onQueryChange={setQuery}
        tags={allTags}
        tagFilter={tagFilter}
        onTagFilterChange={setTagFilter}
        typeFilter={typeFilter}
        favoritesOnly={favoritesOnly}
        addHref={
          savedTag && viewId
            ? `/item/new?view=${encodeURIComponent(viewId)}`
            : typeFilter
              ? `/item/new?type=${typeFilter}`
              : "/item/new"
        }
        onToggleFavorite={(id) => void toggleFavorite(id)}
        onTogglePin={(id) => void togglePin(id)}
        onDelete={softDeleteItem}
        clipboardClearSeconds={settings?.clipboardClearSeconds}
      />
    );
  }

  const sortedVisible = sortPinnedItems(
    [...visible].sort(
      sort === "name"
        ? (a, b) =>
            (a.decryptFailed ? "" : a.content.title).localeCompare(
              b.decryptFailed ? "" : b.content.title,
            )
        : (a, b) =>
            (toDate(b.updatedAt)?.getTime() ?? 0) -
            (toDate(a.updatedAt)?.getTime() ?? 0),
    ),
  );
  const subtitle = loading
    ? "Loading your vault…"
    : heading === "Your vault"
      ? "All your saved accounts in one secure place."
      : `${visible.length} ${visible.length === 1 ? "item" : "items"}`;

  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-4 px-4 pt-5 pb-6 sm:px-8 sm:py-8">
      <PageHero icon={VaultIcon} title={heading} subtitle={subtitle} />
      <PasswordReminderNotice items={reminderItems} />

      <div className="flex items-center gap-2.5">
        <SearchInput
          placeholder="Search accounts…"
          aria-label="Search accounts"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          containerClassName="min-w-0 flex-1"
        />
        <SortMenu value={sort} onChange={setSort} />
        <AddMenu
          addHref={
            savedTag && viewId
              ? `/item/new?view=${encodeURIComponent(viewId)}`
              : typeFilter
                ? `/item/new?type=${typeFilter}`
                : "/item/new"
          }
        />
      </div>

      <div className="flex items-center gap-2">
        {hasDenseView && (
          <SegmentedControl
            aria-label="Vault layout"
            value={view}
            onChange={setView}
            options={VIEW_OPTIONS}
            fill={false}
            className="[&_button]:px-3.5"
          />
        )}
        <div className="flex-1" />
        <IconButton
          variant="surface"
          aria-label={tagFilter ? `Filters (tag: ${tagFilter})` : "Filters"}
          onClick={() => setFiltersOpen(true)}
          className="relative"
        >
          <SlidersHorizontal className="h-4.5 w-4.5" strokeWidth={1.75} />
          {tagFilter && (
            <span
              aria-hidden="true"
              className="absolute right-2 top-2 h-2 w-2 rounded-full bg-primary"
            />
          )}
        </IconButton>
      </div>

      {tagFilter && (
        <button
          type="button"
          onClick={() => setTagFilter(undefined)}
          className="flex w-fit items-center gap-1.5 rounded-full bg-primary/15 px-3 py-1.5 text-xs font-medium text-primary"
        >
          Tag: {tagFilter}
          <X className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
          <span className="sr-only">(clear tag filter)</span>
        </button>
      )}

      <Sheet
        open={filtersOpen}
        onOpenChange={setFiltersOpen}
        title="Filters"
        side="bottom"
        closeLabel="Close filters"
      >
        <div className="flex flex-col gap-5">
          <section className="flex flex-col gap-2">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-text-muted">
              Show
            </h3>
            <div className="flex flex-wrap gap-2">
              {FILTER_LINKS.map(({ label, href, active }) => (
                <Link
                  key={href}
                  href={href}
                  onClick={() => setFiltersOpen(false)}
                  className={cn(
                    FILTER_CHIP,
                    active(typeFilter, favoritesOnly)
                      ? "border-transparent bg-primary text-primary-foreground"
                      : "border-border text-text-secondary hover:text-foreground",
                  )}
                >
                  {label}
                </Link>
              ))}
            </div>
          </section>
          {allTags.length > 0 && (
            <section className="flex flex-col gap-2">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-text-muted">
                Tags
              </h3>
              <div className="flex flex-wrap gap-2">
                {allTags.map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    aria-pressed={tagFilter === tag}
                    onClick={() => {
                      setTagFilter(tagFilter === tag ? undefined : tag);
                      setFiltersOpen(false);
                    }}
                    className={cn(
                      FILTER_CHIP,
                      tagFilter === tag
                        ? "border-transparent bg-primary text-primary-foreground"
                        : "border-border text-text-secondary hover:text-foreground",
                    )}
                  >
                    {tag}
                  </button>
                ))}
              </div>
            </section>
          )}
        </div>
      </Sheet>

      {loadError && <Alert variant="destructive">{loadError}</Alert>}

      {conflicts.length > 0 && (
        <Link href="/conflicts">
          <Alert
            variant="warning"
            className="transition-colors hover:bg-warning/15"
          >
            {conflicts.length}{" "}
            {conflicts.length === 1 ? "item has" : "items have"} sync conflicts
            — Review
          </Alert>
        </Link>
      )}

      {loading && (
        <div className="flex flex-col gap-2">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-16 w-full rounded-lg" />
          ))}
        </div>
      )}

      {!loading && visible.length === 0 && (
        <EmptyState
          title={
            items.length === 0
              ? "Your vault is empty."
              : "No items match your search."
          }
          description={
            items.length === 0
              ? "Add your first login, note, or file to get started."
              : "Try a different search term or clear your filters."
          }
        />
      )}

      {hasDenseView && view === "dense" ? (
        <TypeDenseList
          items={sortedVisible}
          onToggleFavorite={(id) => void toggleFavorite(id)}
          onTogglePin={(id) => void togglePin(id)}
          clipboardClearSeconds={settings?.clipboardClearSeconds}
        />
      ) : (
        <ul className="flex flex-col gap-2">
          {sortedVisible.map((item) => (
            <ItemCard
              key={item.id}
              item={item}
              onToggleFavorite={() => void toggleFavorite(item.id)}
              onTogglePin={() => void togglePin(item.id)}
            />
          ))}
        </ul>
      )}
    </main>
  );
}
