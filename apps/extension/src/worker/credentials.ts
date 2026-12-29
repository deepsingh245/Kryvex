/** Matching, filling and capturing logins. Runs only in the worker. */
import { decryptBytes, encryptBytes } from "@kryvex/crypto";
import type {
  EmailContent,
  LoginContent,
  VaultItemDocument,
} from "@kryvex/types";
import {
  decryptItemContent,
  encryptItemContent,
  loginWebsiteMatchesOrigin,
  normalizeLoginOrigin,
  reencryptItemContent,
} from "@kryvex/vault";
import {
  decideCapture,
  mergeCapturedLogin,
  usernameKey,
  type CapturedLogin,
} from "../captureDecision";
import { allowLocalhostHttp } from "../config";
import { ExtensionError } from "../errors";
import {
  errorCode,
  type CaptureResult,
  type LockedNotice,
  type LoginListItem,
  type MatchSummary,
  type PageState,
  type PendingPrompt,
  type SaveResult,
} from "../messages";
import { decryptNeverSites, encryptNeverSites } from "../neverSites";
import {
  CREATED_TTL_MS,
  DRAFT_TTL_MS,
  deleteEncryptedDraft,
  findDraftForTab,
  forgetTabDraft,
  getEncryptedDraft,
  getStepUsername,
  hasUnlockedSession,
  noteLockedSubmit,
  peekLockedNotice,
  putEncryptedDraft,
  putStepUsername,
  touchUnlockedSession,
  type EncryptedCredentialDraft,
  type UnlockedSession,
} from "../session";
import { withSession } from "./account";
import { localStore, saveItem } from "./sync";

export interface PageContext {
  tabId: number;
  url: string;
}

interface DecryptedLogin {
  doc: VaultItemDocument;
  content: LoginContent;
}

interface FillGrant {
  tabId: number;
  origin: string;
  itemIds: Set<string>;
  expiresAt: number;
}

const GRANT_TTL_MS = 60_000;
const fillGrants = new Map<string, FillGrant>();

export function forgetFillGrants(): void {
  fillGrants.clear();
}

const expired = (what: string) =>
  new ExtensionError("expired", `This ${what} expired. Try again.`);

function siteOf(url: string): { origin: string; hostname: string } {
  const site = normalizeLoginOrigin(url, { allowLocalhostHttp });
  if (!site) {
    throw new ExtensionError("failed", "Kryvex does not work on this page.");
  }
  return site;
}

async function decryptItems(
  session: UnlockedSession,
): Promise<{ doc: VaultItemDocument; content: LoginContent | EmailContent }[]> {
  const [docs, { state }] = await Promise.all([
    localStore.getItems(session.uid),
    localStore.getSync(session.uid),
  ]);
  return docs.flatMap((doc) => {
    // An unresolved conflict has two versions; filling either could be wrong.
    if (
      doc.deleted ||
      state.conflicts[doc.id] ||
      (doc.type !== "login" && doc.type !== "email")
    ) {
      return [];
    }
    try {
      const content = decryptItemContent(
        session.vaultEncryptionKey,
        doc.wrappedItemKey,
        doc.encryptedData,
      );
      return content.type === "login" || content.type === "email"
        ? [{ doc, content }]
        : [];
    } catch {
      // Corrupt or tampered entries fail closed and are never offered.
      return [];
    }
  });
}

async function loginsForSite(
  session: UnlockedSession,
  url: string,
): Promise<DecryptedLogin[]> {
  return (await decryptItems(session)).flatMap(({ doc, content }) =>
    content.type === "login" &&
    loginWebsiteMatchesOrigin(content.websites, url, { allowLocalhostHttp })
      ? [{ doc, content }]
      : [],
  );
}

function summarize({ doc, content }: DecryptedLogin): MatchSummary {
  return {
    itemId: doc.id,
    title: content.title,
    username: content.username,
  };
}

/* ---- Two-step logins ---- */

async function stepUsername(
  session: UnlockedSession,
  tabId: number,
  hostname: string,
): Promise<string> {
  const envelope = await getStepUsername(tabId, session.uid, hostname);
  if (!envelope) return "";
  try {
    return new TextDecoder().decode(
      decryptBytes(session.vaultEncryptionKey, envelope),
    );
  } catch {
    return "";
  }
}

/** Keeps the username of step one for the password step in the same tab. */
export async function rememberUsername(
  page: PageContext,
  username: string,
): Promise<void> {
  if (!(await hasUnlockedSession())) return;
  await withSession(async (session) => {
    await putStepUsername(page.tabId, {
      uid: session.uid,
      hostname: siteOf(page.url).hostname,
      envelope: encryptBytes(
        session.vaultEncryptionKey,
        new TextEncoder().encode(username),
      ),
    });
  });
}

