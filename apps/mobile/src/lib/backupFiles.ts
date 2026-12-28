import * as DocumentPicker from "expo-document-picker";
import { File, Paths } from "expo-file-system";
import { configure as configureZip } from "@zip.js/zip.js";
import { shareDecryptedFile } from "./attachmentFiles";

// zip.js runs inline on React Native: no web workers, no CompressionStream
// (backups are written stored/level 0). Streams come from src/polyfills.ts.
configureZip({ useWebWorkers: false, useCompressionStream: false });

/** CSV exports are small; web uses the same 5 MB cap. */
export const MAX_CSV_BYTES = 5_000_000;
/** Whole backup is held in memory on the phone (web streams instead). */
export const MAX_MOBILE_BACKUP_BYTES = 250_000_000;

export interface PickedImportFile {
  name: string;
  kind: "csv" | "kryvex";
  bytes: Uint8Array;
}

/**
 * Picks a CSV or .kryvex file, reads it, and deletes the picker's copy from
 * this app's cache straight away — a CSV export holds plaintext passwords.
 * Returns null if the user cancelled.
 */
export async function pickImportFile(): Promise<PickedImportFile | null> {
  const result = await DocumentPicker.getDocumentAsync({
    type: "*/*",
    multiple: false,
    copyToCacheDirectory: true,
  });
  const asset = result.canceled ? undefined : result.assets[0];
  if (!asset) return null;
  const lower = asset.name.toLowerCase();
  const kind = lower.endsWith(".csv")
    ? "csv"
    : lower.endsWith(".kryvex")
      ? "kryvex"
      : null;
  const file = new File(asset.uri);
  try {
    if (!kind) throw new Error("Choose a CSV or .kryvex backup file.");
    const limit = kind === "csv" ? MAX_CSV_BYTES : MAX_MOBILE_BACKUP_BYTES;
    if (asset.size !== undefined && asset.size > limit) {
      throw new Error(
        kind === "csv"
          ? "CSV exceeds the 5 MB limit."
          : "Backup exceeds the 250 MB limit on mobile.",
      );
    }
    const bytes = await file.bytes();
    if (bytes.length > limit) throw new Error("File is too large.");
    return { name: asset.name, kind, bytes };
  } finally {
    if (asset.uri.startsWith(Paths.cache.uri)) {
      try {
        file.delete();
      } catch {
        // Already gone.
      }
    }
  }
}

/**
 * Hands an encrypted .kryvex archive to the system share sheet (save to
 * Files/Drive, send). Reuses the private temp-file path, so the copy is
 * deleted after a delay and on lock/sign-out/start.
 */
export async function shareBackupArchive(
  bytes: Uint8Array,
  fileName: string,
): Promise<void> {
  await shareDecryptedFile(bytes, fileName, "application/octet-stream");
}
