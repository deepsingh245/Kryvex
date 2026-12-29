import { describe, expect, it } from "vitest";
import { suggestPassword } from "./suggestPassword";

const many = (options: Parameters<typeof suggestPassword>[0]) =>
  Array.from({ length: 400 }, () => suggestPassword(options));

describe("suggestPassword", () => {
  it("always contains every kind of character sites ask for", () => {
    for (const password of many({ symbols: true })) {
      expect(password).toHaveLength(20);
      expect(password).toMatch(/[a-z]/);
      expect(password).toMatch(/[A-Z]/);
      expect(password).toMatch(/\d/);
      expect(password).toMatch(/[^a-zA-Z\d]/);
    }
  });

  it("leaves symbols out on request and never repeats itself", () => {
    const passwords = many({ symbols: false });
    expect(passwords.every((value) => /^[a-zA-Z\d]+$/.test(value))).toBe(true);
    expect(new Set(passwords).size).toBe(passwords.length);
  });

  it("respects the field's limit but never goes below eight characters", () => {
    expect(suggestPassword({ symbols: true, maxLength: 12 })).toHaveLength(12);
    expect(suggestPassword({ symbols: true, maxLength: 4 })).toHaveLength(8);
    expect(suggestPassword({ symbols: true, maxLength: 500 })).toHaveLength(20);
  });
});
