import { describe, expect, it } from "vitest";
import {
  isExtensionPageSender,
  validateContentSender,
} from "./senderValidation";

const valid = {
  extensionId: "extension-id",
  runtimeId: "extension-id",
  frameId: 0,
  tabId: 9,
  senderUrl: "https://accounts.example.com/sign-in",
  requestUrl: "https://accounts.example.com/next",
  allowLocalhostHttp: false,
} as const;

describe("validateContentSender", () => {
  it("accepts a top-frame request from the same exact origin", () => {
    expect(validateContentSender(valid)).toEqual({
      tabId: 9,
      url: valid.senderUrl,
    });
  });

  it("rejects subframes and stale or forged origins", () => {
    expect(() => validateContentSender({ ...valid, frameId: 2 })).toThrow();
    expect(() =>
      validateContentSender({
        ...valid,
        requestUrl: "https://other.example.com/sign-in",
      }),
    ).toThrow();
    expect(() =>
      validateContentSender({ ...valid, extensionId: "another-extension" }),
    ).toThrow();
  });

  it("rejects production HTTP pages", () => {
    expect(() =>
      validateContentSender({
        ...valid,
        senderUrl: "http://accounts.example.com/sign-in",
        requestUrl: "http://accounts.example.com/sign-in",
      }),
    ).toThrow();
  });
});

describe("isExtensionPageSender", () => {
  const popup = {
    extensionId: "extension-id",
    runtimeId: "extension-id",
    extensionOrigin: "chrome-extension://extension-id",
    origin: "chrome-extension://extension-id",
    senderUrl: "chrome-extension://extension-id/popup.html",
  } as const;

  it("accepts Kryvex's own pages", () => {
    expect(isExtensionPageSender(popup)).toBe(true);
  });

  it("rejects content scripts, other extensions and look-alike addresses", () => {
    for (const forged of [
      // A content script has our id, but the web page's origin.
      { origin: "https://shop.test", senderUrl: "https://shop.test/login" },
      { origin: "https://shop.test" },
      { origin: undefined },
      { senderUrl: undefined },
      { senderUrl: "chrome-extension://extension-id.evil.test/popup.html" },
      { extensionId: "another-extension" },
    ]) {
      expect(isExtensionPageSender({ ...popup, ...forged })).toBe(false);
    }
  });
});
