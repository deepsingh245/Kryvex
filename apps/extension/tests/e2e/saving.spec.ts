/** When Kryvex asks to save a login, what it asks, and what ends up stored. */
import { expect, test, type Page } from "@playwright/test";
import {
  launchExtension,
  serveSite,
  type ExtensionBrowser,
} from "./support/browser";
import { createAccount, login, type TestAccount } from "./support/emulator";
import {
  appSite,
  changePasswordSite,
  html,
  passwordSite,
  signInForm,
  submitSignIn,
} from "./support/sites";

const ANA = "ana@example.test";
const BEN = "ben@example.test";
const TWO_ACCOUNTS = "https://two.example.test";
const SETTINGS = "https://settings.example.test";
const RESET = "https://reset.example.test";
const RETRY = "https://retry.example.test";

let browser: ExtensionBrowser;
let account: TestAccount;

test.beforeAll(async () => {
  account = await createAccount();
  await Promise.all([
    account.addItem(login(TWO_ACCOUNTS, ANA, "ana-old", "Work")),
    account.addItem(login(TWO_ACCOUNTS, BEN, "ben-old", "Home")),
    account.addItem(login(SETTINGS, ANA, "ana-old")),
    account.addItem(login(SETTINGS, BEN, "ben-old")),
    account.addItem(login(RESET, ANA, "ana-old")),
    account.addItem(login(RESET, BEN, "ben-old")),
    account.addItem(login(RETRY, ANA, "right")),
  ]);
  browser = await launchExtension();
  await browser.signIn(account);
});
test.afterAll(() => browser?.close());

async function draftCount(): Promise<number> {
  const stored = await browser.storage("session");
  return Object.keys(stored["kryvex-encrypted-drafts-v2"] ?? {}).length;
}

test("asks once a login has worked, then only when the password changes", async () => {
  const site = "https://shop.example.test";
  const accounts = { [ANA]: "first-password" };
  await serveSite(browser.context, site, passwordSite(accounts));
  const { page, ui } = await browser.visit(`${site}/login`);

  await submitSignIn(page, ANA, "mistyped");
  await expect(page.getByRole("alert")).toBeVisible();
  await ui.staysQuiet();

  await submitSignIn(page, ANA, "first-password");
  await ui.shows("Save login?");
  expect(await ui.text()).toContain(ANA);
  expect(await ui.text()).toContain("shop.example.test");
  await ui.click("Save");
  await ui.shows("Saved");
  const [saved, ...others] = await account.loginsFor(site);
  expect(others).toHaveLength(0);
  expect(saved!.content).toMatchObject({
    username: ANA,
    password: "first-password",
  });
  await ui.closes();

  await page.goto(`${site}/login`);
  await submitSignIn(page, ANA, "first-password");
  await ui.staysQuiet();

  accounts[ANA] = "second-password";
  await page.goto(`${site}/login`);
  await submitSignIn(page, ANA, "second-password");
  await ui.shows("Update password?");
  await ui.click("Update");
  await ui.shows("Saved");
  const updated = await account.loginsFor(site);
  expect(updated).toHaveLength(1);
  expect(updated[0]).toMatchObject({ id: saved!.id, revision: 1 });
  expect(updated[0]!.content.password).toBe("second-password");
});

for (const [then, next] of Object.entries({
  "gets it right": async (page: Page) => {
    await submitSignIn(page, ANA, "right");
    await expect(page.getByText("Your orders")).toBeVisible();
  },
  "asks for a new one": async (page: Page) => {
    await page.getByRole("link", { name: "Forgot password?" }).click();
    await expect(page.getByText("Reset your password")).toBeVisible();
  },
  "goes somewhere else": async (page: Page) => {
    await page.waitForTimeout(6_000);
    await page.goto(`${RETRY}/forgot`);
  },
})) {
  test(`forgets a mistyped password when the user ${then}`, async () => {
    const site = passwordSite({ [ANA]: "right" });
    await serveSite(browser.context, RETRY, (request) =>
      request.path === "/forgot"
        ? html("<h1>Reset your password</h1><p>Check your email.</p>")
        : site(request).replace("#forgot", "/forgot"),
    );
    const { page, ui } = await browser.visit(`${RETRY}/login`);
    await submitSignIn(page, ANA, "mistyped");
    await expect(page.getByRole("alert")).toBeVisible();
    // Long enough to read the message.
    await page.waitForTimeout(1_500);
    await next(page);
    await ui.staysQuiet();
    expect(await draftCount()).toBe(0);
  });
}

