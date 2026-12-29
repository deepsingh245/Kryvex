/** The popup, the clipboard, working offline, and what is left on disk. */
import { expect, test, type Page } from "@playwright/test";
import {
  launchExtension,
  serveSite,
  type ExtensionBrowser,
} from "./support/browser";
import { createAccount, login, type TestAccount } from "./support/emulator";
import { appSite, html } from "./support/sites";

const SITE = "https://portal.example.test";
const CHANGED = "https://changed.example.test";

let browser: ExtensionBrowser;
let account: TestAccount;
let changedId: string;

test.beforeAll(async () => {
  account = await createAccount({ clipboardClearSeconds: 5 });
  await Promise.all([
    account.addItem(login(SITE, "ana", "portal-secret", "Portal")),
    account.addItem(
      login("https://bank.example.test", "ana.bank", "bank-secret", "Bank"),
    ),
    account.addItem(
      login("https://mail.example.test", "ana.mail", "mail-secret", "Mail"),
    ),
  ]);
  changedId = await account.addItem(login(CHANGED, "ana", "original", "Notes"));
  browser = await launchExtension();
  await browser.signIn(account);
});
test.afterAll(() => browser?.close());

/** Submits a login in a page that never navigates, so it works offline too. */
async function submitInApp(page: Page, user: string, password: string) {
  await page.getByLabel("Username").fill(user);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Log in" }).click();
}

test("searches logins and copies a password that then disappears", async () => {
  await browser.context.grantPermissions(["clipboard-read"], { origin: SITE });
  await serveSite(browser.context, SITE, () => html("<h1>Notes</h1>"));
  const { page } = await browser.visit(SITE);
  const clipboard = () => page.evaluate(() => navigator.clipboard.readText());

  const popup = await browser.openPopup();
  await expect(popup.getByRole("listitem")).toHaveCount(4);
  expect(await popup.content()).not.toContain("secret");
  await popup.getByLabel("Search logins").fill("ana ban");
  await expect(popup.getByRole("listitem")).toHaveCount(1);
  await popup.getByRole("button", { name: "Copy password for Bank" }).click();
  await expect(popup.getByRole("status")).toContainText(
    "Password copied. It clears in 5 seconds.",
  );
  expect(await clipboard()).toBe("bank-secret");

  await popup.getByRole("button", { name: /^Bank/ }).click();
  await popup.getByRole("button", { name: "Copy username" }).click();
  await popup
    .getByRole("button", { name: "Copy password for Bank" })
    .dblclick();
  await expect.poll(clipboard).toBe("bank-secret");
  // The countdown must survive the popup, which closes on any click outside.
  await popup.close();
  await expect.poll(clipboard, { timeout: 12_000 }).toBe("");
});

test("puts logins for the open site first", async () => {
  await serveSite(browser.context, SITE, () => html("<h1>Portal</h1>"));
  await browser.visit(SITE);
  const popup = await browser.openPopup({ over: SITE });
  await expect(popup.getByRole("heading", { name: "This site" })).toBeVisible();
  await expect(popup.getByRole("listitem").first()).toContainText("Portal");
  await popup.close();
});

test("saves without a connection and delivers it later", async () => {
  const site = "https://offline.example.test";
  await serveSite(browser.context, site, appSite({ ana: "offline-secret" }));
  const { page, ui } = await browser.visit(site);
  await browser.context.setOffline(true);
  await submitInApp(page, "ana", "offline-secret");
  await ui.shows("Save login?");
  await ui.click("Save");
  await ui.shows("Saved on this device");

  const popup = await browser.openPopup();
  await expect(popup.getByText("1 login is waiting to sync")).toBeVisible();
  await popup.getByRole("button", { name: "Sync now" }).click();
  await expect(popup.getByRole("alert")).toContainText("Check your connection");
  expect(await account.loginsFor(site)).toHaveLength(0);

  await browser.context.setOffline(false);
  await popup.getByRole("button", { name: "Sync now" }).click();
  await expect(popup.getByText("1 login is waiting to sync")).toBeHidden();
  // Kryvex used to see its own delayed save as somebody else's change.
  await expect(popup.getByText("needs your review")).toBeHidden();
  const [saved] = await account.loginsFor(site);
  expect(saved!.content.password).toBe("offline-secret");
  await popup.close();
});

test("asks for a review when another device changed the same login", async () => {
  await serveSite(browser.context, CHANGED, appSite({ ana: "from-browser" }));
  const { page, ui } = await browser.visit(CHANGED);
  await browser.context.setOffline(true);
  await submitInApp(page, "ana", "from-browser");
  await ui.shows("Update password?");
  await ui.click("Update");
  await ui.shows("Saved on this device");
  await account.updateItem(
    changedId,
    login(CHANGED, "ana", "from-phone", "Notes"),
  );
  await browser.context.setOffline(false);

  const popup = await browser.openPopup();
  await expect(async () => {
    const sync = popup.getByRole("button", { name: "Sync now" });
    if (await sync.isVisible()) await sync.click();
    await expect(popup.getByText("1 login needs your review")).toBeVisible({
      timeout: 1_000,
    });
  }).toPass({ timeout: 15_000 });
  // Neither version was thrown away, and the ambiguous login is not filled.
  const [server] = await account.loginsFor(CHANGED);
  expect(server!.content.password).toBe("from-phone");
  await page.reload();
  await ui.clickIcon();
  await ui.shows("No saved login here");
  await popup.close();
});

test("keeps nothing readable in the browser’s storage", async () => {
  const popup = await browser.openPopup();
  await expect(popup.getByRole("listitem").first()).toBeVisible();
  const database = await popup.evaluate(async () => {
    const dump: unknown[] = [];
    for (const { name } of await indexedDB.databases()) {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const open = indexedDB.open(name!);
        open.onsuccess = () => resolve(open.result);
        open.onerror = () => reject(open.error);
      });
      for (const store of db.objectStoreNames) {
        const all = db.transaction(store).objectStore(store).getAll();
        dump.push(
          await new Promise((resolve) => {
            all.onsuccess = () => resolve(all.result);
          }),
        );
      }
      db.close();
    }
    return JSON.stringify(dump);
  });
  expect(database).toContain("ciphertext");
  const everything = [
    database,
    JSON.stringify(await browser.storage("local")),
    JSON.stringify(await browser.storage("session")),
  ].join("\n");
  for (const secret of [
    account.masterPassword,
    "portal-secret",
    "bank-secret",
    "offline-secret",
    "from-browser",
    "example.test",
    "ana.bank",
  ]) {
    expect(everything, secret).not.toContain(secret);
  }
  await popup.close();
});