/* ---- Fill ---- */

export async function listMatches(
  page: PageContext,
): Promise<{ matches: MatchSummary[]; grant: string }> {
  return withSession(async (session) => {
    const site = siteOf(page.url);
    const logins = await loginsForSite(session, page.url);
    const typed = usernameKey(
      await stepUsername(session, page.tabId, site.hostname),
    );
    const rank = ({ doc, content }: DecryptedLogin) =>
      (typed && usernameKey(content.username) === typed ? 2 : 0) +
      (doc.favorite ? 1 : 0);
    logins.sort(
      (a, b) =>
        rank(b) - rank(a) || a.content.title.localeCompare(b.content.title),
    );
    const grant = crypto.randomUUID();
    fillGrants.set(grant, {
      tabId: page.tabId,
      origin: site.origin,
      itemIds: new Set(logins.map(({ doc }) => doc.id)),
      expiresAt: Date.now() + GRANT_TTL_MS,
    });
    await touchUnlockedSession();
    return { matches: logins.map(summarize), grant };
  });
}

export async function getCredential(
  page: PageContext,
  itemId: string,
  grantId: string,
  part: "login" | "username" | "password",
): Promise<{ username?: string; password?: string }> {
  const site = siteOf(page.url);
  const grant = fillGrants.get(grantId);
  fillGrants.delete(grantId);
  if (
    !grant ||
    grant.expiresAt <= Date.now() ||
    grant.tabId !== page.tabId ||
    grant.origin !== site.origin ||
    !grant.itemIds.has(itemId)
  ) {
    throw expired("fill request");
  }
  return withSession(async (session) => {
    const login = (await loginsForSite(session, page.url)).find(
      ({ doc }) => doc.id === itemId,
    );
    if (!login) {
      throw new ExtensionError(
        "failed",
        "That login is no longer saved for this site.",
      );
    }
    await touchUnlockedSession();
    const { username, password } = login.content;
    return {
      ...(part !== "password" ? { username } : {}),
      ...(part !== "username" ? { password } : {}),
    };
  });
}

/* ---- Capture and save ---- */

function draftContent(
  session: UnlockedSession,
  draft: EncryptedCredentialDraft,
): LoginContent {
  const content = decryptItemContent(
    session.vaultEncryptionKey,
    draft.candidate.wrappedItemKey,
    draft.candidate.encryptedData,
  );
  if (content.type !== "login") throw expired("save request");
  return content;
}

function promptFor(
  draft: EncryptedCredentialDraft,
  username: string,
  site: DecryptedLogin[],
): PendingPrompt {
  return {
    draftId: draft.id,
    mode: draft.mode,
    kind: draft.kind,
    hostname: siteOf(draft.origin).hostname,
    username,
    candidates: site
      .filter(({ doc }) => draft.candidateItemIds.includes(doc.id))
      .map(summarize)
      .sort((a, b) => a.username.localeCompare(b.username)),
    created: draft.created,
    sent: draft.sent,
    expiresAt: draft.expiresAt,
  };
}

async function neverSites(session: UnlockedSession): Promise<string[]> {
  return decryptNeverSites(
    session.vaultEncryptionKey,
    await localStore.getNeverSites(session.uid),
  );
}

export async function captureCredential(
  page: PageContext,
  captured: CapturedLogin,
): Promise<CaptureResult> {
  try {
    return await draftCredential(page, captured);
  } catch (error) {
    if (errorCode(error) !== "locked") throw error;
    // The page had not heard yet that the vault is locked. Handled here in
    // one step because the page may be gone before it could ask again.
    return lockedSubmit(page, captured.kind);
  }
}

