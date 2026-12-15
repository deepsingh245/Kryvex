import { describe, expect, it } from "vitest";
import { generateKey } from "@kryvex/crypto";
import {
  defaultSidebarLayout,
  decryptSidebarLayout,
  encryptSidebarLayout,
  sidebarLayoutSchema,
} from "./sidebarLayout";

describe("encrypted sidebar layout", () => {
  it("starts with the existing built-in categories", () => {
    const layout = defaultSidebarLayout();
    expect(layout.links.map((link) => link.value)).toEqual([
      "login",
      "email",
      "secureNote",
      "card",
      "identity",
      "apiKey",
      "recoveryCodes",
      "files",
      "governmentId",
    ]);
  });

  it("round trips groups, tag links, and repeated links without plaintext in the envelope", () => {
    const key = generateKey();
    const layout = {
      version: 1 as const,
      links: [{ id: "root-tag", kind: "tag" as const, value: "kryvex" }],
      groups: [
        {
          id: "group-1",
          name: "Work",
          links: [
            { id: "group-tag", kind: "tag" as const, value: "kryvex" },
            { id: "group-login", kind: "category" as const, value: "login" },
          ],
        },
      ],
    };
    const envelope = encryptSidebarLayout(key, layout);
    expect(JSON.stringify(envelope)).not.toContain("kryvex");
    expect(JSON.stringify(envelope)).not.toContain("Work");
    expect(decryptSidebarLayout(key, envelope)).toEqual(layout);
    expect(() => decryptSidebarLayout(generateKey(), envelope)).toThrow(
      "Unable to decrypt sidebar layout.",
    );
  });

  it("rejects unknown categories and duplicate entry IDs", () => {
    expect(
      sidebarLayoutSchema.safeParse({
        version: 1,
        links: [{ id: "x", kind: "category", value: "unknown" }],
        groups: [],
      }).success,
    ).toBe(false);
    expect(
      sidebarLayoutSchema.safeParse({
        version: 1,
        links: [{ id: "x", kind: "tag", value: "a" }],
        groups: [{ id: "x", name: "Group", links: [] }],
      }).success,
    ).toBe(false);
  });
});
