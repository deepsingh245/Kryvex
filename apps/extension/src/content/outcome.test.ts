// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { detectLoginForms } from "../formDetection";
import type { CaptureKind } from "../messages";
import { stopWatching, watchOutcome } from "./outcome";
import { noteAttempt } from "./reaction";

// jsdom has no layout, so every element on the page counts as visible here.
vi.mock("../formDetection", async (original) => {
  const actual = await original<typeof import("../formDetection")>();
  return {
    ...actual,
    isElementVisible: (element: Element) => element.isConnected,
    detectLoginForms: (root: Node) =>
      actual.detectLoginForms(root, { isVisible: () => true }),
  };
});

const form = (heading: string, fields: string, action: string) =>
  `<main><form><h1>${heading}</h1>${fields}<button>${action}</button></form></main>`;
const email = `<label>Email <input type="email" autocomplete="username" value="ana@example.test"></label>`;
const box = (name: string, value = "typed") =>
  `<input type="password" autocomplete="${name}" value="${value}">`;

const signIn = form("Sign in", email + box("current-password"), "Sign in");
const signInAgain = signIn.replace('value="typed"', "");
const signUp = form("Join us", email + box("new-password"), "Create account");
const change = form(
  "Change password",
  box("current-password") + box("new-password"),
  "Change password",
);
const usernameStep = form("Sign in", email, "Next");
const nextStep = form("Join us", "<input type='email'>", "Create account");
const home = "<h1>Home</h1>";
const wrong = '<p role="alert">Wrong password</p>';

/** Watches a submit on `html`; with `reloaded`, as the page after it. */
function watch(
  kind: CaptureKind,
  html: string,
  { reloaded = false, unsent = false, until = Infinity } = {},
) {
  show(html);
  const events: string[] = [];
  const [login] = detectLoginForms(document);
  watchOutcome(kind, reloaded || !login ? null : noteAttempt(login), {
    unsent,
    until,
    accepted: () => events.push("asked"),
    rejected: () => events.push("forgotten"),
  });
  return events;
}

const show = (html: string) => {
  document.body.innerHTML = html;
};
/** Adds something under the form, where sites put their messages. */
const say = (html: string) =>
  document.querySelector("form")!.insertAdjacentHTML("beforeend", html);
const fields = () => document.querySelectorAll("input");
const password = () =>
  document.querySelector<HTMLInputElement>('input[type="password"]')!;
const click = () =>
  document.body.dispatchEvent(new Event("pointerdown", { bubbles: true }));
const wait = (seconds: number) => vi.advanceTimersByTime(seconds * 1_000);

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  stopWatching();
  vi.useRealTimers();
});

describe("signing in", () => {
  it("asks once the form has stayed away", () => {
    const events = watch("signin", signIn);
    show(home);
    wait(0.8);
    expect(events).toEqual([]);
    wait(30);
    expect(events).toEqual(["asked"]);
  });

  it("waits quietly while the form stays without a word", () => {
    const events = watch("signin", signIn);
    wait(30);
    expect(events).toEqual([]);
    show(home);
    wait(3);
    expect(events).toEqual(["asked"]);
  });

  it.each([
    ["an alert", wrong],
    ["red text", '<p class="text-sm text-red-500">Invalid credentials</p>'],
    ["unknown markup", '<div class="sc-bdVaJa">Falsches Passwort</div>'],
    ["a toast", '<ol aria-live="polite"><li>Invalid credentials</li></ol>'],
    ["another toast", '<div role="status">Invalid credentials</div>'],
  ])("forgets it after %s", (_, message) => {
    const events = watch("signin", signIn);
    say(message);
    wait(30);
    expect(events).toEqual(["forgotten"]);
  });

  it.each([
    ["is emptied", () => (password().value = "")],
    ["is marked", () => password().setAttribute("aria-invalid", "true")],
    ["is built anew", () => show(signInAgain)],
    ["starts over with a message", () => show(usernameStep + wrong)],
  ])("forgets it when the form %s", (_, react) => {
    const events = watch("signin", signIn);
    react();
    wait(30);
    expect(events).toEqual(["forgotten"]);
  });

  it("hears the same message again after a second attempt", () => {
    const events = watch("signin", signIn + wrong);
    wait(30);
    expect(events).toEqual(["forgotten"]);
  });

  it("waits for a slow site that disables the form meanwhile", () => {
    const events = watch("signin", signIn);
    fields().forEach((field) => (field.disabled = true));
    say("<p>Signing you in</p>");
    wait(8);
    expect(events).toEqual([]);
    fields().forEach((field) => (field.disabled = false));
    say(wrong);
    wait(2);
    expect(events).toEqual(["forgotten"]);
  });

  it("does not mistake a short loading screen for success", () => {
    const events = watch("signin", signIn);
    show("<p>Loading</p>");
    wait(0.6);
    show(signInAgain + wrong);
    wait(30);
    expect(events).toEqual(["forgotten"]);
  });

  it.each([
    ["on the same page", false],
    ["on the next page", true],
  ])("takes the question back when the form returns %s", (_, reloaded) => {
    const events = watch("signin", signIn, { reloaded });
    show('<div class="spinner"></div>');
    wait(2.5);
    expect(events).toEqual(["asked"]);
    show(signInAgain);
    wait(1);
    expect(events).toEqual(["asked", "forgotten"]);
  });

  it("treats being sent back to the form as a failure", () => {
    const events = watch("signin", signInAgain, { reloaded: true });
    wait(30);
    show(home);
    wait(30);
    expect(events).toEqual(["forgotten"]);
  });
});

