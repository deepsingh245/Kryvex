/**
 * Works out which fields on a page are a username, a current password or a new
 * password, and what the form around them is for.
 *
 * Evidence is weighed strongest first: explicit `autocomplete` tokens, the
 * input type, then names/labels, then the wording around the form (its button,
 * heading, attributes and URL) and finally the order of the fields. When the
 * evidence is not good enough the answer is "nothing here": a missing icon is
 * a smaller problem than a password typed into, or read from, the wrong box.
 *
 * DOM reading only. Nothing here stores, sends or logs a value.
 */

export type LoginFormKind =
  | "signin"
  | "signup"
  | "password-change"
  /** Sign-in that asks for the username first and the password later. */
  | "username-step"
  /** First page of a sign-up that will ask for the password later. */
  | "signup-step";

export interface LoginForm {
  kind: LoginFormKind;
  /** Smallest element that holds the whole form. */
  scope: Element;
  /** The surrounding `<form>`, when the page uses one. */
  form: HTMLFormElement | null;
  username: HTMLInputElement | null;
  currentPassword: HTMLInputElement | null;
  /** The new password and any "repeat password" fields. */
  newPasswords: HTMLInputElement[];
}

export interface DetectionOptions {
  isVisible?: (element: Element) => boolean;
  /** True for a password box that a "show password" button turned into text. */
  wasPassword?: (input: HTMLInputElement) => boolean;
  shadowRootOf?: (element: Element) => ShadowRoot | null;
}

export interface CapturedCredential {
  username: string;
  password: string;
  kind: LoginFormKind;
}

type PasswordRole = "current" | "new" | "confirm" | "plain";

const TEXT_TYPES = new Set(["text", "email", "tel", "number", "url"]);

const EXCLUDED_TOKENS = [
  "one-time-code",
  "cc-name",
  "cc-number",
  "cc-csc",
  "cc-exp",
  "cc-exp-month",
  "cc-exp-year",
  "cc-type",
  "transaction-amount",
  "transaction-currency",
];

/* Patterns run on text already split into lowercase words, see words(). */
const NOT_A_PASSWORD =
  /\b(otp|one time|2 ?fa|mfa|pin|cvv|cvc|csc|passkey|captcha|api|token|webhook|(security|verification|auth|authentication|access|sms) code|(secret|private|access|encryption|license|client) (key|secret))\b/;
const USER_HINT =
  /\b(user ?name|user ?id|user|login|log in|logon|sign in|signin|nick ?name|handle|screen name|account|member|customer|client ?id|employee ?id|student ?id|identifier)\b/;
const EMAIL_HINT = /\b(e ?mail)\b/;
const PHONE_HINT = /\b(phone|mobile|tel|cell)\b/;
const NOT_A_USERNAME =
  /\b(first|last|full|given|family|middle|maiden|sur ?name|display|company|business|organi[sz]ation|street|city|state|country|region|zip|postal|postcode|birth|dob|age|gender|search|query|q|subject|message|comment|captcha|coupon|promo|voucher|gift|referral|invite|invitation|code|otp|pin|card|website|url|amount|quantity|date)\b/;
const REPEATED =
  /\b(confirm\w*|repeat\w*|retype|re ?enter|again|verify|(?:password|passwd|pass|pwd|pw|e ?mail) 2)\b/;
const CURRENT_HINT = /\b(current|old|existing|present)\b/;
const NEW_HINT = /\b(new|create|choose|set)\b/;

const SIGN_IN = /\b(sign ?in|log ?in|log ?on|welcome back|authenticate)\b/;
const SIGN_UP =
  /\b(sign ?up|register|registration|create (?:an? |your |my |new |free )*(?:account|profile)|new account|join|get started|enrol|enroll)\b/;
const CHANGE_PASSWORD =
  /\b(change|update|reset|set|choose|create|new) (?:your |my |a |the |new )*(?:password|passcode)\b/;
