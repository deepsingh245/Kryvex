// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { detectLoginForms, type LoginForm } from "../formDetection";
import { currentForm } from "./currentForm";

const username = `<label>Email <input type="email" autocomplete="username"></label>`;
const password = `<label>Password <input type="password" autocomplete="current-password"></label>`;
const step = `<form><h1>Sign in</h1>${username}<button>Next</button></form>`;
const signIn = `<form><h1>Sign in</h1>${password}<button>Sign in</button></form>`;
const signUp = `<form><h1>Join us</h1>${username}<input type="password" autocomplete="new-password"><button>Create account</button></form>`;

function show(html: string): LoginForm[] {
  document.body.innerHTML = `<main>${html}</main>`;
  return detectLoginForms(document, { isVisible: () => true });
}
const signsIn = ({ kind }: LoginForm) => kind === "signin";

describe("currentForm", () => {
  it("keeps to the form it knows, even beside others", () => {
    const forms = show(signIn + signUp);
    expect(forms).toHaveLength(2);
    expect(currentForm(forms[1]!, undefined, forms)).toBe(forms[1]);
  });

  it("moves on to the step that took the form's place", () => {
    const [known] = show(step);
    const next = show(signIn);
    const found = currentForm(known!, signsIn, next);
    expect(found).toBe(next[0]);
    expect(found?.username).toBeNull();
    expect(found?.currentPassword).not.toBeNull();
  });

  it("never returns a form that is gone", () => {
    const [known] = show(step);
    expect(currentForm(known!, undefined, show("<h1>Home</h1>"))).toBeNull();
  });

  it("does not guess between several forms", () => {
    const [known] = show(step);
    const forms = show(signIn + signIn);
    expect(forms).toHaveLength(2);
    expect(currentForm(known!, signsIn, forms)).toBeNull();
  });

  it("does not take a sign-up form for a saved login", () => {
    const [known] = show(signIn);
    expect(currentForm(known!, signsIn, show(signUp))).toBeNull();
  });
});
