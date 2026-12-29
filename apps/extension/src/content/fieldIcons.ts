import { fieldsOf, isElementVisible, type LoginForm } from "../formDetection";
import { focusedElement, pageElementAt, related } from "./dom";
import { button, createLayer, mark, type Layer, type Theme } from "./layer";
import { raisePanel } from "./panel";

const SIZE = 24;
const INSET = 8;

/** What pressing the icon does for this field. */
export type FieldPurpose = "fill-login" | "fill-username" | "new-password";

interface IconView {
  login: LoginForm;
  field: HTMLInputElement;
  layer: Layer;
  /** Where the field was when its icon was last placed. */
  box?: DOMRect;
}

/** The field that carries the form's single icon, or null for none. */
export function iconField(
  login: LoginForm,
  focused: Element | null,
): HTMLInputElement | null {
  const choices: (HTMLInputElement | null | undefined)[] =
    login.kind === "signin"
      ? [login.currentPassword, login.username]
      : login.kind === "signup"
        ? [login.newPasswords[0]]
        : login.kind === "password-change"
          ? [login.currentPassword, login.newPasswords[0]]
          : login.kind === "username-step"
            ? [login.username]
            : [];
  const fields = choices.filter((field): field is HTMLInputElement =>
    Boolean(field),
  );
  return fields.find((field) => field === focused) ?? fields[0] ?? null;
}

export function purposeOf(
  login: LoginForm,
  field: HTMLInputElement,
): FieldPurpose {
  if (login.newPasswords.includes(field)) return "new-password";
  return login.kind === "username-step" ? "fill-username" : "fill-login";
}

/** Light or dark, judged from the colour actually behind the field. */
function surfaceBehind(field: Element): Theme {
  for (let node: Element | null = field; node; node = node.parentElement) {
    const color = getComputedStyle(node).backgroundColor;
    const [red = 255, green = 255, blue = 255, alpha = 1] = (
      color.match(/[\d.]+/g) ?? []
    ).map(Number);
    if (color === "transparent" || alpha < 0.5) continue;
    return 0.299 * red + 0.587 * green + 0.114 * blue < 128 ? "dark" : "light";
  }
  return "light";
}

/**
 * A free spot inside the field's right edge. Sites often have their own
 * "show password" button there, so step left past anything clickable.
 */
function freeSpot(field: HTMLInputElement, box: DOMRect): number {
  const y = box.top + box.height / 2;
  const leftmost = box.left + box.width * 0.4;
  const preferred = box.right - INSET - SIZE;
  let x = preferred;
  for (let attempt = 0; attempt < 4 && x > leftmost; attempt += 1) {
    const found = pageElementAt(x + SIZE / 2, y);
    if (!found || related(found, field)) return x;
    let obstacle = found;
    while (obstacle.parentElement && !related(obstacle.parentElement, field)) {
      obstacle = obstacle.parentElement;
    }
    const edge = obstacle.getBoundingClientRect();
    if (edge.width === 0 || edge.width > box.width * 0.6) return x;
    x = edge.left - SIZE - 4;
  }
  return x > leftmost ? x : preferred;
}

/**
 * Neither scrolled away nor covered, for example by a dialog. Looks in a few
 * places, because sites draw icons and labels of their own inside a field.
 */
function isReachable(field: HTMLInputElement, box: DOMRect): boolean {
  if (box.width < 80 || !isElementVisible(field)) return false;
  return [0.05, 0.25, 0.5, 0.75].some((part) => {
    const found = pageElementAt(
      box.left + box.width * part,
      box.top + box.height / 2,
    );
    return (
      found !== null &&
      (related(found, field) || found.closest("label")?.control === field)
    );
  });
}

/** Keeps exactly one icon per login form, on the field being used. */
export class FieldIcons {
  private views: IconView[] = [];

  constructor(
    private readonly onPress: (
      login: LoginForm,
      field: HTMLInputElement,
      byKeyboard: boolean,
    ) => void,
  ) {}

  update(logins: LoginForm[]): void {
    const focused = focusedElement();
    const wanted = logins.flatMap((login) => {
      const field = iconField(login, focused);
      return field ? [{ login, field }] : [];
    });
    const keep: IconView[] = [];
    for (const { login, field } of wanted) {
      // Reuse the icon already serving this form, so it moves, not flickers.
      const index = this.views.findIndex(
        (view) =>
          view.layer.host.isConnected &&
          (view.field === field || fieldsOf(login).includes(view.field)),
      );
      const [existing] = index >= 0 ? this.views.splice(index, 1) : [];
      if (existing) {
        existing.login = login;
        existing.field = field;
        this.describe(existing);
        existing.layer.attach(field);
        keep.push(existing);
      } else {
        keep.push(this.create(login, field));
      }
    }
    this.views.forEach(({ layer }) => layer.remove());
    this.views = keep;
    this.position();
  }

  /** Whether a field has moved, grown or gone since its icon was placed. */
  moved(): boolean {
    return this.views.some(({ field, box }) => {
      const now = field.getBoundingClientRect();
      return (["left", "top", "right", "bottom"] as const).some(
        (side) => now[side] !== box?.[side],
      );
    });
  }

  position(): void {
    for (const view of this.views) {
      const { field, layer } = view;
      const box = field.getBoundingClientRect();
      view.box = box;
      const visible = field.isConnected && isReachable(field, box);
      layer.root.hidden = !visible;
      if (!visible) continue;
      layer.place({
        left: freeSpot(field, box),
        top: box.top + (box.height - SIZE) / 2,
      });
    }
  }

  private create(login: LoginForm, field: HTMLInputElement): IconView {
    const layer = createLayer("icon", field);
    const view: IconView = { login, field, layer };
    layer.host.setAttribute("data-kryvex-field-control", "");
    const control = button("field-button", "", (event) =>
      this.onPress(view.login, view.field, event.detail === 0),
    );
    // Keep the cursor in the field while the icon is clicked.
    control.addEventListener("mousedown", (event) => event.preventDefault());
    control.append(mark(surfaceBehind(field)));
    layer.root.append(control);
    raisePanel();
    this.describe(view);
    return view;
  }

  private describe(view: IconView): void {
    const label =
      purposeOf(view.login, view.field) === "new-password"
        ? "Create a strong password with Kryvex"
        : "Fill with Kryvex";
    const control = view.layer.root.querySelector("button");
    control?.setAttribute("aria-label", label);
    if (control) control.title = label;
  }
}
