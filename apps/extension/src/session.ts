/**
 * Everything that must vanish with the browser session. It all lives in
 * `chrome.storage.session`: memory only, readable by extension pages but not
 * by content scripts, and cleared by Chrome on restart.
 */
import { base64ToBytes, bytesToBase64 } from "@kryvex/crypto";
import type { EncryptedEnvelope, VaultItemDocument } from "@kryvex/types";
import type { CaptureKind, LockedNotice } from "./messages";
import { createSerialQueue } from "./serialQueue";

const SESSION_KEY = "kryvex-unlocked-session-v2";
const DRAFTS_KEY = "kryvex-encrypted-drafts-v2";
const STEP_KEY = "kryvex-step-usernames-v1";
const NOTICE_KEY = "kryvex-locked-notices-v1";
const CONFLICT_HANDOFF_KEY = "kryvex-conflict-handoff-v1";
export const AUTO_LOCK_ALARM = "kryvex-auto-lock";
export const DEFAULT_AUTO_LOCK_MINUTES = 5;
export const DEFAULT_CLIPBOARD_CLEAR_SECONDS = 30;
export const DRAFT_TTL_MS = 5 * 60_000;
/** Long forms, and e-mails that confirm an address, take their time. */
export const CREATED_TTL_MS = 60 * 60_000;
const STEP_TTL_MS = 5 * 60_000;
const NOTICE_TTL_MS = 60_000;

interface SessionSettings {
  uid: string;
  email: string;
  autoLockMinutes: number;
  clipboardClearSeconds: number;
  /** Changes when the master password does; a mismatch locks the vault. */
  credentialEpoch: number;
}

interface StoredUnlockedSession extends SessionSettings {
  vaultKeyBase64: string;
  expiresAt: number;
}

export interface UnlockedSession extends SessionSettings {
  vaultEncryptionKey: Uint8Array;
  expiresAt: number;
}

export interface EncryptedCredentialDraft {
  id: string;
  uid: string;
  tabId: number;
  /** Site the login belongs to; the tab may have moved on since. */
  origin: string;
  expiresAt: number;
  kind: CaptureKind;
  candidate: VaultItemDocument;
  candidateItemIds: string[];
  mode: "save" | "update" | "choose";
  /** Made up by Kryvex: lost for good if this draft is. */
  created: boolean;
  sent: boolean;
  /** The user closed the notice that asked them to unlock for this one. */
  muted?: boolean;
}

export interface ConflictHandoff {
  tabId: number;
  uid: string;
  expiresAt: number;
}

interface StepUsername {
  uid: string;
  hostname: string;
  expiresAt: number;
  envelope: EncryptedEnvelope;
}

interface LockedNotices {
  /** Hostnames already mentioned in this browser session. */
  told: string[];
  waiting: Record<string, LockedNotice>;
}

// chrome.storage has no transactions, so read-change-write steps take turns.
const inTurn = createSerialQueue();

async function read<T>(key: string): Promise<T | undefined> {
  return (await chrome.storage.session.get(key))[key] as T | undefined;
}

async function write(key: string, value: unknown): Promise<void> {
  await chrome.storage.session.set({ [key]: value });
}

export function isSessionExpired(expiresAt: number, now = Date.now()): boolean {
  return !Number.isFinite(expiresAt) || expiresAt <= now;
}

/** Copy of a record map without its expired entries. */
export function withoutExpired<T extends { expiresAt: number }>(
  records: Record<string, T> | undefined,
  now = Date.now(),
): Record<string, T> {
  return Object.fromEntries(
    Object.entries(records ?? {}).filter(
      ([, record]) => !isSessionExpired(record.expiresAt, now),
    ),
  );
}

export async function configureSessionStorage(): Promise<void> {
  await chrome.storage.session.setAccessLevel({
    accessLevel: "TRUSTED_CONTEXTS",
  });
}

async function writeSession(
  session: Omit<StoredUnlockedSession, "expiresAt">,
): Promise<void> {
  const expiresAt = Date.now() + session.autoLockMinutes * 60_000;
  await write(SESSION_KEY, {
    ...session,
    expiresAt,
  } satisfies StoredUnlockedSession);
  await chrome.alarms.create(AUTO_LOCK_ALARM, { when: expiresAt });
}

