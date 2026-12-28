import { decryptBytes, encryptBytes } from "@kryvex/crypto";
import type { EncryptedEnvelope } from "@kryvex/types";
import { encryptedEnvelopeSchema } from "@kryvex/validation";

/**
 * Profile name/contact phone, encrypted under the VEK as one envelope
 * (docs/DATA_MODEL.md §4). Shared by web and mobile so both read and write
 * the identical JSON shape. Decryption fails closed (throws) on tamper.
 */
export interface PersonalDetails {
  name: string;
  phone: string;
}

export const PERSONAL_DETAILS_LIMITS = { name: 100, phone: 40 } as const;

export function encryptPersonalDetails(
  vaultEncryptionKey: Uint8Array,
  details: PersonalDetails,
): EncryptedEnvelope {
  const name = details.name.trim();
  const phone = details.phone.trim();
  if (
    name.length > PERSONAL_DETAILS_LIMITS.name ||
    phone.length > PERSONAL_DETAILS_LIMITS.phone
  ) {
    throw new Error("Name or phone is too long.");
  }
  const payload = new TextEncoder().encode(JSON.stringify({ name, phone }));
  return encryptBytes(vaultEncryptionKey, payload);
}

export function decryptPersonalDetails(
  vaultEncryptionKey: Uint8Array,
  rawEnvelope: unknown,
): PersonalDetails {
  const raw = decryptBytes(
    vaultEncryptionKey,
    encryptedEnvelopeSchema.parse(rawEnvelope),
  );
  const parsed = JSON.parse(new TextDecoder().decode(raw)) as {
    name?: unknown;
    phone?: unknown;
  };
  return {
    name: typeof parsed.name === "string" ? parsed.name : "",
    phone: typeof parsed.phone === "string" ? parsed.phone : "",
  };
}
