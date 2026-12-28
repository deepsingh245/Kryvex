import {
  BlobReader,
  BlobWriter,
  TextReader,
  TextWriter,
  Uint8ArrayReader,
  Uint8ArrayWriter,
  ZipReader,
  ZipWriter,
  type FileEntry,

} from "@zip.js/zip.js";
import {
  DEFAULT_KDF_PARAMS,
  bytesToHex,
  decryptBytes,
  deriveBackupKey,
  encryptBytes,
  generateKdfSalt,
  hexToBytes,
  wipeBytes,
} from "@kryvex/crypto";
import type { ItemContent } from "@kryvex/types";
import { itemContentSchema, encryptedEnvelopeSchema } from "@kryvex/validation";
import {
  attachmentEnvelopeToBlob,
  blobToAttachmentEnvelope,
} from "../attachmentCrypto";
import { sidebarLayoutSchema, type SidebarLayout } from "../sidebarLayout";
import { z } from "zod";

const HEADER = "header.json";
const MANIFEST = "manifest.enc";
const MAX_ARCHIVE_BYTES = 250_000_000;
const MAX_IMPORT_BYTES = 2_000_000_000;
const MAX_ATTACHMENT_BYTES = 50_000_000;

const headerSchema = z.object({
  format: z.literal("kryvex-backup"),
  version: z.literal(1),
  salt: z.string().regex(/^[a-f0-9]{32}$/),
  kdf: z.object({
    memoryKiB: z.number().int(),
    iterations: z.number().int(),
    parallelism: z.number().int(),
    version: z.number().int(),
  }),
});
const attachmentSchema = z.object({
  originalId: z.string().min(1),
  name: z.string(),
  mimeType: z.string().min(1),
  entry: z.string().regex(/^files\/[0-9]+\.bin$/),
  sizeBytes: z.number().int().min(0).max(MAX_ATTACHMENT_BYTES),
});
const manifestSchema = z.object({
  version: z.literal(1),
  sidebarLayout: sidebarLayoutSchema.optional(),
  items: z
    .array(
      z.object({
        content: itemContentSchema,
        favorite: z.boolean(),
        attachments: z.array(attachmentSchema),
      }),
    )
    .max(10_000),
});

export type BackupItem = z.infer<typeof manifestSchema>["items"][number];
export interface BackupAttachmentInput {
  originalId: string;
  name: string;
  mimeType: string;
  bytes: Uint8Array;
}
export interface BackupItemInput {
  content: ItemContent;
  favorite: boolean;
  attachments: BackupAttachmentInput[];
}

/**
 * Browser entry point: returns a Blob, or streams into `output` (e.g. a
 * file-system writable) and returns null. Only ciphertext leaves this
 * function. ZIP is a container, not encryption.
 */
export async function createBackupArchive(
  items: AsyncIterable<BackupItemInput> | BackupItemInput[],
  password: string,
  output?: WritableStream<Uint8Array>,
  sidebarLayout?: SidebarLayout,
): Promise<Blob | null> {
  const blobWriter = output ? null : new BlobWriter("application/octet-stream");
  await writeBackupArchive(
    items,
    password,
    output ?? blobWriter!,
    Boolean(output),
    !output,
    sidebarLayout,
  );
  if (output) return null;
  const blob = await blobWriter!.getData();
  if (blob.size > MAX_ARCHIVE_BYTES)
    throw new Error("Backup exceeds the 250 MB browser download limit.");
  return blob;
}

/**
 * In-memory entry point for React Native (no Blob streaming there): same
 * archive format, returned as bytes for the caller to write to a private
 * temp file and hand to the share sheet.
 */
export async function createBackupArchiveBytes(
  items: AsyncIterable<BackupItemInput> | BackupItemInput[],
  password: string,
  sidebarLayout?: SidebarLayout,
): Promise<Uint8Array> {
  const bytesWriter = new Uint8ArrayWriter();
  await writeBackupArchive(
    items,
    password,
    bytesWriter,
    false,
    true,
    sidebarLayout,
  );
  return await bytesWriter.getData();
}

async function writeBackupArchive(
  items: AsyncIterable<BackupItemInput> | BackupItemInput[],
  password: string,
  target: ConstructorParameters<typeof ZipWriter>[0],
  preventClose: boolean,
  enforceSizeLimit: boolean,
  sidebarLayout: SidebarLayout | undefined,
): Promise<void> {
  if (password.length < 12)
    throw new Error("Choose a backup password of at least 12 characters.");
  const salt = generateKdfSalt();
  const key = await deriveBackupKey(password, salt);
  const writer = new ZipWriter(target, {
    level: 0,
    preventClose,
  });
  try {
    await writer.add(
      HEADER,
      new TextReader(
        JSON.stringify({
          format: "kryvex-backup",
          version: 1,
          salt: bytesToHex(salt),
          kdf: DEFAULT_KDF_PARAMS,
        }),
      ),
    );
    let fileNumber = 0;
    const manifestItems: BackupItem[] = [];
    let estimatedBytes = 0;
    for await (const item of items) {
      const attachments: BackupItem["attachments"] = [];
      for (const file of item.attachments) {
        if (file.bytes.length > MAX_ATTACHMENT_BYTES)
          throw new Error("An attachment exceeds the 50 MB backup limit.");
        estimatedBytes += file.bytes.length + 1024;
        if (enforceSizeLimit && estimatedBytes > MAX_ARCHIVE_BYTES)
          throw new Error("Backup exceeds the 250 MB in-memory limit.");
        const entry = `files/${fileNumber++}.bin`;
        try {
          const ciphertext = attachmentEnvelopeToBlob(
            encryptBytes(key, file.bytes),
          );
          await writer.add(entry, new Uint8ArrayReader(ciphertext));
        } finally {
          wipeBytes(file.bytes);
        }
        attachments.push({
          originalId: file.originalId,
          name: file.name,
          mimeType: file.mimeType,
          entry,
          sizeBytes: file.bytes.length,
        });
      }
      manifestItems.push({
        content: item.content,
        favorite: item.favorite,
        attachments,
      });
    }
    const manifest = manifestSchema.parse({
      version: 1,
      items: manifestItems,
      sidebarLayout,
    });
    const manifestBytes = new TextEncoder().encode(JSON.stringify(manifest));
    if (manifestBytes.length > 20_000_000)
      throw new Error("Backup manifest exceeds the 20 MB limit.");
    try {
      await writer.add(
        MANIFEST,
        new TextReader(JSON.stringify(encryptBytes(key, manifestBytes))),
      );
    } finally {
      wipeBytes(manifestBytes);
    }
    await writer.close();
  } finally {
    wipeBytes(key);
  }
}