export async function storeUnlockedSession(
  session: Omit<UnlockedSession, "expiresAt">,
): Promise<void> {
  const { vaultEncryptionKey, ...settings } = session;
  const vaultKeyBase64 = bytesToBase64(vaultEncryptionKey);
  await inTurn(() => writeSession({ ...settings, vaultKeyBase64 }));
}

export async function getUnlockedSession(): Promise<UnlockedSession | null> {
  const stored = await read<StoredUnlockedSession>(SESSION_KEY);
  if (!stored) return null;
  if (isSessionExpired(stored.expiresAt)) {
    await clearUnlockedSession();
    return null;
  }
  try {
    const { vaultKeyBase64, ...settings } = stored;
    return { ...settings, vaultEncryptionKey: base64ToBytes(vaultKeyBase64) };
  } catch {
    await clearUnlockedSession();
    return null;
  }
}

/** Whether a vault key is held right now, without touching Firebase. */
export async function hasUnlockedSession(): Promise<boolean> {
  const stored = await read<StoredUnlockedSession>(SESSION_KEY);
  return Boolean(stored && !isSessionExpired(stored.expiresAt));
}

/**
 * Restarts the inactivity countdown after the user does something. In turn
 * with locking: a lock in between must never be undone by writing back the
 * key that was read just before it.
 */
export async function touchUnlockedSession(): Promise<void> {
  await inTurn(async () => {
    const stored = await read<StoredUnlockedSession>(SESSION_KEY);
    if (stored && !isSessionExpired(stored.expiresAt)) {
      await writeSession(stored);
    }
  });
}

/**
 * Forgets the vault key and what belongs to unfinished business. Passwords
 * that Kryvex created stay, unreadable without the key: a vault that locks
 * during a long sign-up must not lose the only copy.
 */
export async function clearUnlockedSession(): Promise<void> {
  await inTurn(async () => {
    await chrome.storage.session.remove([
      SESSION_KEY,
      STEP_KEY,
      CONFLICT_HANDOFF_KEY,
    ]);
    await chrome.alarms.clear(AUTO_LOCK_ALARM);
    await keepDrafts(({ created }) => created);
  });
}

/* ---- Save drafts ---- */

type Drafts = Record<string, EncryptedCredentialDraft>;

/** Call in turn. Drops all other drafts, and adds one if given. */
async function keepDrafts(
  wanted: (draft: EncryptedCredentialDraft) => boolean,
  added?: EncryptedCredentialDraft,
): Promise<void> {
  const drafts = Object.values(withoutExpired(await read<Drafts>(DRAFTS_KEY)));
  const kept = [...drafts.filter(wanted), ...(added ? [added] : [])];
  if (kept.length === 0) {
    await chrome.storage.session.remove(DRAFTS_KEY);
    return;
  }
  await write(
    DRAFTS_KEY,
    Object.fromEntries(kept.map((draft) => [draft.id, draft])),
  );
}

/** Keeps one draft per tab: a new one replaces the previous one. */
export async function putEncryptedDraft(
  draft: EncryptedCredentialDraft,
): Promise<void> {
  await inTurn(() => keepDrafts(({ tabId }) => tabId !== draft.tabId, draft));
}

export async function forgetTabDraft(tabId: number): Promise<void> {
  await inTurn(() => keepDrafts((draft) => draft.tabId !== tabId));
}

export async function forgetAllDrafts(): Promise<void> {
  await inTurn(() => keepDrafts(() => false));
}

/** The draft with this id, only if it was captured in this tab. */
export async function getEncryptedDraft(
  tabId: number,
  draftId: string,
): Promise<EncryptedCredentialDraft | undefined> {
  const draft = withoutExpired(await read<Drafts>(DRAFTS_KEY))[draftId];
  return draft?.tabId === tabId ? draft : undefined;
}