const RECOVERY = /\b(forgot\w*|reset|recover\w*|lost)\b/;
const NOT_A_LOGIN =
  /\b(subscribe|unsubscribe|newsletter|mailing list|notify|waitlist|waiting list|updates|quote|download|contact|feedback|search|donate|checkout|shipping|billing|track)\b/;

/** Buttons of settings forms that merely contain a password box. */
const SAVES_SETTINGS = /\b(save|apply|add|test|connect)\b/;

const CONTINUE = /\b(next|continue|proceed|submit|go|enter|done)\b/;
const NOT_SUBMIT =
  /\b(show|hide|reveal|view|toggle|visib\w*|eye|peek|forgot\w*|recover|trouble|help|back|cancel|close|previous|clear|remove|delete|google|facebook|apple|git ?hub|git ?lab|microsoft|twitter|linked ?in|amazon|sso|saml|okta|passkey|security key|fingerprint|face id|touch id|qr|magic link|resend|copy|generate|suggest|language|captcha|menu|search|subscribe|remember|terms|privacy|skip|guest|instead|options?|another|other|different)\b|\b(?:send|with|get|use|via|by|request)\b(?: \w+){0,3} (?:code|link|phone|otp|sms|passcode)\b/;
/** "Sign in with Acme", "Don't have an account? Sign up" and the like. */
const LEADS_AWAY =
  /\bwith (?:your |my |an? |the )?(?!(?:your|my|an?|the|e ?mail|password|user ?name|account|credentials)\b)\w|\b(?:have|need) an? (?:\w+ )?account\b|\bnew (?:here|to)\b|\bnot a member\b/;

/** Lowercase words, with camelCase, snake_case and digits split apart. */
function words(...parts: (string | null | undefined)[]): string {
  return parts
    .filter((part): part is string => Boolean(part))
    .map((part) => part.slice(0, 200))
    .join(" ")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/(\p{L})(\d)/gu, "$1 $2")
    .replace(/(\d)(\p{L})/gu, "$1 $2")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .toLowerCase()
    .trim();
}

function tokensOf(input: HTMLInputElement): string[] {
  return (input.getAttribute("autocomplete") ?? "")
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);
}

/** Parent element, stepping out of a shadow root to its host. */
function parentOf(element: Element): Element | null {
  if (element.parentElement) return element.parentElement;
  const root = element.getRootNode();
  return "host" in root ? (root as ShadowRoot).host : null;
}

function closestForm(input: HTMLInputElement): HTMLFormElement | null {
  if (input.form) return input.form;
  for (
    let element: Element | null = input;
    element;
    element = parentOf(element)
  ) {
    if (element.localName === "form") return element as HTMLFormElement;
  }
  return null;
}

/** Composed-tree containment: also true across shadow boundaries. */
function holds(container: Element, element: Element): boolean {
  for (
    let current: Element | null = element;
    current;
    current = parentOf(current)
  ) {
    if (current === container) return true;
  }
  return false;
}

function labelText(input: HTMLInputElement): string {
  const own = Array.from(input.labels ?? []).map((label) => label.textContent);
  const root = input.getRootNode() as Document | ShadowRoot;
  const referenced = (input.getAttribute("aria-labelledby") ?? "")
    .split(/\s+/)
    .filter(Boolean)
    .map((id) => root.getElementById?.(id)?.textContent);
  const explicit = [...own, ...referenced].filter(Boolean).join(" ");
  if (explicit) return explicit;

  // Unlabelled inputs usually follow a short caption in the same row.
  for (const caption of [
    input.previousElementSibling,
    input.parentElement?.previousElementSibling,
  ]) {
    const text = caption?.textContent?.trim();
    if (text && text.length <= 40 && !caption?.querySelector("input")) {
      return text;
    }
  }
  return "";
}

function hintsOf(input: HTMLInputElement): string {
  return words(
    input.getAttribute("name"),
    input.id,
    input.getAttribute("placeholder"),
    input.getAttribute("aria-label"),
    input.getAttribute("data-testid"),
    labelText(input),
  );
}

