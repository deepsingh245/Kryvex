import { decryptBytes, encryptBytes } from "@kryvex/crypto";
import type { EncryptedEnvelope } from "@kryvex/types";
import { z } from "zod";

export const SIDEBAR_CATEGORIES = [
  "login",
  "email",
  "secureNote",
  "card",
  "identity",
  "apiKey",
  "recoveryCodes",
  "files",
  "governmentId",
] as const;

export const sidebarLinkSchema = z
  .object({
    id: z.string().min(1).max(100),
    kind: z.enum(["category", "tag"]),
    value: z.string().trim().min(1).max(100),
    label: z.string().trim().min(1).max(100).optional(),
  })
  .refine(
    (link) =>
      link.kind !== "category" ||
      (SIDEBAR_CATEGORIES as readonly string[]).includes(link.value),
    "Unknown category.",
  );

export const sidebarLayoutSchema = z
  .object({
    version: z.literal(1),
    links: z.array(sidebarLinkSchema).max(100),
    groups: z
      .array(
        z.object({
          id: z.string().min(1).max(100),
          name: z.string().trim().min(1).max(60),
          links: z.array(sidebarLinkSchema).max(100),
        }),
      )
      .max(30),
  })
  .superRefine((layout, ctx) => {
    const ids = [
      ...layout.links.map((link) => link.id),
      ...layout.groups.flatMap((group) => [
        group.id,
        ...group.links.map((link) => link.id),
      ]),
    ];
    if (new Set(ids).size !== ids.length)
      ctx.addIssue({
        code: "custom",
        message: "Sidebar entries need unique IDs.",
      });
  });

export type SidebarLink = z.infer<typeof sidebarLinkSchema>;
export type SidebarLayout = z.infer<typeof sidebarLayoutSchema>;

export function defaultSidebarLayout(): SidebarLayout {
  return {
    version: 1,
    links: SIDEBAR_CATEGORIES.map((value) => ({
      id: `default-${value}`,
      kind: "category" as const,
      value,
    })),
    groups: [],
  };
}

export function encryptSidebarLayout(
  vaultEncryptionKey: Uint8Array,
  layout: SidebarLayout,
): EncryptedEnvelope {
  const validated = sidebarLayoutSchema.parse(layout);
  return encryptBytes(
    vaultEncryptionKey,
    new TextEncoder().encode(JSON.stringify(validated)),
  );
}

export function decryptSidebarLayout(
  vaultEncryptionKey: Uint8Array,
  envelope: EncryptedEnvelope,
): SidebarLayout {
  try {
    const plaintext = decryptBytes(vaultEncryptionKey, envelope);
    return sidebarLayoutSchema.parse(
      JSON.parse(new TextDecoder().decode(plaintext)),
    );
  } catch {
    throw new Error("Unable to decrypt sidebar layout.");
  }
}
