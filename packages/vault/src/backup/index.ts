/**
 * Encrypted `.kryvex` backups and password-manager CSV import, shared by web
 * and mobile so the archive format cannot drift between them. Kept behind
 * the `@kryvex/vault/backup` subpath so zip.js only loads where it's used.
 * See docs/CRYPTOGRAPHIC_ARCHITECTURE.md §12.
 */
export {
  createBackupArchive,
  createBackupArchiveBytes,
  openBackupArchive,
} from "./archive";
export type {
  BackupAttachmentInput,
  BackupItem,
  BackupItemInput,
  OpenBackup,
} from "./archive";
export { importMatchKey, parsePasswordCsv } from "./importCsv";
export type { CsvImportPreview, CsvSource, ImportedEntry } from "./importCsv";
