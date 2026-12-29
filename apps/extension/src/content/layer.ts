/**
 * Kryvex's own elements on a web page. Each one is a closed shadow root, so
 * page scripts cannot read what it shows and page styles cannot reshape it.
 */
import markOnDark from "../../assets/mark-on-dark.png?inline";
import markOnLight from "../../assets/mark-on-light.png?inline";
import { isElementVisible } from "../formDetection";
import { parentOf, UI_ATTRIBUTE } from "./dom";

export type Theme = "light" | "dark";

let chosenTheme: Theme | null = null;

/** Follows the theme picked in the popup, or the system's. */
export function currentTheme(): Theme {
  return (
    chosenTheme ??
    (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light")
  );
}

export function followTheme(): void {
  const apply = (value: unknown) => {
    chosenTheme = value === "light" || value === "dark" ? value : null;
  };
  void chrome.storage.local
    .get("kryvex-theme")
    .then((stored) => apply(stored["kryvex-theme"]))
    .catch(() => undefined);
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && changes["kryvex-theme"]) {
      apply(changes["kryvex-theme"].newValue);
    }
  });
}

/**
 * The mark is embedded in this script. Nothing has to be exposed to websites,
 * which also means they cannot test for Kryvex by requesting its files.
 */
export function mark(surface: Theme): HTMLImageElement {
  const image = document.createElement("img");
  image.alt = "";
  image.src = surface === "dark" ? markOnDark : markOnLight;
  image.className = "mark";
  return image;
}

const styles = `
  /* Or a site that styles every ::backdrop would paint over its own page. */
  :host::backdrop { display: none !important; }
  * { box-sizing: border-box; margin: 0; }
  .root {
    --bg: #ffffff; --soft: #f1f5fd; --text: #0f172a; --muted: #5b6b84;
    --line: #dce3f1; --accent: #4f46e5; --accent-strong: #4338ca; --error: #b91c1c;
    color: var(--text); font: 14px/1.45 system-ui, -apple-system, "Segoe UI", sans-serif;
    text-align: left; direction: ltr;
  }
  .root[data-theme="dark"] {
    --bg: #111827; --soft: #1c2638; --text: #f8fafc; --muted: #a3b1c6;
    --line: #2b3a52; --accent: #6366f1; --accent-strong: #7c7ff5; --error: #fca5a5;
  }
  button, input { font: inherit; color: inherit; }
  button { cursor: pointer; padding: 0; border: 0; background: none; }
  button:focus-visible, input:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
  button:disabled { cursor: default; opacity: .6; }
  .card {
    width: 320px; max-width: calc(100vw - 24px); padding: 14px;
    background: var(--bg); border: 1px solid var(--line); border-radius: 14px;
    box-shadow: 0 10px 30px rgba(15, 23, 42, .18); animation: appear 140ms ease-out;
  }
  @keyframes appear { from { opacity: 0; transform: translateY(-4px); } }
  @media (prefers-reduced-motion: reduce) { .card { animation: none; } }
  .head { display: flex; align-items: center; gap: 9px; }
  .head h2 { flex: 1; font-size: 15px; font-weight: 650; line-height: 1.3; }
  .mark { width: 20px; height: 20px; object-fit: contain; flex: none; display: block; }
  .icon-only { width: 28px; height: 28px; border-radius: 8px; color: var(--muted); display: grid; place-items: center; flex: none; }
  .icon-only:hover { background: var(--soft); color: var(--text); }
  .icon-only svg { width: 16px; height: 16px; }
  .body { margin-top: 10px; display: grid; gap: 2px; }
  .strong { font-weight: 600; overflow-wrap: anywhere; }
  .muted { color: var(--muted); font-size: 13px; overflow-wrap: anywhere; }
  .error { color: var(--error); font-size: 13px; }
  .error:not(:empty) { margin-top: 10px; }
  .foot { display: flex; align-items: center; gap: 8px; margin-top: 14px; }
  .main {
    flex: 1; min-height: 38px; padding: 0 14px; border-radius: 10px;
    background: var(--accent); color: #fff; font-weight: 600;
  }
  .main:hover:not(:disabled) { background: var(--accent-strong); }
  .quiet { min-height: 38px; padding: 0 10px; border-radius: 10px; color: var(--muted); font-size: 13px; }
  .quiet:hover { background: var(--soft); color: var(--text); }
  .list { display: grid; gap: 2px; margin: 10px -6px 0; max-height: 224px; overflow-y: auto; }
  .row {
    width: 100%; min-height: 44px; padding: 7px 10px; border-radius: 9px; text-align: left;
    display: grid; align-content: center; gap: 1px;
  }
  .row:hover, .row[aria-checked="true"] { background: var(--soft); }
  .row[aria-checked="true"] { box-shadow: inset 0 0 0 1.5px var(--accent); }
  .menu { margin: 10px -6px -6px; padding-top: 6px; border-top: 1px solid var(--line); }
  .menu .row { min-height: 36px; font-size: 13px; }
  .field {
    width: 100%; height: 38px; padding: 0 11px; border-radius: 10px;
    border: 1px solid var(--line); background: var(--soft);
  }
  .secret {
    padding: 10px 11px; border-radius: 10px; background: var(--soft); margin-top: 10px;
    font: 14px/1.5 ui-monospace, "Cascadia Mono", Consolas, monospace; overflow-wrap: anywhere;
  }
  .check { display: flex; align-items: center; gap: 7px; font-size: 13px; color: var(--muted); cursor: pointer; }
  .field-button {
    width: 24px; height: 24px; border-radius: 6px; display: grid; place-items: center;
    opacity: .85; transition: opacity 120ms, background 120ms;
  }
  .field-button:hover { opacity: 1; background: rgba(99, 102, 241, .16); }
  .field-button .mark { width: 18px; height: 18px; }
  [hidden] { display: none !important; }
`;