export async function findDraftForTab(
  tabId: number,
): Promise<EncryptedCredentialDraft | undefined> {
  return Object.values(withoutExpired(await read<Drafts>(DRAFTS_KEY))).find(
    (draft) => draft.tabId === tabId,
  );
}

export async function deleteEncryptedDraft(
  tabId: number,
  draftId: string,
): Promise<void> {
  await inTurn(() =>
    keepDrafts((draft) => draft.id !== draftId || draft.tabId !== tabId),
  );
}

/* ---- Username carried from step one to step two of a login ---- */

type Steps = Record<string, StepUsername>;

export async function putStepUsername(
  tabId: number,
  step: Omit<StepUsername, "expiresAt">,
): Promise<void> {
  await inTurn(async () => {
    await write(STEP_KEY, {
      ...withoutExpired(await read<Steps>(STEP_KEY)),
      [tabId]: { ...step, expiresAt: Date.now() + STEP_TTL_MS },
    });
  });
}

export async function getStepUsername(
  tabId: number,
  uid: string,
  hostname: string,
): Promise<EncryptedEnvelope | undefined> {
  const step = withoutExpired(await read<Steps>(STEP_KEY))[tabId];
  return step?.uid === uid && step.hostname === hostname
    ? step.envelope
    : undefined;
}

/* ---- "Unlock to save" notice, at most once per site and session ---- */

/** The notice to show, or null when this site was mentioned before. */
export async function noteLockedSubmit(
  tabId: number,
  hostname: string,
  kind: CaptureKind,
): Promise<LockedNotice | null> {
  return inTurn(async () => {
    const notices = await read<LockedNotices>(NOTICE_KEY);
    const told = notices?.told ?? [];
    if (told.includes(hostname)) return null;
    const notice: LockedNotice = {
      hostname,
      kind,
      created: false,
      expiresAt: Date.now() + NOTICE_TTL_MS,
    };
    await write(NOTICE_KEY, {
      told,
      waiting: { ...withoutExpired(notices?.waiting), [tabId]: notice },
    } satisfies LockedNotices);
    return notice;
  });
}

export async function peekLockedNotice(
  tabId: number,
): Promise<LockedNotice | null> {
  const notices = await read<LockedNotices>(NOTICE_KEY);
  return withoutExpired(notices?.waiting)[tabId] ?? null;
}

/** Records that the user has seen the notice, so that it is not repeated. */
export async function settleLockedNotice(tabId: number): Promise<void> {
  await inTurn(async () => {
    const drafts = withoutExpired(await read<Drafts>(DRAFTS_KEY));
    const mine = Object.values(drafts).find((draft) => draft.tabId === tabId);
    if (mine) {
      await write(DRAFTS_KEY, {
        ...drafts,
        [mine.id]: { ...mine, muted: true },
      });
    }

    const notices = await read<LockedNotices>(NOTICE_KEY);
    const waiting = withoutExpired(notices?.waiting);
    const shown = waiting[tabId];
    if (!shown) return;
    delete waiting[tabId];
    await write(NOTICE_KEY, {
      told: [...new Set([...(notices?.told ?? []), shown.hostname])],
      waiting,
    } satisfies LockedNotices);
  });
}

/* ---- Hand-off of a sync conflict to the Kryvex web app ---- */

export async function storeConflictHandoff(
  handoff: ConflictHandoff,
): Promise<void> {
  await write(CONFLICT_HANDOFF_KEY, handoff);
}

export async function getConflictHandoff(): Promise<ConflictHandoff | null> {
  const handoff = await read<Partial<ConflictHandoff>>(CONFLICT_HANDOFF_KEY);
  if (
    !handoff ||
    !Number.isInteger(handoff.tabId) ||
    typeof handoff.uid !== "string" ||
    handoff.uid.length === 0 ||
    typeof handoff.expiresAt !== "number" ||
    isSessionExpired(handoff.expiresAt)
  ) {
    await clearConflictHandoff();
    return null;
  }
  return handoff as ConflictHandoff;
}

export async function clearConflictHandoff(): Promise<void> {
  await chrome.storage.session.remove(CONFLICT_HANDOFF_KEY);
}
