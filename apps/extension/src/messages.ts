/**
 * Message contracts between the page script, the popup and the worker.
 * Types only: the worker validates every request with the zod schemas in
 * requestSchemas.ts, which stay out of the script injected into web pages.
 */
import { ExtensionError, type ErrorCode } from "./errors";
import type { ContentRequest, PopupRequest } from "./requestSchemas";

export type { ContentRequest, PopupRequest } from "./requestSchemas";

export interface MatchSummary {
  itemId: string;
  title: string;
  username: string;
}

/** Which kind of form a captured login came from. */
export type CaptureKind = "signin" | "signup" | "password-change";

export interface PendingPrompt {
  draftId: string;
  mode: "save" | "update" | "choose";
  kind: CaptureKind;
  hostname: string;
  username: string;
  candidates: MatchSummary[];
  /** Kryvex made up this password, so nobody could type it again. */
  created: boolean;
  /** The form with it was submitted, as far as Kryvex could tell. */
  sent: boolean;
  expiresAt: number;
}

/** A login that could not be kept, or not be saved yet, for being locked. */
export interface LockedNotice {
  hostname: string;
  kind: CaptureKind;
  /** A password Kryvex created is waiting for the vault to be opened. */
  created: boolean;
  expiresAt: number;
}

/** Everything a page needs when it loads. Deliberately no account details. */
export interface PageState {
  unlocked: boolean;
  prompt: PendingPrompt | null;
  /** What the user has not been told yet, or has to unlock for. */
  lockedNotice: LockedNotice | null;
}

export type CaptureResult =
  | { status: "unchanged" | "ignored" }
  | { status: "drafted"; prompt: PendingPrompt }
  /** Nothing new was kept. The notice is null if this site was told before. */
  | { status: "locked"; notice: LockedNotice | null };

export type SaveResult = "synced" | "pending" | "conflict";

export interface ExtensionStatus {
  state: "NOT_CONFIGURED" | "SIGNED_OUT" | "LOCKED" | "UNLOCKED";
  email?: string;
  conflictCount: number;
  /** Saved here but not yet accepted by the server. */
  pendingCount: number;
  lastSync: { at: number; ok: boolean } | null;
  /** A page asked for the popup, so return there once unlocked. */
  openedFromPage?: boolean;
}

export interface LoginListItem extends MatchSummary {
  website: string;
  onThisSite: boolean;
  favorite: boolean;
}

export type ExtensionResponse<T = unknown> =
  { ok: true; data: T } | { ok: false; error: string; code: ErrorCode };

/** Name of the connection a page keeps open while a login is being typed. */
export const SUBMIT_PORT = "kryvex-submit";

/** Messages the worker sends to pages. */
export type PageMessage =
  | { type: "KRYVEX_SESSION_STATE"; unlocked: boolean }
  | { type: "KRYVEX_PAGE_URL" };

/**
 * The data in the worker's answer, or an ExtensionError. After Kryvex updates
 * itself, scripts already running in open tabs lose their connection for
 * good; that case gets its own code so the page can ask for a refresh instead
 * of doing nothing.
 */
export function readResponse<T>(response: ExtensionResponse<T> | undefined): T {
  if (!response) {
    throw chrome.runtime?.id
      ? new ExtensionError("failed", "Kryvex did not respond. Try again.")
      : new ExtensionError(
          "extension-updated",
          "Kryvex was updated. Refresh this page to keep using it here.",
        );
  }
  if (!response.ok) throw new ExtensionError(response.code, response.error);
  return response.data;
}

/** Sends a request to the worker and returns its data. */
export async function requestWorker<T>(
  request: ContentRequest | PopupRequest,
): Promise<T> {
  let response: ExtensionResponse<T> | undefined;
  try {
    response = (await chrome.runtime.sendMessage(request)) as
      ExtensionResponse<T> | undefined;
  } catch {
    response = undefined;
  }
  return readResponse(response);
}

export function errorCode(error: unknown): ErrorCode {
  return error instanceof ExtensionError ? error.code : "failed";
}

export function errorMessage(error: unknown): string {
  return error instanceof ExtensionError
    ? error.message
    : "Something went wrong. Try again.";
}
