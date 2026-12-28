"use client";

import { useEffect, useMemo, useState } from "react";
import { Download, Upload } from "lucide-react";
import { Button, Input, Alert } from "@kryvex/ui";
import {
  downloadAttachmentBlob,
  fetchAttachmentDocument,
  fetchUserProfileDocument,
  fetchVaultItems,
  initializeKryvexFirebase,
} from "@kryvex/firebase";
import type { ItemContent, VaultItemDocument } from "@kryvex/types";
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
import { BackLink } from "@/components/layout/BackLink";
import { newItemId, useVaultItems } from "@/hooks/useVaultItems";
import { useCreateAttachment } from "@/hooks/useCreateAttachment";
import { useSidebarLayout } from "@/hooks/useSidebarLayout";
import {
  createBackupArchive,
  openBackupArchive,
  type BackupItem,
  type OpenBackup,
} from "@kryvex/vault/backup";
import { importMatchKey, parsePasswordCsv } from "@kryvex/vault/backup";
import {
  webFirebaseAppCheckOptions,
  webFirebaseConfig,
  webFirebaseEmulatorEnv,
} from "@/lib/firebaseConfig";
import { useVault } from "@/providers/VaultProvider";
import { wipeBytes } from "@kryvex/crypto";

interface PreviewRow {
  content: ItemContent;
  favorite: boolean;
  attachments: BackupItem["attachments"];
  sourceRow: number;
  match: boolean;
}

function services() {
  return initializeKryvexFirebase(
    webFirebaseConfig,
    webFirebaseEmulatorEnv,
    webFirebaseAppCheckOptions,
  );
}

/** Replaces old attachment IDs in decrypted content after re-encrypting blobs. */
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

