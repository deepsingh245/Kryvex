import { useMemo, useState } from "react";
import { Link, Redirect, useRouter } from "expo-router";
import {
  FlatList,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { KRYVEX_BRAND_COLOR } from "@kryvex/ui";
import {
  isPasswordReminderDue,
  selectVisibleItems,
  sortPinnedItems,
  type DecryptedVaultItem,
  type SidebarLink,
} from "@kryvex/vault";
import { BrandLogo } from "@/components/BrandLogo";
import { ItemTypeBadge } from "@/components/ItemTypeBadge";
import { useVaultItems } from "@/hooks/useVaultItems";
import { useSidebarLayout } from "@/hooks/useSidebarLayout";
import { useVault } from "@/providers/VaultProvider";

/**
 * Vault Home — RN counterpart of apps/web/src/app/page.tsx. Same
 * selectVisibleItems-driven search/tag/favorites filtering over the
 * already-decrypted item list.
 */
export default function HomeScreen() {
  const { state, settings, lock, signOut } = useVault();
  const router = useRouter();
  const { items, loading, toggleFavorite, conflicts } = useVaultItems();
  const sidebarLayout = useSidebarLayout();
  const [query, setQuery] = useState("");
  const [tagFilter, setTagFilter] = useState<string | undefined>(undefined);
  const [categoryFilter, setCategoryFilter] = useState<string | undefined>(
    undefined,
  );
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [activeSavedLabel, setActiveSavedLabel] = useState<
    string | undefined
  >();

  const visible = useMemo(() => {
    const base = selectVisibleItems(
      { items },
      { query, tagFilter, favoritesOnly },
    );
    return sortPinnedItems(
      categoryFilter === "files"
        ? base.filter((item) => ["image", "pdf", "file"].includes(item.type))
        : categoryFilter
          ? base.filter((item) => item.type === categoryFilter)
          : base,
    );
  }, [items, query, tagFilter, favoritesOnly, categoryFilter]);
  const categoryNames: Record<string, string> = {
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
  function openSavedView(link: SidebarLink) {
    setActiveSavedLabel(
      link.label ??
        (link.kind === "tag" ? link.value : categoryNames[link.value]),
    );
    setQuery("");
    setFavoritesOnly(false);
    setTagFilter(link.kind === "tag" ? link.value : undefined);
    setCategoryFilter(link.kind === "category" ? link.value : undefined);
  }
  const reminderItems = useMemo(
    () =>
      settings?.passwordChangeRemindersEnabled
        ? items.filter((item) => isPasswordReminderDue(item))
        : [],
    [items, settings?.passwordChangeRemindersEnabled],
  );

  const allTags = useMemo(() => {
    const tags = new Set<string>();
    for (const item of items) {
      if (!item.decryptFailed) {
        for (const tag of item.content.tags) tags.add(tag);
      }
    }
    return Array.from(tags).sort();
  }, [items]);

  if (state.status === "SIGNED_OUT") return <Redirect href="/sign-in" />;
  if (state.status === "AUTHENTICATED_LOCKED")
    return <Redirect href="/unlock" />;

  if (state.status === "UNLOCKED") {
    return (
      <View style={styles.container}>
        <View style={styles.header}>
          <View style={styles.vaultTitle}>
            <BrandLogo size={34} showWordmark={false} />
            <Text style={[styles.title, { color: KRYVEX_BRAND_COLOR }]}>
              {activeSavedLabel ??
                tagFilter ??
                (categoryFilter ? categoryNames[categoryFilter] : "Your vault")}
            </Text>
          </View>
          <View style={styles.headerActions}>
            <Link href="/generator" style={styles.headerLink}>
              Generator
            </Link>
            <Link href="/item/new" style={styles.headerLink}>
              + Add
            </Link>
            <Link href="/settings" style={styles.headerLink}>
              Settings
            </Link>
            <TouchableOpacity onPress={() => lock()}>
              <Text style={styles.headerLink}>Lock</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => void signOut()}>
              <Text style={styles.headerLink}>Sign out</Text>
            </TouchableOpacity>
          </View>
        </View>

        {conflicts.length > 0 && (
          <TouchableOpacity
            style={styles.conflictBanner}
            onPress={() => router.push("/conflicts")}
          >
            <Text style={styles.conflictBannerText}>
              {conflicts.length}{" "}
              {conflicts.length === 1 ? "item has" : "items have"} sync
              conflicts — Review
            </Text>
          </TouchableOpacity>
        )}

        {reminderItems.length > 0 && (
          <View style={styles.reminderBanner}>
            <Text style={styles.reminderText}>
              {reminderItems.length} saved{" "}
              {reminderItems.length === 1 ? "password is" : "passwords are"} due
              for a 180-day review.
            </Text>
            <ScrollView style={styles.reminderList} nestedScrollEnabled>
              {reminderItems.map((item) => (
                <TouchableOpacity
                  key={item.id}
                  onPress={() => router.push(`/item/${item.id}`)}
                >
                  <Text style={styles.reminderLink}>
                    {item.decryptFailed ? "Credential" : item.content.title}
                  </Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          </View>
        )}

        <TextInput
          style={styles.search}
          placeholder="Search"
          value={query}
          onChangeText={setQuery}
        />

        <ScrollView
          style={styles.savedViews}
          showsVerticalScrollIndicator={false}
          nestedScrollEnabled
        >
          <TouchableOpacity
            onPress={() => {
              setTagFilter(undefined);
              setCategoryFilter(undefined);
              setFavoritesOnly(false);
              setActiveSavedLabel(undefined);
            }}
          >
            <Text style={styles.savedViewHeading}>All items</Text>
          </TouchableOpacity>
          <Text style={styles.savedViewHeading}>Your links</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            {sidebarLayout.links.map((link) => (
              <TouchableOpacity
                key={link.id}
                style={styles.savedViewChip}
                onPress={() => openSavedView(link)}
              >
                <Text>
                  {link.label ??
                    (link.kind === "tag"
                      ? link.value
                      : categoryNames[link.value])}
                </Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
          {sidebarLayout.groups.map((group) => (
            <View key={group.id}>
              <Text style={styles.savedViewHeading}>{group.name}</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                {group.links.map((link) => (
                  <TouchableOpacity
                    key={link.id}
                    style={styles.savedViewChip}
                    onPress={() => openSavedView(link)}
                  >
                    <Text>
                      {link.label ??
                        (link.kind === "tag"
                          ? link.value
                          : categoryNames[link.value])}
                    </Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            </View>
          ))}
        </ScrollView>

        <TouchableOpacity
          style={styles.favoritesToggle}
          onPress={() => {
            setFavoritesOnly((f) => !f);
            setActiveSavedLabel(undefined);
          }}
        >
          <Text style={styles.favoritesToggleText}>
            {favoritesOnly ? "★ Favorites only" : "☆ Favorites only"}
          </Text>
        </TouchableOpacity>

        {allTags.length > 0 && (
          <FlatList
            horizontal
            data={allTags}
            keyExtractor={(tag) => tag}
            showsHorizontalScrollIndicator={false}
            style={styles.tagRow}
            renderItem={({ item: tag }) => (
              <TouchableOpacity
                style={[
                  styles.tagChip,
                  tagFilter === tag && styles.tagChipSelected,
                ]}
                onPress={() => {
                  setTagFilter((current) =>
                    current === tag ? undefined : tag,
                  );
                  setActiveSavedLabel(undefined);
                }}
              >
                <Text
                  style={[
                    styles.tagChipText,
                    tagFilter === tag && styles.tagChipTextSelected,
                  ]}
                >
                  {tag}
                </Text>
              </TouchableOpacity>
            )}
          />
        )}

        {loading && <Text style={styles.hint}>Loading…</Text>}

        {!loading && visible.length === 0 && (
          <Text style={styles.hint}>
            {items.length === 0
              ? "Your vault is empty."
              : "No items match your search."}
          </Text>
        )}

        <FlatList
          data={visible}
          keyExtractor={(item) => item.id}
          renderItem={({ item }: { item: DecryptedVaultItem }) => (
            <View style={styles.itemRow}>
              {/* TouchableOpacity + router.push, not <Link>: Link's default
                  children render as RN Text, which can't contain a View
                  (ItemTypeBadge) as a child. */}
              <TouchableOpacity
                style={styles.itemLink}
                onPress={() => router.push(`/item/${item.id}`)}
              >
                <View style={styles.itemLinkContent}>
                  <ItemTypeBadge type={item.type} />
                  <Text style={styles.itemTitle}>
                    {item.decryptFailed
                      ? "Unable to decrypt"
                      : item.content.title}
                  </Text>
                  {!item.decryptFailed && item.content.pinned && (
                    <Text accessibilityLabel="Pinned to top">📌</Text>
                  )}
                </View>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => void toggleFavorite(item.id)}>
                <Text style={styles.favoriteStar}>
                  {item.favorite ? "★" : "☆"}
                </Text>
              </TouchableOpacity>
            </View>
          )}
        />
      </View>
    );
  }

  // UNLOCKING / LOCKING
  return (
    <View style={styles.container}>
      <Text style={styles.hint}>Loading…</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 24, gap: 12 },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  vaultTitle: { flexDirection: "row", alignItems: "center", gap: 9 },
  title: { fontSize: 22, fontWeight: "600" },
  headerActions: { flexDirection: "row", gap: 12 },
  headerLink: { fontSize: 13, fontWeight: "600", color: "#111827" },
  conflictBanner: {
    borderWidth: 1,
    borderColor: "#fbbf24",
    backgroundColor: "#fffbeb",
    borderRadius: 6,
    padding: 10,
  },
  conflictBannerText: { fontSize: 13, fontWeight: "600", color: "#92400e" },
  reminderBanner: {
    borderWidth: 1,
    borderColor: "#fbbf24",
    backgroundColor: "#fffbeb",
    borderRadius: 8,
    padding: 12,
    gap: 6,
  },
  reminderText: { fontSize: 14, fontWeight: "600", color: "#92400e" },
  reminderList: { maxHeight: 120 },
  reminderLink: {
    fontSize: 14,
    color: "#1d4ed8",
    textDecorationLine: "underline",
  },
  search: {
    borderWidth: 1,
    borderColor: "#d1d5db",
    borderRadius: 6,
    padding: 10,
  },
  savedViews: { maxHeight: 150, flexGrow: 0 },
  savedViewHeading: {
    fontSize: 12,
    fontWeight: "600",
    color: "#6b7280",
    marginBottom: 5,
  },
  savedViewChip: {
    borderWidth: 1,
    borderColor: "#d1d5db",
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
    marginRight: 6,
    marginBottom: 7,
  },
  favoritesToggle: { alignSelf: "flex-start" },
  favoritesToggleText: { fontSize: 13 },
  tagRow: { flexGrow: 0 },
  tagChip: {
    borderWidth: 1,
    borderColor: "#d1d5db",
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
    marginRight: 6,
  },
  tagChipSelected: { backgroundColor: "#111827", borderColor: "#111827" },
  tagChipText: { fontSize: 12 },
  tagChipTextSelected: { color: "white" },
  hint: { fontSize: 14, color: "#6b7280" },
  itemRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderWidth: 1,
    borderColor: "#e5e7eb",
    borderRadius: 8,
    padding: 12,
    marginBottom: 8,
  },
  itemLink: { flex: 1 },
  itemLinkContent: { flexDirection: "row", alignItems: "center", gap: 8 },
  itemTitle: { fontSize: 14, fontWeight: "500" },
  favoriteStar: { fontSize: 18 },
});
