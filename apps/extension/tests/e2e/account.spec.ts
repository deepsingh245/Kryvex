/** Signing in, locking, password changes on other devices and signing out. */
import { expect, test, type Page } from "@playwright/test";
import {
  launchExtension,
  serveSite,
  type ExtensionBrowser,
} from "./support/browser";
import { createAccount, login } from "./support/emulator";
import { appSite, home, signInForm, signUpForm } from "./support/sites";

const SITE = "https://portal.example.test";

let browser: ExtensionBrowser;
test.beforeEach(async () => {
  browser = await launchExtension();
});
test.afterEach(() => browser.close());

async function signIn(popup: Page, email: string, password: string) {
  await popup.getByLabel("Email").fill(email);
  await popup.getByLabel("Master password").fill(password);
  await popup.getByRole("button", { name: "Sign in" }).click();
}

async function unlock(popup: Page, password: string) {
  await popup.getByLabel("Master password").fill(password);
  await popup.getByRole("button", { name: "Unlock" }).click();
}

test("says what went wrong when signing in", async () => {
  const account = await createAccount();
  const popup = await browser.openPopup();
  const wrong = "That email and master password don’t match.";
  await signIn(popup, account.email, "not-the-password");
  // The first sign-in of a run also waits for the server to start.
  await expect(popup.getByRole("alert")).toHaveText(wrong, {
    timeout: 20_000,
  });
  // An unknown address gets the same answer, so accounts cannot be probed.
  await signIn(popup, "nobody@kryvex.test", account.masterPassword);
  await expect(popup.getByRole("alert")).toHaveText(wrong);

  await browser.context.setOffline(true);
  await signIn(popup, account.email, account.masterPassword);
  await expect(popup.getByRole("alert")).toContainText("Check your connection");
  await browser.context.setOffline(false);
  await signIn(popup, account.email, account.masterPassword);
  await expect(popup.getByLabel("Search logins")).toBeVisible();
});

test("continues with the fill that was asked for while locked", async () => {
  const account = await createAccount();
  await account.addItem(login(SITE, "ana@example.test", "portal-secret"));
  await browser.signIn(account);
  const popup = await browser.openPopup();
  await popup.getByRole("button", { name: "Lock" }).click();
  await expect(
    popup.getByRole("heading", { name: "Unlock Kryvex" }),
  ).toBeVisible();

  await serveSite(browser.context, SITE, () => signInForm());
  const { page, ui } = await browser.visit(SITE);
  await ui.clickIcon();
  await page.waitForTimeout(500);
  await unlock(popup, account.masterPassword);
  await ui.shows("Choose a login");
  await ui.click(/^ana@/);
  await ui.closes();
  await expect(page.getByLabel("Password")).toHaveValue("portal-secret");
});

test("keeps a created password when the vault locks before it is saved", async () => {
  const account = await createAccount();
  await browser.signIn(account);
  const popup = await browser.openPopup();
  const lock = async () => {
    await popup.getByRole("button", { name: "Lock" }).click();
    await expect(
      popup.getByRole("heading", { name: "Unlock Kryvex" }),
    ).toBeVisible();
    await page.bringToFront();
  };
  const open = async () => {
    await unlock(popup, account.masterPassword);
    await expect(popup.getByLabel("Search logins")).toBeVisible();
    await page.bringToFront();
  };
  const waiting = `save the password it created for ${new URL(SITE).hostname}`;

  await serveSite(browser.context, SITE, ({ path }) =>
    path === "/start" ? signUpForm() : home,
  );
  const { page, ui } = await browser.visit(`${SITE}/start`);
  await page.getByLabel("Email").fill("ana@example.test");
  await ui.clickIcon();
  await ui.shows("Use a strong password?");
  await ui.click("Use password");
  const created = await page.getByLabel("Confirm password").inputValue();

  await lock();
  await ui.staysQuiet(1_500);
  await page.getByRole("button", { name: "Create account" }).click();
  await ui.shows(waiting);
  await open();
  await ui.shows("Save login?");
  // Locking again takes the question away, but not the password.
  await lock();
  await ui.shows(waiting);
  expect(JSON.stringify(await browser.storage("session"))).not.toContain(
    created,
  );

  // Closing the notice means "not now", on this page and the next.
  await ui.click("Close");
  await page.goto(`${SITE}/orders`);
  await ui.staysQuiet();
  await open();
  await page.goto(`${SITE}/orders`);
  await ui.shows("Save login?");
  await ui.click("Save");
  await ui.shows("Saved");
  const [saved] = await account.loginsFor(SITE);
  expect(saved!.content).toMatchObject({
    username: "ana@example.test",
    password: created,
  });
});

