import { describe, expect, it } from "vitest";
import {
  isConnectionError,
  isRateLimitError,
  isWrongAuthSecretError,
} from "./authErrors";

describe("auth error classification", () => {
  it("keeps wrong credentials, throttling and outages apart", () => {
    const kinds = (code: string) => [
      isWrongAuthSecretError({ code }),
      isRateLimitError({ code }),
      isConnectionError({ code }),
    ];
    expect(kinds("auth/invalid-credential")).toEqual([true, false, false]);
    expect(kinds("auth/too-many-requests")).toEqual([false, true, false]);
    expect(kinds("auth/network-request-failed")).toEqual([false, false, true]);
    expect(kinds("functions/internal")).toEqual([false, false, true]);
  });

  it("does not guess about errors without a code", () => {
    for (const error of [
      null,
      undefined,
      "x",
      new Error("boom"),
      { code: 3 },
    ]) {
      expect(isWrongAuthSecretError(error)).toBe(false);
      expect(isRateLimitError(error)).toBe(false);
      expect(isConnectionError(error)).toBe(false);
    }
  });
});
