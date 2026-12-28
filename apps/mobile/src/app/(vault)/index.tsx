import { useMemo, useState } from "react";
import { Redirect, useRouter } from "expo-router";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import {
  isPasswordReminderDue,
  selectVisibleItems,
  sortPinnedItems,
  type DecryptedVaultItem,
  type SidebarLink,
} from "@kryvex/vault";
import { ItemTypeTile } from "@/components/ItemTypeBadge";
import {
  LockButton,
  ThemeToggleButton,
} from "@/components/layout/HeaderActions";
import { TopBar } from "@/components/layout/TopBar";
import { Icon } from "@/components/ui/Icon";
import {
  Banner,
  Chip,
  EmptyState,
  IconButton,
} from "@/components/ui/primitives";
import { Button } from "@/components/Button";
import { useSidebarLayout } from "@/hooks/useSidebarLayout";
import { useVaultItems } from "@/hooks/useVaultItems";
import { copySecret } from "@/lib/clipboard";
import { makeStyles, useTheme } from "@/providers/ThemeProvider";
import { useVault } from "@/providers/VaultProvider";
import { useEffectiveSettings } from "@/providers/vaultSettings";
import { radius } from "@/theme/tokens";

const CATEGORY_NAMES: Record<string, string> = {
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

const FILE_TYPES = new Set(["image", "pdf", "file"]);

/** Same rules as web's ItemRow itemSubtitle(). */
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

/** Password offered by the row's quick-copy button (login/email only). */
function copyablePassword(item: DecryptedVaultItem): string | null {
  if (item.decryptFailed) return null;
  const c = item.content;
  if ((c.type === "login" || c.type === "email") && c.password)
    return c.password;
  return null;
}

function linkLabel(link: SidebarLink): string {
  return (
    link.label ??
    (link.kind === "tag"
      ? link.value
      : (CATEGORY_NAMES[link.value] ?? link.value))
  );
}

/**
 * Vault Home — RN counterpart of web's phone vault list. Same
 * selectVisibleItems-driven search/tag/favorites filtering over the
 * already-decrypted item list, plus the user's synced sidebar links.
 */
export default function HomeScreen() {
  const { state, settings } = useVault();
  const router = useRouter();
  const styles = useStyles();
  const { colors } = useTheme();
  const { clipboardClearSeconds } = useEffectiveSettings();
  const { items, loading, toggleFavorite, conflicts, loadError } =
    useVaultItems();
  const sidebarLayout = useSidebarLayout();
  const [query, setQuery] = useState("");
  const [tagFilter, setTagFilter] = useState<string | undefined>(undefined);
  const [categoryFilter, setCategoryFilter] = useState<string | undefined>(
    undefined,
  );
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [activeLinkId, setActiveLinkId] = useState<string | undefined>();
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const visible = useMemo(() => {
    const base = selectVisibleItems(
      { items },
      { query, tagFilter, favoritesOnly },
    );
    return sortPinnedItems(
      categoryFilter === "files"
        ? base.filter((item) => FILE_TYPES.has(item.type))
        : categoryFilter
          ? base.filter((item) => item.type === categoryFilter)
          : base,
    );
  }, [items, query, tagFilter, favoritesOnly, categoryFilter]);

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

  const savedLinks = useMemo(
    () => [
      ...sidebarLayout.links,
      ...sidebarLayout.groups.flatMap((group) => group.links),
    ],
    [sidebarLayout],
  );

  if (state.status === "SIGNED_OUT") return <Redirect href="/sign-in" />;
  if (state.status === "AUTHENTICATED_LOCKED")
    return <Redirect href="/unlock" />;

  if (state.status !== "UNLOCKED") {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={colors.primarySoft} />
      </View>
    );
  }

  function clearFilters() {
    setTagFilter(undefined);
    setCategoryFilter(undefined);
    setFavoritesOnly(false);
    setActiveLinkId(undefined);
  }

  function openLink(link: SidebarLink) {
    if (activeLinkId === link.id) {
      clearFilters();
      return;
    }
    setActiveLinkId(link.id);
    setFavoritesOnly(false);
    setTagFilter(link.kind === "tag" ? link.value : undefined);
    setCategoryFilter(link.kind === "category" ? link.value : undefined);
  }

  async function quickCopy(item: DecryptedVaultItem) {
    const password = copyablePassword(item);
    if (!password) return;
    try {
      await copySecret(password, clipboardClearSeconds);
      setCopiedId(item.id);
      setTimeout(
        () => setCopiedId((current) => (current === item.id ? null : current)),
        1500,
      );
    } catch {
      // Clipboard unavailable — nothing was exposed.
    }
  }

  const activeLink = savedLinks.find((l) => l.id === activeLinkId);
  const title = activeLink
    ? linkLabel(activeLink)
    : favoritesOnly
      ? "Favorites"
      : (tagFilter ??
        (categoryFilter
          ? (CATEGORY_NAMES[categoryFilter] ?? "Your vault")
          : "Your vault"));
  const filtered = Boolean(
    tagFilter || categoryFilter || favoritesOnly || query,
  );

  const header = (
    <View style={styles.headerBlock}>
      <View style={styles.searchRow}>
        <Icon name="search" size={18} color={colors.textMuted} />
        <TextInput
          style={styles.searchInput}
          placeholder="Search your vault"
          placeholderTextColor={colors.textMuted}
          value={query}
          onChangeText={setQuery}
          autoCorrect={false}
          autoCapitalize="none"
          accessibilityLabel="Search"
        />
        {query ? (
          <IconButton
            icon="x"
            label="Clear search"
            size={16}
            color={colors.textMuted}
            onPress={() => setQuery("")}
          />
        ) : null}
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.chipRow}
        keyboardShouldPersistTaps="handled"
      >
        <Chip
          label="All"
          icon="layers"
          selected={
            !filtered ||
            (!!query && !tagFilter && !categoryFilter && !favoritesOnly)
          }
          onPress={clearFilters}
        />
        <Chip
          label="Favorites"
          icon="star"
          selected={favoritesOnly}
          onPress={() => {
            setFavoritesOnly((f) => !f);
            setActiveLinkId(undefined);
          }}
        />
        {sidebarLayout.links.map((link) => (
          <Chip
            key={link.id}
            label={linkLabel(link)}
            icon={link.kind === "tag" ? "tag" : "folder"}
            selected={activeLinkId === link.id}
            onPress={() => openLink(link)}
          />
        ))}
        {sidebarLayout.groups.map((group) =>
          group.links.length === 0 ? null : (
            <View key={group.id} style={styles.group}>
              <Text style={styles.groupName}>{group.name}</Text>
              {group.links.map((link) => (
                <Chip
                  key={link.id}
                  label={linkLabel(link)}
                  icon={link.kind === "tag" ? "tag" : "folder"}
                  selected={activeLinkId === link.id}
                  onPress={() => openLink(link)}
                />
              ))}
            </View>
          ),
        )}
        {allTags
          .filter(
            (tag) =>
              !savedLinks.some((l) => l.kind === "tag" && l.value === tag),
          )
          .map((tag) => (
            <Chip
              key={`tag:${tag}`}
              label={tag}
              icon="tag"
              selected={tagFilter === tag && !activeLinkId}
              onPress={() => {
                setActiveLinkId(undefined);
                setTagFilter((current) => (current === tag ? undefined : tag));
              }}
            />
          ))}
      </ScrollView>

      {conflicts.length > 0 && (
        <Banner onPress={() => router.push("/conflicts")}>
          {`${conflicts.length} ${
            conflicts.length === 1 ? "item has" : "items have"
          } sync conflicts — Review`}
        </Banner>
      )}

      {loadError ? <Banner tone="error">{loadError}</Banner> : null}

      {reminderItems.length > 0 && (
        <Banner icon="clock">
          <Text style={styles.reminderText}>
            {reminderItems.length} saved{" "}
            {reminderItems.length === 1 ? "password is" : "passwords are"} due
            for a 180-day review.
          </Text>
          {reminderItems.slice(0, 5).map((item) => (
            <Pressable
              key={item.id}
              onPress={() => router.push(`/item/${item.id}`)}
              accessibilityRole="link"
            >
              <Text style={styles.reminderLink}>
                {item.decryptFailed ? "Credential" : item.content.title}
              </Text>
            </Pressable>
          ))}
        </Banner>
      )}

      <Text style={styles.count}>
        {loading
          ? "Loading…"
          : `${visible.length} ${visible.length === 1 ? "item" : "items"}`}
      </Text>
    </View>
  );

  return (
    <View style={styles.root}>
      <TopBar
        title={title}
        right={
          <>
            <ThemeToggleButton />
            <LockButton />
          </>
        }
      />
      <FlatList
        data={loading ? [] : visible}
        keyExtractor={(item) => item.id}
        ListHeaderComponent={header}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.list}
        ListEmptyComponent={
          loading ? (
            <ActivityIndicator color={colors.primarySoft} />
          ) : items.length === 0 ? (
            <EmptyState
              icon="lock"
              title="Your vault is empty."
              description="Add a login, note, card or file. Everything is encrypted on this phone before it syncs."
              action={
                <Button
                  variant="primary"
                  icon="plus"
                  onPress={() => router.push("/item/new")}
                >
                  Add your first item
                </Button>
              }
            />
          ) : (
            <EmptyState
              icon="search"
              title="No items match your search."
              description="Try another search or filter."
            />
          )
        }
        renderItem={({ item }) => {
          const subtitle = itemSubtitle(item);
          const password = copyablePassword(item);
          return (
            <Pressable
              style={({ pressed }) => [
                styles.row,
                pressed && styles.rowPressed,
              ]}
              onPress={() => router.push(`/item/${item.id}`)}
              accessibilityRole="button"
            >
              <ItemTypeTile type={item.type} />
              <View style={styles.rowText}>
                <View style={styles.titleLine}>
                  <Text style={styles.itemTitle} numberOfLines={1}>
                    {item.decryptFailed
                      ? "Unable to decrypt"
                      : item.content.title}
                  </Text>
                  {!item.decryptFailed && item.content.pinned && (
                    <View accessible accessibilityLabel="Pinned to top">
                      <Icon
                        name="map-pin"
                        size={13}
                        color={colors.primarySoft}
                      />
                    </View>
                  )}
                </View>
                {subtitle ? (
                  <Text style={styles.itemSubtitle} numberOfLines={1}>
                    {subtitle}
                  </Text>
                ) : null}
              </View>
              {password && (
                <IconButton
                  icon={copiedId === item.id ? "check" : "copy"}
                  label={`Copy password for ${item.decryptFailed ? "item" : item.content.title}`}
                  size={18}
                  color={
                    copiedId === item.id ? colors.success : colors.textSecondary
                  }
                  onPress={() => void quickCopy(item)}
                />
              )}
              <IconButton
                icon="star"
                label={
                  item.favorite ? "Remove from favorites" : "Add to favorites"
                }
                size={18}
                color={item.favorite ? colors.warning : colors.textMuted}
                onPress={() => void toggleFavorite(item.id)}
              />
            </Pressable>
          );
        }}
      />
      <Pressable
        style={({ pressed }) => [styles.fab, pressed && styles.fabPressed]}
        onPress={() => router.push("/item/new")}
        accessibilityRole="button"
        accessibilityLabel="Add item"
      >
        <Icon name="plus" size={26} color={colors.onPrimary} />
      </Pressable>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.background },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: c.background,
  },
  list: { paddingHorizontal: 16, paddingBottom: 96, gap: 8 },
  headerBlock: { gap: 12, marginBottom: 4 },
  searchRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: c.card,
    borderWidth: 1,
    borderColor: c.border,
    borderRadius: radius.md,
    paddingLeft: 12,
    paddingRight: 4,
    minHeight: 46,
  },
  searchInput: {
    flex: 1,
    fontSize: 15,
    color: c.foreground,
    paddingVertical: 10,
  },
  chipRow: { paddingRight: 8, alignItems: "center" },
  group: {
    flexDirection: "row",
    alignItems: "center",
    borderLeftWidth: 1,
    borderLeftColor: c.border,
    paddingLeft: 10,
    marginLeft: 2,
  },
  groupName: {
    fontSize: 11,
    fontWeight: "700",
    color: c.textMuted,
    textTransform: "uppercase",
    marginRight: 8,
  },
  reminderText: { fontSize: 13, fontWeight: "600", color: c.warningText },
  reminderLink: {
    fontSize: 13,
    color: c.primarySoft,
    textDecorationLine: "underline",
    marginTop: 4,
  },
  count: { fontSize: 12, fontWeight: "600", color: c.textMuted },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: c.card,
    borderWidth: 1,
    borderColor: c.border,
    borderRadius: radius.lg,
    paddingLeft: 12,
    paddingRight: 4,
    paddingVertical: 10,
  },
  rowPressed: { backgroundColor: c.surface2 },
  rowText: { flex: 1, gap: 2 },
  titleLine: { flexDirection: "row", alignItems: "center", gap: 6 },
  itemTitle: {
    fontSize: 15,
    fontWeight: "600",
    color: c.foreground,
    flexShrink: 1,
  },
  itemSubtitle: { fontSize: 13, color: c.textSecondary },
  fab: {
    position: "absolute",
    right: 20,
    bottom: 20,
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: c.primary,
    alignItems: "center",
    justifyContent: "center",
    elevation: 4,
  },
  fabPressed: { backgroundColor: c.primaryPressed },
}));
