import { describe, expect, it } from "vitest";
import config from "../wxt.config";

async function manifest() {
  const source = config.manifest;
  if (typeof source !== "function") return source;
  return source({
    mode: "production",
    command: "build",
    browser: "chrome",
    manifestVersion: 3,
  });
}

describe("production manifest policy", () => {
  it("keeps the privileged permission surface minimal", async () => {
    const value = await manifest();
    expect(value).toMatchObject({
      permissions: ["storage", "alarms", "offscreen", "clipboardWrite"],
      incognito: "not_allowed",
    });
    expect(value).not.toHaveProperty("host_permissions");
  });

  it("asks to change Chrome's own settings only when the user wants that", async () => {
    expect(await manifest()).toMatchObject({
      optional_permissions: ["privacy"],
    });
  });

  it("exposes nothing to websites, so they cannot detect Kryvex by its files", async () => {
    expect(await manifest()).not.toHaveProperty("web_accessible_resources");
    expect(await manifest()).not.toHaveProperty("externally_connectable");
  });
});