test("forgets a mistyped password in an app that never loads a page", async () => {
  const site = "https://app-retry.example.test";
  await serveSite(browser.context, site, (request) =>
    appSite({ ana: "right" })(request).replace(
      "<main>",
      `<button type="button" onclick="document.querySelector('main').innerHTML = '<h1>Support</h1>'">Help</button><main>`,
    ),
  );
  const { page, ui } = await browser.visit(site);
  await page.getByLabel("Username").fill("ana");
  await page.getByLabel("Password").fill("mistyped");
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page.getByText("Wrong username or password")).toBeVisible();
  await page.waitForTimeout(1_500);
  await page.getByRole("button", { name: "Help" }).click();
  await ui.staysQuiet();
  expect(await draftCount()).toBe(0);
});

test("takes its question back when a slow site returns to the form", async () => {
  const site = "https://slow.example.test";
  await serveSite(
    browser.context,
    site,
    appSite({ ana: "right" }, { loadsFor: 3_000 }),
  );
  const { page, ui } = await browser.visit(site);
  const signIn = async (password: string) => {
    await page.getByLabel("Username").fill("ana");
    await page.getByLabel("Password").fill(password);
    await page.getByRole("button", { name: "Log in" }).click();
  };
  await signIn("mistyped");
  await ui.shows("Save login?");
  await expect(page.getByText("Wrong username or password")).toBeVisible();
  await ui.closes();
  expect(await draftCount()).toBe(0);

  await signIn("right");
  await expect(page.getByText("Dashboard")).toBeVisible();
  await ui.staysOpen("Save login?");
  // Answered, or the next test would count its draft.
  await ui.click("Close");
  await ui.closes();
});

test("does not react to buttons that do not sign in", async () => {
  const site = "https://buttons.example.test";
  await serveSite(browser.context, site, () => signInForm());
  const { page, ui } = await browser.visit(`${site}/login`);
  await page.getByLabel("Email").fill(ANA);
  await page.getByLabel("Password").fill("half-typed");
  await page.getByRole("button", { name: "Show password" }).click();
  await page.getByRole("link", { name: "Forgot password?" }).click();
  await ui.staysQuiet(1_500);
  expect(await draftCount()).toBe(0);
  // Still recognised as the same form while the password is shown as text.
  await ui.hasIcons(1);
});

test("follows single-page apps, which never load a new page", async () => {
  const site = "https://app.example.test";
  await serveSite(browser.context, site, appSite({ ana: "app-password" }));
  const { page, ui } = await browser.visit(site);
  await page.getByLabel("Username").fill("ana");
  await page.getByLabel("Password").fill("mistyped");
  await page.getByRole("button", { name: "Log in" }).click();
  await ui.staysQuiet(6_500);

  await page.getByLabel("Password").fill("app-password");
  await page.getByLabel("Password").press("Enter");
  await page.getByRole("button", { name: "Log in" }).click();
  await ui.shows("Save login?");
  await ui.click("Save");
  await ui.shows("Saved");
  const [saved] = await account.loginsFor(site);
  expect(saved!.content).toMatchObject({
    username: "ana",
    password: "app-password",
  });
});

test("still notices a login after the Back button", async () => {
  const site = "https://back.example.test";
  await serveSite(browser.context, site, passwordSite({ [ANA]: "right" }));
  const { page, ui } = await browser.visit(`${site}/start`);
  await submitSignIn(page, ANA, "right");
  await ui.shows("Save login?");
  await page.evaluate(() => Object.assign(window, { left: true }));
  await page.goBack({ waitUntil: "commit" });
  await expect(page.getByLabel("Password")).toBeVisible();
  // Only a page Chrome kept, rather than loaded again, can go wrong here.
  expect(
    await page.evaluate(
      () => performance.getEntriesByType("navigation")[0]!.toJSON().type,
    ),
  ).toBe("navigate");

  await submitSignIn(page, ANA, "right");
  await ui.shows("Save login?");
  await ui.click("Save");
  await ui.shows("Saved");
  expect(await account.loginsFor(site)).toHaveLength(1);
});

