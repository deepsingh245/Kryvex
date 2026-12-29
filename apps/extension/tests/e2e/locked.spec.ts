/** What pages see while nobody is signed in, and after an update. */
import { expect, test } from "@playwright/test";
import {
  launchExtension,
  serveSite,
  type ExtensionBrowser,
} from "./support/browser";
import { home, passwordSite, signInForm, submitSignIn } from "./support/sites";

const SITE = "https://portal.example.test";
const ANA = "ana@example.test";

let browser: ExtensionBrowser;
test.beforeEach(async () => {
  browser = await launchExtension();
});
test.afterEach(() => browser.close());

test("mentions being locked once per site and keeps no password", async () => {
  const secret = "typed-while-locked";
  await serveSite(browser.context, SITE, passwordSite({ [ANA]: secret }));
  const { page, ui } = await browser.visit(`${SITE}/login`);
  await page.getByRole("button", { name: "Show password" }).click();
  await ui.staysQuiet(1_500);

  await submitSignIn(page, ANA, secret);
  await ui.shows("Kryvex is locked");
  await expect(
    page.getByRole("heading", { name: "Your orders" }),
  ).toBeVisible();
  const stored = [
    JSON.stringify(await browser.storage("local")),
    JSON.stringify(await browser.storage("session")),
  ].join();
  expect(stored).not.toContain(secret);
  expect(stored).not.toContain(ANA);

  await page.goto(`${SITE}/login`);
  await submitSignIn(page, ANA, secret);
  await ui.staysQuiet();
});

test("asks for a refresh on pages left open during an update", async () => {
  await serveSite(browser.context, SITE, ({ method }) =>
    method === "POST" ? home : signInForm(),
  );
  const { page, ui } = await browser.visit(`${SITE}/login`);
  await ui.hasIcons(1);
  const worker = await browser.worker();
  await worker.evaluate(() => chrome.runtime.reload()).catch(() => undefined);
  await page.waitForTimeout(1_500);
  await ui.clickIcon();
  await ui.shows("Refresh this page");
});
