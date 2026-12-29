import { generateKey } from "@kryvex/crypto";
import { describe, expect, it } from "vitest";
import { decryptNeverSites, encryptNeverSites } from "./neverSites";

describe("never-save sites", () => {
  it("round-trips without duplicates and without readable hostnames", () => {
    const key = generateKey();
    const stored = encryptNeverSites(key, ["bank.test", "a.test", "bank.test"]);
    expect(JSON.stringify(stored)).not.toContain("bank");
    expect(decryptNeverSites(key, stored)).toEqual(["a.test", "bank.test"]);
  });

  it("counts a missing or unreadable list as empty", () => {
    const stored = encryptNeverSites(generateKey(), ["bank.test"]);
    expect(decryptNeverSites(generateKey(), stored)).toEqual([]);
    expect(decryptNeverSites(generateKey(), undefined)).toEqual([]);
  });
});
