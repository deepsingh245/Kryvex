/** Where Kryvex's icon appears, and what pressing it does. */
import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  launchExtension,
  serveSite,
  type ExtensionBrowser,
  type KryvexUi,
} from "./support/browser";
import { createAccount, login, type TestAccount } from "./support/emulator";
import {
  changePasswordSite,
  home,
  html,
  signInForm,
  signUpForm,
  twoStepSite,
} from "./support/sites";

const ANA = "ana@example.test";
const SITE = "https://fill.example.test";
const STEPS = "https://steps.example.test";
const SETTINGS = "https://settings.example.test";

let browser: ExtensionBrowser;
let account: TestAccount;

test.beforeAll(async () => {
  account = await createAccount();
  await Promise.all([
    account.addItem(login(SITE, ANA, "ana-secret", "Work")),
    account.addItem(login(SITE, "ben", "ben-secret", "Home")),
    account.addItem(login(STEPS, ANA, "step-secret")),
    account.addItem(login(SETTINGS, ANA, "old-secret")),
  ]);
  browser = await launchExtension();
  await browser.signIn(account);
});
test.afterAll(() => browser?.close());

async function visit(body: string, headers: Record<string, string> = {}) {
  await browser.context.unrouteAll();
  await serveSite(browser.context, SITE, () => body, headers);
  return browser.visit(SITE);
}

const value = (page: Page, label: string) =>
  page.getByLabel(label, { exact: true }).inputValue();

/** Waits until the page's only icon sits at the right end of this field. */
async function iconSitsIn(ui: KryvexUi, field: Locator): Promise<void> {
  await expect
    .poll(async () => {
      const [icon, ...others] = await ui.icons();
      const box = await field.boundingBox();
      return (
        icon !== undefined &&
        others.length === 0 &&
        box !== null &&
        icon.x > box.x + box.width / 2 &&
        icon.x + icon.width <= box.x + box.width &&
        Math.abs(icon.y + icon.height / 2 - box.y - box.height / 2) < 2
      );
    })
    .toBe(true);
}

test("shows one icon per login form and none anywhere else", async () => {
  const { page, ui } = await visit(
    html(`<style>::backdrop { background: red !important }</style>
      <form role="search"><input type="search" name="q" placeholder="Search"></form>
      <form><h2>Sign in</h2>
        <label>Email <input type="email" autocomplete="username webauthn"></label>
        <label>Password <input type="password" autocomplete="current-password webauthn"></label>
        <button>Sign in</button></form>
      <form><h2>Newsletter</h2><label>Your email <input type="email" name="news"></label>
        <button>Subscribe</button></form>
      <form><label>One-time code <input type="password" name="otp" autocomplete="one-time-code"></label>
        <button>Verify</button></form>
      <form><label>Card security code <input type="password" name="cvv" autocomplete="cc-csc"></label>
        <button>Pay</button></form>
      <div style="display:none"><form><input type="password" name="hidden"></form></div>
      <iframe srcdoc="<form><input type='password' autocomplete='current-password'></form>"></iframe>`),
  );
  await ui.hasIcons(1);
  await page.waitForTimeout(600);
  await ui.hasIcons(1);
  // The site's styles for its own dialogs must not darken the page.
  expect(
    await page
      .locator("[data-kryvex-ui=icon]")
      .first()
      .evaluate((icon) => getComputedStyle(icon, "::backdrop").display),
  ).toBe("none");
  for (const frame of page.frames().slice(1)) {
    expect(await frame.locator("[data-kryvex-ui]").count()).toBe(0);
  }
});

test("fills the chosen login and never sends the form", async () => {
  const { page, ui } = await visit(signInForm());
  await page.evaluate(() => {
    const seen: string[] = [];
    Object.assign(window, { seen });
    for (const type of ["input", "change", "submit"]) {
      document.addEventListener(type, (event) =>
        seen.push(`${type}:${(event.target as HTMLInputElement).name}`),
      );
    }
  });
  await ui.clickIcon();
  await ui.shows("Choose a login");
  await ui.click(/^ana@example\.test/);
  await ui.closes();
  expect(await value(page, "Email")).toBe(ANA);
  expect(await value(page, "Password")).toBe("ana-secret");
  expect(
    await page.evaluate(() => (window as never as { seen: string[] }).seen),
  ).toEqual([
    "input:email",
    "change:email",
    "input:password",
    "change:password",
  ]);
  expect(page.url()).toBe(`${SITE}/`);
});