/** Smallest side, in pixels, of something a person can use. */
const MIN_SIZE = 10;

/**
 * Hidden by a box around it: one folded down to nothing, or a frame it was
 * moved out of. Sites keep the password of a two-step login there until it is
 * needed, and nothing about the field itself gives that away.
 */
function isCutOff(element: Element, rect: DOMRect): boolean {
  let { position } = getComputedStyle(element);
  for (
    let box = parentOf(element);
    box && box.localName !== "body" && position !== "fixed";
    box = parentOf(box)
  ) {
    const style = getComputedStyle(box);
    // Absolutely positioned elements ignore the plain boxes around them.
    if (position === "absolute" && style.position === "static") continue;
    position = style.position;
    if (style.overflow === "visible" || style.display === "contents") continue;

    const frame = box.getBoundingClientRect();
    // Whatever a person can scroll to is not hidden, given room to show it.
    const room = (overflow: string, size: number, shared: number) =>
      overflow === "visible"
        ? Infinity
        : /auto|scroll/.test(overflow)
          ? size
          : shared;
    const across = room(
      style.overflowX,
      frame.width,
      Math.min(rect.right, frame.right) - Math.max(rect.left, frame.left),
    );
    const down = room(
      style.overflowY,
      frame.height,
      Math.min(rect.bottom, frame.bottom) - Math.max(rect.top, frame.top),
    );
    if (across < MIN_SIZE || down < MIN_SIZE) return true;
  }
  return false;
}

/** Whether a person can currently see and use this element. */
export function isElementVisible(element: Element): boolean {
  if (!element.isConnected || element.getAttribute("aria-hidden") === "true") {
    return false;
  }
  const rect = element.getBoundingClientRect();
  if (rect.width < MIN_SIZE || rect.height < MIN_SIZE) return false;
  const view = element.ownerDocument.defaultView;
  if (
    view &&
    (rect.right + view.scrollX <= 0 || rect.bottom + view.scrollY <= 0)
  ) {
    return false;
  }
  const shown =
    element.checkVisibility?.({
      checkOpacity: true,
      checkVisibilityCSS: true,
    }) ?? true;
  return shown && !isCutOff(element, rect);
}

interface Context {
  visible: (element: Element) => boolean;
  wasPassword: (input: HTMLInputElement) => boolean;
  shadowRootOf: (element: Element) => ShadowRoot | null;
}

function contextFrom(options: DetectionOptions): Context {
  return {
    visible: options.isVisible ?? isElementVisible,
    wasPassword: options.wasPassword ?? (() => false),
    shadowRootOf: options.shadowRootOf ?? ((element) => element.shadowRoot),
  };
}

/** Every input in reading order, including those inside shadow roots. */
function collectInputs(root: Node, context: Context): HTMLInputElement[] {
  const found: HTMLInputElement[] = [];
  const visit = (node: Node) => {
    const document = node.ownerDocument ?? (node as Document);
    const walker = document.createTreeWalker(node, 1 /* elements */);
    for (
      let element = walker.currentNode as Element | null;
      element;
      element = walker.nextNode() as Element | null
    ) {
      if (element.nodeType !== 1) continue;
      if (element.localName === "input") {
        found.push(element as HTMLInputElement);
        continue;
      }
      const shadow = context.shadowRootOf(element);
      if (shadow) visit(shadow);
    }
  };
  visit(root);
  return found;
}

function isPasswordField(input: HTMLInputElement, context: Context): boolean {
  const tokens = tokensOf(input);
  const revealed =
    input.type === "text" &&
    (context.wasPassword(input) ||
      tokens.includes("current-password") ||
      tokens.includes("new-password"));
  if (input.type !== "password" && !revealed) return false;
  if (EXCLUDED_TOKENS.some((token) => tokens.includes(token))) return false;
  return !NOT_A_PASSWORD.test(hintsOf(input));
}

