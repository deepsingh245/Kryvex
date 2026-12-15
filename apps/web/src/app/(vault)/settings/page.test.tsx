import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import SettingsPage from "./page";
import { useVault } from "@/providers/VaultProvider";

const push = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push }),
}));

vi.mock("@/providers/VaultProvider", () => ({
  useVault: vi.fn(),
}));

const mockedUseVault = vi.mocked(useVault);

const UNLOCKED_STATE = {
  status: "UNLOCKED" as const,
  user: { uid: "1", email: "a@b.com" },
  stretchedMasterKey: new Uint8Array(),
  vaultEncryptionKey: new Uint8Array(),
};

function mockVault(overrides: Partial<ReturnType<typeof useVault>> = {}) {
  mockedUseVault.mockReturnValue({
    state: UNLOCKED_STATE,
    signUp: vi.fn(),
    signIn: vi.fn(),
    unlock: vi.fn(),
    lock: vi.fn(),
    recoverVault: vi.fn(),
    settings: {
      autoLockMinutes: 5,
      clipboardClearSeconds: 30,
      biometricUnlockEnabled: false,
    },
    updateSettings: vi.fn(),
    signOut: vi.fn(),
    unlockWithBiometric: vi.fn(),
    enableBiometric: vi.fn(),
    disableBiometric: vi.fn(),
    signedOutExplicitly: false,
    prefetchKdfParams: vi.fn(),
    ...overrides,
  });
}

describe("SettingsPage", () => {
  it("loads the current settings into the form", () => {
    mockVault();
    render(<SettingsPage />);
    expect(screen.getByLabelText(/lock after inactivity/i)).toHaveTextContent(
      "5 minutes",
    );
    expect(screen.getByLabelText(/clear clipboard after/i)).toHaveTextContent(
      "30 seconds",
    );
  });

  it("saves changes via updateSettings", async () => {
    const updateSettings = vi.fn().mockResolvedValue(undefined);
    mockVault({ updateSettings });
    render(<SettingsPage />);

    fireEvent.click(screen.getByLabelText(/lock after inactivity/i));
    fireEvent.click(screen.getByRole("option", { name: "1 minute" }));
    fireEvent.click(screen.getByRole("button", { name: /save/i }));

    expect(await screen.findByText("Settings saved.")).toBeInTheDocument();
    expect(updateSettings).toHaveBeenCalledWith({
      autoLockMinutes: 1,
      clipboardClearSeconds: 30,
      biometricUnlockEnabled: false,
      passwordChangeRemindersEnabled: false,
    });
  });

  it("saves the 180-day reminder opt-in", async () => {
    const updateSettings = vi.fn().mockResolvedValue(undefined);
    mockVault({ updateSettings });
    render(<SettingsPage />);
    fireEvent.click(
      screen.getByRole("switch", { name: "180-day password reminders" }),
    );
    fireEvent.click(screen.getByRole("button", { name: /save changes/i }));
    await waitFor(() =>
      expect(updateSettings).toHaveBeenCalledWith(
        expect.objectContaining({ passwordChangeRemindersEnabled: true }),
      ),
    );
  });

  it("confirms Log Out before calling the shared signOut", async () => {
    const signOut = vi.fn().mockResolvedValue(undefined);
    mockVault({ signOut });
    render(<SettingsPage />);
    fireEvent.click(screen.getByRole("button", { name: "Log Out" }));
    const dialog = screen.getByRole("dialog", { name: "Log out of Kryvex?" });
    expect(signOut).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole("button", { name: "Log out" }));
    await waitFor(() => expect(signOut).toHaveBeenCalledTimes(1));
  });

  it("switches tabs to show security and appearance settings", () => {
    const lock = vi.fn();
    mockVault({ lock });
    render(<SettingsPage />);
    fireEvent.click(screen.getByRole("tab", { name: "Security" }));
    expect(
      screen.getByRole("switch", { name: "Biometric unlock" }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Lock" }));
    expect(lock).toHaveBeenCalledWith("manual");
    fireEvent.click(screen.getByRole("tab", { name: "Appearance" }));
    expect(screen.getByRole("group", { name: "Theme" })).toBeInTheDocument();
  });

  it("toggles lock-when-leaving-the-app and saves it immediately", async () => {
    const updateSettings = vi.fn().mockResolvedValue(undefined);
    mockVault({ updateSettings });
    render(<SettingsPage />);
    fireEvent.click(screen.getByRole("tab", { name: "Security" }));
    const toggle = screen.getByRole("switch", {
      name: "Lock when leaving the app",
    });
    expect(toggle).toHaveAttribute("aria-checked", "true");
    fireEvent.click(toggle);
    await waitFor(() =>
      expect(updateSettings).toHaveBeenCalledWith({ lockOnBackground: false }),
    );
    expect(toggle).toHaveAttribute("aria-checked", "false");
  });

  it("reverts the lock-when-leaving toggle if saving fails", async () => {
    const updateSettings = vi.fn().mockRejectedValue(new Error("offline"));
    mockVault({ updateSettings });
    render(<SettingsPage />);
    fireEvent.click(screen.getByRole("tab", { name: "Security" }));
    const toggle = screen.getByRole("switch", {
      name: "Lock when leaving the app",
    });
    fireEvent.click(toggle);
    expect(
      await screen.findByText("Couldn't save that setting. Please try again."),
    ).toBeInTheDocument();
    expect(toggle).toHaveAttribute("aria-checked", "true");
  });

  it("shows an error when saving fails", async () => {
    const updateSettings = vi.fn().mockRejectedValue(new Error("boom"));
    mockVault({ updateSettings });
    render(<SettingsPage />);

    fireEvent.click(screen.getByRole("button", { name: /save/i }));

    expect(await screen.findByText("boom")).toBeInTheDocument();
  });
});
