import { useState } from "react";
import { Redirect, useLocalSearchParams, useRouter } from "expo-router";
import { ActivityIndicator, ScrollView, Text, View } from "react-native";
import { secureLogger } from "@kryvex/security";
import { ITEM_TYPE_FIELD_CONFIG } from "@kryvex/ui";
import { AttachmentSection } from "@/components/AttachmentSection";
import { Button } from "@/components/Button";
import { ItemTypeBadge, ItemTypeTile } from "@/components/ItemTypeBadge";
import { SecretField } from "@/components/SecretField";
import { TopBar } from "@/components/layout/TopBar";
import { ActionSheet, ConfirmDialog } from "@/components/ui/overlays";
import {
  Card,
  EmptyState,
  FormMessage,
  IconButton,
} from "@/components/ui/primitives";
import { useVaultItems } from "@/hooks/useVaultItems";
import { copySecret } from "@/lib/clipboard";
import { makeStyles, useTheme } from "@/providers/ThemeProvider";
import { useVault } from "@/providers/VaultProvider";
import { useEffectiveSettings } from "@/providers/vaultSettings";
import { radius } from "@/theme/tokens";

interface RecoveryCode {
  code: string;
  used: boolean;
}

/** Read-only label/value row with a copy button (web's CopyableTextField). */
function ValueRow({ label, value }: { label: string; value: string }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const { clipboardClearSeconds } = useEffectiveSettings();
  const [copied, setCopied] = useState(false);
  return (
    <View style={styles.valueRow}>
      <View style={styles.flex}>
        <Text style={styles.fieldLabel}>{label}</Text>
        <Text style={styles.fieldValue} selectable>
          {value}
        </Text>
      </View>
      <IconButton
        icon={copied ? "check" : "copy"}
        label={`Copy ${label}`}
        size={18}
        color={copied ? colors.success : colors.textSecondary}
        onPress={() => {
          void copySecret(value, clipboardClearSeconds)
            .then(() => {
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            })
            .catch(() => undefined);
        }}
      />
    </View>
  );
}

