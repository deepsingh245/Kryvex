import { describe, expect, it } from "vitest";
import { generateKey } from "@kryvex/crypto";
import {
  decryptPersonalDetails,
  encryptPersonalDetails,
} from "./personalDetails";

describe("personal details envelope", () => {
  it("round-trips trimmed name and phone", () => {
    const key = generateKey();
    const envelope = encryptPersonalDetails(key, {
      name: "  Ada  ",
      phone: " +1 555 0100 ",
    });
    expect(decryptPersonalDetails(key, envelope)).toEqual({
      name: "Ada",
      phone: "+1 555 0100",
    });
  });

  it("fails closed under the wrong key", () => {
    const envelope = encryptPersonalDetails(generateKey(), {
      name: "Ada",
      phone: "",
    });
    expect(() => decryptPersonalDetails(generateKey(), envelope)).toThrow();
  });

  it("rejects overlong values before encrypting", () => {
    expect(() =>
      encryptPersonalDetails(generateKey(), {
        name: "x".repeat(101),
        phone: "",
      }),
    ).toThrow("Name or phone is too long.");
  });
});