function draftCredential(
  page: PageContext,
  captured: CapturedLogin,
): Promise<CaptureResult> {
  return withSession(async (session) => {
    const { origin, hostname } = siteOf(page.url);
    const nothingToAsk = async (
      status: "ignored" | "unchanged",
    ): Promise<CaptureResult> => {
      // An earlier attempt, perhaps mistyped, must not be offered any more.
      await forgetTabDraft(page.tabId);
      return { status };
    };
    const sent = !captured.created;
    const previous = await findDraftForTab(page.tabId);
    const created =
      !sent ||
      (previous?.created === true &&
        previous.uid === session.uid &&
        draftContent(session, previous).password === captured.password);
    // "Never" is about logins typed here, not one that Kryvex was asked for.
    if (!created && (await neverSites(session)).includes(hostname)) {
      return nothingToAsk("ignored");
    }
    const username =
      captured.username || (await stepUsername(session, page.tabId, hostname));
    const site = await loginsForSite(session, page.url);
    const decision = decideCapture(
      { ...captured, username },
      site.map(({ doc, content }) => ({
        id: doc.id,
        username: content.username,
        password: content.password,
      })),
    );
    if (decision.mode === "unchanged") return nothingToAsk("unchanged");

    const draft: EncryptedCredentialDraft = {
      id: crypto.randomUUID(),
      uid: session.uid,
      tabId: page.tabId,
      origin,
      expiresAt: Date.now() + (created ? CREATED_TTL_MS : DRAFT_TTL_MS),
      kind: captured.kind,
      candidate: {
        id: crypto.randomUUID(),
        ownerId: session.uid,
        type: "login",
        revision: 0,
        createdAt: null,
        updatedAt: null,
        deleted: false,
        favorite: false,
        ...encryptItemContent(session.vaultEncryptionKey, {
          type: "login",
          title: hostname,
          tags: [],
          customFields: [],
          username,
          password: captured.password,
          passwordChangedOn: new Date().toISOString().slice(0, 10),
          websites: [origin],
        }),
        attachmentRefs: [],
      },
      candidateItemIds: decision.candidateIds,
      mode: decision.mode,
      created,
      sent,
    };
    await putEncryptedDraft(draft);
    await touchUnlockedSession();
    return { status: "drafted", prompt: promptFor(draft, username, site) };
  });
}

/** A draft captured in this tab by the current account, or an error. */
async function ownDraft(
  session: UnlockedSession,
  page: PageContext,
  draftId: string,
): Promise<EncryptedCredentialDraft> {
  const draft = await getEncryptedDraft(page.tabId, draftId);
  if (!draft || draft.uid !== session.uid) throw expired("save request");
  return draft;
}

/** Corrects a misread username and re-checks which saved login it matches. */
export async function editDraft(
  page: PageContext,
  draftId: string,
  username: string,
): Promise<PendingPrompt> {
  return withSession(async (session) => {
    const draft = await ownDraft(session, page, draftId);
    const content = { ...draftContent(session, draft), username };
    const site = await loginsForSite(session, draft.origin);
    const { mode, candidateIds } = decideCapture(
      { username, password: content.password, kind: draft.kind },
      site.map((login) => ({
        id: login.doc.id,
        username: login.content.username,
        password: login.content.password,
      })),
    );
    const edited: EncryptedCredentialDraft = {
      ...draft,
      candidate: {
        ...draft.candidate,
        ...encryptItemContent(session.vaultEncryptionKey, content),
      },
      candidateItemIds: candidateIds,
      // Saving an identical login again is harmless and what was asked for.
      mode: mode === "unchanged" ? "update" : mode,
    };
    await putEncryptedDraft(edited);
    return promptFor(edited, username, site);
  });
}

export async function commitDraft(
  page: PageContext,
  draftId: string,
  action: "save" | "update",
  targetItemId: string | undefined,
): Promise<{ result: SaveResult }> {
  return withSession(async (session) => {
    const draft = await ownDraft(session, page, draftId);
    let result: SaveResult;
    if (action === "save") {
      result = await saveItem(session.uid, draft.candidate, "create");
    } else {
      const target =
        targetItemId ??
        (draft.candidateItemIds.length === 1
          ? draft.candidateItemIds[0]
          : undefined);
      if (!target || !draft.candidateItemIds.includes(target)) {
        throw new ExtensionError("failed", "Choose which login to update.");
      }
      const existing = (await localStore.getItems(session.uid)).find(
        (doc) => doc.id === target && !doc.deleted,
      );
      const saved = existing
        ? decryptItemContent(
            session.vaultEncryptionKey,
            existing.wrappedItemKey,
            existing.encryptedData,
          )
        : null;
      if (!existing || saved?.type !== "login") {
        throw new ExtensionError(
          "failed",
          "That login is no longer available.",
        );
      }
      result = await saveItem(
        session.uid,
        {
          ...existing,
          revision: existing.revision + 1,
          updatedAt: null,
          ...reencryptItemContent(
            session.vaultEncryptionKey,
            existing.wrappedItemKey,
            mergeCapturedLogin(saved, draftContent(session, draft)),
          ),
        },
        "update",
      );
    }
    await deleteEncryptedDraft(page.tabId, draftId);
    await touchUnlockedSession();
    return { result };
  });
}

