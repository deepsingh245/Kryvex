import { describe, expect, it } from "vitest";
import { masterPasswordSchema } from "./auth";
import { evaluateMasterPassword } from "./passwordRequirements";

describe("evaluateMasterPassword", () => {
  it.each(["short", "alllowercase123!", "NoDigitsHere!!", "NoSpecial12345"])(
    "never reports %s as fully met while the schema rejects it",
    (password) => {
      const { metCount } = evaluateMasterPassword(password);
      expect(masterPasswordSchema.safeParse(password).success).toBe(false);
      expect(metCount).toBeLessThan(4);
    },
  );

  it("reports all four met for a password the schema accepts", () => {
    const password = "Correct-Horse-9";
    expect(masterPasswordSchema.safeParse(password).success).toBe(true);
    expect(evaluateMasterPassword(password).metCount).toBe(4);
  });
});
