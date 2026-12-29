/**
 * Runtime validation for every message the worker accepts. Requests are split
 * by sender: a web page's content script can never issue a popup request and
 * the popup never needs a page request (see background.ts).
 */
import { z } from "zod";

const url = z
  .string()
  .max(4096)
  .url()
  .regex(/^https?:\/\//i);
const id = z.string().min(1).max(256);
const username = z.string().max(1024);
const password = z.string().min(1).max(4096);
const captureKind = z.enum(["signin", "signup", "password-change"]);

export const contentRequestSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("GET_PAGE_STATE"), url }),
  z.object({ type: z.literal("LIST_MATCHES"), url }),
  z.object({
    type: z.literal("GET_CREDENTIAL"),
    url,
    itemId: id,
    grant: id,
    /** Least privilege: a username step never receives the password. */
    part: z.enum(["login", "username", "password"]),
  }),
  z.object({
    type: z.literal("CAPTURE_CREDENTIAL"),
    url,
    username,
    password,
    /** Only compared in memory, to tell which saved login is changing. */
    currentPassword: password.optional(),
    kind: captureKind,
    /** Kryvex has just put this password in the form; nothing was sent yet. */
    created: z.boolean().optional(),
  }),
  z.object({ type: z.literal("LOCKED_SUBMIT"), url, kind: captureKind }),
  z.object({ type: z.literal("LOCKED_NOTICE_SHOWN"), url }),
  z.object({
    type: z.literal("REMEMBER_USERNAME"),
    url,
    username: username.min(1),
  }),
  z.object({
    type: z.literal("SUGGEST_PASSWORD"),
    url,
    maxLength: z.number().int().min(1).max(100_000).optional(),
    symbols: z.boolean(),
  }),
  z.object({ type: z.literal("EDIT_DRAFT"), url, draftId: id, username }),
  z.object({
    type: z.literal("COMMIT_DRAFT"),
    url,
    draftId: id,
    action: z.enum(["save", "update"]),
    targetItemId: id.optional(),
  }),
  z.object({ type: z.literal("DISMISS_DRAFT"), url, draftId: id }),
  z.object({ type: z.literal("NEVER_SAVE"), url, draftId: id }),
  z.object({ type: z.literal("OPEN_POPUP"), url }),
  z.object({
    type: z.literal("PULL_CONFLICT"),
    url,
    conflictId: id.optional(),
  }),
  z.object({ type: z.literal("CONFLICT_RESOLVED"), url, conflictId: id }),
]);

export const popupRequestSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("GET_STATUS") }),
  z.object({
    type: z.literal("SIGN_IN"),
    email: z.string().email().max(320),
    masterPassword: password,
  }),
  z.object({ type: z.literal("UNLOCK"), masterPassword: password }),
  z.object({ type: z.literal("LOCK") }),
  z.object({
    type: z.literal("SIGN_OUT"),
    /** The user confirmed losing logins that have not reached the server. */
    discardUnsynced: z.boolean(),
  }),
  z.object({ type: z.literal("SYNC_NOW") }),
  z.object({
    type: z.literal("LIST_LOGINS"),
    siteUrl: url.optional(),
  }),
  z.object({
    type: z.literal("GET_LOGIN_FIELD"),
    itemId: id,
    field: z.enum(["username", "password"]),
  }),
  z.object({ type: z.literal("CLIPBOARD_WRITTEN") }),
  z.object({ type: z.literal("LIST_NEVER_SITES") }),
  z.object({
    type: z.literal("REMOVE_NEVER_SITE"),
    hostname: z.string().min(1).max(255),
  }),
  z.object({ type: z.literal("OPEN_CONFLICTS") }),
]);

export type ContentRequest = z.infer<typeof contentRequestSchema>;
export type PopupRequest = z.infer<typeof popupRequestSchema>;