function passwordRole(input: HTMLInputElement): PasswordRole {
  const tokens = tokensOf(input);
  const hints = hintsOf(input);
  if (tokens.includes("current-password")) return "current";
  if (CURRENT_HINT.test(hints)) return "current";
  if (REPEATED.test(hints)) return "confirm";
  if (tokens.includes("new-password") || NEW_HINT.test(hints)) return "new";
  return "plain";
}

/** How likely a text input is to be the username; 0 means it is not one. */
function usernameScore(input: HTMLInputElement): number {
  if (!TEXT_TYPES.has(input.type)) return 0;
  const tokens = tokensOf(input);
  if (EXCLUDED_TOKENS.some((token) => tokens.includes(token))) return 0;
  if (tokens.includes("username")) return 100;

  const hints = hintsOf(input);
  const email =
    input.type === "email" ||
    tokens.includes("email") ||
    EMAIL_HINT.test(hints);
  const repeated = REPEATED.test(hints) ? 40 : 0;
  if (!email && NOT_A_USERNAME.test(hints)) return 0;
  if (USER_HINT.test(hints)) return 75 - repeated;
  if (email) return (tokens.includes("email") ? 70 : 65) - repeated;
  if (input.type === "tel" || PHONE_HINT.test(hints)) return 35;
  return input.type === "text" ? 5 : 0;
}

function controlText(control: Element): string {
  return words(
    control.textContent,
    control.getAttribute("value"),
    control.getAttribute("aria-label"),
    control.getAttribute("title"),
  );
}

const isAside = (text: string) =>
  NOT_SUBMIT.test(text) || LEADS_AWAY.test(text);

const CONTROLS =
  'button, input[type="submit"], input[type="image"], input[type="button"], [role="button"]';

function isNativeSubmit(control: Element): boolean {
  const type = control.getAttribute("type")?.toLowerCase();
  if (control.localName === "button") return !type || type === "submit";
  return (
    control.localName === "input" && (type === "submit" || type === "image")
  );
}

function belongsTo(control: Element, form: HTMLFormElement | null): boolean {
  if (!form) return false;
  const owner = (control as HTMLButtonElement).form;
  return owner ? owner === form : holds(form, control);
}

function looksLikeSubmit(
  control: Element,
  kind: LoginFormKind,
  form: HTMLFormElement | null,
): boolean {
  const text = controlText(control);
  if (
    kind === "password-change" &&
    /\b(change|update|reset|set|save|confirm)\b/.test(text)
  ) {
    return true;
  }
  if (isAside(text)) return false;
  if (isNativeSubmit(control) && belongsTo(control, form)) return true;
  const signingUp = kind === "signup" || kind === "signup-step";
  if (signingUp ? SIGN_UP.test(text) : SIGN_IN.test(text)) return true;
  // "Create account" inside a sign-in form leads elsewhere, and vice versa.
  if (SIGN_IN.test(text) || SIGN_UP.test(text)) return false;
  return CONTINUE.test(text);
}

function submitControl(
  scope: Element,
  form: HTMLFormElement | null,
  kind: LoginFormKind,
  context: Context,
): Element | null {
  const controls = Array.from(
    (form ?? scope).querySelectorAll(CONTROLS),
  ).filter(context.visible);
  return (
    controls.find((control) => looksLikeSubmit(control, kind, form)) ??
    // Unfamiliar wording (often another language): the last real button.
    controls.filter((control) => !isAside(controlText(control))).pop() ??
    null
  );
}

/** Whether activating this control sends the form, rather than e.g. showing the password. */
export function isSubmitControl(
  control: Element,
  login: LoginForm,
  options: DetectionOptions = {},
): boolean {
  if (!holds(login.scope, control) && !belongsTo(control, login.form)) {
    return false;
  }
  return (
    looksLikeSubmit(control, login.kind, login.form) ||
    submitControl(login.scope, login.form, login.kind, contextFrom(options)) ===
      control
  );
}

