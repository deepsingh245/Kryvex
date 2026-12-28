import { useMemo, useState } from "react";
import { Redirect, useLocalSearchParams, useRouter } from "expo-router";
import { ActivityIndicator, View } from "react-native";
import { secureLogger } from "@kryvex/security";
import type { ItemContent } from "@kryvex/types";
import { ITEM_TYPE_LABELS } from "@kryvex/ui";
import { Button } from "@/components/Button";
import { ItemForm } from "@/components/ItemForm";
import { TopBar } from "@/components/layout/TopBar";
import { EmptyState, FormMessage } from "@/components/ui/primitives";
import { useVaultItems } from "@/hooks/useVaultItems";
import { makeStyles, useTheme } from "@/providers/ThemeProvider";
import { useVault } from "@/providers/VaultProvider";

export default function EditItemScreen() {
  const { state } = useVault();
  const router = useRouter();
  const styles = useStyles();
  const { colors } = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { items, loading, updateItem } = useVaultItems();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const tagSuggestions = useMemo(() => {
    const tags = new Set<string>();
    for (const item of items) {
      if (!item.decryptFailed)
        for (const tag of item.content.tags) tags.add(tag);
    }
    return Array.from(tags).sort();
  }, [items]);

  if (state.status === "SIGNED_OUT") return <Redirect href="/sign-in" />;
  if (state.status === "AUTHENTICATED_LOCKED")
    return <Redirect href="/unlock" />;

  if (state.status !== "UNLOCKED" || loading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator color={colors.primarySoft} />
      </View>
    );
  }

  const item = items.find((i) => i.id === id);

  if (!item || item.decryptFailed) {
    return (
      <View style={styles.root}>
        <TopBar title="Edit" back />
        <EmptyState
          icon="alert-circle"
          title={
            item
              ? "This item cannot be edited (unable to decrypt)."
              : "Item not found."
          }
          action={
            <Button onPress={() => router.replace("/")}>Back to vault</Button>
          }
        />
      </View>
    );
  }

  async function handleSubmit(content: ItemContent) {
    setError(null);
    setSubmitting(true);
    try {
      await updateItem(item!.id, content);
      router.replace(`/item/${item!.id}`);
    } catch (err) {
      secureLogger.error("Failed to update item");
      setError(err instanceof Error ? err.message : "Failed to save item.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <View style={styles.root}>
      <TopBar
        title={`Edit ${ITEM_TYPE_LABELS[item.type]}`}
        subtitle={item.content.title}
        back
      />
      {error && (
        <View style={styles.errorBox}>
          <FormMessage>{error}</FormMessage>
        </View>
      )}
      <ItemForm
        type={item.type}
        initialContent={item.content}
        onSubmit={(content) => void handleSubmit(content)}
        onCancel={() => router.replace(`/item/${item.id}`)}
        submitting={submitting}
        tagSuggestions={tagSuggestions}
      />
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.background },
  centered: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: c.background,
  },
  errorBox: { paddingHorizontal: 16 },
}));
