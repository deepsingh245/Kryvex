/** Pretend websites, each showing one way real sites build a login. */
import type { Page } from "@playwright/test";
import type { SiteHandler } from "./browser";

const style = `
  body { font: 16px system-ui; margin: 48px; max-width: 440px }
  form, .form { display: grid; gap: 14px; margin: 24px 0 }
  label { display: grid; gap: 6px }
  input, button { font: inherit; height: 44px; padding: 0 12px; box-sizing: border-box }
`;

export function html(body: string, title = "Example"): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
    <title>${title}</title><style>${style}</style></head><body>${body}</body></html>`;
}

export const home = html("<h1>Your orders</h1>", "Orders");

export function signInForm(message = ""): string {
  return html(
    `<h1>Welcome back</h1>
    <form method="post" action="/login">
      ${message && `<p role="alert">${message}</p>`}
      <label>Email <input type="email" name="email" autocomplete="username"></label>
      <label>Password <input type="password" name="password" autocomplete="current-password"></label>
      <button type="button" id="reveal">Show password</button>
      <a href="#forgot">Forgot password?</a>
      <button>Sign in</button>
    </form>
    <script>
      reveal.onclick = () => {
        const box = document.querySelector("[name=password]");
        box.type = box.type === "password" ? "text" : "password";
      };
    </script>`,
    "Sign in",
  );
}

/** Uses the form above the way a person does. */
export async function submitSignIn(
  page: Page,
  email: string,
  password: string,
): Promise<void> {
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
}

/** Classic site: posts the form, then loads the next page. */
export function passwordSite(accounts: Record<string, string>): SiteHandler {
  return ({ method, form }) => {
    if (method !== "POST") return signInForm();
    return accounts[form.get("email") ?? ""] === form.get("password")
      ? home
      : signInForm("Wrong email or password.");
  };
}

/**
 * Single-page app: no form element, no navigation, and nothing in the markup
 * that calls its error an error. With `loadsFor`, a spinner takes the place of
 * the form for that long, and the form is built anew after a mistake.
 */
export function appSite(
  accounts: Record<string, string>,
  { loadsFor = 0 } = {},
): SiteHandler {
  return () =>
    html(
      `<main></main>
      <script>
        const accounts = ${JSON.stringify(accounts)};
        const main = document.querySelector("main");
        const field = (name) => document.querySelector("[name=" + name + "]");
        const showForm = () => {
          main.innerHTML = \`<h1>Sign in</h1><div class="form">
            <label>Username <input name="user"></label>
            <label>Password <input type="password" name="secret"></label>
            <button type="button" id="go">Log in</button>
            <p id="answer"></p></div>\`;
          go.onclick = () => {
            const isRight = accounts[field("user").value] === field("secret").value;
            if (${loadsFor}) main.innerHTML = "<div>One moment</div>";
            setTimeout(() => {
              if (isRight) {
                main.innerHTML = "<h1>Dashboard</h1>";
                return;
              }
              if (${loadsFor}) showForm();
              answer.textContent = "Wrong username or password.";
            }, ${loadsFor || 200});
          };
        };
        showForm();
      </script>`,
      "App",
    );
}

/** Settings page that shows its own empty form again after a change. */
export function changePasswordSite(options: {
  asksForCurrent: boolean;
}): SiteHandler {
  return ({ method }) =>
    html(
      `<h1>Security</h1>
      ${method === "POST" ? '<p role="status">Password updated.</p>' : ""}
      <form method="post" action="/settings/password">
        <h2>Change password</h2>
        ${
          options.asksForCurrent
            ? '<label>Current password <input type="password" name="old" autocomplete="current-password"></label>'
            : ""
        }
        <label>New password <input type="password" name="new" autocomplete="new-password"></label>
        <label>Repeat new password <input type="password" name="again" autocomplete="new-password"></label>
        <button>Update password</button>
      </form>`,
      "Security",
    );
}

/** Asks for the username first and for the password on a second page. */
export function twoStepSite(accounts: Record<string, string>): SiteHandler {
  return ({ method, path, form }) => {
    if (path === "/password" && method === "POST") {
      const right = Object.values(accounts).includes(
        form.get("password") ?? "",
      );
      if (right) return home;
    }
    return path === "/password"
      ? html(
          `<h1>Enter your password</h1><form method="post" action="/password">
          <label>Password <input type="password" name="password"></label>
          <button>Sign in</button></form>`,
          "Sign in",
        )
      : html(
          `<h1>Sign in</h1><form method="post" action="/password">
          <label>Email or username <input name="identifier" autocomplete="username"></label>
          <button>Next</button></form>`,
          "Sign in",
        );
  };
}

export function signUpForm(attributes = ""): string {
  return html(
    `<h1>Create your account</h1><form method="post" action="/register">
      <label>Full name <input name="name"></label>
      <label>Email <input type="email" name="email"></label>
      <label>Password <input type="password" name="password" ${attributes}></label>
      <label>Confirm password <input type="password" name="confirm" ${attributes}></label>
      <button>Create account</button></form>`,
    "Sign up",
  );
}