/** The clickable control an event started on, if any. */
export function controlFrom(target: Element): Element | null {
  return target.closest(CONTROLS);
}

function headingText(scope: Element): string {
  const selector = 'h1, h2, h3, h4, legend, [role="heading"]';
  let element: Element | null = scope;
  for (let level = 0; element && level < 6; level += 1) {
    const headings = Array.from(element.querySelectorAll(selector)).slice(0, 2);
    if (headings.length > 0) {
      return words(...headings.map((heading) => heading.textContent));
    }
    element = parentOf(element);
  }
  return "";
}

interface Wording {
  signIn: number;
  signUp: number;
  change: number;
  recovery: number;
  other: number;
  submitText: string;
}

function wordingOf(
  scope: Element,
  form: HTMLFormElement | null,
  context: Context,
): Wording {
  const document = scope.ownerDocument;
  const submit = submitControl(scope, form, "signin", context);
  const submitText = submit ? controlText(submit) : "";
  const attributes = [form, scope].map((element) =>
    words(
      element?.id,
      element?.getAttribute("name"),
      element?.getAttribute("class"),
      element?.getAttribute("action"),
      element?.getAttribute("aria-label"),
      element?.getAttribute("data-testid"),
    ),
  );
  const location = document.location;
  const evidence: [string, number][] = [
    [submitText, 4],
    [headingText(scope), 3],
    [attributes.join(" "), 2],
    [words(location?.pathname, location?.hash), 2],
    [words(document.title), 1],
  ];
  const weigh = (pattern: RegExp) =>
    evidence.reduce(
      (total, [text, weight]) => total + (pattern.test(text) ? weight : 0),
      0,
    );
  return {
    signIn: weigh(SIGN_IN),
    signUp: weigh(SIGN_UP),
    change: weigh(CHANGE_PASSWORD),
    recovery: weigh(RECOVERY),
    other: weigh(NOT_A_LOGIN),
    submitText,
  };
}

interface Candidate {
  input: HTMLInputElement;
  /** Position in reading order. */
  index: number;
  score: number;
}

/** Best username in the scope; prefers the closest one above the password. */
function pickUsername(
  candidates: Candidate[],
  passwordIndex: number,
): HTMLInputElement | null {
  const before = candidates.filter(({ index }) => index < passwordIndex);
  const adjacent = before[before.length - 1];
  const ranked = candidates
    // Unnamed text boxes only count directly above the password.
    .filter((candidate) => candidate.score >= 20 || candidate === adjacent)
    .sort(
      (a, b) =>
        b.score - a.score ||
        Number(b.index < passwordIndex) - Number(a.index < passwordIndex) ||
        Math.abs(passwordIndex - a.index) - Math.abs(passwordIndex - b.index),
    );
  return ranked[0]?.input ?? null;
}

interface PasswordGroup {
  scope: Element;
  form: HTMLFormElement | null;
  passwords: Candidate[];
}

/**
 * Splits password fields into forms. A page may wrap everything in one
 * `<form>` (sign-in and sign-up side by side) or use none at all, so each
 * password is matched with the nearest container that also holds a username.
 */
function groupPasswords(
  passwords: Candidate[],
  usernames: Candidate[],
  context: Context,
): PasswordGroup[] {
  const groups: PasswordGroup[] = [];
  for (const password of passwords) {
    const form = closestForm(password.input);
    // A box in someone else's form (newsletter, site search) is not ours.
    const related = usernames.filter(
      ({ input, score }) => score >= 35 && closestForm(input) === form,
    );
    let scope: Element | null = null;
    let withSubmit: Element | null = null;
    for (
      let element = parentOf(password.input);
      element && element.localName !== "body" && element.localName !== "html";
      element = parentOf(element)
    ) {
      const container = element;
      if (related.some(({ input }) => holds(container, input))) {
        scope = container;
        break;
      }
      withSubmit ??= Array.from(container.querySelectorAll(CONTROLS)).some(
        (control) =>
          context.visible(control) &&
          looksLikeSubmit(control, "password-change", form),
      )
        ? container
        : null;
      if (container === form) break;
    }
    const resolved =
      scope ?? form ?? withSubmit ?? password.input.parentElement;
    if (!resolved) continue;

    const same = groups.find(
      (group) =>
        group.form === form &&
        (holds(group.scope, resolved) || holds(resolved, group.scope)),
    );
    if (same) {
      if (holds(resolved, same.scope)) same.scope = resolved;
      same.passwords.push(password);
    } else {
      groups.push({ scope: resolved, form, passwords: [password] });
    }
  }
  return groups;
}