export default function ItemDetailScreen() {
  const { state } = useVault();
  const router = useRouter();
  const styles = useStyles();
  const { colors } = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { items, loading, toggleFavorite, togglePin, softDeleteItem } =
    useVaultItems();
  const [menuOpen, setMenuOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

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

  if (!item) {
    return (
      <View style={styles.root}>
        <TopBar title="Item" back />
        <EmptyState
          icon="alert-circle"
          title="Item not found."
          description="It may have been deleted on another device."
          action={
            <Button onPress={() => router.replace("/")}>Back to vault</Button>
          }
        />
      </View>
    );
  }

  async function performDelete() {
    setDeleting(true);
    try {
      await softDeleteItem(item!.id);
      setConfirmDelete(false);
      router.replace("/");
    } catch (err) {
      secureLogger.error("Failed to delete item");
      setError(err instanceof Error ? err.message : "Failed to delete item.");
    } finally {
      setDeleting(false);
    }
  }

  async function run(action: () => Promise<void>, failure: string) {
    setError(null);
    try {
      await action();
    } catch {
      setError(failure);
    }
  }

  const title = item.decryptFailed ? "Unable to decrypt" : item.content.title;
  const pinned = !item.decryptFailed && Boolean(item.content.pinned);

  return (
    <View style={styles.root}>
      <TopBar
        title=""
        back
        right={
          <>
            <IconButton
              icon="star"
              label={
                item.favorite ? "Remove from favorites" : "Add to favorites"
              }
              color={item.favorite ? colors.warning : colors.textSecondary}
              onPress={() =>
                void run(
                  () => toggleFavorite(item.id),
                  "Couldn't update favorite.",
                )
              }
            />
            {!item.decryptFailed && (
              <IconButton
                icon="edit-2"
                label="Edit"
                color={colors.textSecondary}
                onPress={() => router.push(`/item/${item.id}/edit`)}
              />
            )}
            <IconButton
              icon="more-vertical"
              label="More actions"
              color={colors.textSecondary}
              onPress={() => setMenuOpen(true)}
            />
          </>
        }
      />
      <ScrollView contentContainerStyle={styles.container}>
        <View style={styles.hero}>
          <ItemTypeTile type={item.type} size={52} />
          <View style={styles.flex}>
            <Text style={styles.title} accessibilityRole="header">
              {title}
            </Text>
            <View style={styles.heroMeta}>
              <ItemTypeBadge type={item.type} />
              {pinned && <Text style={styles.pinnedText}>Pinned</Text>}
            </View>
          </View>
        </View>

        {item.decryptFailed ? (
          <FormMessage>
            This item could not be decrypted. It may be corrupted or from an
            incompatible version.
          </FormMessage>
        ) : (
          <>
            {(item.content.type === "image" ||
              item.content.type === "pdf" ||
              item.content.type === "file") && (
              <AttachmentSection attachmentId={item.content.attachmentId} />
            )}
            {item.content.type === "governmentId" && (
              <>
                <AttachmentSection
                  label="Front"
                  attachmentId={item.content.frontAttachmentId}
                />
                {item.content.backAttachmentId && (
                  <AttachmentSection
                    label="Back"
                    attachmentId={item.content.backAttachmentId}
                  />
                )}
              </>
            )}

            {ITEM_TYPE_FIELD_CONFIG[item.type].some((field) => {
              const v = (item.content as unknown as Record<string, unknown>)[
                field.key
              ];
              return (
                v !== undefined &&
                v !== "" &&
                !(Array.isArray(v) && v.length === 0)
              );
            }) && (
              <Card>
                {ITEM_TYPE_FIELD_CONFIG[item.type].map((field) => {
                  const value = (
                    item.content as unknown as Record<string, unknown>
                  )[field.key];
                  if (value === undefined || value === "") return null;

                  switch (field.kind) {
                    case "secret":
                      return (
                        <SecretField
                          key={field.key}
                          label={field.label}
                          value={String(value)}
                          readOnly
                        />
                      );
                    case "multiUrl": {
                      const urls = value as string[];
                      if (urls.length === 0) return null;
                      return urls.map((url, i) => (
                        <ValueRow
                          key={`${field.key}-${i}`}
                          label={
                            urls.length > 1
                              ? `${field.label} ${i + 1}`
                              : field.label
                          }
                          value={url}
                        />
                      ));
                    }
                    case "codeList": {
                      const codes = value as RecoveryCode[];
                      if (codes.length === 0) return null;
                      return (
                        <View key={field.key} style={styles.codes}>
                          <Text style={styles.fieldLabel}>{field.label}</Text>
                          {codes.map((c, i) => (
                            <Text
                              key={i}
                              style={[styles.code, c.used && styles.codeUsed]}
                              selectable
                            >
                              {c.code}
                              {c.used ? "  (used)" : ""}
                            </Text>
                          ))}
                        </View>
                      );
                    }
                    case "boolean":
                      return (
                        <View key={field.key} style={styles.valueRow}>
                          <View style={styles.flex}>
                            <Text style={styles.fieldLabel}>{field.label}</Text>
                            <Text style={styles.fieldValue}>
                              {value ? "Yes" : "No"}
                            </Text>
                          </View>
                        </View>
                      );
                    default:
                      return (
                        <ValueRow
                          key={field.key}
                          label={field.label}
                          value={String(value)}
                        />
                      );
                  }
                })}
              </Card>
            )}

            {item.content.customFields.length > 0 && (
              <Card>
                <Text style={styles.cardTitle}>Custom fields</Text>
                {item.content.customFields.map((field) =>
                  field.type === "secret" || field.type === "totp" ? (
                    <SecretField
                      key={field.id}
                      label={field.label}
                      value={field.value}
                      readOnly
                    />
                  ) : field.type === "boolean" ? (
                    <View key={field.id} style={styles.valueRow}>
                      <View style={styles.flex}>
                        <Text style={styles.fieldLabel}>{field.label}</Text>
                        <Text style={styles.fieldValue}>
                          {field.value === "true" ? "Yes" : "No"}
                        </Text>
                      </View>
                    </View>
                  ) : (
                    <ValueRow
                      key={field.id}
                      label={field.label || "Field"}
                      value={field.value}
                    />
                  ),
                )}
              </Card>
            )}

            {item.content.notes ? (
              <Card>
                <Text style={styles.cardTitle}>Notes</Text>
                <Text style={styles.notes} selectable>
                  {item.content.notes}
                </Text>
              </Card>
            ) : null}

            {item.content.tags.length > 0 && (
              <View style={styles.tagRow}>
                {item.content.tags.map((tag) => (
                  <View key={tag} style={styles.tagChip}>
                    <Text style={styles.tagChipText}>{tag}</Text>
                  </View>
                ))}
              </View>
            )}
          </>
        )}

        {error && <FormMessage>{error}</FormMessage>}
      </ScrollView>

      <ActionSheet
        visible={menuOpen}
        title={title}
        onClose={() => setMenuOpen(false)}
        items={[
          ...(item.decryptFailed
            ? []
            : [
                {
                  label: "Edit",
                  icon: "edit-2" as const,
                  onPress: () => router.push(`/item/${item.id}/edit`),
                },
                {
                  label: pinned ? "Unpin" : "Pin to top",
                  icon: "map-pin" as const,
                  onPress: () =>
                    void run(() => togglePin(item.id), "Couldn't update pin."),
                },
              ]),
          {
            label: item.favorite ? "Remove from favorites" : "Add to favorites",
            icon: "star",
            onPress: () =>
              void run(
                () => toggleFavorite(item.id),
                "Couldn't update favorite.",
              ),
          },
          {
            label: "Delete",
            icon: "trash-2",
            destructive: true,
            onPress: () => setConfirmDelete(true),
          },
        ]}
      />
      <ConfirmDialog
        visible={confirmDelete}
        title="Delete this item?"
        description="It will be removed from all your devices."
        confirmLabel="Delete"
        destructive
        busy={deleting}
        onCancel={() => setConfirmDelete(false)}
        onConfirm={() => void performDelete()}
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
  container: { padding: 16, gap: 14, paddingBottom: 40 },
  flex: { flex: 1 },
  hero: { flexDirection: "row", alignItems: "center", gap: 14 },
  heroMeta: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 6,
  },
  title: { fontSize: 22, fontWeight: "700", color: c.foreground },
  pinnedText: { fontSize: 12, fontWeight: "600", color: c.primarySoft },
  cardTitle: { fontSize: 13, fontWeight: "600", color: c.textSecondary },
  valueRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  fieldLabel: { fontSize: 13, fontWeight: "600", color: c.textSecondary },
  fieldValue: { fontSize: 15, color: c.foreground, marginTop: 2 },
  codes: { gap: 6 },
  code: {
    fontFamily: "monospace",
    fontSize: 15,
    color: c.foreground,
    backgroundColor: c.surface2,
    borderRadius: radius.sm,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  codeUsed: { color: c.textMuted, textDecorationLine: "line-through" },
  notes: { fontSize: 15, color: c.foreground, lineHeight: 21 },
  tagRow: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  tagChip: {
    backgroundColor: c.primaryTint,
    borderRadius: radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  tagChipText: { fontSize: 12, fontWeight: "600", color: c.primarySoft },
}));
