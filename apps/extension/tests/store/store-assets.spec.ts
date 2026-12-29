/** Draws every store screenshot from the real extension and made-up data. */
import { expect, test, type Page } from "@playwright/test";
import { join, resolve } from "node:path";
import {
  launchExtension,
  serveSite,
  type ExtensionBrowser,
} from "../e2e/support/browser";
import {
  createAccount,
  login,
  type TestAccount,
} from "../e2e/support/emulator";

const SHOP = "https://shop.example";
const EMAIL = "alex@mail.example";

const style = `
  * { box-sizing: border-box; margin: 0 }
  body { font: 16px/1.5 system-ui, "Segoe UI", sans-serif; color: #1c2433; background: #eef2f8 }
  header { display: flex; align-items: center; gap: 32px; height: 72px; padding: 0 48px; background: #fff; border-bottom: 1px solid #dde3ee; color: #5b6780 }
  header b { font-size: 20px; color: #1c2433 }
  form { width: 440px; margin: 64px auto; padding: 36px; display: grid; gap: 18px; background: #fff; border-radius: 16px; box-shadow: 0 10px 40px rgb(20 40 90 / 8%) }
  label { display: grid; gap: 6px; font-size: 14px; font-weight: 600 }
  input { height: 48px; padding: 0 14px; border: 1px solid #c6cfdf; border-radius: 10px; font: inherit; font-size: 16px; font-weight: 400 }
  button { height: 48px; border: 0; border-radius: 10px; background: #1f6f5c; color: #fff; font: inherit; font-weight: 600 }
  main { padding: 48px } main h1 { margin-bottom: 24px }
  .goods { display: grid; grid-template-columns: repeat(3, 1fr); gap: 24px }
  .goods div { height: 240px; padding: 20px; border-radius: 16px; background: #fff; display: flex; align-items: end; font-weight: 600 }
`;

const shopPage = (body: string) =>
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Shop</title>
  <style>${style}</style></head><body>
  <header><b>Shop</b><span>Kitchen</span><span>Garden</span><span>Home</span></header>${body}</body></html>`;

const signIn = shopPage(`<form method="post" action="/orders">
  <h1>Welcome back</h1>
  <label>Email <input type="email" name="email" autocomplete="username"></label>
  <label>Password <input type="password" name="password" autocomplete="current-password"></label>
  <button>Sign in</button></form>`);

const signUp = shopPage(`<form method="post" action="/orders">
  <h1>Create your account</h1>
  <label>Email <input type="email" name="email" autocomplete="username"></label>
  <label>Password <input type="password" name="password" autocomplete="new-password"></label>
  <button>Create account</button></form>`);

const orders = shopPage(`<main><h1>Your orders</h1><div class="goods">
  <div>Copper kettle</div><div>Herb planter</div><div>Linen apron</div></div></main>`);

let browser: ExtensionBrowser;
let account: TestAccount;

test.describe.configure({ mode: "serial" });
test.beforeAll(async () => {
  account = await createAccount();
  browser = await launchExtension();
  await browser.signIn(account);
  await serveSite(browser.context, SHOP, ({ path }) =>
    path === "/orders" ? orders : path === "/join" ? signUp : signIn,
  );
});
test.afterAll(() => browser?.close());

async function visit(path: string) {
  const opened = await browser.visit(`${SHOP}${path}`);
  await opened.page.setViewportSize({ width: 1280, height: 800 });
  return opened;
}

async function capture(page: Page, name: string): Promise<void> {
  await page.screenshot({
    path: join(resolve("store-assets"), `${name}.png`),
    animations: "disabled",
  });
}

/** Shows the popup where Chrome opens it, over the page behind it. */
async function captureWithPopup(page: Page, popup: Page, name: string) {
  const picture = await popup.locator("main").screenshot();
  await page.bringToFront();
  await page.evaluate(
    async (source) => {
      const image = new Image();
      image.src = source;
      image.style.cssText =
        "position:fixed;top:12px;right:72px;border-radius:10px;box-shadow:0 12px 48px rgb(15 25 60 / 35%)";
      await image.decode();
      document.body.append(image);
    },
    `data:image/png;base64,${picture.toString("base64")}`,
  );
  await capture(page, name);
}

test("save a login after it worked", async () => {
  const { page, ui } = await visit("/login");
  await page.getByLabel("Email").fill(EMAIL);
  await page.getByLabel("Password").fill("made-up-for-this-picture");
  await page.getByRole("button", { name: "Sign in" }).click();
  await ui.shows("Save login?");
  await page.waitForTimeout(400);
  await capture(page, "01-save-login");
  await ui.click("Save");
  await ui.shows("Saved");
});

test("fill a saved login", async () => {
  await account.addItem(login(SHOP, "sam@mail.example", "made-up", "Shop"));
  const popup = await browser.openPopup();
  await expect(popup.getByRole("listitem")).toHaveCount(2);
  await popup.close();
  const { page, ui } = await visit("/login");
  await ui.clickIcon();
  await ui.shows("sam@mail.example");
  await page.waitForTimeout(400);
  await capture(page, "02-fill-login");
});

test("create a strong password", async () => {
  const { page, ui } = await visit("/join");
  await page.getByLabel("Email").fill(EMAIL);
  await ui.clickIcon();
  await ui.shows("Use password");
  await page.waitForTimeout(400);
  await capture(page, "03-strong-password");
});

test("use Kryvex instead of Chrome", async () => {
  const { page } = await visit("/orders");
  const popup = await browser.openPopup({ over: SHOP });
  await expect(popup.getByText("Use Kryvex instead of Chrome?")).toBeVisible();
  await expect(popup.getByRole("heading", { name: "This site" })).toBeVisible();
  await captureWithPopup(page, popup, "04-replace-chrome-saving");
  await popup.getByRole("button", { name: "Not now" }).click();
  await popup.close();
});

test("find any login", async () => {
  await Promise.all(
    ["Bank", "Library", "Mail", "Music", "Photos", "Travel"].map((title) =>
      account.addItem(
        login(
          `https://${title.toLowerCase()}.example`,
          EMAIL,
          "made-up",
          title,
        ),
      ),
    ),
  );
  const { page } = await visit("/orders");
  await expect(async () => {
    const popup = await browser.openPopup({ over: SHOP });
    await expect(popup.getByRole("listitem")).toHaveCount(8, {
      timeout: 1_000,
    });
    await captureWithPopup(page, popup, "05-find-logins");
    await popup.close();
  }).toPass();
});
