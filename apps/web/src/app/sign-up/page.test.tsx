import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { LockState } from "@kryvex/vault";
import SignUpPage from "./page";
import { useVault } from "@/providers/VaultProvider";

const push = vi.fn();
const replace = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace, back: vi.fn() }),
}));

vi.mock("@/providers/VaultProvider", () => ({
  useVault: vi.fn(),
}));

const mockedUseVault = vi.mocked(useVault);

const STRONG_PASSWORD = "Correct-Horse9-Battery";

const USER = { uid: "1", email: "a@b.com" };
const UNLOCKED: LockState = {
  status: "UNLOCKED",
  user: USER,
  stretchedMasterKey: new Uint8Array(),
  vaultEncryptionKey: new Uint8Array(),
};

function mockVault(state: LockState, signUp = vi.fn()) {
  mockedUseVault.mockReturnValue({
    state,
    signUp,
    signIn: vi.fn(),
    unlock: vi.fn(),
    lock: vi.fn(),
    recoverVault: vi.fn(),
    settings: undefined,
    updateSettings: vi.fn(),
    signOut: vi.fn(),
    unlockWithBiometric: vi.fn(),
    enableBiometric: vi.fn(),
    disableBiometric: vi.fn(),
    signedOutExplicitly: false,
    prefetchKdfParams: vi.fn(),
  });
}

function typePassword(labelText: string, value: string) {
  fireEvent.change(screen.getByLabelText(labelText), {
    target: { value },
  });
}

function submitValidForm() {
  fireEvent.change(screen.getByLabelText("Email"), {
    target: { value: "a@b.com" },
  });
  typePassword("Master password", STRONG_PASSWORD);
  typePassword("Confirm password", STRONG_PASSWORD);
  fireEvent.click(screen.getByRole("button", { name: "Continue" }));
}