function classifyGroup(
  group: PasswordGroup,
  usernames: Candidate[],
  context: Context,
): LoginForm | null {
  const { scope, form, passwords } = group;
  if (passwords.length > 4) return null;
  const username = pickUsername(
    usernames.filter(
      ({ input }) => holds(scope, input) && closestForm(input) === form,
    ),
    passwords[0]!.index,
  );
  const wording = wordingOf(scope, form, context);
  const fields = passwords.map(({ input }) => ({
    input,
    role: passwordRole(input),
  }));
  const login = (
    kind: LoginFormKind,
    currentPassword: HTMLInputElement | null,
    newPasswords: HTMLInputElement[],
  ): LoginForm => ({
    kind,
    scope,
    form,
    username,
    currentPassword,
    newPasswords,
  });

  if (fields.length === 1) {
    const { input, role } = fields[0]!;
    if (role === "current") return login("signin", input, []);
    // A lone "confirm your password" box asks for the existing password again.
    if (role === "plain" || role === "confirm") {
      // For example the password of a mail server or a database.
      if (wording.signIn === 0 && SAVES_SETTINGS.test(wording.submitText)) {
        return null;
      }
      return wording.signUp > wording.signIn
        ? login("signup", null, [input])
        : login("signin", input, []);
    }
    // Some sign-in pages say "new-password" just to stop browser autofill.
    if (
      wording.signIn >= 4 &&
      wording.signIn > wording.signUp &&
      wording.signIn > wording.change
    ) {
      return login("signin", input, []);
    }
    return login(
      username || wording.signUp > wording.change
        ? "signup"
        : "password-change",
      null,
      [input],
    );
  }

  const explicitCurrent = fields.filter(({ role }) => role === "current");
  if (explicitCurrent.length > 1) return null;
  let current = explicitCurrent[0]?.input ?? null;
  if (!current) {
    const plain = fields.filter(({ role }) => role === "plain");
    const firstNew = fields.findIndex(({ role }) => role === "new");
    const unnamedBeforeNew =
      fields[0]!.role === "plain" && firstNew > 0 ? fields[0]!.input : null;
    if (unnamedBeforeNew) current = unnamedBeforeNew;
    else if (fields.length >= 3 && fields[0]!.role === "plain") {
      current = fields[0]!.input;
    } else if (
      plain.length === 2 &&
      fields.length === 2 &&
      wording.change > wording.signUp
    ) {
      current = plain[0]!.input;
    }
  }
  const next = fields
    .map(({ input }) => input)
    .filter((input) => input !== current);
  if (current) return login("password-change", current, next);
  return login(
    username || wording.signUp >= wording.change ? "signup" : "password-change",
    null,
    next,
  );
}

