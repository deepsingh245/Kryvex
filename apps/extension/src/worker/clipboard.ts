import { createSerialQueue } from "../serialQueue";
import { withSession } from "./account";

// Chrome allows one hidden page at a time, and a double click asks for two.
const inTurn = createSerialQueue();

/**
 * Clears a copied password after the account's delay. The popup closes as
 * soon as the user clicks elsewhere and a worker has no clipboard, so a
 * hidden extension page keeps the countdown. Each copy gets a new page, which
 * starts the countdown again.
 *
 * It overwrites without looking: checking whether the clipboard still holds
 * the password would need permission to read everything the user copies.
 */
export async function scheduleClipboardClear(): Promise<number> {
  const seconds = await withSession((session) =>
    Promise.resolve(session.clipboardClearSeconds),
  );
  await inTurn(async () => {
    // Fails when there is none, which is just as good.
    await chrome.offscreen.closeDocument().catch(() => undefined);
    await chrome.offscreen.createDocument({
      url: `offscreen.html?seconds=${seconds}`,
      reasons: [chrome.offscreen.Reason.CLIPBOARD],
      justification:
        "Clears a copied password from the clipboard after a delay.",
    });
  });
  return seconds;
}
