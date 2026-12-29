import { decryptBytes, encryptBytes } from "@kryvex/crypto";
import type { EncryptedEnvelope } from "@kryvex/types";
import { z } from "zod";

const listSchema = z.array(z.string().min(1).max(255)).max(5000);

/**
 * Sites where Kryvex was told never to offer saving. Encrypted with the vault
 * key because a list of hostnames says a lot about a person.
 */
export function encryptNeverSites(
  vaultEncryptionKey: Uint8Array,
  hostnames: readonly string[],
): EncryptedEnvelope {
  const unique = [...new Set(hostnames)].sort();
  return encryptBytes(
    vaultEncryptionKey,
    new TextEncoder().encode(JSON.stringify(unique)),
  );
}

/** An unreadable list counts as empty: the worst case is one extra prompt. */
export function decryptNeverSites(
  vaultEncryptionKey: Uint8Array,
  envelope: EncryptedEnvelope | undefined,
): string[] {
  if (!envelope) return [];
  try {
    const bytes = decryptBytes(vaultEncryptionKey, envelope);
    return listSchema.parse(JSON.parse(new TextDecoder().decode(bytes)));
  } catch {
    return [];
  }
}
