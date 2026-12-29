/** The small panel under a field: choose a login, or create a password. */
import { ExtensionError } from "../errors";
import type { LoginForm } from "../formDetection";
import {
  errorCode,
  errorMessage,
  requestWorker,
  type MatchSummary,
} from "../messages";
import { currentForm } from "./currentForm";
import { typeValue } from "./dom";
import { purposeOf } from "./fieldIcons";
import { button, element, iconButton } from "./layer";
import { closePanel, openPanel, type Panel } from "./panel";

type Part = "login" | "username" | "password";

const COVERED =
  "Something on this page covers this list, so nothing was filled. Copy the login from Kryvex in Chrome’s toolbar.";

const CHANGED =
  "This form has changed, so nothing was filled. Close this and use the Kryvex icon again.";

const takesLogin = ({ kind }: LoginForm) =>
  kind === "signin" || kind === "username-step" || kind === "password-change";
const takesNewPassword = ({ newPasswords }: LoginForm) =>
  newPasswords.length > 0;

async function fetchCredential(
  itemId: string,
  grant: string,
  part: Part,
): Promise<{ username?: string; password?: string }> {
  const ask = (currentGrant: string) =>
    requestWorker<{ username?: string; password?: string }>({
      type: "GET_CREDENTIAL",
      url: location.href,
      itemId,
      grant: currentGrant,
      part,
    });
  try {
    return await ask(grant);
  } catch (error) {
    if (errorCode(error) !== "expired") throw error;
    // The list was open for a while. The user did just pick this login, so
    // get a fresh one-time grant instead of making them start again.
    const { grant: fresh } = await requestWorker<{ grant: string }>({
      type: "LIST_MATCHES",
      url: location.href,
    });
    return ask(fresh);
  }
}

async function fill(login: LoginForm, match: MatchSummary, grant: string) {
  const current = currentForm(login, takesLogin);
  if (!current) throw new ExtensionError("failed", CHANGED);
  const part: Part =
    current.kind === "username-step"
      ? "username"
      : current.kind === "password-change" || !current.username
        ? "password"
        : "login";
  const credential = await fetchCredential(match.itemId, grant, part);
  if (credential.username && current.username && !current.username.readOnly) {
    typeValue(current.username, credential.username);
  }
  if (credential.password && current.currentPassword) {
    typeValue(current.currentPassword, credential.password);
  }
}

/** Empty, and taking no room, until something goes wrong. */
function failure(): HTMLElement {
  const text = element("p", "error");
  text.setAttribute("role", "alert");
  return text;
}

function matchRow(
  match: MatchSummary,
  onPress: (row: HTMLButtonElement, click: MouseEvent) => void,
): HTMLButtonElement {
  const row = button("row", "", (click) => onPress(row, click));
  row.append(
    element("span", "strong", match.username || "No username"),
    element("span", "muted", match.title),
  );
  return row;
}

async function showLogins(
  login: LoginForm,
  field: HTMLInputElement,
  byKeyboard: boolean,
): Promise<void> {
  const { matches, grant } = await requestWorker<{
    matches: MatchSummary[];
    grant: string;
  }>({ type: "LIST_MATCHES", url: location.href });

  openPanel({
    title: matches.length > 0 ? "Choose a login" : "No saved login here",
    label: "Kryvex logins for this site",
    anchor: field,
    build: (panel) => {
      if (matches.length === 0) {
        const body = element("div", "body");
        body.append(
          element("p", "muted", `Nothing is saved for ${location.hostname}.`),
        );
        const foot = element("div", "foot");
        foot.append(
          button("quiet", "Search all logins", () => {
            closePanel();
            void requestWorker({
              type: "OPEN_POPUP",
              url: location.href,
            }).catch(() => undefined);
          }),
        );
        return [body, foot];
      }
      const list = element("div", "list");
      const problem = failure();
      for (const match of matches) {
        const choose = async (row: HTMLButtonElement, click: MouseEvent) => {
          row.disabled = true;
          problem.textContent = "";
          try {
            if (!(await panel.wasSeen(click))) {
              throw new ExtensionError("failed", COVERED);
            }
            await fill(login, match, grant);
            panel.close();
          } catch (error) {
            row.disabled = false;
            problem.textContent = errorMessage(error);
          }
        };
        list.append(matchRow(match, choose));
      }
      if (byKeyboard) {
        queueMicrotask(() => list.querySelector("button")?.focus());
      }
      return [list, problem];
    },
  });
}

async function showGenerator(
  login: LoginForm,
  field: HTMLInputElement,
  onUsed: (login: LoginForm) => void,
): Promise<void> {
  let symbols = true;
  const suggest = () =>
    requestWorker<string>({
      type: "SUGGEST_PASSWORD",
      url: location.href,
      symbols,
      ...(field.maxLength > 0 ? { maxLength: field.maxLength } : {}),
    });
  let password = await suggest();

  openPanel({
    title: "Use a strong password?",
    label: "Strong password from Kryvex",
    anchor: field,
    build: (panel: Panel) => {
      const secret = element("p", "secret", password);
      const problem = failure();
      const renew = () => {
        suggest().then(
          (next) => {
            password = next;
            secret.textContent = next;
            problem.textContent = "";
          },
          (error: unknown) => {
            problem.textContent = errorMessage(error);
          },
        );
      };
      const option = element("label", "check");
      const box = element("input");
      box.type = "checkbox";
      box.checked = true;
      box.addEventListener("change", (event) => {
        if (!event.isTrusted) return;
        symbols = box.checked;
        renew();
      });
      option.append(box, "Symbols");

      const foot = element("div", "foot");
      foot.append(
        button("main", "Use password", () => {
          const current = currentForm(login, takesNewPassword);
          if (!current) {
            problem.textContent = CHANGED;
            return;
          }
          for (const target of current.newPasswords) {
            typeValue(target, password);
          }
          password = "";
          panel.close();
          onUsed(current);
        }),
        option,
        iconButton("refresh", "Suggest another", renew),
      );
      return [secret, problem, foot];
    },
  });
}

export async function showPicker(
  login: LoginForm,
  field: HTMLInputElement,
  options: { byKeyboard: boolean; onCreated: (login: LoginForm) => void },
): Promise<void> {
  if (purposeOf(login, field) === "new-password") {
    await showGenerator(login, field, options.onCreated);
  } else {
    await showLogins(login, field, options.byKeyboard);
  }
}
