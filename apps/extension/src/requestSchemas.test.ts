import { describe, expect, it } from "vitest";
import { contentRequestSchema, popupRequestSchema } from "./requestSchemas";

const url = "https://example.com/login";

describe("request schemas", () => {
  it("accepts a bounded credential capture from a page", () => {
    expect(
      contentRequestSchema.safeParse({
        type: "CAPTURE_CREDENTIAL",
        url,
        username: "person@example.com",
        password: "not-logged-or-persisted",
        kind: "signin",
      }).success,
    ).toBe(true);
  });

  it("gives pages and the popup entirely separate requests", () => {
    for (const request of [
      { type: "GET_STATUS" },
      { type: "UNLOCK", masterPassword: "x" },
      { type: "LIST_LOGINS" },
      { type: "GET_LOGIN_FIELD", itemId: "a", field: "password" },
      { type: "SIGN_OUT", discardUnsynced: true },
      { type: "LIST_NEVER_SITES" },
    ]) {
      expect(popupRequestSchema.safeParse(request).success).toBe(true);
      expect(
        contentRequestSchema.safeParse({ ...request, url }).success,
        `${request.type} must be refused from a web page`,
      ).toBe(false);
    }
    expect(
      popupRequestSchema.safeParse({ type: "LIST_MATCHES", url }).success,
    ).toBe(false);
  });

  it("rejects unknown types and addresses that are not web pages", () => {
    expect(
      contentRequestSchema.safeParse({ type: "READ_ALL_KEYS", url }).success,
    ).toBe(false);
    for (const address of ["javascript:alert(1)", "file:///etc/passwd", ""]) {
      expect(
        contentRequestSchema.safeParse({ type: "LIST_MATCHES", url: address })
          .success,
      ).toBe(false);
    }
  });

  it("bounds secrets so hostile pages cannot exhaust the worker", () => {
    const tooLong = "x".repeat(4097);
    expect(
      popupRequestSchema.safeParse({ type: "UNLOCK", masterPassword: tooLong })
        .success,
    ).toBe(false);
    expect(
      contentRequestSchema.safeParse({
        type: "CAPTURE_CREDENTIAL",
        url,
        username: "",
        password: tooLong,
        kind: "signin",
      }).success,
    ).toBe(false);
  });
});
