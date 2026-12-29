import { normalizeLoginOrigin } from "@kryvex/vault/login-origin";
import { allowLocalhostHttp, kryvexWebOrigin } from "../src/config";
import { connectConflictPage } from "../src/content/conflictBridge";
import { currentForm } from "../src/content/currentForm";
import { eventElement, focusedElement, UI_ATTRIBUTE } from "../src/content/dom";
import { FieldIcons, iconField } from "../src/content/fieldIcons";
import { followTheme } from "../src/content/layer";
import { stopWatching, watchOutcome } from "../src/content/outcome";
import {
  closeAnchoredPanel,
  closeOnEscape,
  closePanel,
  followPage,
  repositionPanel,
  showNotice,
  type Panel,
} from "../src/content/panel";
import { showPicker } from "../src/content/picker";
import { noteAttempt, type Attempt } from "../src/content/reaction";
import { showSaveCard } from "../src/content/saveCard";
import { FormScanner } from "../src/content/scanner";
import { SubmitLine } from "../src/content/submitLine";
import {
  controlFrom,
  fieldsOf,
  isSubmitControl,
  readCredential,
  type LoginForm,
} from "../src/formDetection";
import {
  errorCode,
  errorMessage,
  requestWorker,
  type CaptureKind,
  type CaptureResult,
  type LockedNotice,
  type PageMessage,
  type PageState,
  type PendingPrompt,
} from "../src/messages";

/** One submit can arrive as a key press, a click and a submit event. */
const SAME_SUBMIT_MS = 1_000;
/** How long an icon click waits for the vault to be unlocked. */
const RESUME_MS = 90_000;
/** How often to check that the fields are still where they were. */
const LOOK_MS = 250;

