// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import {
  detectLoginForms,
  isSubmitControl,
  readCredential,
  type LoginForm,
} from "./formDetection";

/** jsdom has no layout, so visibility comes from markup in these tests. */
const isVisible = (element: Element) =>
  !element.closest("[hidden]") &&
  element.getAttribute("type") !== "hidden" &&
  element.getAttribute("aria-hidden") !== "true";

function page(html: string, path = "/", title = ""): LoginForm[] {
  window.history.replaceState(null, "", path);
  document.title = title;
  document.body.innerHTML = html;
  return detectLoginForms(document, { isVisible });
}

/** One readable line per detected form: kind and field ids/names. */
function summary(forms: LoginForm[]): string[] {
  const name = (input: HTMLInputElement | null) =>
    input ? input.id || input.name || input.type : "-";
  return forms.map(
    (form) =>
      `${form.kind} user=${name(form.username)} current=${name(
        form.currentPassword,
      )} new=${form.newPasswords.map(name).join("+") || "-"}`,
  );
}

function control(selector: string): Element {
  const found = document.querySelector(selector);
  if (!found) throw new Error(`Missing ${selector}`);
  return found;
}

afterEach(() => {
  document.body.innerHTML = "";
});

describe("sign-in forms", () => {
  it("uses autocomplete tokens, including the passkey 'webauthn' modifier", () => {
    expect(
      summary(
        page(`<form>
          <input id="u" autocomplete="username webauthn">
          <input id="p" type="password" autocomplete="current-password webauthn">
          <button>Sign in</button></form>`),
      ),
    ).toEqual(["signin user=u current=p new=-"]);
  });

  it("works without any autocomplete hints", () => {
    expect(
      summary(
        page(`<form action="/session">
          <label for="a">Email address</label><input id="a" name="field_1">
          <label for="b">Password</label><input id="b" name="field_2" type="password">
          <input type="checkbox" name="remember"><button>Log in</button></form>`),
      ),
    ).toEqual(["signin user=a current=b new=-"]);
  });

  it("falls back to the box above the password when nothing is named", () => {
    expect(
      summary(
        page(
          `<form><input id="x1"><input id="x2" type="password"><button>Anmelden</button></form>`,
        ),
      ),
    ).toEqual(["signin user=x1 current=x2 new=-"]);
  });

  it("treats a lone new-password field as sign-in when the page says so", () => {
    expect(
      summary(
        page(
          `<h1>Log in</h1><form><input id="u" type="email">
           <input id="p" type="password" autocomplete="new-password"><button>Log in</button></form>`,
          "/login",
        ),
      ),
    ).toEqual(["signin user=u current=p new=-"]);
  });

  it("treats a lone 'confirm your password' prompt as the existing password", () => {
    expect(
      summary(
        page(`<h1>Confirm access</h1><form><label for="p">Confirm your password</label>
          <input id="p" type="password"><button>Continue</button></form>`),
      ),
    ).toEqual(["signin user=- current=p new=-"]);
  });

  it("finds a form built without a <form> element", () => {
    expect(
      summary(
        page(`<div id="root"><header><input type="search" name="q"></header>
          <div class="panel"><div><input id="mail" type="email"></div>
          <div><input id="pw" type="password"><button type="button" aria-label="Show password"></button></div>
          <div role="button">Sign in</div></div>
          <footer><form><input type="email" name="newsletter"><button>Subscribe</button></form></footer></div>`),
      ),
    ).toEqual(["signin user=mail current=pw new=-"]);
  });

  it("keeps the username separate from search, coupon and newsletter boxes", () => {
    expect(
      summary(
        page(`<form id="aspnetForm">
          <input name="q" placeholder="Search products"><input name="coupon" placeholder="Coupon code">
          <div class="login"><input id="customer" name="customerNumber"><input id="pw" type="password">
          <button>Sign in</button></div>
          <input type="email" name="newsletter" placeholder="Newsletter email"></form>`),
      ),
    ).toEqual(["signin user=customer current=pw new=-"]);
  });

  it("still recognises the password after 'show password' turns it into text", () => {
    window.history.replaceState(null, "", "/");
    document.body.innerHTML = `<form><input id="u" type="email">
      <input id="p" type="text" name="secret"><button>Sign in</button></form>`;
    const revealed = control("#p");
    expect(
      summary(
        detectLoginForms(document, {
          isVisible,
          wasPassword: (input) => input === revealed,
        }),
      ),
    ).toEqual(["signin user=u current=p new=-"]);
  });

  it("reads fields inside shadow roots", () => {
    document.body.innerHTML = `<form><x-field></x-field><x-field></x-field><button>Log in</button></form>`;
    const [user, password] = document.querySelectorAll("x-field");
    user!.attachShadow({ mode: "open" }).innerHTML =
      `<input id="su" autocomplete="username">`;
    password!.attachShadow({ mode: "open" }).innerHTML =
      `<input id="sp" type="password">`;
    expect(summary(detectLoginForms(document, { isVisible }))).toEqual([
      "signin user=su current=sp new=-",
    ]);
  });
});

