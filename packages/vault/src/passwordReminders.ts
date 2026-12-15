import type { ItemContent } from "@kryvex/types";
import type { DecryptedVaultItem } from "./itemCacheReducer";

export const PASSWORD_REMINDER_DAYS = 180;
const DAY_MS = 86_400_000;

function dateOnly(value: Date): string {
  return value.toISOString().slice(0, 10);
}

function enteredOn(value: unknown): string | null {
  let date: Date | null = null;
  if (value instanceof Date) date = value;
  else if (value && typeof value === "object" && "seconds" in value) {
    const seconds = (value as { seconds?: unknown }).seconds;
    if (typeof seconds === "number" && Number.isFinite(seconds))
      date = new Date(seconds * 1000);
  } else if (value && typeof value === "object" && "toDate" in value) {
    const toDate = (value as { toDate?: unknown }).toDate;
    if (typeof toDate === "function") {
      try {
        const result: unknown = toDate.call(value);
        if (result instanceof Date) date = result;
      } catch {
        return null;
      }
    }
  }
  return date && !Number.isNaN(date.getTime()) ? dateOnly(date) : null;
}

/** Called before encrypting a new or edited item on every client. */
export function withPasswordChangeDate(
  previous: ItemContent | undefined,
  next: ItemContent,
  now = new Date(),
): ItemContent {
  if ((next.type !== "login" && next.type !== "email") || !next.password)
    return next;
  const previousPassword =
    previous?.type === next.type ? previous.password : undefined;
  if (previousPassword !== undefined && previousPassword !== next.password)
    return { ...next, passwordChangedOn: dateOnly(now) };
  if (previousPassword === undefined && !next.passwordChangedOn)
    return { ...next, passwordChangedOn: dateOnly(now) };
  return next;
}

/** A date-only comparison avoids device timezone differences at the boundary. */
export function isPasswordReminderDue(
  item: DecryptedVaultItem,
  now = new Date(),
): boolean {
  if (item.deleted || item.decryptFailed) return false;
  const content = item.content;
  if (
    (content.type !== "login" && content.type !== "email") ||
    !content.password
  )
    return false;
  const changedOn = content.passwordChangedOn ?? enteredOn(item.createdAt);
  if (!changedOn) return false;
  const changedAt = Date.parse(`${changedOn}T00:00:00.000Z`);
  const today = Date.parse(`${dateOnly(now)}T00:00:00.000Z`);
  return (
    Number.isFinite(changedAt) &&
    today - changedAt >= PASSWORD_REMINDER_DAYS * DAY_MS
  );
}
