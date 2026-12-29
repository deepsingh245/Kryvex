// @vitest-environment jsdom
/**
 * The shapes well-known sites use for their login pages, reduced to what the
 * classifier looks at. Each row also names the button that sends the form;
 * every other button must be ignored.
 */
import { afterEach, describe, expect, it } from "vitest";
import {
  controlFrom,
  detectLoginForms,
  isSubmitControl,
  type LoginForm,
} from "./formDetection";

/** jsdom has no layout, so visibility comes from markup in these tests. */
const isVisible = (element: Element) =>
  !element.closest("[hidden], [aria-hidden='true']") &&
  element.getAttribute("type") !== "hidden";

function describeForm(form: LoginForm): string {
  const name = (input: HTMLInputElement | null) => input?.id || "-";
  return [
    form.kind,
    name(form.username),
    name(form.currentPassword),
    form.newPasswords.map(name).join("+") || "-",
  ].join(" ");
}

interface Shape {
  site: string;
  path?: string;
  title?: string;
  html: string;
  /** "kind username current new", by element id. */
  expected: string[];
  /** Ids of the controls that send it. */
  submits?: string[];
}

const shapes: Shape[] = [
  {
    site: "Google, email",
    path: "/v3/signin/identifier",
    title: "Sign in - Google Accounts",
    html: `<h1>Sign in</h1><form novalidate>
      <input type="email" id="user" name="identifier" autocomplete="username webauthn" aria-label="Email or phone">
      <input type="password" name="hiddenPassword" tabindex="-1" aria-hidden="true">
      <button type="button" id="forgot">Forgot email?</button></form>
      <div><button type="button" id="go">Next</button><button type="button" id="create">Create account</button></div>`,
    expected: ["username-step user - -"],
  },
  {
    site: "Google, password",
    path: "/v3/signin/challenge/pwd",
    title: "Welcome",
    html: `<h1>Hi Ana</h1><form novalidate>
      <input type="email" name="identifier" autocomplete="username" tabindex="-1" aria-hidden="true" value="ana@example.test">
      <input type="password" id="pass" name="Passwd" autocomplete="current-password" aria-label="Enter your password">
      <label><input type="checkbox"> Show password</label>
      <button type="button" id="go">Next</button><button type="button" id="other">Try another way</button></form>`,
    expected: ["signin - pass -"],
    submits: ["go"],
  },
  {
    site: "Microsoft, email",
    title: "Sign in to your account",
    html: `<form name="f1" action="/common/login" method="post"><div role="heading">Sign in</div>
      <input type="email" id="user" name="loginfmt" autocomplete="username webauthn" placeholder="Email, phone, or Skype">
      <input type="password" name="passwd" autocomplete="off" aria-hidden="true" tabindex="-1">
      <a href="#" id="create">Create one!</a>
      <input type="button" id="back" value="Back"><input type="submit" id="go" value="Next"></form>`,
    expected: ["username-step user - -"],
    submits: ["go"],
  },
  {
    site: "Microsoft, password",
    title: "Sign in to your account",
    html: `<form name="f1" action="/common/login" method="post"><div role="heading">Enter password</div>
      <input type="hidden" name="loginfmt" value="ana@example.test">
      <input type="password" id="pass" name="passwd" autocomplete="current-password" placeholder="Password" aria-label="Enter the password for ana@example.test">
      <a href="#" id="forgot">Forgot password?</a><input type="submit" id="go" value="Sign in"></form>`,
    expected: ["signin - pass -"],
    submits: ["go"],
  },
  {
    site: "GitHub",
    path: "/login",
    title: "Sign in to GitHub",
    html: `<form action="/session" method="post">
      <label for="user">Username or email address</label><input type="text" name="login" id="user" autocomplete="username">
      <label for="pass">Password</label><input type="password" name="password" id="pass" autocomplete="current-password">
      <input type="text" name="required_field_1b2c" hidden>
      <input type="submit" id="go" name="commit" value="Sign in"></form>
      <button type="button" id="passkey">Sign in with a passkey</button>`,
    expected: ["signin user pass -"],
    submits: ["go"],
  },
  {
    site: "GitHub, sign-up",
    path: "/signup",
    title: "Sign up for GitHub",
    html: `<h2>Sign up for GitHub</h2><form action="/signup?social=false" method="post">
      <button type="button" id="google">Continue with Google</button>
      <label for="mail">Email</label><input type="email" id="mail" name="user[email]" autocomplete="email">
      <label for="new">Password</label><input type="password" id="new" name="user[password]" autocomplete="new-password">
      <label for="user">Username</label><input type="text" id="user" name="user[login]" autocomplete="username">
      <button id="go">Create account</button></form>`,
    expected: ["signup user - new"],
    submits: ["go"],
  },
  {
    site: "GitHub, change password",
    path: "/settings/security",
    title: "Password and authentication",
    html: `<h2>Change password</h2><form action="/account/password" method="post">
      <label for="old">Old password</label><input type="password" id="old" name="old_password" autocomplete="current-password">
      <label for="new">New password</label><input type="password" id="new" name="password" autocomplete="new-password">
      <label for="again">Confirm new password</label><input type="password" id="again" name="password_confirmation" autocomplete="new-password">
      <button id="go">Update password</button><a href="#">I forgot my password</a></form>`,
    expected: ["password-change - old new+again"],
    submits: ["go"],
  },
  {
    site: "Facebook",
    title: "Facebook – log in or sign up",
    html: `<form action="/login/" method="post">
      <input type="text" name="email" id="user" placeholder="Email address or phone number" autocomplete="username webauthn">
      <div><input type="password" name="pass" id="pass" placeholder="Password"><div><a role="button" id="eye" aria-label="Show password"></a></div></div>
      <button name="login" id="go" type="submit">Log in</button><a href="#">Forgotten password?</a>
      <a role="button" id="create" href="#">Create new account</a></form>`,
    expected: ["signin user pass -"],
    submits: ["go"],
  },
  {
    site: "Instagram",
    path: "/accounts/login/",
    title: "Login • Instagram",
    html: `<form id="loginForm">
      <input id="user" aria-label="Phone number, username, or email" name="username" type="text">
      <input id="pass" aria-label="Password" name="password" type="password"><button type="button" id="eye">Show</button>
      <button id="go" type="submit">Log in</button><button type="button" id="fb">Log in with Facebook</button></form>`,
    expected: ["signin user pass -"],
    submits: ["go"],
  },
  {
    site: "Amazon, email",
    path: "/ap/signin",
    title: "Amazon Sign-In",
    html: `<h1>Sign in or create account</h1><form name="signIn" action="/ap/signin" method="post">
      <label for="user">Enter mobile number or email</label><input type="email" id="user" name="email" autocomplete="username">
      <input type="password" name="password" aria-hidden="true">
      <span><input id="go" type="submit" aria-labelledby="c"><span id="c">Continue</span></span></form>`,
    expected: ["username-step user - -"],
    submits: ["go"],
  },
  {
    site: "X, username",
    path: "/i/flow/login",
    title: "Log in to X",
    html: `<div role="dialog"><h1>Sign in to X</h1><button id="google" type="button">Sign in with Google</button>
      <label><span>Phone, email, or username</span><input id="user" autocomplete="username" name="text" type="text"></label>
      <button id="go" type="button">Next</button><button id="forgot" type="button">Forgot password?</button>
      <button id="create" type="button">Sign up</button></div>`,
    expected: ["username-step user - -"],
    submits: ["go"],
  },
  {
    site: "X, password",
    path: "/i/flow/login",
    title: "Log in to X",
    html: `<div role="dialog"><h1>Enter your password</h1>
      <input autocomplete="username" name="username" type="text" disabled value="ana">
      <label><span>Password</span><input id="pass" autocomplete="current-password" name="password" type="password"></label>
      <button id="eye" type="button" aria-label="Reveal password"></button><button id="go" type="button">Log in</button></div>`,
    expected: ["signin - pass -"],
    submits: ["go"],
  },
  {
    site: "LinkedIn",
    path: "/login",
    title: "LinkedIn Login, Sign in | LinkedIn",
    html: `<form action="/checkpoint/lg/login-submit" method="post">
      <label for="user">Email or phone</label><input id="user" name="session_key" type="text" autocomplete="username webauthn">
      <label for="pass">Password</label><input id="pass" name="session_password" type="password" autocomplete="current-password">
      <button id="eye" type="button">Show</button><button id="go" type="submit" aria-label="Sign in">Sign in</button></form>`,
    expected: ["signin user pass -"],
    submits: ["go"],
  },
  {
    site: "WordPress",
    path: "/wp-login.php",
    title: "Log In ‹ My Blog — WordPress",
    html: `<form name="loginform" action="/wp-login.php" method="post">
      <label for="user">Username or Email Address</label><input type="text" name="log" id="user" autocomplete="username">
      <label for="pass">Password</label><input type="password" name="pwd" id="pass" autocomplete="current-password">
      <button type="button" id="eye" aria-label="Show password"></button>
      <label><input name="rememberme" type="checkbox"> Remember Me</label>
      <input type="submit" name="wp-submit" id="go" value="Log In"></form>`,
    expected: ["signin user pass -"],
    submits: ["go"],
  },
  {
    site: "phpMyAdmin",
    path: "/phpmyadmin/",
    title: "phpMyAdmin",
    html: `<form id="login_form" name="login_form" method="post"><legend>Log in</legend>
      <label for="user">Username:</label><input type="text" name="pma_username" id="user">
      <label for="pass">Password:</label><input type="password" name="pma_password" id="pass">
      <input type="submit" id="go" value="Go"></form>`,
    expected: ["signin user pass -"],
    submits: ["go"],
  },
  {
    site: "Netflix",
    path: "/login",
    title: "Netflix",
    html: `<h1>Sign In</h1><form method="post">
      <label for="user">Email or mobile number</label><input type="text" name="userLoginId" id="user" autocomplete="email">
      <label for="pass">Password</label><input type="password" name="password" id="pass" autocomplete="password">
      <button id="go" type="submit">Sign In</button><p>OR</p><button id="code" type="button">Use a Sign-In Code</button></form>`,
    expected: ["signin user pass -"],
    submits: ["go"],
  },
  {
    site: "a bank with a captcha",
    path: "/retail/login.htm",
    title: "Online Banking",
    html: `<form name="quickLookForm" method="post"><h2>Login to Net Banking</h2>
      <label for="user">Username*</label><input id="user" name="userName" type="text" maxlength="20" autocomplete="off">
      <label for="pass">Password*</label><input id="pass" name="password" type="password" autocomplete="off">
      <label for="cap">Enter the text as shown in the image</label><input type="text" id="cap" name="loginCaptchaValue" autocomplete="off">
      <input type="submit" id="go" value="Login"><input type="reset" id="reset" value="Reset"></form>`,
    expected: ["signin user pass -"],
    submits: ["go"],
  },
  {
    site: "a bank that starts with a customer number",
    path: "/netbanking/",
    title: "NetBanking",
    html: `<form name="fLogonForm"><h1>Login to NetBanking</h1>
      <label for="user">Customer ID / User ID</label><input type="text" id="user" name="fldLoginUserId" maxlength="15">
      <a id="go" role="button">CONTINUE</a><a id="forgot" role="button">Forgot Customer ID</a></form>`,
    expected: ["username-step user - -"],
    submits: ["go"],
  },
  {
    site: "a railway booking dialog",
    path: "/nget/train-search",
    title: "Train ticket booking",
    html: `<form><input type="text" placeholder="From"><input type="text" placeholder="To"><button>Search</button></form>
      <div role="dialog"><form><h2>LOGIN</h2>
      <input type="text" id="user" placeholder="User Name" formcontrolname="userid" autocomplete="off">
      <input type="password" id="pass" placeholder="Password" formcontrolname="password" autocomplete="off">
      <input type="text" id="cap" placeholder="Enter Captcha" name="captcha"><button id="go" type="submit">SIGN IN</button>
      <button id="otp" type="button">Login with OTP</button><button id="register" type="button">REGISTER</button></form></div>`,
    expected: ["signin user pass -"],
    submits: ["go"],
  },
  {
    site: "Salesforce",
    title: "Login | Salesforce",
    html: `<form name="login" id="login_form" method="post">
      <label for="user">Username</label><input type="email" name="username" id="user">
      <label for="pass">Password</label><input type="password" id="pass" name="pw" autocomplete="off">
      <input type="submit" id="go" name="Login" value="Log In"><input type="button" id="domain" value="Use Custom Domain"></form>`,
    expected: ["signin user pass -"],
    submits: ["go"],
  },
  {
    site: "Shopify, email",
    path: "/lookup",
    title: "Log in — Shopify",
    html: `<h1>Log in</h1><form method="post"><label for="user">Email</label>
      <input type="email" id="user" name="account[email]" autocomplete="username webauthn">
      <button id="go">Continue with email</button><button type="button" id="passkey">Sign in with passkey</button></form>`,
    expected: ["username-step user - -"],
    submits: ["go"],
  },
  {
    site: "a shop checkout with an optional account",
    path: "/checkout",
    title: "Checkout",
    html: `<form id="checkout"><h2>Billing details</h2>
      <input type="text" id="first" name="billing_first_name"><input type="tel" id="phone" name="billing_phone">
      <input type="email" id="mail" name="billing_email" autocomplete="email">
      <label for="new">Create account password</label><input type="password" id="new" name="account_password">
      <button id="go">Place order</button></form>`,
    expected: ["signup mail - new"],
    submits: ["go"],
  },
  {
    site: "a German shop",
    path: "/anmelden",
    title: "Anmelden",
    html: `<h1>Anmelden</h1><form method="post"><label for="user">E-Mail-Adresse</label><input id="user" type="email" name="email">
      <label for="pass">Passwort</label><input id="pass" type="password" name="passwort">
      <button type="button" id="eye" aria-label="Passwort anzeigen"></button><button id="go">Anmelden</button></form>`,
    expected: ["signin user pass -"],
    submits: ["go"],
  },
  {
    site: "a settings page asking for the password to confirm",
    path: "/settings/sudo",
    title: "Confirm access",
    html: `<h1>Confirm access</h1><form method="post"><p>Signed in as ana</p>
      <label for="pass">Password</label><input type="password" id="pass" name="sudo_password" autocomplete="current-password">
      <button id="go">Confirm</button></form>`,
    expected: ["signin - pass -"],
    submits: ["go"],
  },
  {
    site: "an API key form",
    path: "/settings/keys",
    title: "API keys",
    html: `<h1>API keys</h1><form><label for="k">Secret key</label><input type="password" id="k" name="api_secret" autocomplete="off">
      <button id="go">Save key</button></form>`,
    expected: [],
  },
  {
    site: "mail server settings",
    path: "/admin/email",
    title: "Email settings",
    html: `<h1>Outgoing mail</h1><form method="post"><label for="h">SMTP host</label><input id="h" name="smtp_host">
      <label for="u">SMTP username</label><input id="u" name="smtp_username">
      <label for="p">SMTP password</label><input type="password" id="p" name="smtp_password"><button id="go">Save changes</button></form>`,
    expected: [],
  },
  {
    site: "a phone login that only sends a code",
    path: "/account/login",
    title: "Login",
    html: `<h2>Login</h2><form><label for="user">Enter Email/Mobile number</label><input type="text" id="user" autocomplete="off">
      <button id="otp">Request OTP</button></form>`,
    // Filling the username still helps; nothing here sends a password.
    expected: ["username-step user - -"],
    submits: [],
  },
];

afterEach(() => {
  document.body.innerHTML = "";
});

describe("shapes used by well-known sites", () => {
  it.each(shapes)("$site", ({ path, title, html, expected, submits }) => {
    window.history.replaceState(null, "", path ?? "/");
    document.title = title ?? "";
    document.body.innerHTML = html;
    const forms = detectLoginForms(document, { isVisible });
    expect(forms.map(describeForm)).toEqual(expected);
    if (!submits) return;
    const sends = Array.from(document.querySelectorAll("[id]"))
      .filter((element) => controlFrom(element) === element)
      .filter((element) => isSubmitControl(element, forms[0]!, { isVisible }))
      .map((element) => element.id);
    expect(sends).toEqual(submits);
  });
});
