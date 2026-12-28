import { useMemo, useState } from "react";
import { Redirect, useLocalSearchParams, useRouter } from "expo-router";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  Text,
  View,
} from "react-native";
import { secureLogger } from "@kryvex/security";
import { ITEM_TYPES, type ItemContent, type ItemType } from "@kryvex/types";
import { ITEM_TYPE_ENABLED, ITEM_TYPE_LABELS } from "@kryvex/ui";
import {
  AttachmentUploadForm,
  type AttachmentFormType,
  type AttachmentUploadFormValues,
} from "@/components/AttachmentUploadForm";
import { ItemForm } from "@/components/ItemForm";
import { ItemTypeTile } from "@/components/ItemTypeBadge";
import { TopBar } from "@/components/layout/TopBar";
import { FormMessage } from "@/components/ui/primitives";
import { makeStyles, useTheme } from "@/providers/ThemeProvider";
import { radius } from "@/theme/tokens";
import { useCreateAttachment } from "@/hooks/useAttachments";
import { newItemId, useVaultItems } from "@/hooks/useVaultItems";
import { useVault } from "@/providers/VaultProvider";

// Types whose content is (or includes) an uploaded file get the dedicated
// upload form instead of the generic ItemForm — same split as web's
// item/new/page.tsx.
const ATTACHMENT_FORM_TYPES: ReadonlySet<ItemType> = new Set([
  "image",
  "pdf",
  "file",
  "governmentId",
]);

function isAttachmentFormType(type: ItemType): type is AttachmentFormType {
  return ATTACHMENT_FORM_TYPES.has(type);
}

export default function NewItemScreen() {
  const { state } = useVault();
  const router = useRouter();
  const styles = useStyles();
  const { colors } = useTheme();
  const params = useLocalSearchParams<{ type?: string }>();
  const { createItem, items } = useVaultItems();
  const createAttachment = useCreateAttachment();
  // ?type= skips the picker when the caller already implies a category
  // (web parity, decisions log "Add flow skips the type picker").
  const presetType = (ITEM_TYPES as readonly string[]).includes(
    params.type ?? "",
  )
    ? (params.type as ItemType)
    : null;
  const [selectedType, setSelectedType] = useState<ItemType | null>(
    presetType && ITEM_TYPE_ENABLED[presetType] ? presetType : null,
  );
  const tagSuggestions = useMemo(() => {
    const tags = new Set<string>();
    for (const item of items) {
      if (!item.decryptFailed)
        for (const tag of item.content.tags) tags.add(tag);
    }
    return Array.from(tags).sort();
  }, [items]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (state.status === "SIGNED_OUT") return <Redirect href="/sign-in" />;
  if (state.status === "AUTHENTICATED_LOCKED")
    return <Redirect href="/unlock" />;
  if (state.status !== "UNLOCKED") {
    return (
      <View style={styles.centered}>
        <ActivityIndicator color={colors.primarySoft} />
      </View>
    );
  }

  async function handleSubmit(content: ItemContent) {
    setError(null);
    setSubmitting(true);
    try {
      const id = await createItem(content.type, content);
      router.replace(`/item/${id}`);
    } catch (err) {
      secureLogger.error("Failed to create item");
      setError(err instanceof Error ? err.message : "Failed to save item.");
    } finally {
      setSubmitting(false);
    }
  }

  // The item id is decided first so each AttachmentDocument.itemId can point
  // back at it. Uploads happen before the item write; a failure partway
  // leaves an orphaned attachment doc/blob (same as web — no rollback yet).
  async function handleAttachmentSubmit(
    type: AttachmentFormType,
    values: AttachmentUploadFormValues,
  ) {
    setError(null);
    setSubmitting(true);
    try {
      const id = newItemId();
      const base = {
        title: values.title,
        tags: values.tags,
        notes: values.notes,
        customFields: values.customFields,
      };
      if (type === "governmentId") {
        const frontAttachmentId = await createAttachment(values.file, id);
        const backAttachmentId = values.backFile
          ? await createAttachment(values.backFile, id)
          : undefined;
        await createItem(
          type,
          { ...base, type, frontAttachmentId, backAttachmentId },
          backAttachmentId
            ? [frontAttachmentId, backAttachmentId]
            : [frontAttachmentId],
          id,
        );
      } else {
        const attachmentId = await createAttachment(values.file, id);
        await createItem(
          type,
          { ...base, type, attachmentId },
          [attachmentId],
          id,
        );
      }
      router.replace(`/item/${id}`);
    } catch (err) {
      secureLogger.error("Failed to create attachment item");
      setError(
        err instanceof Error ? err.message : "Upload failed. Please try again.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  if (!selectedType) {
    return (
      <View style={styles.root}>
        <TopBar title="Add an item" back />
        <ScrollView contentContainerStyle={styles.pickerContainer}>
          <Text style={styles.lead}>What do you want to keep safe?</Text>
          <View style={styles.grid}>
            {ITEM_TYPES.filter((type) => ITEM_TYPE_ENABLED[type]).map(
              (type) => (
                <Pressable
                  key={type}
                  style={({ pressed }) => [
                    styles.typeCard,
                    pressed && styles.typeCardPressed,
                  ]}
                  accessibilityRole="button"
                  onPress={() => setSelectedType(type)}
                >
                  <ItemTypeTile type={type} size={36} />
                  <Text style={styles.typeCardText}>
                    {ITEM_TYPE_LABELS[type]}
                  </Text>
                </Pressable>
              ),
            )}
          </View>
        </ScrollView>
      </View>
    );
  }

  const backToPicker = () =>
    presetType ? router.back() : setSelectedType(null);

  return (
    <View style={styles.root}>
      <TopBar title={`Add ${ITEM_TYPE_LABELS[selectedType]}`} back />
      {error && (
        <View style={styles.errorBox}>
          <FormMessage>{error}</FormMessage>
        </View>
      )}
      {isAttachmentFormType(selectedType) ? (
        <AttachmentUploadForm
          type={selectedType}
          onSubmit={(values) =>
            void handleAttachmentSubmit(selectedType, values)
          }
          onCancel={backToPicker}
          submitting={submitting}
        />
      ) : (
        <ItemForm
          type={selectedType}
          onSubmit={(content) => void handleSubmit(content)}
          onCancel={backToPicker}
          submitting={submitting}
          tagSuggestions={tagSuggestions}
        />
      )}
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
  pickerContainer: { padding: 16, gap: 14, paddingBottom: 32 },
  lead: { fontSize: 14, color: c.textSecondary },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  typeCard: {
    width: "48%",
    flexGrow: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: c.card,
    borderWidth: 1,
    borderColor: c.border,
    borderRadius: radius.lg,
    padding: 12,
  },
  typeCardPressed: { backgroundColor: c.surface2 },
  typeCardText: {
    fontSize: 14,
    fontWeight: "600",
    color: c.foreground,
    flexShrink: 1,
  },
  errorBox: { paddingHorizontal: 16 },
}));