describe("sign-up and password-change forms", () => {
  it("prefers a username field over the email address on sign-up", () => {
    expect(
      summary(
        page(`<h1>Create your account</h1><form>
          <input id="first" name="first_name"><input id="mail" type="email"><input id="nick" name="username">
          <input id="p1" type="password" name="password"><input id="p2" type="password" name="password_confirmation">
          <button>Sign up</button></form>`),
      ),
    ).toEqual(["signup user=nick current=- new=p1+p2"]);
  });

  it("recognises a single-password sign-up from its wording", () => {
    expect(
      summary(
        page(
          `<h2>Join us</h2><form><input id="m" type="email"><input id="p" type="password"><button>Create account</button></form>`,
          "/register",
        ),
      ),
    ).toEqual(["signup user=m current=- new=p"]);
  });

  it("separates sign-in and sign-up sharing one page and one <form>", () => {
    expect(
      summary(
        page(`<form>
          <section id="login"><h2>Log in</h2><input id="lu" type="email"><input id="lp" type="password"><button>Log in</button></section>
          <section id="register"><h2>Register</h2><input id="ru" type="email"><input id="rp" type="password"><input id="rc" type="password" name="confirm"><button>Register</button></section>
        </form>`),
      ),
    ).toEqual([
      "signin user=lu current=lp new=-",
      "signup user=ru current=- new=rp+rc",
    ]);
  });

  it("separates the old password from the new ones", () => {
    expect(
      summary(
        page(`<form><input id="o" type="password" name="old_password">
          <input id="n1" type="password" name="new_password1"><input id="n2" type="password" name="new_password2">
          <button>Change password</button></form>`),
      ),
    ).toEqual(["password-change user=- current=o new=n1+n2"]);
    expect(
      summary(
        page(`<form><input id="a" type="password"><input id="b" type="password"><input id="c" type="password">
          <button>Save</button></form>`),
      ),
    ).toEqual(["password-change user=- current=a new=b+c"]);
    expect(
      summary(
        page(`<h1>Change password</h1><form><input id="a" type="password" name="password">
          <input id="b" type="password" name="newPassword"><button>Update password</button></form>`),
      ),
    ).toEqual(["password-change user=- current=a new=b"]);
  });

  it("handles a reset page that only asks for the new password", () => {
    expect(
      summary(
        page(
          `<h1>Reset your password</h1><form><input id="n" type="password" autocomplete="new-password">
           <input id="c" type="password" autocomplete="new-password"><button>Reset password</button></form>`,
          "/password/reset",
        ),
      ),
    ).toEqual(["password-change user=- current=- new=n+c"]);
  });

  it("gives up on two fields both marked as the current password", () => {
    expect(
      page(`<form><input type="password" autocomplete="current-password">
        <input type="password" autocomplete="current-password">
        <input type="password" autocomplete="new-password"></form>`),
    ).toEqual([]);
  });
});

describe("two-step logins", () => {
  it("recognises the username-only first step", () => {
    expect(
      summary(
        page(
          `<h1>Sign in</h1><form><input id="id" type="email" name="identifier"><button>Next</button>
           <input id="later" type="password" hidden></form>`,
        ),
      ),
    ).toEqual(["username-step user=id current=- new=-"]);
    expect(
      summary(
        page(
          `<div><input id="id" autocomplete="username"><button>Weiter</button></div>`,
        ),
      ),
    ).toEqual([]);
    expect(
      summary(
        page(
          `<form><input id="id" autocomplete="username"><button>Weiter</button></form>`,
        ),
      ),
    ).toEqual(["username-step user=id current=- new=-"]);
  });

  it("marks the first page of a sign-up separately", () => {
    expect(
      summary(
        page(
          `<h1>Create an account</h1><form><input id="m" type="email"><button>Continue</button></form>`,
          "/signup",
        ),
      ),
    ).toEqual(["signup-step user=m current=- new=-"]);
  });

  it("ignores newsletter, contact, search and forgotten-password forms", () => {
    for (const [html, path] of [
      [
        `<form><input type="email" placeholder="Your email"><button>Subscribe</button></form>`,
        "/",
      ],
      [
        `<h2>Contact us</h2><form><input type="email"><textarea></textarea><button>Submit</button></form>`,
        "/contact",
      ],
      [
        `<form role="search"><input type="search" name="q"><button>Search</button></form>`,
        "/",
      ],
      [
        `<h1>Forgot your password?</h1><form><input type="email"><button>Continue</button></form>`,
        "/forgot",
      ],
      [
        `<h1>Welcome</h1><form><input type="email"><button>Continue</button></form>`,
        "/",
      ],
    ] as const) {
      expect(page(html, path), html).toEqual([]);
    }
  });
});