test("moves its icon with the focus and keeps clear of the site’s own button", async () => {
  const { page, ui } = await visit(
    html(`<style>.box { position: relative } .box button { position: absolute; right: 6px; top: 8px; width: 30px; height: 28px; padding: 0 }</style>
      <form><h1>Sign in</h1><label>Email <input type="email"></label>
      <div class="box"><input type="password" aria-label="Password" style="width:100%"><button type="button" aria-label="Show password">o</button></div>
      <button>Sign in</button></form>`),
  );
  await ui.hasIcons(1);
  const overlaps = async (name: string) => {
    const [icon] = await ui.icons();
    const other = (await page.getByLabel(name, { exact: true }).boundingBox())!;
    return (
      icon!.x < other.x + other.width &&
      icon!.x + icon!.width > other.x &&
      icon!.y < other.y + other.height &&
      icon!.y + icon!.height > other.y
    );
  };
  await expect.poll(() => overlaps("Password")).toBe(true);
  expect(await overlaps("Show password")).toBe(false);
  await page.getByLabel("Email").focus();
  await expect.poll(() => overlaps("Email")).toBe(true);
  await ui.hasIcons(1);
});

test("follows fields that are added, hidden or replaced later", async () => {
  const { page, ui } = await visit(html(`<main></main>`));
  await ui.hasIcons(0);
  await page.evaluate(() => {
    // Added directly, without a wrapper: a childList record names the input.
    const box = Object.assign(document.createElement("input"), {
      type: "password",
      autocomplete: "current-password",
    });
    document.querySelector("main")!.append(box);
  });
  await ui.hasIcons(1);
  await page
    .locator("input")
    .evaluate((box: HTMLInputElement) => (box.hidden = true));
  await ui.hasIcons(0);
  await page
    .locator("input")
    .evaluate((box: HTMLInputElement) => (box.hidden = false));
  await ui.hasIcons(1);
  await page.locator("main").evaluate((main) => {
    main.innerHTML =
      '<p style="height:300px"></p><input type="password" autocomplete="current-password">';
  });
  await ui.hasIcons(1);
  const box = (await page.locator("input").boundingBox())!;
  await expect
    .poll(async () => {
      const [icon] = await ui.icons();
      return icon && icon.y > box.y && icon.y < box.y + box.height;
    })
    .toBe(true);
});

// The next three come from real sites: Netflix and Zoho, Heroku, Discord.
for (const [place, { css, next }] of Object.entries({
  "folded down to nothing": {
    css: "#later { height: 0; overflow: hidden }",
    next: 'later.style.height = "auto"',
  },
  "outside of its frame": {
    css: `#frame { overflow: hidden } #steps { display: flex; width: 200% }
      #steps > * { width: 50% }`,
    next: 'steps.style.transform = "translateX(-50%)"',
  },
})) {
  test(`leaves a password box alone while it is ${place}`, async () => {
    const { page, ui } = await visit(
      html(`<style>${css}</style><form><h1>Sign in</h1>
        <div id="frame"><div id="steps">
          <label>Email <input name="login" autocomplete="username"></label>
          <div id="later"><label>Password <input type="password"></label></div>
        </div></div>
        <button type="button" onclick='${next}'>Continue</button></form>`),
    );
    await iconSitsIn(ui, page.getByLabel("Email"));
    await ui.clickIcon();
    await ui.shows("Choose a login");
    await ui.click(/^ana@/);
    await ui.closes();
    expect(await value(page, "Email")).toBe(ANA);
    expect(await value(page, "Password")).toBe("");

    await page.getByRole("button", { name: "Continue" }).click();
    await iconSitsIn(ui, page.getByLabel("Password"));
    await ui.clickIcon();
    await ui.shows("Choose a login");
    await ui.click(/^ana@/);
    await ui.closes();
    expect(await value(page, "Password")).toBe("ana-secret");
  });
}

