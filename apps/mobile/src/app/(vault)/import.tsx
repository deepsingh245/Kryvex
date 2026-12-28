import { useEffect, useState } from "react";
import { Redirect } from "expo-router";
import { Pressable, ScrollView, Text, View } from "react-native";
import { wipeBytes } from "@kryvex/crypto";
import {
  downloadAttachmentBlob,
  fetchAttachmentDocument,
  fetchUserProfileDocument,
  fetchVaultItems,
} from "@kryvex/firebase";
import { secureLogger } from "@kryvex/security";
import type { ItemContent, VaultItemDocument } from "@kryvex/types";
import { ITEM_TYPE_LABELS } from "@kryvex/ui";
import {
  attachmentDocumentSchema,
  encryptedEnvelopeSchema,
  vaultItemDocumentSchema,
} from "@kryvex/validation";
import {
  blobToAttachmentEnvelope,
  decryptAttachmentContent,
  decryptAttachmentFileName,
  decryptItemContent,
  decryptSidebarLayout,
  defaultSidebarLayout,
} from "@kryvex/vault";
import type {
  BackupAttachmentInput,
  BackupItem,
  BackupItemInput,
  OpenBackup,
} from "@kryvex/vault/backup";
import { Button } from "@/components/Button";
import { ItemTypeTile } from "@/components/ItemTypeBadge";
import { SecretField } from "@/components/SecretField";
import { TopBar } from "@/components/layout/TopBar";
import { Icon } from "@/components/ui/Icon";
import {
  Banner,
  Card,
  FormMessage,
  SectionHeader,
} from "@/components/ui/primitives";
import { useCreateAttachment } from "@/hooks/useAttachments";
import { newItemId, useVaultItems } from "@/hooks/useVaultItems";
import type { PickedImportFile } from "@/lib/backupFiles";
import { getMobileFirebaseServices } from "@/lib/firebaseServices";
import { yieldToUi } from "@/lib/yieldToUi";
import { makeStyles, useTheme } from "@/providers/ThemeProvider";
import { useVault } from "@/providers/VaultProvider";
import { radius } from "@/theme/tokens";

// zip.js (and the streams it needs) load only when the user imports or
// exports, never at app start.
const loadBackup = () => import("@kryvex/vault/backup");
const loadBackupFiles = () => import("@/lib/backupFiles");

interface PreviewRow {
  content: ItemContent;
  favorite: boolean;
  attachments: BackupItem["attachments"];
  sourceRow: number;
  match: boolean;
}

/** Replaces old attachment IDs in decrypted content after re-encrypting blobs (web parity). */
function remapContent(
  content: ItemContent,
  ids: Map<string, string>,
): ItemContent {
  if (
    content.type === "image" ||
    content.type === "pdf" ||
    content.type === "file"
  ) {
    const attachmentId = ids.get(content.attachmentId);
    if (!attachmentId)
      throw new Error("Backup attachment reference is missing.");
    return { ...content, attachmentId };
  }
  if (content.type === "governmentId") {
    const frontAttachmentId = ids.get(content.frontAttachmentId);
    const backAttachmentId = content.backAttachmentId
      ? ids.get(content.backAttachmentId)
      : undefined;
    if (!frontAttachmentId || (content.backAttachmentId && !backAttachmentId))
      throw new Error("Backup ID attachment reference is missing.");
    return {
      ...content,
      frontAttachmentId,
      ...(backAttachmentId ? { backAttachmentId } : {}),
    };
  }
  return content;
}

/**
 * Import & backup — RN counterpart of web's /import. CSV files and backups
 * are read and decrypted on this phone only; every imported item is
 * re-encrypted with fresh IDs and keys. Backups are encrypted with a
 * separate backup password (docs/CRYPTOGRAPHIC_ARCHITECTURE.md §12).
 */