let sheet: CSSStyleSheet | null = null;

export interface Layer {
  host: HTMLElement;
  root: HTMLElement;
  /** Moves the layer to where it can be used right now, if it is not there. */
  attach(anchor: Element | null): void;
  /** Puts the layer above everything else, including other Kryvex layers. */
  raise(): void;
  place(position: { left?: number; top?: number; right?: number }): void;
  remove(): void;
}

const MODALS = 'dialog:modal, [aria-modal="true"]';
const BOXES = `${MODALS}, dialog, :popover-open, [role="dialog"], [role="alertdialog"]`;

/** Dialogs, drop-downs and the like: boxes that float above the page. */
function floats(element: Element): boolean {
  return (
    element.matches(BOXES) ||
    ["fixed", "absolute"].includes(getComputedStyle(element).position)
  );
}

/**
 * Where a layer has to live to be usable. Sites close a sign-in box when they
 * see a click outside it, or block such clicks altogether, so a layer belongs
 * in the same box as its field. Without a field, only an open modal matters.
 */
function containerFor(anchor: Element | null): Element {
  if (!anchor) {
    const modals = [...document.querySelectorAll(MODALS)];
    return modals.filter(isElementVisible).pop() ?? document.documentElement;
  }
  for (let node = parentOf(anchor); node; node = parentOf(node)) {
    if (floats(node)) return node;
  }
  return document.documentElement;
}

export function createLayer(
  kind: "icon" | "panel",
  anchor: Element | null = null,
): Layer {
  const host = document.createElement("div");
  host.setAttribute(UI_ATTRIBUTE, kind);
  const set = (name: string, value: string) =>
    host.style.setProperty(name, value, "important");
  set("all", "initial");
  set("position", "fixed");
  set("display", "block");
  // Panels sit above icons.
  set("z-index", kind === "panel" ? "2147483647" : "2147483646");

  const shadow = host.attachShadow({ mode: "closed" });
  if (!sheet) {
    sheet = new CSSStyleSheet();
    sheet.replaceSync(styles);
  }
  shadow.adoptedStyleSheets = [sheet];
  const root = document.createElement("div");
  root.className = "root";
  root.dataset.theme = currentTheme();
  shadow.append(root);
  // Typing in a card must not trigger the site's keyboard shortcuts.
  for (const type of ["keydown", "keyup", "keypress", "input"]) {
    root.addEventListener(type, (event) => event.stopPropagation());
  }
  const raise = () => {
    // In the browser's top layer, nothing on the page can shift, fade or clip
    // the layer. Pages can prevent that; its z-index then has to do.
    try {
      host.popover = "manual";
      if (host.matches(":popover-open")) host.hidePopover();
      host.showPopover();
    } catch {
      host.removeAttribute("popover");
    }
  };
  const attach = (to: Element | null) => {
    const container = containerFor(to);
    if (host.parentElement === container) return;
    container.append(host);
    raise();
  };
  attach(anchor);

  return {
    host,
    root,
    attach,
    raise,
    place({ left, top, right }) {
      // Positions are measured on screen; CSS zoom of the page scales ours.
      const zoom = host.currentCSSZoom || 1;
      const length = (value: number | undefined) =>
        value === undefined ? "auto" : `${Math.round(value / zoom)}px`;
      set("left", length(left));
      set("top", length(top));
      set("right", length(right));
      set("bottom", "auto");
    },
    remove: () => host.remove(),
  };
}

const paths = {
  close: "M4 4l8 8M12 4l-8 8",
  refresh: "M13 8a5 5 0 1 1-1.5-3.5M13 2.5v3h-3",
};

function glyph(name: keyof typeof paths): SVGSVGElement {
  const namespace = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(namespace, "svg");
  svg.setAttribute("viewBox", "0 0 16 16");
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS(namespace, "path");
  path.setAttribute("d", paths[name]);
  path.setAttribute("fill", "none");
  path.setAttribute("stroke", "currentColor");
  path.setAttribute("stroke-width", "1.6");
  path.setAttribute("stroke-linecap", "round");
  path.setAttribute("stroke-linejoin", "round");
  svg.append(path);
  return svg;
}

export function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className = "",
  text = "",
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

/** A button that reacts only to a real person, never to a page's script. */
export function button(
  className: string,
  label: string,
  onPress: (event: MouseEvent) => void,
): HTMLButtonElement {
  const node = element("button", className, label);
  node.type = "button";
  node.addEventListener("click", (event) => {
    if (event.isTrusted) onPress(event);
  });
  return node;
}

export function iconButton(
  name: keyof typeof paths,
  label: string,
  onPress: (event: MouseEvent) => void,
): HTMLButtonElement {
  const node = button("icon-only", "", onPress);
  node.setAttribute("aria-label", label);
  node.title = label;
  node.append(glyph(name));
  return node;
}