test("fills the step on screen when its icon is clicked at once", async () => {
  const { page, ui } = await visit(
    html(`<style>#frame { overflow: hidden } #steps { display: flex; width: 200% }
        #steps > * { width: 50% }</style><form><h1>Sign in</h1>
      <div id="frame"><div id="steps">
        <label>Email <input name="login" autocomplete="username"></label>
        <div><label>Password <input type="password"></label></div>
      </div></div>
      <button type="button" onclick='steps.style.transform = "translateX(-50%)"'>Continue</button></form>`),
  );
  await iconSitsIn(ui, page.getByLabel("Email"));
  // The list is open for the email while the password takes its place.
  await ui.clickIcon();
  await ui.shows("Choose a login");
  await page.evaluate(() => {
    document.getElementById("steps")!.style.transform = "translateX(-50%)";
  });
  await ui.click(/^ana@/);
  await ui.closes();
  expect(await value(page, "Password")).toBe("ana-secret");
  expect(await value(page, "Email")).toBe("");
});

test("is not put off by what a site draws inside its own fields", async () => {
  const { page, ui } = await visit(
    html(`<style>
        div { position: relative } input { width: 100% }
        div span { position: absolute; inset: 0 auto 0 0; width: 44px; background: #ddd }
        div label { position: absolute; left: 52px; top: 10px; width: 70% }
      </style>
      <form><h1>Log in</h1>
        <div><input id="mail" type="email"><span></span><label for="mail">Email</label></div>
        <div><input id="pass" type="password"><span></span><label for="pass">Password</label></div>
        <button>Log in</button></form>`),
  );
  await iconSitsIn(ui, page.getByLabel("Password"));
});

test("keeps up with a form that a script slides into place", async () => {
  const { page, ui } = await visit(
    html(`<form id="card"><h1>Log in</h1><label>Email <input type="email"></label>
        <label>Password <input type="password"></label><button>Log in</button></form>
      <script>
        const start = performance.now();
        const slide = (now) => {
          const left = Math.max(0, 1 - (now - start) / 1500);
          card.style.transform = "translateY(" + left * 200 + "px)";
          if (left > 0) requestAnimationFrame(slide);
          else card.dataset.still = "";
        };
        slide(start);
      </script>`),
  );
  await ui.hasIcons(1);
  await expect(page.locator("#card")).toHaveAttribute("data-still", "");
  await iconSitsIn(ui, page.getByLabel("Password"));
});

const boxedForm = `<form><h2>Sign in</h2><label>Email <input type="email"></label>
  <label>Password <input type="password"></label><button>Sign in</button></form>`;
const outsideClicks = (reaction: string) => `<script>
  for (const type of ["pointerdown", "click"])
    document.addEventListener(type, (event) => {
      if (!box.contains(event.target)) { ${reaction} }
    }, true);
  </script>`;

for (const [place, body] of Object.entries({
  "an open dialog": `<dialog id="box">${boxedForm}</dialog>
    <script>box.showModal()</script>`,
  "a dialog that is moved into place": `<dialog id="box"
      style="margin:0;top:50%;left:50%;transform:translate(-50%,-50%)">${boxedForm}</dialog>
    <script>box.showModal()</script>`,
  "a popover": `<div id="box" popover>${boxedForm}</div>
    <script>box.showPopover()</script>`,
  "a dialog that closes on clicks outside": `<div id="box" role="dialog"
      style="margin:20px">${boxedForm}</div>${outsideClicks("box.remove()")}`,
  "a zoomed drop-down that closes on clicks outside": `<nav
      style="position:relative;zoom:.8">
      <div id="box" style="position:absolute">${boxedForm}</div></nav>
    ${outsideClicks("box.remove()")}`,
  "a dialog that blocks clicks outside": `<div id="box" aria-modal="true">${boxedForm}</div>
    ${outsideClicks("event.preventDefault(); event.stopImmediatePropagation();")}`,
  "a web component in a dialog": `<dialog id="box"><login-box></login-box></dialog>
    <script>
      customElements.define("login-box", class extends HTMLElement {
        connectedCallback() {
          this.attachShadow({ mode: "open" }).innerHTML = ${JSON.stringify(boxedForm)};
        }
      });
      box.showModal();
    </script>`,
})) {
  test(`works inside ${place}`, async () => {
    const { page, ui } = await visit(html(body));
    // A dialog focuses its first field, and the icon goes where the focus is.
    await page.getByLabel("Password").focus();
    await iconSitsIn(ui, page.getByLabel("Password"));

    // Escape closes the list and leaves the site's own dialog open.
    await ui.clickIcon();
    await ui.shows("Choose a login");
    await page.keyboard.press("Escape");
    await ui.closes();

    await ui.clickIcon();
    await ui.shows("Choose a login");
    await ui.click(/^ben/);
    await ui.closes();
    expect(await value(page, "Password")).toBe("ben-secret");
  });
}

