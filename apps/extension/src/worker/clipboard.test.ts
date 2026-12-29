import { beforeEach, expect, it, vi } from "vitest";
import { scheduleClipboardClear } from "./clipboard";

vi.mock("./account", () => ({
  withSession: (task: (session: unknown) => Promise<unknown>) =>
    task({ clipboardClearSeconds: 30 }),
}));

/** The hidden page that is open; like Chrome, never more than one. */
let page: string | null;

beforeEach(() => {
  page = null;
  vi.stubGlobal("chrome", {
    offscreen: {
      Reason: { CLIPBOARD: "CLIPBOARD" },
      createDocument: vi.fn(async ({ url }: { url: string }) => {
        if (page) throw new Error("Only a single document may be created.");
        page = url;
        await new Promise((resolve) => setTimeout(resolve, 5));
      }),
      closeDocument: vi.fn(async () => {
        if (!page) throw new Error("No current offscreen document.");
        page = null;
      }),
    },
  });
});

it("starts a countdown of the account's length", async () => {
  await expect(scheduleClipboardClear()).resolves.toBe(30);
  expect(page).toBe("offscreen.html?seconds=30");
});

it("starts again for every copy, also after a double click", async () => {
  await Promise.all([scheduleClipboardClear(), scheduleClipboardClear()]);
  expect(chrome.offscreen.createDocument).toHaveBeenCalledTimes(2);
  expect(page).toBe("offscreen.html?seconds=30");
});