function start(): void {
  /** Null until the worker has answered; it may have to start up first. */
  let unlocked: boolean | null = null;
  let resume: { field: HTMLInputElement; until: number } | null = null;
  /** A password that Kryvex created here may not have been saved yet. */
  let holdsCreated = false;
  const submittedAt = new WeakMap<Element, number>();
  const line = new SubmitLine();

  /** Explains a failure; silent when there is nothing useful to say. */
  function report(error: unknown): void {
    const code = errorCode(error);
    if (code === "extension-updated") {
      showNotice("Refresh this page", errorMessage(error));
    } else if (code !== "expired") {
      showNotice("Kryvex", errorMessage(error));
    }
  }

  async function openPopup(): Promise<void> {
    try {
      await requestWorker({ type: "OPEN_POPUP", url: location.href });
    } catch (error) {
      report(error);
    }
  }

  function showLockedNotice({ hostname, created }: LockedNotice): void {
    const action = { label: "Unlock", run: () => void openPopup() };
    const wasSeen = () =>
      void requestWorker({
        type: "LOCKED_NOTICE_SHOWN",
        url: location.href,
      }).catch(() => undefined);
    if (created) {
      // Stays until it is answered, and closing it only means "not now".
      showNotice(
        "Kryvex is locked",
        `Unlock it to save the password it created for ${hostname}.`,
        { action, onClose: wasSeen },
      );
      return;
    }
    wasSeen();
    showNotice(
      "Kryvex is locked",
      `Unlock it before signing in to ${hostname} next time and Kryvex can save the login.`,
      { action, dismissAfter: 12_000 },
    );
  }

  /** Mentions being locked once the user is done with the form. */
  function tellLater(notice: LockedNotice, attempt: Attempt | null): void {
    watchOutcome(notice.kind, attempt, {
      until: notice.expiresAt,
      unsent: notice.created,
      accepted: () => showLockedNotice(notice),
    });
  }

  /** Asks to save a login once it has worked. */
  function askLater(prompt: PendingPrompt, attempt: Attempt | null): void {
    let card: Panel | undefined;
    watchOutcome(prompt.kind, attempt, {
      until: prompt.expiresAt,
      unsent: !prompt.sent,
      accepted: () => {
        card = showSaveCard(prompt);
      },
      rejected: () => {
        card?.close();
        if (prompt.created) {
          // The only copy. It waits for the user to correct the form.
          askLater({ ...prompt, sent: false }, attempt);
          return;
        }
        // Must not be offered on another page, over a password that is right.
        void line
          .send({
            type: "DISMISS_DRAFT",
            url: location.href,
            draftId: prompt.draftId,
          })
          .catch(() => undefined);
      },
    });
  }

  /** Hands a login to the worker; `created`: Kryvex has just filled it in. */
  async function capture(login: LoginForm, created = false): Promise<void> {
    // Read at once: the page may replace the form as soon as it is sent.
    const credential = readCredential(login);
    if (!credential) return;
    if (
      credential.kind === "username-step" ||
      credential.kind === "signup-step"
    ) {
      if (unlocked === false) return;
      await line.send({
        type: "REMEMBER_USERNAME",
        url: location.href,
        username: credential.username,
      });
      return;
    }
    const kind: CaptureKind = credential.kind;
    const attempt = noteAttempt(login);
    const url = location.href;
    const currentPassword =
      kind === "password-change" ? login.currentPassword?.value : undefined;
    const result = await line.send<CaptureResult>(
      unlocked === false
        ? // The password stays on the page: only the fact is reported.
          { type: "LOCKED_SUBMIT", url, kind }
        : {
            type: "CAPTURE_CREDENTIAL",
            url,
            username: credential.username,
            password: credential.password,
            ...(currentPassword ? { currentPassword } : {}),
            kind,
            created,
          },
    );
    if (result.status === "locked") {
      unlocked = false;
      if (result.notice) tellLater(result.notice, attempt);
    } else if (result.status === "drafted") {
      holdsCreated ||= result.prompt.created;
      askLater(result.prompt, attempt);
    }
  }

  function submitted(login: LoginForm): void {
    // The browser refuses to send a form with invalid fields.
    if (login.form?.matches(":invalid") && !login.form.noValidate) return;
    const last = submittedAt.get(login.scope) ?? 0;
    if (Date.now() - last < SAME_SUBMIT_MS) return;
    submittedAt.set(login.scope, Date.now());
    // The next step of a sign-up says nothing against the password before it.
    if (login.kind !== "signup-step") stopWatching();
    void capture(login).catch((error: unknown) => {
      if (errorCode(error) === "extension-updated") report(error);
    });
  }

  async function press(
    login: LoginForm,
    field: HTMLInputElement,
    byKeyboard: boolean,
  ): Promise<void> {
    try {
      await showPicker(login, field, {
        byKeyboard,
        onCreated: (current) =>
          void capture(current, true).catch(() => undefined),
      });
      resume = null;
    } catch (error) {
      if (errorCode(error) !== "locked") {
        report(error);
        return;
      }
      // One click: unlock in the popup, then continue right here.
      unlocked = false;
      resume = { field, until: Date.now() + RESUME_MS };
      await openPopup();
    }
  }

  const icons = new FieldIcons((login, field, byKeyboard) => {
    // The page may have moved on since the icon was drawn.
    const logins = scanner.now();
    const current = currentForm(login, undefined, logins);
    const target =
      current && fieldsOf(current).includes(field)
        ? field
        : current && iconField(current, focusedElement());
    icons.update(logins);
    if (current && target) void press(current, target, byKeyboard);
  });
  let frame = 0;
  const follow = () => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      const moving = icons.moved();
      icons.position();
      repositionPanel();
      // Stay with it until everything has come to rest.
      if (moving) follow();
    });
  };

  let hadLogins = false;
  let lookout: ReturnType<typeof setInterval> | undefined;
  const scanner = new FormScanner((logins) => {
    icons.update(logins);
    followPage();
    // Chrome may fill the form by itself, so the first click can be the last.
    if (logins.length > 0 && !hadLogins) line.keepReady();
    hadLogins = logins.length > 0;
    if (!hadLogins) {
      clearInterval(lookout);
      lookout = undefined;
    }
    // Sites also move fields by script or styles, and no event reports that.
    else lookout ??= setInterval(lookAgain, LOOK_MS);
  });
  function lookAgain(): void {
    if (!icons.moved()) return;
    follow();
    scanner.schedule();
  }

  addEventListener("scroll", follow, { capture: true, passive: true });
  addEventListener("resize", follow, { passive: true });

  document.addEventListener(
    "submit",
    (event) => {
      if (!event.isTrusted) return;
      const form = eventElement(event);
      const login = scanner.now().find((current) => current.form === form);
      if (login) submitted(login);
    },
    true,
  );
  document.addEventListener(
    "keydown",
    (event) => {
      if (!event.isTrusted) return;
      if (event.key === "Escape") closeOnEscape(event);
      if (event.key !== "Enter" || event.isComposing) return;
      const field = eventElement(event);
      const login = scanner
        .now()
        .find((current) => fieldsOf(current).some((input) => input === field));
      if (login) submitted(login);
    },
    true,
  );
  document.addEventListener(
    "click",
    (event) => {
      if (!event.isTrusted) return;
      // Going to the next step may leave the icon where no field is any more.
      follow();
      const target = eventElement(event);
      const control = target && controlFrom(target);
      if (!control) return;
      const login = scanner
        .now()
        .find((current) => isSubmitControl(control, current));
      if (login) submitted(login);
    },
    true,
  );
  document.addEventListener("pointerdown", closeAnchoredPanel, true);

  // Signs that a login is about to be submitted.
  for (const type of ["focusin", "input", "pointerover"]) {
    document.addEventListener(
      type,
      (event) => {
        const target = eventElement(event);
        if (target && scanner.isInLogin(target)) line.keepReady();
      },
      { capture: true, passive: true },
    );
  }

  chrome.runtime.onMessage.addListener(
    (message: PageMessage, sender, respond) => {
      if (sender.id !== chrome.runtime.id) return;
      if (message.type === "KRYVEX_PAGE_URL") {
        respond({ url: location.href });
        return;
      }
      if (message.type !== "KRYVEX_SESSION_STATE") return;
      unlocked = message.unlocked;
      if (!unlocked || holdsCreated) {
        stopWatching();
        closePanel();
      }
      // The one thing that outlives locking: it needs the vault open again.
      if (holdsCreated) loadState();
      if (!unlocked) return;
      const waiting = resume;
      resume = null;
      if (!waiting || Date.now() > waiting.until) return;
      const login = scanner
        .now()
        .find((current) => fieldsOf(current).includes(waiting.field));
      if (login) void press(login, waiting.field, false);
    },
  );

  function loadState(): void {
    void requestWorker<PageState>({
      type: "GET_PAGE_STATE",
      url: location.href,
    })
      .then(({ unlocked: isUnlocked, prompt, lockedNotice }) => {
        unlocked = isUnlocked;
        holdsCreated = Boolean(prompt?.created || lockedNotice?.created);
        // The previous page sent a login. Ask once this one shows it worked.
        if (prompt) askLater(prompt, null);
        else if (lockedNotice) tellLater(lockedNotice, null);
      })
      .catch(() => undefined);
  }

  // The Back button can show this page again exactly as it was left. Chrome
  // has cut its connection by then, and what it waited for is long over.
  addEventListener("pageshow", (event) => {
    if (!event.persisted) return;
    stopWatching();
    closePanel();
    line.close();
    hadLogins = false;
    scanner.schedule();
    loadState();
  });

  scanner.start();
  loadState();
}

export default defineContentScript({
  matches: [
    "https://*/*",
    ...(import.meta.env.DEV
      ? (["http://localhost/*", "http://127.0.0.1/*"] as const)
      : []),
  ],
  allFrames: false,
  runAt: "document_idle",
  main() {
    if (!normalizeLoginOrigin(location.href, { allowLocalhostHttp })) return;
    // Left behind by a version of Kryvex that has since been replaced.
    for (const stale of document.querySelectorAll(`[${UI_ATTRIBUTE}]`)) {
      stale.remove();
    }
    followTheme();
    connectConflictPage();
    // Kryvex's own site asks for the master password. That must never be
    // offered for saving, least of all into the vault it opens.
    if (location.origin === kryvexWebOrigin) return;
    // Chrome may load a page ahead of time that is then never opened.
    if ((document as { prerendering?: boolean }).prerendering) {
      document.addEventListener("prerenderingchange", start, { once: true });
    } else {
      start();
    }
  },
});