test("never fills from a list the user cannot see", async () => {
  const { page, ui } = await visit(signInForm());
  const tricks: Record<string, () => void> = {
    "fades the list": () =>
      document
        .querySelector<HTMLElement>("[data-kryvex-ui=panel]")!
        .style.setProperty("opacity", "0.01", "important"),
    "covers it with something clicks pass through": () => {
      const cover = document.createElement("div");
      cover.popover = "manual";
      cover.style.cssText =
        "width:100vw;height:100vh;background:#fff;pointer-events:none";
      document.body.append(cover);
      cover.showPopover();
    },
  };
  for (const [trick, hide] of Object.entries(tricks)) {
    await ui.clickIcon();
    await ui.shows("Choose a login");
    await page.evaluate(hide);
    await page.waitForTimeout(400);
    await ui.click(/^ana@/);
    await ui.shows("nothing was filled");
    expect(await value(page, "Password"), trick).toBe("");
    // Showing it again while the button is pressed must not help either.
    await page.evaluate(() =>
      addEventListener(
        "pointerdown",
        () => {
          const panel = document.querySelector<HTMLElement>(
            "[data-kryvex-ui=panel]",
          )!;
          panel.style.setProperty("opacity", "1", "important");
          document.querySelector("body > [popover]")?.remove();
        },
        { capture: true, once: true },
      ),
    );
    await ui.click(/^ana@/, { holdFor: 400 });
    await page.waitForTimeout(300);
    expect(await value(page, "Password"), trick).toBe("");
    await page.keyboard.press("Escape");
    await ui.closes();
  }
});

test("looks right under a strict content security policy", async () => {
  const { ui } = await visit(
    `<!doctype html><title>Strict</title><form><input type="email" autocomplete="username">
      <input type="password" autocomplete="current-password"><button>Sign in</button></form>`,
    {
      "content-security-policy":
        "default-src 'none'; require-trusted-types-for 'script'",
    },
  );
  await ui.hasIcons(1);
  await expect.poll(() => ui.markWidth()).toBeGreaterThan(0);
  const [icon] = await ui.icons();
  expect([icon!.width, icon!.height]).toEqual([24, 24]);
  await ui.clickIcon();
  await ui.shows("Choose a login");
});

for (const mode of ["open", "closed"] as const) {
  test(`fills fields inside ${mode} web components`, async () => {
    const { page, ui } = await visit(
      html(`<login-box></login-box><script>
        customElements.define("login-box", class extends HTMLElement {
          connectedCallback() {
            const root = this.attachShadow({ mode: "${mode}" });
            root.innerHTML = '<form><input type="email" name="email" autocomplete="username" style="width:300px;height:40px"><input type="password" name="secret" autocomplete="current-password" style="width:300px;height:40px"><button>Sign in</button></form>';
            window.readBox = () => [...root.querySelectorAll("input")].map((box) => box.value);
          }
        });
      </script>`),
    );
    await ui.clickIcon();
    await ui.shows("Choose a login");
    await ui.click(/^ana@/);
    await ui.closes();
    expect(
      await page.evaluate(() =>
        (window as never as { readBox(): string[] }).readBox(),
      ),
    ).toEqual([ANA, "ana-secret"]);
  });
}