test("locks when the master password changes on another device", async () => {
  const account = await createAccount();
  await account.addItem(login(SITE, "ana", "portal-secret", "Portal"));
  await browser.signIn(account);
  await account.changeMasterPassword("Another-Password-2!", "finished");
  await expect
    .poll(
      async () =>
        Object.keys(await browser.storage("session")).includes(
          "kryvex-unlocked-session-v2",
        ),
      { timeout: 10_000 },
    )
    .toBe(false);
  const popup = await browser.openPopup();
  await unlock(popup, account.masterPassword);
  await expect(popup.getByRole("alert")).toHaveText(
    "That master password is not right.",
  );
  await unlock(popup, "Another-Password-2!");
  await expect(popup.getByText("Portal")).toBeVisible();
});

test("follows a password change that was interrupted elsewhere", async () => {
  const account = await createAccount();
  await account.addItem(login(SITE, "ana", "portal-secret", "Portal"));
  await browser.signIn(account);
  const popup = await browser.openPopup();
  await popup.getByRole("button", { name: "Lock" }).click();
  await account.changeMasterPassword("Another-Password-2!", "applied");

  await unlock(popup, account.masterPassword);
  await expect(popup.getByRole("alert")).toHaveText(
    "Your master password was changed. Use the new one.",
  );
  await unlock(popup, "Another-Password-2!");
  await expect(popup.getByText("Portal")).toBeVisible();

  // The web app completes the change later, which must not lock this session.
  await account.changeMasterPassword("Another-Password-2!", "finished");
  await popup.waitForTimeout(1_500);
  await popup.reload();
  await expect(popup.getByText("Portal")).toBeVisible();
});

test("keeps the old password when a change never took effect", async () => {
  const account = await createAccount();
  await account.addItem(login(SITE, "ana", "portal-secret", "Portal"));
  await account.changeMasterPassword("Another-Password-2!", "staged");
  const popup = await browser.openPopup();
  await signIn(popup, account.email, account.masterPassword);
  await expect(popup.getByText("Portal")).toBeVisible();
  await popup.getByRole("button", { name: "Lock" }).click();
  await unlock(popup, "Another-Password-2!");
  await expect(popup.getByRole("alert")).toHaveText(
    "Your password change did not finish. Use your previous master password.",
  );
  await unlock(popup, account.masterPassword);
  await expect(popup.getByText("Portal")).toBeVisible();
});

test("signing out warns about unsynced logins, then removes everything", async () => {
  const account = await createAccount();
  await account.addItem(login(SITE, "ana", "portal-secret", "Portal"));
  await browser.signIn(account);
  const app = "https://unsynced.example.test";
  await serveSite(browser.context, app, appSite({ ana: "only-here" }));
  const { page, ui } = await browser.visit(app);
  await browser.context.setOffline(true);
  await page.getByLabel("Username").fill("ana");
  await page.getByLabel("Password").fill("only-here");
  await page.getByRole("button", { name: "Log in" }).click();
  await ui.shows("Save login?");
  await ui.click("Save");
  await ui.shows("Saved on this device");

  const popup = await browser.openPopup();
  await popup.getByRole("button", { name: "Settings" }).click();
  await popup.getByRole("button", { name: "Sign out" }).click();
  await expect(popup.getByRole("alert")).toContainText(
    "1 login exists only in this browser",
  );
  await popup.getByRole("button", { name: "Sign out and delete" }).click();
  await expect(
    popup.getByRole("heading", { name: "Sign in to Kryvex" }),
  ).toBeVisible();

  const left = await popup.evaluate(async () => {
    const counts: Record<string, number> = {};
    for (const { name } of await indexedDB.databases()) {
      if (!name?.startsWith("kryvex")) continue;
      const db = await new Promise<IDBDatabase>((resolve) => {
        const open = indexedDB.open(name);
        open.onsuccess = () => resolve(open.result);
      });
      for (const store of db.objectStoreNames) {
        const count = db.transaction(store).objectStore(store).count();
        counts[store] = await new Promise((resolve) => {
          count.onsuccess = () => resolve(count.result);
        });
      }
      db.close();
    }
    return counts;
  });
  expect(Object.keys(left).length).toBeGreaterThan(0);
  expect(Object.values(left).every((count) => count === 0)).toBe(true);
  expect(
    Object.keys(await browser.storage("session")).filter((key) =>
      /session-v2|drafts|step/.test(key),
    ),
  ).toEqual([]);
});