export async function dismissDraft(
  page: PageContext,
  draftId: string,
): Promise<void> {
  await deleteEncryptedDraft(page.tabId, draftId);
}

/** Stops offering to save on the site this draft came from. */
export async function neverSaveSite(
  page: PageContext,
  draftId: string,
): Promise<{ hostname: string }> {
  return withSession(async (session) => {
    const draft = await ownDraft(session, page, draftId);
    const { hostname } = siteOf(draft.origin);
    await localStore.putNeverSites(
      session.uid,
      encryptNeverSites(session.vaultEncryptionKey, [
        ...(await neverSites(session)),
        hostname,
      ]),
    );
    await deleteEncryptedDraft(page.tabId, draftId);
    return { hostname };
  });
}

export async function listNeverSites(): Promise<string[]> {
  return withSession(neverSites);
}

export async function removeNeverSite(hostname: string): Promise<string[]> {
  return withSession(async (session) => {
    const remaining = (await neverSites(session)).filter(
      (site) => site !== hostname,
    );
    await localStore.putNeverSites(
      session.uid,
      encryptNeverSites(session.vaultEncryptionKey, remaining),
    );
    return remaining;
  });
}

/* ---- What a page needs when it loads ---- */

/**
 * The draft is found by tab, not by origin: signing in at
 * accounts.example.com often lands on www.example.com. The card always names
 * the site the login belongs to.
 */
export async function pageState(page: PageContext): Promise<PageState> {
  const unlocked = await hasUnlockedSession();
  if (!unlocked) {
    return {
      unlocked,
      prompt: null,
      lockedNotice:
        (await createdNotice(page.tabId)) ??
        (await peekLockedNotice(page.tabId)),
    };
  }
  const draft = await findDraftForTab(page.tabId);
  const prompt = draft
    ? await withSession(async (session) =>
        draft.uid === session.uid
          ? promptFor(
              draft,
              draftContent(session, draft).username,
              await loginsForSite(session, draft.origin),
            )
          : null,
      ).catch(() => null)
    : null;
  return { unlocked, prompt, lockedNotice: null };
}

/** Set while a password created in this tab waits for the vault to open. */
async function createdNotice(tabId: number): Promise<LockedNotice | null> {
  const draft = await findDraftForTab(tabId);
  if (!draft?.created || draft.muted) return null;
  return {
    hostname: siteOf(draft.origin).hostname,
    kind: draft.kind,
    created: true,
    expiresAt: draft.expiresAt,
  };
}

/** Remembers that a login was submitted while locked. Never the password. */
export async function lockedSubmit(
  page: PageContext,
  kind: CapturedLogin["kind"],
): Promise<CaptureResult> {
  const { hostname } = siteOf(page.url);
  if (await hasUnlockedSession()) return { status: "locked", notice: null };
  return {
    status: "locked",
    notice:
      (await createdNotice(page.tabId)) ??
      (await noteLockedSubmit(page.tabId, hostname, kind)),
  };
}

/* ---- Popup ---- */

function websiteLabel(content: LoginContent | EmailContent): string {
  if (content.type === "email") return "";
  const [first] = content.websites;
  return first
    ? (normalizeLoginOrigin(first, { allowLocalhostHttp })?.hostname ?? first)
    : "";
}

/** Names and usernames only; passwords are requested one at a time. */
export async function listLogins(
  siteUrl: string | undefined,
): Promise<LoginListItem[]> {
  return withSession(async (session) => {
    const items = (await decryptItems(session)).map(({ doc, content }) => ({
      itemId: doc.id,
      title: content.title,
      username: content.type === "login" ? content.username : content.email,
      website: websiteLabel(content),
      favorite: doc.favorite,
      onThisSite: Boolean(
        siteUrl &&
        content.type === "login" &&
        loginWebsiteMatchesOrigin(content.websites, siteUrl, {
          allowLocalhostHttp,
        }),
      ),
    }));
    await touchUnlockedSession();
    return items.sort(
      (a, b) =>
        Number(b.onThisSite) - Number(a.onThisSite) ||
        Number(b.favorite) - Number(a.favorite) ||
        a.title.localeCompare(b.title),
    );
  });
}

export async function loginField(
  itemId: string,
  field: "username" | "password",
): Promise<string> {
  return withSession(async (session) => {
    const item = (await decryptItems(session)).find(
      ({ doc }) => doc.id === itemId,
    );
    if (!item) {
      throw new ExtensionError("failed", "That login is no longer available.");
    }
    await touchUnlockedSession();
    if (field === "password") return item.content.password;
    return item.content.type === "login"
      ? item.content.username
      : item.content.email;
  });
}