test("gives each step of a two-step login only what it asks for", async () => {
  await serveSite(
    browser.context,
    STEPS,
    twoStepSite({ [ANA]: "step-secret" }),
  );
  const { page, ui } = await browser.visit(`${STEPS}/login`);
  await ui.clickIcon();
  await ui.shows("Choose a login");
  await ui.click(/^ana@/);
  await ui.closes();
  expect(await value(page, "Email or username")).toBe(ANA);
  await page.getByRole("button", { name: "Next" }).click();
  await page.waitForURL(`${STEPS}/password`);
  await ui.clickIcon();
  await ui.shows("Choose a login");
  await ui.click(/^ana@/);
  await ui.closes();
  expect(await value(page, "Password")).toBe("step-secret");
});

test("fills only the current password when changing one", async () => {
  await serveSite(
    browser.context,
    SETTINGS,
    changePasswordSite({ asksForCurrent: true }),
  );
  const { page, ui } = await browser.visit(`${SETTINGS}/settings/password`);
  await ui.clickIcon();
  await ui.shows("Choose a login");
  await ui.click(/^ana@/);
  await ui.closes();
  expect(await value(page, "Current password")).toBe("old-secret");
  expect(await value(page, "New password")).toBe("");

  // On the new password the same icon offers a strong one instead.
  await page.getByLabel("New password", { exact: true }).focus();
  await expect
    .poll(async () => (await ui.icons())[0]?.label)
    .toBe("Create a strong password with Kryvex");
  await ui.clickIcon();
  await ui.shows("Use a strong password?");
  await ui.click("Use password");
  const created = await value(page, "New password");
  expect(await value(page, "Repeat new password")).toBe(created);
  expect(await value(page, "Current password")).toBe("old-secret");
  await page.getByRole("button", { name: "Update password" }).click();
  await ui.shows("Update password?");
  await ui.click("Update");
  await ui.shows("Saved");
  const [saved] = await account.loginsFor(SETTINGS);
  expect(saved!.content.password).toBe(created);
});

test("creates a strong password for a new account and saves it", async () => {
  const site = "https://signup.example.test";
  await serveSite(browser.context, site, ({ method }) =>
    method === "POST" ? home : signUpForm('maxlength="16"'),
  );
  const { page, ui } = await browser.visit(`${site}/register`);
  await page.getByLabel("Full name").fill("Ana Example");
  await page.getByLabel("Email").fill(ANA);
  await ui.clickIcon();
  await ui.shows("Use a strong password?");
  await ui.click("Symbols");
  await expect.poll(() => ui.text()).toMatch(/\? [A-Za-z0-9]{16} /);
  await ui.click("Use password");
  await ui.closes();
  const created = await value(page, "Password");
  expect(created).toMatch(/^[A-Za-z0-9]{16}$/);
  expect(await value(page, "Confirm password")).toBe(created);
  // Still filling in the form: too early to ask.
  await ui.staysQuiet(1_500);
  await page.getByRole("button", { name: "Create account" }).click();
  await ui.shows("Save login?");
  await ui.click("Save");
  await ui.shows("Saved");
  const [saved] = await account.loginsFor(site);
  expect(saved!.content).toMatchObject({ username: ANA, password: created });
});

// Nobody has seen these passwords, so one that is dropped is lost for good.
test("keeps a created password while signing up goes on", async () => {
  const site = "https://signup-steps.example.test";
  await serveSite(browser.context, site, ({ method, path }) =>
    path === "/register/team"
      ? home
      : method === "POST"
        ? html(
            `<h1>Invite your team</h1><p role="alert">Check your inbox.</p>
            <form method="post" action="/register/team">
              <label>Email <input type="email" name="email"></label>
              <button>Continue</button></form>`,
            "Sign up",
          )
        : signUpForm(),
  );
  const { page, ui } = await browser.visit(`${site}/register`);
  await page.getByLabel("Email").fill(ANA);
  await ui.clickIcon();
  await ui.shows("Use a strong password?");
  await ui.click("Use password");
  const created = await value(page, "Password");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByText("Invite your team")).toBeVisible();
  await ui.staysQuiet(6_500);
  await page.getByLabel("Email").fill("ben@example.test");
  await page.getByRole("button", { name: "Continue" }).click();
  await ui.shows("Save login?");
  // Escape may be meant for the page. Only an answer closes this one.
  await page.keyboard.press("Escape");
  await ui.staysOpen("Save login?");
  await ui.click("Save");
  await ui.shows("Saved");
  const [saved] = await account.loginsFor(site);
  expect(saved!.content).toMatchObject({ username: ANA, password: created });
});