export default function ImportScreen() {
  const { state } = useVault();
  const styles = useStyles();
  const { colors } = useTheme();
  const { items, loading, isOnline, conflicts, createItem } = useVaultItems();
  const createAttachment = useCreateAttachment();
  const [file, setFile] = useState<PickedImportFile | null>(null);
  const [importPassword, setImportPassword] = useState("");
  const [backupPassword, setBackupPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [preview, setPreview] = useState<PreviewRow[]>([]);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [copyRows, setCopyRows] = useState<Set<number>>(new Set());
  const [archive, setArchive] = useState<OpenBackup | null>(null);
  const [busy, setBusy] = useState<
    "pick" | "preview" | "import" | "export" | null
  >(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<string | null>(null);

  useEffect(
    () => () => {
      if (archive) void archive.close();
    },
    [archive],
  );

  // Drop plaintext CSV bytes when leaving the screen.
  useEffect(
    () => () => {
      if (file) wipeBytes(file.bytes);
    },
    [file],
  );

  if (state.status === "SIGNED_OUT") return <Redirect href="/sign-in" />;
  if (state.status !== "UNLOCKED") return <Redirect href="/unlock" />;

  function resetPreview() {
    setPreview([]);
    setCopyRows(new Set());
    setWarnings([]);
    if (archive) {
      void archive.close();
      setArchive(null);
    }
  }

  async function choose() {
    setError(null);
    setResult(null);
    setBusy("pick");
    try {
      const { pickImportFile } = await loadBackupFiles();
      const picked = await pickImportFile();
      if (!picked) return;
      if (file) wipeBytes(file.bytes);
      resetPreview();
      setFile(picked);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't open that file.");
    } finally {
      setBusy(null);
    }
  }

  async function prepare() {
    if (!file || !isOnline || loading) return;
    setBusy("preview");
    setError(null);
    setResult(null);
    await yieldToUi();
    try {
      const { importMatchKey, openBackupArchive, parsePasswordCsv } =
        await loadBackup();
      const existing = new Set(
        items.flatMap((i) =>
          i.deleted || i.decryptFailed ? [] : [importMatchKey(i.content)],
        ),
      );
      let rows: PreviewRow[];
      if (file.kind === "csv") {
        const parsed = parsePasswordCsv(new TextDecoder().decode(file.bytes));
        // The plaintext CSV bytes aren't needed once parsed.
        wipeBytes(file.bytes);
        setFile(null);
        setWarnings(parsed.warnings);
        rows = parsed.entries.map((entry) => ({
          ...entry,
          attachments: [],
          match: false,
        }));
      } else {
        if (!importPassword) throw new Error("Enter the backup password.");
        const opened = await openBackupArchive(file.bytes, importPassword);
        setArchive(opened);
        setImportPassword("");
        setWarnings([]);
        rows = opened.items.map((item, index) => ({
          ...item,
          sourceRow: index + 1,
          match: false,
        }));
      }
      const seen = new Set(existing);
      rows = rows.map((row) => {
        const key = importMatchKey(row.content);
        const match = seen.has(key);
        seen.add(key);
        return { ...row, match };
      });
      if (rows.length === 0)
        throw new Error("No supported items were found in this file.");
      setPreview(rows);
      setCopyRows(
        new Set(rows.filter((row) => !row.match).map((row) => row.sourceRow)),
      );
    } catch (e) {
      setPreview([]);
      setError(e instanceof Error ? e.message : "Could not preview this file.");
    } finally {
      setBusy(null);
    }
  }

  async function importSelected() {
    if (!isOnline || state.status !== "UNLOCKED" || preview.length === 0)
      return;
    setBusy("import");
    setError(null);
    let completed = 0;
    const failures: number[] = [];
    for (const row of preview) {
      if (!copyRows.has(row.sourceRow)) continue;
      try {
        const itemId = newItemId();
        const ids = new Map<string, string>();
        for (const attachment of row.attachments) {
          if (!archive) throw new Error("Backup file is closed.");
          const bytes = await archive.readAttachment(attachment.entry);
          // createAttachment encrypts, then zero-fills these bytes.
          ids.set(
            attachment.originalId,
            await createAttachment(
              { bytes, name: attachment.name, mimeType: attachment.mimeType },
              itemId,
            ),
          );
        }
        const content = remapContent(row.content, ids);
        await createItem(
          content.type,
          content,
          [...ids.values()],
          itemId,
          row.favorite,
          true,
        );
        completed++;
      } catch {
        secureLogger.error("Import row failed", { row: row.sourceRow });
        failures.push(row.sourceRow);
      }
    }
    setResult(
      `${completed} item${completed === 1 ? "" : "s"} imported.${
        failures.length ? ` Failed rows: ${failures.join(", ")}.` : ""
      }`,
    );
    resetPreview();
    if (file) wipeBytes(file.bytes);
    setFile(null);
    setBusy(null);
  }

  async function exportBackup() {
    if (!isOnline || loading || state.status !== "UNLOCKED") return;
    if (conflicts.length > 0) {
      setError("Resolve vault conflicts before exporting a full backup.");
      return;
    }
    if (backupPassword.length < 12 || backupPassword !== confirmPassword) {
      setError(
        "Enter and confirm a backup password of at least 12 characters.",
      );
      return;
    }
    setBusy("export");
    setError(null);
    setResult(null);
    await yieldToUi();
    try {
      const { firestore, storage } = getMobileFirebaseServices();
      const uid = state.user.uid;
      const vek = state.vaultEncryptionKey;
      const profile = (await fetchUserProfileDocument(firestore, uid)) as
        Record<string, unknown> | undefined;
      if (!profile) throw new Error("Profile is unavailable.");
      const savedSidebarLayout = profile.sidebarLayout
        ? decryptSidebarLayout(
            vek,
            encryptedEnvelopeSchema.parse(profile.sidebarLayout),
          )
        : defaultSidebarLayout();
      const remote = (await fetchVaultItems(firestore, uid)).map(
        (value) => vaultItemDocumentSchema.parse(value) as VaultItemDocument,
      );
      // Same consistency gate as web: export exactly what the server holds,
      // and only once this phone's view matches it.
      const remoteById = new Map(remote.map((doc) => [doc.id, doc]));
      for (const local of items) {
        const server = remoteById.get(local.id);
        if (
          !server ||
          server.revision !== local.revision ||
          server.deleted !== local.deleted ||
          server.favorite !== local.favorite ||
          JSON.stringify(server.wrappedItemKey) !==
            JSON.stringify(local.wrappedItemKey) ||
          JSON.stringify(server.encryptedData) !==
            JSON.stringify(local.encryptedData)
        ) {
          throw new Error(
            "Wait for vault changes to finish syncing before exporting.",
          );
        }
      }
      let exported = 0;
      async function* backupItems(): AsyncGenerator<BackupItemInput> {
        for (const doc of remote) {
          if (doc.deleted) continue;
          if (doc.ownerId !== uid)
            throw new Error("Vault item ownership mismatch.");
          const content = decryptItemContent(
            vek,
            doc.wrappedItemKey,
            doc.encryptedData,
          );
          const attachments: BackupAttachmentInput[] = [];
          for (const id of doc.attachmentRefs) {
            const attachment = attachmentDocumentSchema.parse(
              await fetchAttachmentDocument(firestore, uid, id),
            );
            if (
              attachment.deleted ||
              attachment.ownerId !== uid ||
              attachment.itemId !== doc.id
            )
              throw new Error("Attachment is unavailable.");
            const ciphertext = await downloadAttachmentBlob(storage, uid, id);
            const bytes = decryptAttachmentContent(
              vek,
              attachment.wrappedAttachmentKey,
              blobToAttachmentEnvelope(ciphertext),
            );
            const name = attachment.encryptedFileName
              ? decryptAttachmentFileName(
                  vek,
                  attachment.wrappedAttachmentKey,
                  attachment.encryptedFileName,
                )
              : "attachment";
            attachments.push({
              originalId: id,
              name,
              mimeType: attachment.mimeType,
              bytes,
            });
          }
          exported++;
          yield { content, favorite: doc.favorite, attachments };
        }
      }
      const { createBackupArchiveBytes } = await loadBackup();
      const { shareBackupArchive } = await loadBackupFiles();
      const archiveBytes = await createBackupArchiveBytes(
        backupItems(),
        backupPassword,
        savedSidebarLayout,
      );
      setBackupPassword("");
      setConfirmPassword("");
      await shareBackupArchive(
        archiveBytes,
        `kryvex-backup-${new Date().toISOString().slice(0, 10)}.kryvex`,
      );
      setResult(`Encrypted backup created with ${exported} items.`);
    } catch (e) {
      secureLogger.error("Backup export failed");
      setError(e instanceof Error ? e.message : "Backup export failed.");
    } finally {
      setBusy(null);
    }
  }

  const selectedCount = preview.filter((r) => copyRows.has(r.sourceRow)).length;

  return (
    <View style={styles.root}>
      <TopBar title="Import & backup" back />
      <ScrollView
        contentContainerStyle={styles.container}
        keyboardShouldPersistTaps="handled"
      >
        {!isOnline && (
          <Banner>
            Connect to the internet before importing or exporting.
          </Banner>
        )}
        {error && <Banner tone="error">{error}</Banner>}
        {result && (
          <Banner tone="info" icon="check-circle">
            {result}
          </Banner>
        )}

        <Card>
          <SectionHeader
            title="Import items"
            description="Chrome, Firefox, Bitwarden or 1Password CSV, or an encrypted Kryvex backup. Files are read on this phone. CSV exports contain plaintext passwords — delete the original when you're done."
          />
          <Button
            icon="file-plus"
            onPress={() => void choose()}
            loading={busy === "pick"}
            disabled={busy !== null && busy !== "pick"}
          >
            {file ? "Choose a different file" : "Choose file"}
          </Button>
          {file && (
            <View style={styles.fileRow}>
              <Icon
                name={file.kind === "csv" ? "file-text" : "archive"}
                size={18}
                color={colors.primarySoft}
              />
              <Text style={styles.fileName} numberOfLines={1}>
                {file.name}
              </Text>
            </View>
          )}
          {file?.kind === "kryvex" && (
            <SecretField
              label="Backup password"
              value={importPassword}
              onChange={setImportPassword}
              copyable={false}
            />
          )}
          {file && (
            <Button
              variant="primary"
              onPress={() => void prepare()}
              loading={busy === "preview"}
              disabled={
                !isOnline || loading || (busy !== null && busy !== "preview")
              }
            >
              {busy === "preview" ? "Reading…" : "Preview import"}
            </Button>
          )}
          {warnings.map((w) => (
            <FormMessage key={w} tone="muted">
              {w}
            </FormMessage>
          ))}
        </Card>

        {preview.length > 0 && (
          <Card>
            <SectionHeader
              title={`${selectedCount} of ${preview.length} selected`}
              description="Likely duplicates of items already in your vault start unselected. Selected items are imported as new copies."
            />
            {preview.map((row) => {
              const selected = copyRows.has(row.sourceRow);
              return (
                <Pressable
                  key={row.sourceRow}
                  style={[styles.previewRow, selected && styles.previewRowOn]}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: selected }}
                  onPress={() =>
                    setCopyRows((current) => {
                      const next = new Set(current);
                      if (next.has(row.sourceRow)) next.delete(row.sourceRow);
                      else next.add(row.sourceRow);
                      return next;
                    })
                  }
                >
                  <Icon
                    name={selected ? "check-square" : "square"}
                    size={20}
                    color={selected ? colors.primarySoft : colors.textMuted}
                  />
                  <ItemTypeTile type={row.content.type} size={32} />
                  <View style={styles.flex}>
                    <Text style={styles.previewTitle} numberOfLines={1}>
                      {row.content.title}
                    </Text>
                    <Text style={styles.previewMeta}>
                      {ITEM_TYPE_LABELS[row.content.type]}
                      {row.attachments.length
                        ? ` · ${row.attachments.length} file${row.attachments.length === 1 ? "" : "s"}`
                        : ""}
                      {row.match ? " · Already in vault" : ""}
                    </Text>
                  </View>
                </Pressable>
              );
            })}
            <Button
              variant="primary"
              icon="download"
              onPress={() => void importSelected()}
              loading={busy === "import"}
              disabled={
                !isOnline ||
                selectedCount === 0 ||
                (busy !== null && busy !== "import")
              }
            >
              {busy === "import"
                ? "Encrypting & importing…"
                : `Import ${selectedCount} item${selectedCount === 1 ? "" : "s"}`}
            </Button>
          </Card>
        )}

        <Card>
          <SectionHeader
            title="Encrypted backup"
            description="Exports every item and file into a .kryvex archive encrypted with a separate backup password. You'll need that password to restore it — Kryvex can't recover it."
          />
          <SecretField
            label="Backup password"
            value={backupPassword}
            onChange={setBackupPassword}
            copyable={false}
          />
          <SecretField
            label="Confirm backup password"
            value={confirmPassword}
            onChange={setConfirmPassword}
            copyable={false}
          />
          <Button
            icon="upload"
            onPress={() => void exportBackup()}
            loading={busy === "export"}
            disabled={
              !isOnline || loading || (busy !== null && busy !== "export")
            }
          >
            {busy === "export" ? "Encrypting backup…" : "Export backup"}
          </Button>
        </Card>
      </ScrollView>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.background },
  container: { padding: 16, gap: 14, paddingBottom: 40 },
  flex: { flex: 1 },
  fileRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: c.surface2,
    borderRadius: radius.md,
    padding: 12,
  },
  fileName: { flex: 1, fontSize: 14, fontWeight: "600", color: c.foreground },
  previewRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderWidth: 1,
    borderColor: c.border,
    borderRadius: radius.md,
    padding: 10,
  },
  previewRowOn: { borderColor: c.primarySoft, backgroundColor: c.primaryTint },
  previewTitle: { fontSize: 14, fontWeight: "600", color: c.foreground },
  previewMeta: { fontSize: 12, color: c.textSecondary },
}));
