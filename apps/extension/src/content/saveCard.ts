/** One question after a login: keep it in Kryvex? */
import {
  errorMessage,
  requestWorker,
  type PendingPrompt,
  type SaveResult,
} from "../messages";
import { button, element } from "./layer";
import { openPanel, setPanelBody, type Panel } from "./panel";

const headings = {
  save: "Save login?",
  update: "Update password?",
  choose: "Update which login?",
} as const;

const url = () => location.href;

function showOutcome(panel: Panel, result: SaveResult): void {
  const body = element("div", "body");
  const messages: Record<SaveResult, [string, string]> = {
    synced: ["Saved", "It’s in your vault on all your devices."],
    pending: ["Saved on this device", "It will sync when you’re back online."],
    conflict: [
      "Needs your review",
      "This login was also changed on another device.",
    ],
  };
  const [title, text] = messages[result];
  body.append(element("p", "muted", text));
  if (result === "conflict") {
    const foot = element("div", "foot");
    foot.append(
      button("main", "Review", () => {
        void requestWorker({ type: "OPEN_POPUP", url: url() }).catch(
          () => undefined,
        );
      }),
    );
    setPanelBody(panel, title, body, foot);
    return;
  }
  setPanelBody(panel, title, body);
  setTimeout(() => panel.close(), 2400);
}

function usernameEditor(
  prompt: PendingPrompt,
  panel: Panel,
  render: (next: PendingPrompt) => void,
): Node[] {
  const field = element("input", "field");
  field.type = "text";
  field.value = prompt.username;
  field.spellcheck = false;
  field.autocomplete = "off";
  field.setAttribute("aria-label", "Username");
  field.style.marginTop = "10px";
  const error = element("p", "error");
  const submit = () => {
    if (confirm.disabled) return;
    confirm.disabled = true;
    requestWorker<PendingPrompt>({
      type: "EDIT_DRAFT",
      url: url(),
      draftId: prompt.draftId,
      username: field.value,
    }).then(render, (cause: unknown) => {
      confirm.disabled = false;
      error.textContent = errorMessage(cause);
    });
  };
  const confirm = button("main", "Done", submit);
  field.addEventListener("keydown", (event) => {
    if (event.isTrusted && event.key === "Enter") submit();
  });
  const foot = element("div", "foot");
  foot.append(confirm);
  queueMicrotask(() => {
    if (panel.isOpen()) field.select();
  });
  return [field, error, foot];
}

export function showSaveCard(first: PendingPrompt): Panel {
  const dismiss = (draftId: string) =>
    void requestWorker({ type: "DISMISS_DRAFT", url: url(), draftId }).catch(
      () => undefined,
    );

  const content = (prompt: PendingPrompt, panel: Panel): Node[] => {
    const render = (next: PendingPrompt) =>
      setPanelBody(panel, headings[next.mode], ...content(next, panel));
    // Nothing is preselected: a hasty click must not change the wrong login.
    let target =
      prompt.mode === "choose" ? undefined : prompt.candidates[0]?.itemId;

    const about = element("div", "body");
    const list = element("div", "list");
    if (prompt.mode === "choose") {
      about.append(element("p", "muted", prompt.hostname));
      list.setAttribute("role", "radiogroup");
      for (const candidate of prompt.candidates) {
        const row = button("row", "", () => {
          target = candidate.itemId;
          main.disabled = false;
          for (const other of list.children) {
            other.setAttribute("aria-checked", String(other === row));
          }
        });
        row.setAttribute("role", "radio");
        row.setAttribute("aria-checked", "false");
        row.append(
          element("span", "strong", candidate.username || "No username"),
          element("span", "muted", candidate.title),
        );
        list.append(row);
      }
    } else {
      about.append(
        element("p", "strong", prompt.username || "No username"),
        element("p", "muted", prompt.hostname),
      );
    }

    const error = element("p", "error");
    error.setAttribute("role", "alert");
    const main = button(
      "main",
      prompt.mode === "save" ? "Save" : "Update",
      () => commit(prompt.mode === "save" ? "save" : "update"),
    );
    main.disabled = prompt.mode === "choose";
    const commit = (action: "save" | "update") => {
      main.disabled = true;
      main.textContent = "Saving…";
      requestWorker<{ result: SaveResult }>({
        type: "COMMIT_DRAFT",
        url: url(),
        draftId: prompt.draftId,
        action,
        ...(action === "update" && target ? { targetItemId: target } : {}),
      }).then(
        ({ result }) => showOutcome(panel, result),
        (cause: unknown) => {
          main.disabled = false;
          main.textContent = prompt.mode === "save" ? "Save" : "Update";
          error.textContent = errorMessage(cause);
        },
      );
    };

    const menu = element("div", "menu");
    menu.hidden = true;
    menu.append(
      button("row", "Edit username", () =>
        setPanelBody(
          panel,
          "Username",
          ...usernameEditor(prompt, panel, render),
        ),
      ),
    );
    if (prompt.mode !== "save") {
      menu.append(
        button("row", "Save as a new login", () => {
          menu.hidden = true;
          commit("save");
        }),
      );
    }
    menu.append(
      button("row", `Never for ${prompt.hostname}`, () => {
        requestWorker({
          type: "NEVER_SAVE",
          url: url(),
          draftId: prompt.draftId,
        }).then(
          () => panel.close(),
          (cause: unknown) => {
            error.textContent = errorMessage(cause);
          },
        );
      }),
    );
    const more = button("quiet", "More", () => {
      menu.hidden = !menu.hidden;
      more.setAttribute("aria-expanded", String(!menu.hidden));
    });
    more.setAttribute("aria-expanded", "false");

    const foot = element("div", "foot");
    foot.append(main, more);
    return [
      about,
      ...(prompt.mode === "choose" ? [list] : []),
      error,
      foot,
      menu,
    ];
  };

  return openPanel({
    title: headings[first.mode],
    label: "Save this login in Kryvex",
    ignoresEscape: first.created,
    onClose: () => dismiss(first.draftId),
    build: (panel) => content(first, panel),
  });
}
