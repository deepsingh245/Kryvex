import { beforeEach, describe, expect, it } from "vitest";
import { installFakeChrome } from "../tests/support/fakeChrome";
import {
  applyKryvexSaving,
  browserSaving,
  chooseKryvexSaving,
  describeSaving,
  restoreChromeSaving,
} from "./browserPasswordSaving";

let browser: ReturnType<typeof installFakeChrome>;
beforeEach(() => {
  browser = installFakeChrome();
});

describe("using Kryvex instead of Chrome", () => {
  it("changes nothing until the user asks", async () => {
    await applyKryvexSaving();
    expect(await browserSaving()).toBe("chrome");
    expect(browser.saving.value).toBe(true);
    expect(browser.permissions.request).not.toHaveBeenCalled();
  });

  it("turns Chrome's prompt off, then hands everything back", async () => {
    expect(await chooseKryvexSaving()).toBe(true);
    expect(await browserSaving()).toBe("kryvex");
    expect(browser.saving.value).toBe(false);

    await restoreChromeSaving();
    expect(browser.saving.value).toBe(true);
    expect(browser.permissions.remove).toHaveBeenCalledOnce();
    expect(await browserSaving()).toBe("chrome");
  });

  it("reports who really controls the setting", () => {
    const state = (levelOfControl: string, value = true) =>
      describeSaving({ levelOfControl, value });
    expect(state("not_controllable")).toBe("managed");
    expect(state("controlled_by_other_extensions")).toBe("other-extension");
    expect(state("controlled_by_this_extension", false)).toBe("kryvex");
    expect(state("controllable_by_this_extension", false)).toBe("off");
    expect(state("controllable_by_this_extension")).toBe("chrome");
  });
});
