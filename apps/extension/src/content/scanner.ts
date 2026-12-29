/** Notices when login fields appear, change or go, without slowing the page. */
import { detectLoginForms, fieldsOf, type LoginForm } from "../formDetection";
import { detection, rememberPasswordField, shadowRootOf } from "./dom";

const MIN_DELAY_MS = 120;
const MAX_DELAY_MS = 2_000;

export class FormScanner {
  private latest: LoginForm[] = [];
  private timer: ReturnType<typeof setTimeout> | undefined;
  private lastCost = 0;
  private readonly watched = new WeakSet<Node>();
  private readonly observer = new MutationObserver(() => this.schedule());

  constructor(private readonly onForms: (logins: LoginForm[]) => void) {}

  start(): void {
    this.watch(document);
    // Fields are often shown or hidden by styles alone, which no attribute
    // observer reports. These events cover the moments when that happens.
    for (const type of ["click", "transitionend", "animationend", "load"]) {
      document.addEventListener(type, () => this.schedule(), {
        capture: true,
        passive: true,
      });
    }
    document.addEventListener("visibilitychange", () => this.schedule());
    this.scan();
  }

  /** The forms on the page at this very moment. */
  now(): LoginForm[] {
    const logins = detectLoginForms(document, {
      ...detection,
      shadowRootOf: (element) => {
        const root = shadowRootOf(element);
        if (root) this.watch(root);
        return root;
      },
    });
    for (const login of logins) {
      for (const field of fieldsOf(login)) rememberPasswordField(field);
    }
    this.latest = logins;
    return logins;
  }

  /** Whether an element is part of a login form, as of the last scan. */
  isInLogin(element: Element): boolean {
    return this.latest.some(
      (login) =>
        login.scope.contains(element) ||
        login.form?.contains(element) ||
        fieldsOf(login).some((field) => field === element),
    );
  }

  schedule(): void {
    if (this.timer !== undefined) return;
    // Slow pages are scanned less often, keeping the cost to a few percent.
    const delay = Math.min(
      MAX_DELAY_MS,
      Math.max(MIN_DELAY_MS, this.lastCost * 30),
    );
    this.timer = setTimeout(() => this.scan(), delay);
  }

  private scan(): void {
    this.timer = undefined;
    if (document.visibilityState === "hidden") return;
    const started = performance.now();
    this.onForms(this.now());
    this.lastCost = performance.now() - started;
  }

  private watch(root: Node): void {
    if (this.watched.has(root)) return;
    this.watched.add(root);
    // On every root: focus moving inside a shadow root is not reported outside.
    root.addEventListener("focusin", () => this.schedule(), {
      capture: true,
      passive: true,
    });
    this.observer.observe(root, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: [
        "type",
        "hidden",
        "disabled",
        "readonly",
        "aria-hidden",
        "autocomplete",
        "open",
      ],
    });
  }
}
