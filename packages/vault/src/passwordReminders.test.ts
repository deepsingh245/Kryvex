import { describe, expect, it } from "vitest";
import type { LoginContent } from "@kryvex/types";
import type { DecryptedVaultItem } from "./itemCacheReducer";
import {
  isPasswordReminderDue,
  withPasswordChangeDate,
} from "./passwordReminders";

const loginContent: LoginContent = {
  type: "login",
  title: "Example",
  tags: [],
  customFields: [],
  username: "alice",
  password: "secret",
  websites: [],
};

const login = {
  id: "one",
  type: "login",
  deleted: false,
  decryptFailed: false,
  createdAt: { toDate: () => new Date("2025-01-01T00:00:00Z") },
  content: loginContent,
} as unknown as DecryptedVaultItem;

describe("password reminders", () => {
  it("stamps new passwords and only resets the date when the password changes", () => {
    const now = new Date("2026-06-30T10:00:00Z");
    const first = withPasswordChangeDate(
      undefined,
      loginContent,
      now,
    ) as LoginContent;
    expect(first).toMatchObject({ passwordChangedOn: "2026-06-30" });
    expect(
      withPasswordChangeDate(
        first,
        { ...first, title: "Renamed", passwordChangedOn: "2025-01-01" },
        now,
      ),
    ).toMatchObject({ passwordChangedOn: "2025-01-01" });
    expect(
      withPasswordChangeDate(
        first,
        { ...first, password: "different", passwordChangedOn: "2025-01-01" },
        now,
      ),
    ).toMatchObject({ passwordChangedOn: "2026-06-30" });
  });

  it("is due at 180 calendar days and uses createdAt for legacy items", () => {
    expect(isPasswordReminderDue(login, new Date("2025-06-29T23:00:00Z"))).toBe(
      false,
    );
    expect(isPasswordReminderDue(login, new Date("2025-06-30T01:00:00Z"))).toBe(
      true,
    );
    expect(
      isPasswordReminderDue(
        { ...login, createdAt: { seconds: 1735689600 } } as DecryptedVaultItem,
        new Date("2025-06-30T01:00:00Z"),
      ),
    ).toBe(true);
  });

  it("excludes deleted, unreadable, and passwordless items", () => {
    const now = new Date("2026-01-01T00:00:00Z");
    expect(isPasswordReminderDue({ ...login, deleted: true }, now)).toBe(false);
    expect(
      isPasswordReminderDue(
        { ...login, decryptFailed: true } as DecryptedVaultItem,
        now,
      ),
    ).toBe(false);
    expect(
      isPasswordReminderDue(
        {
          ...login,
          content: { ...loginContent, password: "" },
        } as DecryptedVaultItem,
        now,
      ),
    ).toBe(false);
  });
});
