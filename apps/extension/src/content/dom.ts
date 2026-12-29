import type { DetectionOptions } from "../formDetection";

export const UI_ATTRIBUTE = "data-kryvex-ui";

/** Shadow root of a custom element, including closed ones. */
export function shadowRootOf(element: Element): ShadowRoot | null {
  if (element.shadowRoot) return element.shadowRoot;
  // Only custom elements and a few built-ins can have one; asking Chrome
  // about every element on a large page would be wasteful.
  if (!element.localName.includes("-")) return null;
  try {
    return chrome.dom?.openOrClosedShadowRoot(element as HTMLElement) ?? null;
  } catch {
    return null;
  }
}

/** The element an event really started on, even inside a shadow root. */
export function eventElement(event: Event): Element | null {
  const [target] = event.composedPath();
  return target instanceof Element ? target : null;
}

export function focusedElement(): Element | null {
  let active = document.activeElement;
  while (active) {
    const inner = shadowRootOf(active)?.activeElement;
    if (!inner) return active;
    active = inner;
  }
  return null;
}

export function isOwnUi(element: Element): boolean {
  return element.hasAttribute(UI_ATTRIBUTE);
}

/** Topmost page element at a point, looking through Kryvex's own layers. */
export function pageElementAt(x: number, y: number): Element | null {
  return (
    document.elementsFromPoint(x, y).find((element) => !isOwnUi(element)) ??
    null
  );
}

/** The element around this one, stepping out of shadow roots. */
export function parentOf(element: Element): Element | null {
  if (element.parentElement) return element.parentElement;
  const root = element.getRootNode();
  return root instanceof ShadowRoot ? root.host : null;
}

/** Whether one element contains the other, in either direction. */
export function related(a: Element, b: Element): boolean {
  if (a.contains(b) || b.contains(a)) return true;
  const root = b.getRootNode();
  return root instanceof ShadowRoot ? related(a, root.host) : false;
}

/** Types a value the way the site's own framework expects to notice it. */
export function typeValue(input: HTMLInputElement, value: string): void {
  input.focus({ preventScroll: true });
  const setter = Object.getOwnPropertyDescriptor(
    HTMLInputElement.prototype,
    "value",
  )?.set;
  setter?.call(input, value);
  input.dispatchEvent(
    new InputEvent("input", {
      bubbles: true,
      composed: true,
      inputType: "insertReplacementText",
    }),
  );
  input.dispatchEvent(new Event("change", { bubbles: true }));
}

const revealedPasswords = new WeakSet<HTMLInputElement>();

/** Lets a password box be recognised after "show password" makes it text. */
export function rememberPasswordField(input: HTMLInputElement): void {
  if (input.type === "password") revealedPasswords.add(input);
}

export const detection: DetectionOptions = {
  shadowRootOf,
  wasPassword: (input) => revealedPasswords.has(input),
};