export default function ImportPage() {
  const { state } = useVault();
  const { items, loading, isOnline, conflicts, createItem } = useVaultItems();
  const createAttachment = useCreateAttachment();
  const { revision: sidebarRevision, save: saveSidebarLayout } =
    useSidebarLayout();
  const [file, setFile] = useState<File | null>(null);
  const [importPassword, setImportPassword] = useState("");
  const [backupPassword, setBackupPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [preview, setPreview] = useState<PreviewRow[]>([]);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [copyRows, setCopyRows] = useState<Set<number>>(new Set());
  const [archive, setArchive] = useState<OpenBackup | null>(null);
  const [restoreSidebar, setRestoreSidebar] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<string | null>(null);

  useEffect(
    () => () => {
      if (archive) void archive.close();
    },
    [archive],
  );
  const existing = useMemo(
    () =>
      new Set(
        items.flatMap((i) =>
          i.deleted || i.decryptFailed ? [] : [importMatchKey(i.content)],
        ),
      ),
    [items],
  );

  async function prepare() {
    if (!file || !isOnline || loading) return;
    setBusy(true);
    setError(null);
    setResult(null);
    if (archive) {
      await archive.close();
      setArchive(null);
    }
    try {
      let rows: PreviewRow[];
      let backupLayoutAvailable = false;
      if (file.name.toLowerCase().endsWith(".csv")) {
        if (file.size > 5_000_000)
          throw new Error("CSV exceeds the 5 MB limit.");
        const parsed = parsePasswordCsv(await file.text());
        setWarnings(parsed.warnings);
        rows = parsed.entries.map((entry) => ({
          ...entry,
          attachments: [],
          match: existing.has(importMatchKey(entry.content)),
        }));
      } else if (file.name.toLowerCase().endsWith(".kryvex")) {
        if (!importPassword) throw new Error("Enter the backup password.");
        const opened = await openBackupArchive(file, importPassword);
        backupLayoutAvailable = Boolean(opened.sidebarLayout);
        setArchive(opened);
        setRestoreSidebar(false);
        setImportPassword("");
        setWarnings([]);
        rows = opened.items.map((item, index) => ({
          ...item,
          sourceRow: index + 1,
          match: existing.has(importMatchKey(item.content)),
        }));
      } else throw new Error("Choose a CSV or .kryvex backup file.");
      const seen = new Set(existing);
      rows = rows.map((row) => {
        const key = importMatchKey(row.content);
        const match = seen.has(key);
        seen.add(key);
        return { ...row, match };
      });
      if (rows.length === 0 && !backupLayoutAvailable)
        throw new Error("No supported items were found in this file.");
      setPreview(rows);
      setCopyRows(
        new Set(rows.filter((row) => !row.match).map((row) => row.sourceRow)),
      );
    } catch (e) {
      setPreview([]);
      setError(e instanceof Error ? e.message : "Could not preview this file.");
    } finally {
      setBusy(false);
    }
  }

  async function importSelected() {
    if (
      !isOnline ||
      state.status !== "UNLOCKED" ||
      (!preview.length && !(archive?.sidebarLayout && restoreSidebar))
    )
      return;
    setBusy(true);
    setError(null);
    if (restoreSidebar && archive?.sidebarLayout) {
      try {
        await saveSidebarLayout(archive.sidebarLayout, sidebarRevision);
      } catch (error) {
        setError(
          error instanceof Error ? error.message : "Could not restore sidebar.",
        );
        setBusy(false);
        return;
      }
    }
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
          const blob = new File(
            [bytes.slice().buffer as ArrayBuffer],
            attachment.name,
            { type: attachment.mimeType },
          );
          wipeBytes(bytes);
          ids.set(attachment.originalId, await createAttachment(blob, itemId));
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
        failures.push(row.sourceRow);
      }
    }
    setResult(
      `${completed} item${completed === 1 ? "" : "s"} imported.${failures.length ? ` Failed rows: ${failures.join(", ")}.` : ""}`,
    );
    setPreview([]);
    setCopyRows(new Set());
    setArchive(null);
    setBusy(false);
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
    setBusy(true);
    setError(null);
    setResult(null);
    type BackupWritable = WritableStream<Uint8Array> & {
      close: () => Promise<void>;
      abort: () => Promise<void>;
    };
    let writable: BackupWritable | null = null;
    try {
      const suggestedName = `kryvex-backup-${new Date().toISOString().slice(0, 10)}.kryvex`;
      const picker = (
        window as Window & {
          showSaveFilePicker?: (options: unknown) => Promise<{
            createWritable: () => Promise<BackupWritable>;
          }>;
        }
      ).showSaveFilePicker;
      if (picker) {
        const handle = await picker.call(window, {
          suggestedName,
          types: [
            {
              description: "Kryvex encrypted backup",
              accept: { "application/octet-stream": [".kryvex"] },
            },
          ],
        });
        writable = await handle.createWritable();
      }
      const { firestore, storage } = services();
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
      async function* backupItems() {
        for (const doc of remote) {
          if (doc.deleted) continue;
          if (doc.ownerId !== uid)
            throw new Error("Vault item ownership mismatch.");
          const content = decryptItemContent(
            vek,
            doc.wrappedItemKey,
            doc.encryptedData,
          );
          const attachments = [];
          for (const id of doc.attachmentRefs) {
            const attachmentRaw = await fetchAttachmentDocument(
              firestore,
              uid,
              id,
            );
            const attachment = attachmentDocumentSchema.parse(attachmentRaw);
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
      const blob = await createBackupArchive(
        backupItems(),
        backupPassword,
        writable ?? undefined,
        savedSidebarLayout,
      );
      if (writable) {
        await (writable as BackupWritable).close();
      } else if (blob) {
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = suggestedName;
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 60_000);
      }
      setResult(`Encrypted backup created with ${exported} items.`);
      setBackupPassword("");
      setConfirmPassword("");
    } catch (e) {
      if (writable)
        await (writable as BackupWritable).abort().catch(() => undefined);
      if (!(e instanceof DOMException && e.name === "AbortError"))
        setError(e instanceof Error ? e.message : "Backup export failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-6 sm:px-8">
      <BackLink href="/" label="Back to vault" />
      <h1 className="text-2xl font-semibold">Import and backup</h1>
      {!isOnline && (
        <Alert variant="warning">
          Connect to the internet before importing or exporting.
        </Alert>
      )}
      {error && <Alert variant="destructive">{error}</Alert>}
      {result && <Alert>{result}</Alert>}
      <section className="flex flex-col gap-3 rounded-xl border border-border bg-card p-5">
        <h2 className="font-semibold">Import items</h2>
        <p className="text-sm text-text-secondary">
          Choose a Chrome, Firefox, Bitwarden, or 1Password CSV, or an encrypted
          Kryvex backup. Files are read in this browser. CSV exports contain
          plaintext passwords; delete the original CSV when finished.
        </p>
        <label className="relative flex h-11 w-full cursor-pointer items-center gap-2.5 rounded-md border border-border-strong bg-surface px-3.5 text-sm text-foreground shadow-sm transition-colors hover:border-primary hover:bg-surface-2 focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/40">
          <Upload
            className="h-4 w-4 shrink-0 text-text-secondary"
            aria-hidden="true"
          />
          <span className="min-w-0 truncate text-left">
            {file ? file.name : "Choose a CSV or Kryvex backup"}
          </span>
          <input
            type="file"
            accept=".csv,.kryvex"
            aria-label="Import file"
            className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
            onChange={(e) => {
              setArchive(null);
              setRestoreSidebar(false);
              setFile(e.target.files?.[0] ?? null);
              setPreview([]);
              setResult(null);
            }}
          />
        </label>
        {file?.name.toLowerCase().endsWith(".kryvex") && (
          <Input
            type="password"
            aria-label="Backup password for import"
            placeholder="Backup password"
            value={importPassword}
            onChange={(e) => setImportPassword(e.target.value)}
          />
        )}
        <Button
          onClick={() => void prepare()}
          disabled={!file || !isOnline || busy || loading}
        >
          <Upload className="h-4 w-4" />
          Preview import
        </Button>
        {warnings.length > 0 && (
          <Alert variant="warning">
            {warnings.length} rows need attention:{" "}
            {warnings.slice(0, 5).join(" ")}
          </Alert>
        )}
        {(preview.length > 0 || archive?.sidebarLayout) && (
          <div className="flex flex-col gap-3">
            <p className="text-sm">
              {preview.length} valid items. Matches are skipped unless you
              choose to import a copy.
            </p>
            {archive?.sidebarLayout && (
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={restoreSidebar}
                  onChange={(event) => setRestoreSidebar(event.target.checked)}
                />
                Restore saved sidebar groups and links from this backup
              </label>
            )}
            <div className="max-h-80 overflow-auto rounded-lg border border-border">
              {preview.map((row) => (
                <label
                  key={row.sourceRow}
                  className="flex items-center gap-3 border-b border-border p-3 text-sm last:border-0"
                >
                  <input
                    type="checkbox"
                    checked={copyRows.has(row.sourceRow)}
                    onChange={(e) =>
                      setCopyRows((old) => {
                        const next = new Set(old);
                        if (e.target.checked) next.add(row.sourceRow);
                        else next.delete(row.sourceRow);
                        return next;
                      })
                    }
                  />
                  <span className="min-w-0 flex-1 truncate">
                    {row.content.title}
                  </span>
                  <span className="text-text-secondary">
                    {row.match ? "Match · import a copy" : row.content.type}
                  </span>
                </label>
              ))}
            </div>
            <Button
              onClick={() => void importSelected()}
              disabled={
                busy || !isOnline || (copyRows.size === 0 && !restoreSidebar)
              }
            >
              Import {copyRows.size} selected
              {restoreSidebar ? " and restore sidebar" : ""}
            </Button>
          </div>
        )}
      </section>
      <section className="flex flex-col gap-3 rounded-xl border border-border bg-card p-5">
        <h2 className="font-semibold">Export encrypted backup</h2>
        <p className="text-sm text-text-secondary">
          Includes all vault items, attachments, and saved sidebar layout. Keep
          this password safe; it is required to restore the file.
        </p>
        <Input
          type="password"
          aria-label="New backup password"
          placeholder="New backup password (12+ characters)"
          value={backupPassword}
          onChange={(e) => setBackupPassword(e.target.value)}
        />
        <Input
          type="password"
          aria-label="Confirm backup password"
          placeholder="Confirm backup password"
          value={confirmPassword}
          onChange={(e) => setConfirmPassword(e.target.value)}
        />
        <Button
          onClick={() => void exportBackup()}
          disabled={busy || !isOnline || loading}
        >
          <Download className="h-4 w-4" />
          Download backup
        </Button>
      </section>
    </main>
  );
}
