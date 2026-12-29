import {
  applyKryvexSaving,
  isSavingPermission,
} from "../src/browserPasswordSaving";
import { allowLocalhostHttp } from "../src/config";
import { ExtensionError, errorResponse } from "../src/errors";
import {
  SUBMIT_PORT,
  type ExtensionResponse,
  type PageMessage,
} from "../src/messages";
import {
  contentRequestSchema,
  popupRequestSchema,
  type ContentRequest,
  type PopupRequest,
} from "../src/requestSchemas";
import {
  isExtensionPageSender,
  validateContentSender,
} from "../src/senderValidation";
import {
  AUTO_LOCK_ALARM,
  configureSessionStorage,
  hasUnlockedSession,
  settleLockedNotice,
  touchUnlockedSession,
} from "../src/session";
import { suggestPassword } from "../src/suggestPassword";
import {
  accountStatus,
  authUser,
  lock,
  resumeSession,
  signIn,
  signOut,
  unlock,
  whenLocked,
  withSession,
} from "../src/worker/account";
import { scheduleClipboardClear } from "../src/worker/clipboard";
import {
  acknowledgeConflict,
  openConflicts,
  pullConflict,
} from "../src/worker/conflicts";
import {
  captureCredential,
  commitDraft,
  dismissDraft,
  editDraft,
  forgetFillGrants,
  getCredential,
  listLogins,
  listMatches,
  listNeverSites,
  lockedSubmit,
  loginField,
  neverSaveSite,
  pageState,
  rememberUsername,
  removeNeverSite,
} from "../src/worker/credentials";
import {
  SYNC_RETRY_ALARM,
  retryPending,
  syncEverything,
} from "../src/worker/sync";

/** Set while a popup opened by a page's icon is waiting for the unlock. */
let openedFromPage = false;

async function tellPages(unlocked: boolean): Promise<void> {
  const message: PageMessage = { type: "KRYVEX_SESSION_STATE", unlocked };
  const tabs = await chrome.tabs.query({});
  // Tabs without our script (chrome:// pages, for example) simply reject.
  await Promise.allSettled(
    tabs.map(({ id }) =>
      id === undefined ? undefined : chrome.tabs.sendMessage(id, message),
    ),
  );
}

/** What each tab has just submitted and is still being dealt with. */
const submits = new Map<number, Promise<unknown>>();

/** One after the other per tab: each submit builds on the one before it. */
async function inTabOrder<T>(
  tabId: number,
  submit: () => Promise<T>,
): Promise<T> {
  const before = submits.get(tabId) ?? Promise.resolve();
  const current = before.catch(() => undefined).then(submit);
  submits.set(tabId, current);
  try {
    return await current;
  } finally {
    if (submits.get(tabId) === current) submits.delete(tabId);
  }
}

/** Requests a web page's content script may make. Never account details. */
async function handleContentRequest(
  request: ContentRequest,
  sender: chrome.runtime.MessageSender,
): Promise<unknown> {
  const page = validateContentSender({
    extensionId: sender.id,
    runtimeId: chrome.runtime.id,
    frameId: sender.frameId,
    tabId: sender.tab?.id,
    senderUrl: sender.url,
    requestUrl: request.url,
    allowLocalhostHttp,
  });
  switch (request.type) {
    case "GET_PAGE_STATE":
      // A fast site loads its next page before the submit has been stored.
      await submits.get(page.tabId)?.catch(() => undefined);
      return pageState(page);
    case "LIST_MATCHES":
      return listMatches(page);
    case "GET_CREDENTIAL":
      return getCredential(page, request.itemId, request.grant, request.part);
    case "CAPTURE_CREDENTIAL":
      return inTabOrder(page.tabId, () => captureCredential(page, request));
    case "LOCKED_SUBMIT":
      return inTabOrder(page.tabId, () => lockedSubmit(page, request.kind));
    case "LOCKED_NOTICE_SHOWN":
      return settleLockedNotice(page.tabId);
    case "REMEMBER_USERNAME":
      return inTabOrder(page.tabId, () =>
        rememberUsername(page, request.username),
      );
    case "SUGGEST_PASSWORD":
      // Requires an unlocked vault so the new password can be kept safe.
      return withSession(async () => {
        await touchUnlockedSession();
        return suggestPassword(request);
      });
    case "EDIT_DRAFT":
      return editDraft(page, request.draftId, request.username.trim());
    case "COMMIT_DRAFT":
      return commitDraft(
        page,
        request.draftId,
        request.action,
        request.targetItemId,
      );
    case "DISMISS_DRAFT":
      return dismissDraft(page, request.draftId);
    case "NEVER_SAVE":
      return neverSaveSite(page, request.draftId);
    case "OPEN_POPUP":
      openedFromPage = true;
      try {
        await chrome.action.openPopup();
        return null;
      } catch {
        openedFromPage = false;
        throw new ExtensionError(
          "popup-unavailable",
          "Open Kryvex from Chrome’s toolbar to continue.",
        );
      }
    case "PULL_CONFLICT":
      return pullConflict(page, request.conflictId);
    case "CONFLICT_RESOLVED":
      return acknowledgeConflict(page, request.conflictId);
  }
}