test("keeps a created password after the site rejects the form", async () => {
  const site = "https://signup-retry.example.test";
  await serveSite(browser.context, site, () =>
    signUpForm().replace(
      "</form>",
      `<p role="alert"></p></form><script>
        const form = document.querySelector("form");
        form.onsubmit = () => {
          form.querySelector("[role=alert]").textContent = "This email is already in use.";
          // The next try starts by itself, so Kryvex cannot notice it.
          form.email.onchange = () => { document.body.innerHTML = "<h1>Welcome</h1>"; };
          return false;
        };
      </script>`,
    ),
  );
  const { page, ui } = await browser.visit(`${site}/register`);
  await page.getByLabel("Email").fill(ANA);
  await ui.clickIcon();
  await ui.shows("Use a strong password?");
  await ui.click("Use password");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByText("already in use")).toBeVisible();
  await ui.staysQuiet(6_500);
  await page.getByLabel("Email").fill("ana2@example.test");
  await page.getByLabel("Full name").click();
  await expect(page.getByText("Welcome")).toBeVisible();
  await ui.shows("Save login?");
});

test("a page cannot operate Kryvex or ask it for more than its own logins", async () => {
  const { page, ui } = await visit(signInForm());
  await ui.hasIcons(1);
  // Clicks made by a script are ignored.
  await page.evaluate(() => {
    for (const host of document.querySelectorAll("[data-kryvex-ui]")) {
      (host as HTMLElement).click();
      if (host.shadowRoot) throw new Error("Kryvex’s interface is exposed.");
    }
  });
  await ui.staysQuiet(500);

  // Even with full control of Kryvex's own page script, popup requests and
  // other sites' logins stay out of reach.
  const cdp = await browser.context.newCDPSession(page);
  const contexts: { id: number; name: string }[] = [];
  cdp.on("Runtime.executionContextCreated", ({ context }) => {
    contexts.push({ id: context.id, name: context.name });
  });
  await cdp.send("Runtime.enable");
  const kryvex = contexts.find(({ name }) => name.startsWith("Kryvex"))!;
  const ask = async (request: object) => {
    const { result } = await cdp.send("Runtime.evaluate", {
      contextId: kryvex.id,
      expression: `chrome.runtime.sendMessage(${JSON.stringify(request)})`,
      awaitPromise: true,
      returnByValue: true,
    });
    return result.value as { ok: boolean; data?: { matches: unknown[] } };
  };
  const [other] = await account.loginsFor(STEPS);
  for (const request of [
    { type: "GET_STATUS" },
    { type: "LIST_LOGINS" },
    { type: "GET_LOGIN_FIELD", itemId: other!.id, field: "password" },
    { type: "LIST_NEVER_SITES" },
    { type: "LIST_MATCHES", url: STEPS },
    {
      type: "GET_CREDENTIAL",
      url: SITE,
      itemId: other!.id,
      grant: "guess",
      part: "login",
    },
  ]) {
    expect(await ask(request), request.type).toMatchObject({ ok: false });
  }
  const own = await ask({ type: "LIST_MATCHES", url: SITE });
  expect(own.data!.matches).toHaveLength(2);
  expect(JSON.stringify(own)).not.toContain("secret");
  expect(
    await cdp
      .send("Runtime.evaluate", {
        contextId: kryvex.id,
        expression: `chrome.storage.session.get(null).then(() => "readable", () => "blocked")`,
        awaitPromise: true,
        returnByValue: true,
      })
      .then(({ result }) => result.value),
  ).toBe("blocked");
});
