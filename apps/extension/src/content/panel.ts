import { ExtensionError } from "../errors";
import {
  createLayer,
  element,
  iconButton,
  mark,
  currentTheme,
  type Layer,
} from "./layer";

interface Sight {
  confirms(click: MouseEvent): Promise<boolean>;
  stop(): void;
}

interface OpenPanel {
  layer: Layer;
  anchor: Element | undefined;
  sight: Sight;
  ignoresEscape: boolean;
  onClose: (() => void) | undefined;
}

let open: OpenPanel | null = null;

export interface Panel {
  card: HTMLElement;
  title: HTMLElement;
  /** Closes this panel, unless another one has replaced it already. */
  close(): void;
  isOpen(): boolean;
  /** Whether the user could really see what they clicked; see watchSight(). */
  wasSeen(click: MouseEvent): Promise<boolean>;
}

/** Closes whatever is showing. `onClose` runs only when the user dismissed it. */
export function closePanel(byUser = false): void {
  const closing = open;
  open = null;
  closing?.sight.stop();
  closing?.layer.remove();
  if (byUser) closing?.onClose?.();
}

/** Escape closes the panel, and only that when it belongs to a field. */
export function closeOnEscape(event: KeyboardEvent): void {
  if (open?.ignoresEscape) return;
  if (open?.anchor) {
    event.preventDefault();
    event.stopImmediatePropagation();
  }
  closePanel(true);
}

/** Closes a panel attached to a field when the user clicks elsewhere. */
export function closeAnchoredPanel(event: Event): void {
  if (open?.anchor && !event.composedPath().includes(open.layer.host)) {
    closePanel(true);
  }
}

/** Follows the field while the page scrolls or resizes. */
export function repositionPanel(): void {
  if (!open?.anchor) return;
  if (open.anchor.isConnected) placeNear(open.layer, open.anchor);
  else closePanel(true);
}

/**
 * Keeps the panel usable while the page changes: a dialog that opens blocks
 * everything outside it, and one that closes takes along what is inside it.
 */
export function followPage(): void {
  if (open && !open.anchor) open.layer.attach(null);
}

/** Keeps the panel above icons that appeared after it. */
export function raisePanel(): void {
  open?.layer.raise();
}

/** Chrome answers within a few redraws; a busy page can take longer. */
const SIGHT_TIMEOUT_MS = 3_000;

/**
 * Asks Chrome whether a layer is truly visible: nothing over it, not even
 * something clicks pass through, and not faded or distorted. A hostile page
 * could otherwise hide the panel and lure someone into clicking it.
 */
function watchSight(host: HTMLElement): Sight {
  let visible = false;
  let isAnswered = false;
  let answer: () => void = () => undefined;
  const answered = new Promise<void>((resolve) => {
    answer = () => {
      isAnswered = true;
      resolve();
    };
  });
  // Chrome looks only when it redraws, which a page at rest may not do for a
  // long time. Asking for frames keeps it going until there is an answer.
  let frame = 0;
  const redraw = () => {
    if (!isAnswered) frame = requestAnimationFrame(redraw);
  };
  redraw();
  const now = async (): Promise<boolean> => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<void>((resolve) => {
      timer = setTimeout(resolve, SIGHT_TIMEOUT_MS);
    });
    await Promise.race([answered, late]);
    clearTimeout(timer);
    if (isAnswered) return visible;
    throw new ExtensionError("failed", "Chrome was busy. Please click again.");
  };

  const observer = new IntersectionObserver(
    (entries) => {
      const latest = entries[entries.length - 1] as
        (IntersectionObserverEntry & { isVisible?: boolean }) | undefined;
      visible = latest?.isVisible === true;
      answer();
    },
    // Chrome requires a delay of at least 100 ms between checks.
    { trackVisibility: true, delay: 100 } as IntersectionObserverInit,
  );
  observer.observe(host);

  // Checked on pressing as well: a page notices that moment and could show
  // the panel just before the button is released.
  let pressed: Promise<boolean> | undefined;
  host.addEventListener("pointerdown", (event) => {
    if (!event.isTrusted) return;
    pressed = now();
    // Reported by the click, if there is one.
    pressed.catch(() => undefined);
  });

  return {
    async confirms(click) {
      const byKeyboard = click.detail === 0;
      const atPress = byKeyboard || (await pressed) === true;
      pressed = undefined;
      return atPress && (await now());
    },
    stop: () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    },
  };
}

function placeNear(layer: Layer, anchor: Element): void {
  const field = anchor.getBoundingClientRect();
  const size = layer.host.getBoundingClientRect();
  const gap = 6;
  const below = field.bottom + gap;
  const fitsBelow = below + size.height <= innerHeight - 8;
  const above = field.top - gap - size.height;
  layer.place({
    left: Math.max(8, Math.min(field.left, innerWidth - size.width - 8)),
    top: fitsBelow || above < 8 ? below : above,
  });
}

/**
 * Shows the single Kryvex card. Only one can exist at a time, so prompts
 * never pile up. Anchored to a field, or in the top corner without one.
 */
export function openPanel(options: {
  title: string;
  label: string;
  anchor?: Element;
  /** For what must not be lost to a key that was meant for the page. */
  ignoresEscape?: boolean;
  build: (panel: Panel) => (Node | null)[];
  onClose?: () => void;
}): Panel {
  closePanel();
  const { anchor } = options;
  const layer = createLayer("panel", anchor ?? null);
  const card = element("section", "card");
  card.setAttribute("role", "dialog");
  card.setAttribute("aria-label", options.label);
  const head = element("div", "head");
  const title = element("h2", "", options.title);
  head.append(
    mark(currentTheme()),
    title,
    iconButton("close", "Close", () => closePanel(true)),
  );
  card.append(head);
  layer.root.append(card);

  const sight = watchSight(layer.host);
  const current: OpenPanel = {
    layer,
    anchor,
    sight,
    ignoresEscape: options.ignoresEscape ?? false,
    onClose: options.onClose,
  };
  open = current;
  const panel: Panel = {
    card,
    title,
    isOpen: () => open === current,
    wasSeen: (click) => sight.confirms(click),
    close: () => {
      if (open === current) closePanel();
    },
  };
  card.append(
    ...options.build(panel).filter((node): node is Node => node !== null),
  );
  if (anchor) placeNear(layer, anchor);
  else layer.place({ top: 16, right: 16 });
  return panel;
}

/** Replaces the card's content below its heading. */
export function setPanelBody(panel: Panel, title: string, ...nodes: Node[]) {
  panel.title.textContent = title;
  while (panel.card.children.length > 1) panel.card.lastElementChild!.remove();
  panel.card.append(...nodes);
}

/** A short message in the corner, optionally with one action. */
export function showNotice(
  title: string,
  text: string,
  options: {
    action?: { label: string; run: () => void };
    dismissAfter?: number;
    onClose?: () => void;
  } = {},
): void {
  const { onClose } = options;
  const panel = openPanel({
    title,
    label: title,
    ...(onClose ? { onClose } : {}),
    build: () => {
      const body = element("div", "body");
      body.append(element("p", "muted", text));
      if (!options.action) return [body];
      const { label, run } = options.action;
      const foot = element("div", "foot");
      const action = element("button", "main", label);
      action.type = "button";
      action.addEventListener("click", (event) => {
        if (event.isTrusted) run();
      });
      foot.append(action);
      return [body, foot];
    },
  });
  if (options.dismissAfter) {
    setTimeout(() => panel.close(), options.dismissAfter);
  }
}