describe("fields that are not login passwords", () => {
  it("skips one-time codes, PINs, card security codes and hidden boxes", () => {
    for (const html of [
      `<form><input type="password" autocomplete="one-time-code"><button>Verify</button></form>`,
      `<form><label>Security code <input type="password" name="cvv"></label><button>Pay</button></form>`,
      `<form><input type="password" name="user_pin" placeholder="PIN"><button>OK</button></form>`,
      `<form><input type="password" autocomplete="cc-csc"><button>Pay</button></form>`,
      `<form><div hidden><input type="password"></div><button>Go</button></form>`,
      `<form><input type="password" disabled><button>Go</button></form>`,
    ]) {
      expect(page(html), html).toEqual([]);
    }
  });
});

describe("isSubmitControl", () => {
  it("accepts the real submit button and nothing around it", () => {
    const [form] = page(`<form><input type="email"><input type="password">
      <button id="eye" type="button" aria-label="Show password">x</button>
      <button id="toggle">Show</button>
      <a id="forgot" role="button">Forgot password?</a>
      <button id="google" type="button">Continue with Google</button>
      <button id="register" type="button">Create account</button>
      <button id="code" type="button">Email me a code instead</button>
      <button id="go">Sign in</button></form>
      <button id="outside">Sign in</button>`);
    const accepted = Array.from(document.querySelectorAll("[id]"))
      .filter((element) => isSubmitControl(element, form!, { isVisible }))
      .map((element) => element.id);
    expect(accepted).toEqual(["go"]);
  });

  it("tells the main button from ways to go elsewhere", () => {
    const submits = (text: string) => {
      const [form] = page(`<form><input type="email"><input type="password">
        <button id="other">${text}</button><button>Sign in</button></form>`);
      return isSubmitControl(control("#other"), form!, { isVisible });
    };
    for (const text of [
      "Sign in with GitHub",
      "Log in with LinkedIn",
      "Sign in with Okta",
      "Continue with your Acme ID",
      "Don’t have an account? Sign up",
      "Sign-in options",
      "Use a different account",
    ]) {
      expect(submits(text), text).toBe(false);
    }
    for (const text of [
      "Log in",
      "Continue with email",
      "Sign in with your password",
      "Log in to your account",
      "Absenden",
    ]) {
      expect(submits(text), text).toBe(true);
    }
  });

  it("understands an unfamiliar language and pages without a <form>", () => {
    const [form] =
      page(`<div class="box"><input id="u" name="login"><input type="password">
      <button id="eye" type="button" aria-label="Show password"></button>
      <button id="go" type="button">Entrar</button><button type="button">Sign in with a passkey</button></div>`);
    expect(form?.kind).toBe("signin");
  });

  it("accepts 'Reset password' only where a new password is being set", () => {
    const [change] = page(
      `<h1>Choose a new password</h1><form><input type="password" name="new"><input type="password" name="confirm">
       <button id="go" type="button">Reset password</button></form>`,
    );
    expect(change?.kind).toBe("password-change");
    expect(isSubmitControl(control("#go"), change!, { isVisible })).toBe(true);
    const [signin] = page(
      `<form><input type="email"><input type="password"><button id="reset" type="button">Reset password</button><button>Log in</button></form>`,
    );
    expect(isSubmitControl(control("#reset"), signin!, { isVisible })).toBe(
      false,
    );
  });
});

describe("readCredential", () => {
  function submit(html: string, path = "/") {
    const [form] = page(html, path);
    return form ? readCredential(form) : undefined;
  }

  it("reads a complete sign-in and trims only the username", () => {
    expect(
      submit(`<form><input type="email" value=" me@shop.test "><input type="password" value=" s3cret ">
        <button>Sign in</button></form>`),
    ).toEqual({
      username: "me@shop.test",
      password: " s3cret ",
      kind: "signin",
    });
  });

  it("ignores empty and mismatched passwords", () => {
    expect(
      submit(
        `<form><input type="email" value="a@b.c"><input type="password"><button>Sign in</button></form>`,
      ),
    ).toBeNull();
    expect(
      submit(`<h1>Sign up</h1><form><input type="email" value="a@b.c"><input type="password" value="one">
        <input type="password" name="confirm" value="two"><button>Sign up</button></form>`),
    ).toBeNull();
  });

  it("takes the new password, never the old one, from a change form", () => {
    expect(
      submit(`<form><input type="password" name="current" value="old">
        <input type="password" name="new" value="fresh"><input type="password" name="confirm" value="fresh">
        <button>Change password</button></form>`),
    ).toEqual({ username: "", password: "fresh", kind: "password-change" });
  });

  it("picks up the username carried into a password-only step", () => {
    for (const carried of [
      `<input type="hidden" name="email" value="me@shop.test">`,
      `<input type="email" value="me@shop.test" readonly>`,
      `<div hidden><input autocomplete="username" value="me@shop.test"></div>`,
    ]) {
      expect(
        submit(
          `<form>${carried}<input type="password" value="pw"><button>Sign in</button></form>`,
        ),
        carried,
      ).toMatchObject({ username: "me@shop.test", password: "pw" });
    }
  });
});