test("stays usable when the site opens a dialog after signing in", async () => {
  const site = "https://dialog.example.test";
  await serveSite(browser.context, site, appSite({ ana: "app-password" }));
  const { page, ui } = await browser.visit(site);
  await page.getByLabel("Username").fill("ana");
  await page.getByLabel("Password").fill("app-password");
  await page.getByRole("button", { name: "Log in" }).click();
  await ui.shows("Save login?");
  await page.evaluate(() => {
    const news = document.createElement("dialog");
    news.textContent = "What is new";
    document.body.append(news);
    news.showModal();
  });
  await page.waitForTimeout(600);
  await ui.click("More");
  await ui.staysOpen("Edit username");
  await page.evaluate(() => document.querySelector("dialog")!.remove());
  await page.waitForTimeout(600);
  await ui.click("Save");
  await ui.shows("Saved");
});

test("leaves Kryvex's own website alone", async () => {
  // Otherwise the master password would be offered for saving.
  const site = "https://vault.kryvex.test";
  await serveSite(browser.context, site, passwordSite({ [ANA]: "master" }));
  const { page, ui } = await browser.visit(`${site}/login`);
  await page.waitForTimeout(600);
  await ui.hasIcons(0);
  await submitSignIn(page, ANA, "master");
  await ui.staysQuiet();
  expect(await draftCount()).toBe(0);
});

test("updates only the account that was used", async () => {
  await serveSite(
    browser.context,
    TWO_ACCOUNTS,
    passwordSite({ [BEN]: "ben-new" }),
  );
  const { page, ui } = await browser.visit(`${TWO_ACCOUNTS}/login`);
  await submitSignIn(page, BEN.toUpperCase(), "ben-new");
  await ui.staysQuiet(1_500);
  await submitSignIn(page, BEN, "ben-new");
  await ui.shows("Update password?");
  expect(await ui.text()).toContain(BEN);
  await ui.click("Update");
  await ui.shows("Saved");
  const passwords = (await account.loginsFor(TWO_ACCOUNTS)).map(
    ({ content }) => [content.title, content.password],
  );
  expect(Object.fromEntries(passwords)).toEqual({
    Work: "ana-old",
    Home: "ben-new",
  });
});

test("finds the account behind a password change by its old password", async () => {
  await serveSite(
    browser.context,
    SETTINGS,
    changePasswordSite({ asksForCurrent: true }),
  );
  const { page, ui } = await browser.visit(`${SETTINGS}/settings/password`);
  await page.getByLabel("Current password").fill("ben-old");
  await page.getByLabel("New password", { exact: true }).fill("ben-new");
  await page.getByLabel("Repeat new password").fill("ben-new");
  await page.getByRole("button", { name: "Update password" }).click();
  await ui.shows("Update password?");
  await ui.click("Update");
  await ui.shows("Saved");
  const saved = await account.loginsFor(SETTINGS);
  expect(
    saved
      .map(({ content }) => `${content.username} ${content.password}`)
      .sort(),
  ).toEqual([`${ANA} ana-old`, `${BEN} ben-new`]);
});

test("asks which account when the page does not tell", async () => {
  await serveSite(
    browser.context,
    RESET,
    changePasswordSite({ asksForCurrent: false }),
  );
  const { page, ui } = await browser.visit(`${RESET}/settings/password`);
  await page.getByLabel("New password", { exact: true }).fill("ben-new");
  await page.getByLabel("Repeat new password").fill("ben-new");
  await page.getByRole("button", { name: "Update password" }).click();
  await ui.shows("Update which login?");
  // Nothing happens until an account has been picked.
  await ui.click("Update");
  await ui.staysOpen("Update which login?");
  await ui.click(new RegExp(`^${BEN}`));
  await ui.click("Update");
  await ui.shows("Saved");
  const saved = await account.loginsFor(RESET);
  expect(
    saved
      .map(({ content }) => `${content.username} ${content.password}`)
      .sort(),
  ).toEqual([`${ANA} ana-old`, `${BEN} ben-new`]);
});