describe("SignUpPage", () => {
  beforeEach(() => {
    replace.mockClear();
  });

  it("sends an unlocked session straight to the vault", () => {
    mockVault(UNLOCKED);
    render(<SignUpPage />);
    expect(replace).toHaveBeenCalledWith("/");
  });

  it("sends a signed-in but locked session to unlock", () => {
    mockVault({ status: "AUTHENTICATED_LOCKED", user: USER });
    render(<SignUpPage />);
    expect(replace).toHaveBeenCalledWith("/unlock");
  });

  it("keeps the Emergency Kit when sign-up unlocks the vault mid-flow", async () => {
    let finishSignUp!: (value: { recoveryKey: string }) => void;
    const signUp = vi.fn(
      () =>
        new Promise<{ recoveryKey: string }>((resolve) => {
          finishSignUp = resolve;
        }),
    );
    mockVault({ status: "SIGNED_OUT" }, signUp);
    const { rerender } = render(<SignUpPage />);

    submitValidForm();
    await waitFor(() => expect(signUp).toHaveBeenCalled());

    // The auth listener unlocks the vault before signUp() resolves.
    mockVault({ status: "AUTHENTICATED_LOCKED", user: USER }, signUp);
    rerender(<SignUpPage />);
    mockVault(UNLOCKED, signUp);
    rerender(<SignUpPage />);
    finishSignUp({ recoveryKey: "recovery-key-123" });

    expect(
      await screen.findByRole("heading", { name: "Your Emergency Kit" }),
    ).toBeInTheDocument();
    expect(replace).not.toHaveBeenCalled();
  });

  it("keeps the error visible when sign-up fails after unlocking", async () => {
    let failSignUp!: (error: Error) => void;
    const signUp = vi.fn(
      () =>
        new Promise<{ recoveryKey: string }>((_, reject) => {
          failSignUp = reject;
        }),
    );
    mockVault({ status: "SIGNED_OUT" }, signUp);
    const { rerender } = render(<SignUpPage />);

    submitValidForm();
    await waitFor(() => expect(signUp).toHaveBeenCalled());

    mockVault(UNLOCKED, signUp);
    rerender(<SignUpPage />);
    failSignUp(new Error("Could not save your vault."));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Could not save your vault.",
    );
    expect(replace).not.toHaveBeenCalled();
  });

  it("shows the Create Master Password heading and fields", () => {
    mockedUseVault.mockReturnValue({
      state: { status: "SIGNED_OUT" },
      signUp: vi.fn(),
      signIn: vi.fn(),
      unlock: vi.fn(),
      lock: vi.fn(),
      recoverVault: vi.fn(),
      settings: undefined,
      updateSettings: vi.fn(),
      signOut: vi.fn(),
      unlockWithBiometric: vi.fn(),
      enableBiometric: vi.fn(),
      disableBiometric: vi.fn(),
      signedOutExplicitly: false,
      prefetchKdfParams: vi.fn(),
    });
    render(<SignUpPage />);
    expect(
      screen.getByRole("heading", { name: "Create Master Password" }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Email")).toBeInTheDocument();
    expect(screen.getByLabelText("Master password")).toBeInTheDocument();
    expect(screen.getByLabelText("Confirm password")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", {
        name: "One secure home for the details that run your digital life.",
      }),
    ).toBeInTheDocument();
  });

  it("updates the requirements checklist as the password is typed", () => {
    mockedUseVault.mockReturnValue({
      state: { status: "SIGNED_OUT" },
      signUp: vi.fn(),
      signIn: vi.fn(),
      unlock: vi.fn(),
      lock: vi.fn(),
      recoverVault: vi.fn(),
      settings: undefined,
      updateSettings: vi.fn(),
      signOut: vi.fn(),
      unlockWithBiometric: vi.fn(),
      enableBiometric: vi.fn(),
      disableBiometric: vi.fn(),
      signedOutExplicitly: false,
      prefetchKdfParams: vi.fn(),
    });
    render(<SignUpPage />);

    expect(
      screen.getByLabelText("At least 12 characters: not met"),
    ).toBeInTheDocument();

    typePassword("Master password", STRONG_PASSWORD);

    expect(
      screen.getByLabelText("At least 12 characters: met"),
    ).toBeInTheDocument();
    expect(
      screen.getByLabelText("Include uppercase and lowercase: met"),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Include a number: met")).toBeInTheDocument();
    expect(
      screen.getByLabelText("Include a special character: met"),
    ).toBeInTheDocument();
  });

  it("calls signUp and shows the Emergency Kit on success", async () => {
    const signUp = vi
      .fn()
      .mockResolvedValue({ recoveryKey: "recovery-key-123" });
    mockedUseVault.mockReturnValue({
      state: { status: "SIGNED_OUT" },
      signUp,
      signIn: vi.fn(),
      unlock: vi.fn(),
      lock: vi.fn(),
      recoverVault: vi.fn(),
      settings: undefined,
      updateSettings: vi.fn(),
      signOut: vi.fn(),
      unlockWithBiometric: vi.fn(),
      enableBiometric: vi.fn(),
      disableBiometric: vi.fn(),
      signedOutExplicitly: false,
      prefetchKdfParams: vi.fn(),
    });
    render(<SignUpPage />);

    fireEvent.change(screen.getByLabelText("Email"), {
      target: { value: "a@b.com" },
    });
    typePassword("Master password", STRONG_PASSWORD);
    typePassword("Confirm password", STRONG_PASSWORD);
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));

    await waitFor(() =>
      expect(signUp).toHaveBeenCalledWith("a@b.com", STRONG_PASSWORD),
    );
    expect(
      await screen.findByRole("heading", { name: "Your Emergency Kit" }),
    ).toBeInTheDocument();
  });

  it("shows an error message when signUp fails", async () => {
    const signUp = vi
      .fn()
      .mockRejectedValue(new Error("Email already in use."));
    mockedUseVault.mockReturnValue({
      state: { status: "SIGNED_OUT" },
      signUp,
      signIn: vi.fn(),
      unlock: vi.fn(),
      lock: vi.fn(),
      recoverVault: vi.fn(),
      settings: undefined,
      updateSettings: vi.fn(),
      signOut: vi.fn(),
      unlockWithBiometric: vi.fn(),
      enableBiometric: vi.fn(),
      disableBiometric: vi.fn(),
      signedOutExplicitly: false,
      prefetchKdfParams: vi.fn(),
    });
    render(<SignUpPage />);

    fireEvent.change(screen.getByLabelText("Email"), {
      target: { value: "a@b.com" },
    });
    typePassword("Master password", STRONG_PASSWORD);
    typePassword("Confirm password", STRONG_PASSWORD);
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Email already in use.",
    );
  });
});
