/** The less common answers to "Save login?" and less common ways to sign in. */
import { expect, test } from "@playwright/test";
import {
  launchExtension,
  serveSite,
  type ExtensionBrowser,
} from "./support/browser";
import { createAccount, type TestAccount } from "./support/emulator";
import {
  home,
  html,
  passwordSite,
  signInForm,
  signUpForm,
  submitSignIn,
  twoStepSite,
} from "./support/sites";

const ANA = "ana@example.test";

let browser: ExtensionBrowser;
let account: TestAccount;

test.beforeAll(async () => {
  account = await createAccount();
  browser = await launchExtension();
  await browser.signIn(account);
});
test.afterAll(() => browser?.close());

test("lets a misread username be corrected", async () => {
  const site = "https://edit.example.test";
  await serveSite(browser.context, site, passwordSite({ [ANA]: "secret-1" }));
  const { page, ui } = await browser.visit(`${site}/login`);
  await submitSignIn(page, ANA, "secret-1");
  await ui.shows("Save login?");
  await ui.click("More");
  await ui.click("Edit username");
  await ui.shows("Username");
  await page.keyboard.type("customer-42");
  await page.keyboard.press("Enter");
  await ui.shows("Save login?");
  expect(await ui.text()).toContain("customer-42");
  await ui.click("Save");
  await ui.shows("Saved");
  const [saved] = await account.loginsFor(site);
  expect(saved!.content.username).toBe("customer-42");
});

test("never asks again for a site, until that is undone", async () => {
  const site = "https://never.example.test";
  const signIn = passwordSite({ [ANA]: "secret-1" });
  await serveSite(browser.context, site, (request) =>
    request.path === "/start" ? signUpForm() : signIn(request),
  );
  const { page, ui } = await browser.visit(`${site}/login`);
  await submitSignIn(page, ANA, "secret-1");
  await ui.shows("Save login?");
  await ui.click("More");
  await ui.click("Never for never.example.test");
  await ui.closes();

  await page.goto(`${site}/login`);
  await submitSignIn(page, ANA, "secret-1");
  await ui.staysQuiet();
  expect(await account.loginsFor(site)).toHaveLength(0);

  // Someone who lets Kryvex create a password there does want it kept.
  await page.goto(`${site}/start`);
  await ui.clickIcon();
  await ui.shows("Use a strong password?");
  await ui.click("Use password");
  await page.goto(`${site}/login`);
  await ui.shows("Save login?");
  await ui.click("Close");
  await ui.closes();

  const popup = await browser.openPopup();
  await popup.getByRole("button", { name: "Settings" }).click();
  await popup
    .getByRole("button", { name: "Allow saving on never.example.test again" })
    .click();
  await expect(popup.getByText("never.example.test")).toBeHidden();
  await popup.close();

  await page.goto(`${site}/login`);
  await submitSignIn(page, ANA, "secret-1");
  await ui.shows("Save login?");
});

test("dismissing means no, for this attempt", async () => {
  const site = "https://dismiss.example.test";
  await serveSite(browser.context, site, passwordSite({ [ANA]: "secret-1" }));
  const { page, ui } = await browser.visit(`${site}/login`);
  await submitSignIn(page, ANA, "secret-1");
  await ui.shows("Save login?");
  await page.keyboard.press("Escape");
  await ui.closes();
  await page.goto(`${site}/orders`);
  await ui.staysQuiet();
});

test("remembers which site a login belongs to when it lands elsewhere", async () => {
  const accounts = "https://accounts.corp.test";
  const landing = "https://www.corp.test";
  await serveSite(browser.context, accounts, ({ method }) =>
    method === "POST"
      ? html(`<script>location.replace("${landing}/home")</script>`)
      : signInForm(),
  );
  await serveSite(browser.context, landing, () => home);
  const { page, ui } = await browser.visit(`${accounts}/login`);
  await submitSignIn(page, ANA, "corp-password");
  await page.waitForURL(`${landing}/home`);
  await ui.shows("Save login?");
  expect(await ui.text()).toContain("accounts.corp.test");
  await ui.click("Save");
  await ui.shows("Saved");
  expect(await account.loginsFor(accounts)).toHaveLength(1);
  expect(await account.loginsFor(landing)).toHaveLength(0);
});

test("carries the username over from the first step of a login", async () => {
  const site = "https://steps.example.test";
  await serveSite(browser.context, site, twoStepSite({ [ANA]: "step-secret" }));
  const { page, ui } = await browser.visit(`${site}/login`);
  await page.getByLabel("Email or username").fill(ANA);
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByLabel("Password").fill("step-secret");
  await page.getByRole("button", { name: "Sign in" }).click();
  await ui.shows("Save login?");
  expect(await ui.text()).toContain(ANA);
  await ui.click("Save");
  await ui.shows("Saved");
  const [saved] = await account.loginsFor(site);
  expect(saved!.content).toMatchObject({
    username: ANA,
    password: "step-secret",
  });
});

test("keeps a login even when the site answers at once", async () => {
  // Chrome drops a message whose page is gone before it was delivered.
  const site = "https://instant.example.test";
  await serveSite(browser.context, site, passwordSite({ [ANA]: "quick-1" }));
  const { page, ui } = await browser.visit(`${site}/login`);
  for (let attempt = 0; attempt < 4; attempt += 1) {
    await page.goto(`${site}/login`);
    await submitSignIn(page, ANA, "quick-1");
    await ui.shows("Save login?");
    await page.keyboard.press("Escape");
    await ui.closes();
  }
});
