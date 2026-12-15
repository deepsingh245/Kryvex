import { describe, expect, it } from "vitest";
import { userProfileSettingsSchema } from "./userProfile";

function validSettings(overrides: Record<string, unknown> = {}) {
  return {
    autoLockMinutes: 5,
    clipboardClearSeconds: 30,
    biometricUnlockEnabled: false,
    ...overrides,
  };
}

describe("userProfileSettingsSchema", () => {
  it("accepts valid settings", () => {
    expect(userProfileSettingsSchema.safeParse(validSettings()).success).toBe(
      true,
    );
  });

  it("rejects a non-positive autoLockMinutes", () => {
    expect(
      userProfileSettingsSchema.safeParse(validSettings({ autoLockMinutes: 0 }))
        .success,
    ).toBe(false);
  });

  it("rejects a non-positive clipboardClearSeconds", () => {
    expect(
      userProfileSettingsSchema.safeParse(
        validSettings({ clipboardClearSeconds: -1 }),
      ).success,
    ).toBe(false);
  });

  it("rejects a non-boolean biometricUnlockEnabled", () => {
    expect(
      userProfileSettingsSchema.safeParse(
        validSettings({ biometricUnlockEnabled: "false" }),
      ).success,
    ).toBe(false);
  });

  it("keeps lockOnBackground and accepts profiles written without it", () => {
    const parsed = userProfileSettingsSchema.safeParse(
      validSettings({ lockOnBackground: false }),
    );
    expect(parsed.success && parsed.data.lockOnBackground).toBe(false);
    const legacy = userProfileSettingsSchema.safeParse(validSettings());
    expect(legacy.success && legacy.data.lockOnBackground).toBeUndefined();
  });

  it("rejects a non-boolean lockOnBackground", () => {
    expect(
      userProfileSettingsSchema.safeParse(
        validSettings({ lockOnBackground: "no" }),
      ).success,
    ).toBe(false);
  });

  it("rejects a missing field", () => {
    const settings = validSettings();
    delete (settings as { autoLockMinutes?: number }).autoLockMinutes;
    expect(userProfileSettingsSchema.safeParse(settings).success).toBe(false);
  });
});
