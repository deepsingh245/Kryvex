/**
 * Reads from the page what a site made of a login that was just sent: the
 * messages it shows, and what it did to the form.
 */
import { fieldsOf, isElementVisible, type LoginForm } from "../formDetection";
import { isOwnUi } from "./dom";

const ERROR =
  '[class*="error" i], [class*="invalid" i], [class*="danger" i], [id*="error" i]';
/** Often mere decoration, like the star of a required field. */
const RED =
  '[class*="text-red" i], [class*="destructive" i], [data-type="error" i]';
/** Announcements, good or bad. */
const ALERT = '[role="alert"], [aria-live="assertive"]';
const STATUS = '[role="status"], [aria-live="polite"], [class*="success" i]';
const ANY = [ERROR, RED, ALERT, STATUS].join(", ");
const CONTROLS =
  'button, [role="button"], select, textarea, script, style, noscript';
/** Anything longer is an article, not a message. */
const MAX_LENGTH = 400;
const MAX_AREA_LENGTH = 5_000;

const GOOD = /\b(success\w*|updated|changed|saved|created|welcome)\b/i;
const BAD =
  /\b(not|cannot|unable|wrong|invalid|incorrect|fail\w*|error|denied|must|required|again|at least|too|already|exists|taken)\b|n['’]t\b/i;
/** "Could not be saved", unlike "Saved. Wasn’t it you?" */
const NOT_DONE =
  /(?:\b(?:not|never|cannot|must|unable to|fail\w* to)|n['’]t)(?: be| been)? (?:updated?|changed?|saved?|created?)\b/i;
const BUSY =
  /(?:…|\.{3})$|\b(?:loading|please wait|redirect\w*|signing|logging|verifying|checking|processing)\b/i;

type Tone = "good" | "bad" | "mixed" | "busy" | "plain";

/** English only. Other languages are "plain", and judged by where they are. */
export function toneOf(text: string): Tone {
  if (NOT_DONE.test(text)) return "bad";
  const good = GOOD.test(text);
  const bad = BAD.test(text);
  if (good && bad) return "mixed";
  if (good) return "good";
  if (bad) return "bad";
  return BUSY.test(text) ? "busy" : "plain";
}

function textsOf(root: ParentNode, selector: string): string[] {
  return Array.from(root.querySelectorAll(selector))
    .filter(
      (element) =>
        element.localName !== "input" &&
        !isOwnUi(element) &&
        isElementVisible(element),
    )
    .map((element) => element.textContent?.trim() ?? "")
    .filter((text) => text.length > 0 && text.length < MAX_LENGTH);
}

/** The form with what sits right next to it, unless that is half the page. */
function areaOf(form: LoginForm): Element {
  const parent = form.scope.parentElement;
  const length = parent?.textContent?.length ?? Infinity;
  return parent && length < MAX_AREA_LENGTH ? parent : form.scope;
}

/** What a person can read in and right next to the form, buttons aside. */
function textsAround(form: LoginForm): string[] {
  const walker = document.createTreeWalker(areaOf(form), NodeFilter.SHOW_TEXT);
  const texts: string[] = [];
  while (walker.nextNode()) {
    const text = walker.currentNode.nodeValue?.trim() ?? "";
    const holder = walker.currentNode.parentElement;
    if (
      /\p{L}{2}/u.test(text) &&
      text.length < MAX_LENGTH &&
      holder &&
      !holder.closest(CONTROLS) &&
      isElementVisible(holder)
    ) {
      texts.push(text);
    }
  }
  return texts;
}

/** The page as it was when a login was sent. */
export interface Attempt {
  login: LoginForm;
  texts: ReadonlySet<string>;
}

export function noteAttempt(login: LoginForm): Attempt {
  return {
    login,
    texts: new Set([...textsOf(document, ANY), ...textsAround(login)]),
  };
}

const isNewTo = (attempt: Attempt | null) => (text: string) =>
  !attempt?.texts.has(text);

/** Whether the site says in so many words that it worked. */
export function confirms(form: LoginForm, attempt: Attempt | null): boolean {
  return [...textsOf(document, ANY), ...(attempt ? textsAround(form) : [])]
    .filter(isNewTo(attempt))
    .some((text) => toneOf(text) === "good");
}

export const passwordOf = (form: LoginForm) =>
  form.currentPassword ?? form.newPasswords[0] ?? null;

/** A marked or emptied field, which is how many sites answer a mistake. */
function isTurnedBack(form: LoginForm): boolean {
  // Settings pages empty their form after a success as well.
  if (form.kind !== "password-change" && !passwordOf(form)?.value) return true;
  return fieldsOf(form).some(
    (field) =>
      field.getAttribute("aria-invalid") === "true" ||
      (field.value !== "" && field.matches(":invalid")),
  );
}

export type Reaction = "none" | "unclear" | "refusal";

/**
 * How the site reacted, seen while `form` is on the page. Without an attempt
 * the page was loaded since, and everything on it is new.
 */
export function reactionTo(attempt: Attempt | null, form: LoginForm): Reaction {
  const isNew = isNewTo(attempt);
  // The answer to a second attempt can be the message that is still there.
  const counts = (text: string) =>
    isNew(text) || (form.kind === "signin" && toneOf(text) === "bad");
  const errors = textsOf(document, ERROR).filter(counts);
  const remarks = textsOf(document, ALERT).filter(counts);

  if (attempt && passwordOf(form)) {
    if (isTurnedBack(form)) return "refusal";
    const area = areaOf(form);
    errors.push(
      ...textsOf(area, ERROR),
      ...textsOf(document, RED).filter(isNew),
    );
    remarks.push(
      ...textsOf(area, ALERT),
      ...[...textsOf(document, STATUS), ...textsAround(form)].filter(isNew),
    );
  }

  const alarms = errors.map(toneOf);
  const tones = [...alarms, ...remarks.map(toneOf)];
  if (tones.includes("bad") || alarms.includes("plain")) return "refusal";
  return tones.some((tone) => tone === "mixed" || tone === "plain")
    ? "unclear"
    : "none";
}