function classifyUsernameStep(
  usernames: Candidate[],
  context: Context,
): LoginForm | null {
  const best = [...usernames]
    .filter(({ score, input }) => score >= 60 && !input.readOnly)
    .sort((a, b) => b.score - a.score || a.index - b.index);
  for (const { input } of best) {
    const form = closestForm(input);
    let scope: Element | null = form;
    if (!scope) {
      let element = parentOf(input);
      for (let level = 0; element && level < 8; level += 1) {
        if (element.localName === "body") break;
        const container = element;
        if (
          Array.from(container.querySelectorAll(CONTROLS)).some(
            (control) =>
              context.visible(control) &&
              looksLikeSubmit(control, "username-step", null),
          )
        ) {
          scope = container;
          break;
        }
        element = parentOf(container);
      }
    }
    if (!scope) continue;
    const wording = wordingOf(scope, form, context);
    if (wording.other >= 2 || wording.recovery >= 2) continue;
    const step = (kind: LoginFormKind): LoginForm => ({
      kind,
      scope,
      form,
      username: input,
      currentPassword: null,
      newPasswords: [],
    });
    const continues = CONTINUE.test(wording.submitText);
    if (wording.signUp > wording.signIn) {
      if (wording.signUp >= 4 || continues) return step("signup-step");
      continue;
    }
    if (
      tokensOf(input).includes("username") ||
      wording.signIn >= 4 ||
      (continues && wording.signIn >= 2)
    ) {
      return step("username-step");
    }
  }
  return null;
}

/** All login-related forms a person can see on the page right now. */
export function detectLoginForms(
  root: Node,
  options: DetectionOptions = {},
): LoginForm[] {
  const context = contextFrom(options);
  const usable = collectInputs(root, context)
    .map((input, index) => ({ input, index }))
    .filter(
      ({ input }) =>
        !input.disabled &&
        (input.type === "password" || TEXT_TYPES.has(input.type)) &&
        context.visible(input),
    );

  const passwords: Candidate[] = [];
  const usernames: Candidate[] = [];
  for (const { input, index } of usable) {
    if (isPasswordField(input, context)) {
      if (!input.readOnly) passwords.push({ input, index, score: 0 });
      continue;
    }
    const score = usernameScore(input);
    if (score > 0) usernames.push({ input, index, score });
  }

  if (passwords.length === 0) {
    const step = classifyUsernameStep(usernames, context);
    return step ? [step] : [];
  }
  return groupPasswords(passwords, usernames, context)
    .map((group) => classifyGroup(group, usernames, context))
    .filter((login): login is LoginForm => login !== null);
}

export function fieldsOf(login: LoginForm): HTMLInputElement[] {
  return [login.username, login.currentPassword, ...login.newPasswords].filter(
    (input): input is HTMLInputElement => input !== null,
  );
}

/**
 * A username the page already knows on a password-only step: shown read-only,
 * or kept in a hidden field for password managers.
 */
function carriedUsername(login: LoginForm): string {
  const container = login.form ?? login.scope;
  const carried = Array.from(
    container.querySelectorAll<HTMLInputElement>("input"),
  ).filter((input) => {
    if (input.type === "password" || !input.value.trim()) return false;
    const tokens = tokensOf(input);
    if (tokens.includes("username") || tokens.includes("email")) return true;
    if (input.type === "email") return true;
    return (
      (input.type === "hidden" || input.readOnly || input.disabled) &&
      /^(?:user ?name|user|login|e ?mail|identifier|login hint)$/.test(
        words(input.name || input.id),
      )
    );
  });
  const values = new Set(carried.map((input) => input.value.trim()));
  return values.size === 1 ? [...values][0]! : "";
}

/** Reads what the user submitted, or null if it is incomplete or unclear. */
export function readCredential(login: LoginForm): CapturedCredential | null {
  const username = (
    login.username?.value.trim() || carriedUsername(login)
  ).slice(0, 1024);

  if (login.kind === "username-step" || login.kind === "signup-step") {
    return username ? { username, password: "", kind: login.kind } : null;
  }
  if (login.kind === "signin") {
    const password = login.currentPassword?.value ?? "";
    return password ? { username, password, kind: login.kind } : null;
  }
  const [first, ...repeated] = login.newPasswords.map((input) => input.value);
  // Mismatched "repeat" fields: the site will reject this attempt.
  if (!first || repeated.some((value) => value !== first)) return null;
  return { username, password: first, kind: login.kind };
}