/** Requests only Kryvex's own popup may make. */
async function handlePopupRequest(request: PopupRequest): Promise<unknown> {
  switch (request.type) {
    case "GET_STATUS": {
      const status = { ...(await accountStatus()), openedFromPage };
      openedFromPage = false;
      return status;
    }
    case "SIGN_IN":
      await signIn(request.email, request.masterPassword);
      void tellPages(true);
      return accountStatus();
    case "UNLOCK":
      await unlock(request.masterPassword);
      void tellPages(true);
      return accountStatus();
    case "LOCK":
      await lock();
      return accountStatus();
    case "SIGN_OUT":
      await signOut(request.discardUnsynced);
      return accountStatus();
    case "SYNC_NOW":
      await withSession((session) => syncEverything(session.uid));
      return accountStatus();
    case "LIST_LOGINS":
      return listLogins(request.siteUrl);
    case "GET_LOGIN_FIELD":
      return loginField(request.itemId, request.field);
    case "CLIPBOARD_WRITTEN":
      return scheduleClipboardClear();
    case "LIST_NEVER_SITES":
      return listNeverSites();
    case "REMOVE_NEVER_SITE":
      return removeNeverSite(request.hostname);
    case "OPEN_CONFLICTS":
      return openConflicts();
  }
}

async function route(
  raw: unknown,
  sender: chrome.runtime.MessageSender,
): Promise<ExtensionResponse> {
  try {
    const fromPopup = isExtensionPageSender({
      extensionId: sender.id,
      runtimeId: chrome.runtime.id,
      origin: sender.origin,
      senderUrl: sender.url,
      extensionOrigin: chrome.runtime.getURL("").replace(/\/$/, ""),
    });
    const parsed = fromPopup
      ? popupRequestSchema.safeParse(raw)
      : contentRequestSchema.safeParse(raw);
    if (!parsed.success) {
      throw new ExtensionError("failed", "Invalid Kryvex request.");
    }
    const data = fromPopup
      ? await handlePopupRequest(parsed.data as PopupRequest)
      : await handleContentRequest(parsed.data as ContentRequest, sender);
    return { ok: true, data: data ?? null };
  } catch (error) {
    return errorResponse(error);
  }
}

export default defineBackground(() => {
  void configureSessionStorage();
  whenLocked(() => {
    forgetFillGrants();
    void tellPages(false);
  });

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    void route(message, sender).then(sendResponse);
    return true;
  });

  // Opened by a page while a login is being typed; see submitLine.ts.
  chrome.runtime.onConnect.addListener((port) => {
    const { name, sender } = port;
    if (name !== SUBMIT_PORT || !sender) return;
    port.onMessage.addListener((message: { id: number; request?: unknown }) => {
      // Without a request it only keeps this worker awake.
      if (message.request === undefined) return;
      void route(message.request, sender).then((response) => {
        try {
          port.postMessage({ id: message.id, response });
        } catch {
          // The page is gone; the next one asks for the stored draft.
        }
      });
    });
  });

  chrome.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name === AUTO_LOCK_ALARM) void lock();
    if (alarm.name === SYNC_RETRY_ALARM) {
      void authUser()
        .then((user) => (user ? retryPending(user.uid) : undefined))
        .catch(() => undefined);
    }
  });

  chrome.runtime.onInstalled.addListener(() => void lock());

  chrome.permissions.onAdded.addListener((added) => {
    if (isSavingPermission(added)) void applyKryvexSaving();
  });

  void applyKryvexSaving().catch(() => undefined);
  void hasUnlockedSession()
    .then((unlocked) => (unlocked ? resumeSession() : undefined))
    .catch(() => undefined);
});