describe("signing up", () => {
  it.each([
    ["the form is gone", home],
    ["it leads to signing in", signInAgain],
    ["it goes on with another step", nextStep],
  ])("asks when %s", (_, html) => {
    const events = watch("signup", html, { reloaded: true });
    wait(6);
    expect(events).toEqual(["asked"]);
  });

  it("asks when the page confirms it next to the form", () => {
    const events = watch("signup", signUp);
    say("<p>Account created</p>");
    wait(1);
    expect(events).toEqual(["asked"]);
  });

  it("forgets it when the site says why not", () => {
    const events = watch("signup", signUp);
    say("<p>This email is already registered</p>");
    wait(30);
    expect(events).toEqual(["forgotten"]);
  });

  it.each([
    ["a message it does not understand", signUp, "<p>Check your inbox</p>"],
    ["a next step with a message", nextStep, '<p role="alert">Hallo Ana</p>'],
    ["a form that says nothing", signUp, ""],
  ])("waits for what comes after %s", (_, html, message) => {
    const events = watch("signup", signUp);
    show(html);
    say(message);
    password()?.setAttribute("value", "typed");
    wait(20);
    expect(events).toEqual([]);
    show(home);
    wait(3);
    expect(events).toEqual(["asked"]);
  });
});

describe("changing a password", () => {
  it.each([
    ["an alert", '<p role="alert">Your password has been updated.</p>'],
    ["plain text", "<p>Password changed.</p>"],
  ])("asks right away when %s says it worked", (_, message) => {
    const events = watch("password-change", change);
    password().value = "";
    say(message);
    wait(0.4);
    expect(events).toEqual(["asked"]);
  });

  it("asks when a settings page shows its empty form again", () => {
    const events = watch("password-change", change, { reloaded: true });
    say('<span class="text-red-500">Required</span>');
    wait(2);
    click();
    wait(4);
    expect(events).toEqual(["asked"]);
  });

  it.each([
    ["on the same page", false, "<p>Current password is incorrect</p>"],
    ["on the next page", true, '<p class="form-error">Leider falsch</p>'],
  ])("forgets it after a mistake explained %s", (_, reloaded, message) => {
    const events = watch("password-change", change, { reloaded });
    say(message);
    wait(30);
    expect(events).toEqual(["forgotten"]);
  });

  it("waits when the message could mean either", () => {
    const events = watch("password-change", change);
    say('<p role="alert">Passwort geändert</p>');
    wait(20);
    expect(events).toEqual([]);
    show(home);
    wait(3);
    expect(events).toEqual(["asked"]);
  });
});

describe("while the user goes on", () => {
  it("forgets a login that failed, before a click leads elsewhere", () => {
    const events = watch("signin", signInAgain, { reloaded: true });
    wait(0.5);
    click();
    expect(events).toEqual([]);
    wait(1);
    click();
    expect(events).toEqual(["forgotten"]);
    show("<h1>Forgot your password?</h1>");
    wait(30);
    expect(events).toEqual(["forgotten"]);
  });

  it("goes on waiting when nothing went wrong", () => {
    const events = watch("signin", signIn);
    wait(2);
    click();
    expect(events).toEqual([]);
    show(home);
    wait(2);
    expect(events).toEqual(["asked"]);
  });

  it("ignores messages about a form that is still being filled in", () => {
    const events = watch("signup", signUp, { unsent: true });
    say('<p role="alert">This field is required</p>');
    wait(30);
    click();
    expect(events).toEqual([]);
    show(nextStep);
    wait(3);
    expect(events).toEqual(["asked"]);
  });

  it("gives up when the login is no longer kept", () => {
    const events = watch("signin", signIn, { until: Date.now() + 10_000 });
    wait(12);
    show(home);
    wait(30);
    expect(events).toEqual([]);
  });
});
