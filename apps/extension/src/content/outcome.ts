/**
 * Decides whether a submitted login worked, so Kryvex asks to save a password
 * only once it is known to be right.
 */
import {
  detectLoginForms,
  fieldsOf,
  isElementVisible,
  type LoginForm,
  type LoginFormKind,
} from "../formDetection";
import type { CaptureKind } from "../messages";
import { detection } from "./dom";
import { confirms, passwordOf, reactionTo, type Attempt } from "./reaction";

const TICK_MS = 200;
/** Long waits check less often; scanning a large page is not free. */
const SLOW_TICK_MS = 1_000;
/** The form must stay away this long; many sites blank it while loading. */
const GONE_MS = 1_000;
/** A form that is still here by now is not going away by itself. */
const STILL_HERE_MS = 5_000;
/** Nobody reads an error and acts on it sooner; it would be a double click. */
const REACTION_MS = 1_000;
/** Slow sites show nothing but a spinner first, and the form again later. */
const SECOND_THOUGHTS_MS = 10_000;

/** The form without a password that belongs to the same task, if any. */
const stepOf: Record<CaptureKind, LoginFormKind | null> = {
  signin: "username-step",
  signup: "signup-step",
  "password-change": null,
};

/** The form that still, or again, asks for the password or a step to it. */
function askingAgain(
  kind: CaptureKind,
  attempt: Attempt | null,
): LoginForm | null {
  const forms = detectLoginForms(document, detection);
  const sent = attempt ? fieldsOf(attempt.login) : [];
  const same = forms.find(
    (form) =>
      form.kind === kind &&
      fieldsOf(form).some((field) => sent.includes(field)),
  );
  if (same) return same;
  // Not detected, but in plain sight: disabled until the site has answered.
  const password = attempt && passwordOf(attempt.login);
  if (password && isElementVisible(password)) return attempt.login;
  return (
    forms.find((form) => form.kind === kind) ??
    forms.find((form) => form.kind === stepOf[kind]) ??
    null
  );
}

const isBusy = (form: LoginForm) => {
  const password = passwordOf(form);
  return Boolean(password?.disabled || password?.readOnly);
};

type Verdict = "accepted" | "rejected" | "unclear";

/** What it means that a page goes on asking after a login was sent. */
function judge(
  kind: CaptureKind,
  form: LoginForm,
  attempt: Attempt | null,
): Verdict {
  if (isBusy(form)) return "unclear";
  const reaction = reactionTo(attempt, form);
  const asksPassword = form.kind === kind;
  switch (kind) {
    case "signin":
      // Getting in takes the form away. A message beside it means the
      // opposite, and so does being sent back to it.
      return reaction !== "none" || (!attempt && asksPassword)
        ? "rejected"
        : "unclear";
    case "signup":
      // The next step often has a message of its own ("Check your inbox").
      if (!asksPassword) return reaction === "none" ? "accepted" : "unclear";
      return reaction === "refusal" ? "rejected" : "unclear";
    case "password-change":
      // Settings pages show their form again after a successful change.
      if (reaction === "none") return "accepted";
      return reaction === "refusal" ? "rejected" : "unclear";
  }
}

let stopCurrent: () => void = () => undefined;

/** Forgets the attempt being watched, e.g. because a new one started. */
export function stopWatching(): void {
  stopCurrent();
}

export interface Outcome {
  /** When there is no point in waiting any longer. */
  until: number;
  /** The form is still being filled in, so nothing it says is an answer. */
  unsent?: boolean;
  accepted: () => void;
  /** The site refused the login; soon after `accepted` if it was slow. */
  rejected?: () => void;
}

/**
 * Watches the page after a login was sent, or after the navigation that
 * followed (`attempt` is null).
 */
export function watchOutcome(
  kind: CaptureKind,
  attempt: Attempt | null,
  { until, unsent = false, accepted, rejected }: Outcome,
): void {
  stopWatching();
  const started = Date.now();
  const waited = () => Date.now() - started;
  let goneSince: number | null = null;
  let end = until;
  let isAccepted = false;

  const accept = () => {
    isAccepted = true;
    end = Date.now() + SECOND_THOUGHTS_MS;
    accepted();
  };
  const reject = () => {
    stopWatching();
    rejected?.();
  };

  const check = () => {
    // Background tabs throttle timers and layout; wait until it is visible.
    if (document.visibilityState === "hidden") return;
    const form = askingAgain(kind, attempt);
    if (!form || (unsent && form.kind !== kind)) {
      goneSince ??= Date.now();
      if (!isAccepted && Date.now() - goneSince >= GONE_MS) accept();
      return;
    }
    goneSince = null;
    if (isAccepted) {
      if (!unsent && judge(kind, form, attempt) === "rejected") reject();
      return;
    }
    const canConfirm =
      kind === "password-change" || (kind === "signup" && attempt && !unsent);
    if (canConfirm && confirms(form, attempt)) {
      accept();
    } else if (!unsent && waited() >= STILL_HERE_MS) {
      const verdict = judge(kind, form, attempt);
      if (verdict === "accepted") accept();
      if (verdict === "rejected") reject();
    }
  };

  let timer: ReturnType<typeof setTimeout>;
  const tick = () => {
    if (Date.now() >= end) {
      stopWatching();
      return;
    }
    const slow = unsent || waited() > STILL_HERE_MS;
    timer = setTimeout(tick, slow ? SLOW_TICK_MS : TICK_MS);
    check();
  };
  timer = setTimeout(tick, TICK_MS);

  // Whoever goes on using the form, or leaves it by a link, did not get in.
  const onUse = () => {
    if (unsent || isAccepted) return;
    if (waited() < REACTION_MS || waited() > STILL_HERE_MS) return;
    const form = askingAgain(kind, attempt);
    if (form && judge(kind, form, attempt) === "rejected") reject();
  };
  document.addEventListener("pointerdown", onUse, true);
  document.addEventListener("keydown", onUse, true);

  stopCurrent = () => {
    clearTimeout(timer);
    document.removeEventListener("pointerdown", onUse, true);
    document.removeEventListener("keydown", onUse, true);
    stopCurrent = () => undefined;
  };
}