export interface OpenBackup {
  items: BackupItem[];
  sidebarLayout?: SidebarLayout | undefined;
  readAttachment: (entry: string) => Promise<Uint8Array>;
  close: () => Promise<void>;
}

/** Validates shape, entry names and every AEAD tag before returning preview data. */
export async function openBackupArchive(
  source: Blob | Uint8Array,
  password: string,
): Promise<OpenBackup> {
  const size = source instanceof Uint8Array ? source.length : source.size;
  if (size > MAX_IMPORT_BYTES)
    throw new Error("Backup exceeds the 2 GB import limit.");
  const reader = new ZipReader(
    source instanceof Uint8Array
      ? new Uint8ArrayReader(source)
      : new BlobReader(source),
    { strictness: "strict" },
  );
  let key: Uint8Array | undefined;
  try {
    const all = await reader.getEntries();
    if (all.length > 20_002) throw new Error("Backup has too many entries.");
    const entries = new Map<string, FileEntry>();
    for (const entry of all) {
      if (
        entry.directory ||
        entries.has(entry.filename) ||
        (entry.filename !== HEADER &&
          entry.filename !== MANIFEST &&
          !/^files\/[0-9]+\.bin$/.test(entry.filename))
      ) {
        throw new Error("Backup contains an unexpected entry.");
      }
      entries.set(entry.filename, entry);
    }
    const headerEntry = entries.get(HEADER);
    const manifestEntry = entries.get(MANIFEST);
    if (
      !headerEntry ||
      !manifestEntry ||
      (headerEntry.uncompressedSize ?? 0) > 4096 ||
      (manifestEntry.uncompressedSize ?? 0) > 20_000_000
    ) {
      throw new Error("Invalid backup header or manifest.");
    }
    const header = headerSchema.parse(
      JSON.parse(await headerEntry.getData(new TextWriter())),
    );
    key = await deriveBackupKey(password, hexToBytes(header.salt), header.kdf);
    const envelope = encryptedEnvelopeSchema.parse(
      JSON.parse(await manifestEntry.getData(new TextWriter())),
    );
    const manifest = manifestSchema.parse(
      JSON.parse(new TextDecoder().decode(decryptBytes(key, envelope))),
    );
    const referenced = new Set(
      manifest.items.flatMap((item) => item.attachments.map((a) => a.entry)),
    );
    if (
      referenced.size !==
        manifest.items.reduce((n, item) => n + item.attachments.length, 0) ||
      entries.size !== referenced.size + 2
    )
      throw new Error("Backup entry list is inconsistent.");
    for (const item of manifest.items) {
      const expected =
        item.content.type === "image" ||
        item.content.type === "pdf" ||
        item.content.type === "file"
          ? [item.content.attachmentId]
          : item.content.type === "governmentId"
            ? [
                item.content.frontAttachmentId,
                item.content.backAttachmentId,
              ].filter((id): id is string => Boolean(id))
            : [];
      const actual = item.attachments.map(
        (attachment) => attachment.originalId,
      );
      if (
        expected.length !== actual.length ||
        new Set(actual).size !== actual.length ||
        expected.some((id) => !actual.includes(id))
      )
        throw new Error("Backup attachment references are inconsistent.");
    }
    const readAttachment = async (name: string): Promise<Uint8Array> => {
      const entry = entries.get(name);
      if (
        !referenced.has(name) ||
        !entry ||
        (entry.uncompressedSize ?? 0) > MAX_ATTACHMENT_BYTES + 28
      )
        throw new Error("Invalid backup attachment.");
      const encrypted = await entry.getData(new Uint8ArrayWriter());
      return decryptBytes(key!, blobToAttachmentEnvelope(encrypted));
    };
    for (const item of manifest.items) {
      for (const attachment of item.attachments) {
        const bytes = await readAttachment(attachment.entry);
        if (bytes.length !== attachment.sizeBytes)
          throw new Error("Backup attachment size mismatch.");
        wipeBytes(bytes);
      }
    }
    let closed = false;
    return {
      items: manifest.items,
      sidebarLayout: manifest.sidebarLayout,
      readAttachment,
      close: async () => {
        if (closed) return;
        closed = true;
        wipeBytes(key!);
        await reader.close();
      },
    };
  } catch {
    if (key) wipeBytes(key);
    await reader.close();
    throw new Error("Unable to open backup. Check the password and file.");
  }
}
