import { useState } from "react";
import { Redirect } from "expo-router";
import { ActivityIndicator, ScrollView, Text, View } from "react-native";
import { secureLogger } from "@kryvex/security";
import { Button } from "@/components/Button";
import { TopBar } from "@/components/layout/TopBar";
import { Card, EmptyState, FormMessage } from "@/components/ui/primitives";
import { useVaultItems, type ConflictResolution } from "@/hooks/useVaultItems";
import { makeStyles, useTheme } from "@/providers/ThemeProvider";
import { useVault } from "@/providers/VaultProvider";

/**
 * Sync conflict resolution — RN counterpart of
 * apps/web/src/app/(vault)/conflicts/page.tsx. See docs/SYNC_ENGINE.md §7.
 * Always offers all three resolutions rather than trying to auto-detect
 * "unambiguous" merges — never silently loses data.
 */
export default function ConflictsScreen() {
  const { state } = useVault();
  const styles = useStyles();
  const { colors } = useTheme();
  const { conflicts, resolveConflict } = useVaultItems();
  const [busyId, setBusyId] = useState<string | null>(null);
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

  async function handleResolve(itemId: string, resolution: ConflictResolution) {
    setError(null);
    setBusyId(itemId);
    try {
      await resolveConflict(itemId, resolution);
    } catch {
      secureLogger.error("Failed to resolve conflict", { itemId });
      setError(
        "Couldn't resolve that conflict. Check your connection and try again.",
      );
    } finally {
      setBusyId(null);
    }
  }

  return (
    <View style={styles.root}>
      <TopBar title="Sync conflicts" back />
      <ScrollView contentContainerStyle={styles.container}>
        {conflicts.length === 0 ? (
          <EmptyState
            icon="check-circle"
            title="No conflicts to review."
            description="Every item matches the copy on the server."
          />
        ) : (
          <Text style={styles.lead}>
            These items changed here and on another device before syncing.
            Choose which version to keep — nothing is discarded until you do.
          </Text>
        )}

        {error && <FormMessage>{error}</FormMessage>}

        {conflicts.map((conflict) => (
          <Card key={conflict.itemId}>
            <View style={styles.versionsRow}>
              <View style={styles.versionColumn}>
                <Text style={styles.versionLabel}>YOUR VERSION</Text>
                <Text style={styles.versionTitle}>
                  {conflict.localContent?.title ?? "Unable to decrypt"}
                </Text>
                {conflict.localContent?.notes && (
                  <Text style={styles.versionNotes}>
                    {conflict.localContent.notes}
                  </Text>
                )}
              </View>
              <View style={styles.divider} />
              <View style={styles.versionColumn}>
                <Text style={styles.versionLabel}>SERVER VERSION</Text>
                <Text style={styles.versionTitle}>
                  {conflict.serverContent?.title ?? "Unable to decrypt"}
                </Text>
                {conflict.serverContent?.notes && (
                  <Text style={styles.versionNotes}>
                    {conflict.serverContent.notes}
                  </Text>
                )}
              </View>
            </View>

            <View style={styles.actions}>
              <Button
                variant="primary"
                size="sm"
                disabled={busyId !== null}
                onPress={() => void handleResolve(conflict.itemId, "keepMine")}
              >
                Keep mine
              </Button>
              <Button
                size="sm"
                disabled={busyId !== null}
                onPress={() =>
                  void handleResolve(conflict.itemId, "keepServer")
                }
              >
                Keep server&apos;s
              </Button>
              <Button
                size="sm"
                disabled={busyId !== null}
                onPress={() => void handleResolve(conflict.itemId, "keepBoth")}
              >
                Keep both
              </Button>
            </View>
          </Card>
        ))}
      </ScrollView>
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
  container: { padding: 16, gap: 14, paddingBottom: 32 },
  lead: { fontSize: 14, color: c.textSecondary, lineHeight: 20 },
  versionsRow: { flexDirection: "row", gap: 12 },
  divider: { width: 1, backgroundColor: c.border },
  versionColumn: { flex: 1, gap: 4 },
  versionLabel: { fontSize: 11, fontWeight: "700", color: c.textMuted },
  versionTitle: { fontSize: 15, fontWeight: "600", color: c.foreground },
  versionNotes: { fontSize: 13, color: c.textSecondary },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
}));
