import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import VaultLayout from "./layout";
import { useVault } from "@/providers/VaultProvider";

const replace = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace, push: vi.fn() }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("@/providers/VaultProvider", () => ({
  useVault: vi.fn(),
}));

vi.mock("@kryvex/firebase", () => ({
  initializeKryvexFirebase: () => ({ firestore: {} }),
  subscribeUserProfileDocument: () => () => undefined,
}));

vi.mock("@/hooks/useSidebarLayout", () => ({
  useSidebarLayout: () => ({
    layout: { version: 1, links: [], groups: [] },
    revision: 0,
    loading: false,
    error: null,
    save: vi.fn(),
  }),
}));

const mockedUseVault = vi.mocked(useVault);

function mockVault(overrides: Partial<ReturnType<typeof useVault>> = {}) {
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
    ...overrides,
  });
}

describe("VaultLayout", () => {
  beforeEach(() => {
    replace.mockReset();
    window.history.replaceState(null, "", "/");
  });

  it("redirects to /sign-in when SIGNED_OUT", () => {
    mockVault({ state: { status: "SIGNED_OUT" } });
    render(
      <VaultLayout>
        <p>content</p>
      </VaultLayout>,
    );
    expect(replace).toHaveBeenCalledWith("/sign-in");
  });

  it("carries the current page as next when the session ended", () => {
    window.history.replaceState(null, "", "/item/abc?x=1");
    mockVault({ state: { status: "SIGNED_OUT" } });
    render(
      <VaultLayout>
        <p>content</p>
      </VaultLayout>,
    );
    expect(replace).toHaveBeenCalledWith("/sign-in?next=%2Fitem%2Fabc%3Fx%3D1");
  });

  it("drops next after an explicit Log Out", () => {
    window.history.replaceState(null, "", "/settings");
    mockVault({ state: { status: "SIGNED_OUT" }, signedOutExplicitly: true });
    render(
      <VaultLayout>
        <p>content</p>
      </VaultLayout>,
    );
    expect(replace).toHaveBeenCalledWith("/sign-in");
  });

  it("waits without redirecting while the session is INITIALIZING", () => {
    mockVault({ state: { status: "INITIALIZING" } });
    render(
      <VaultLayout>
        <p>content</p>
      </VaultLayout>,
    );
    expect(replace).not.toHaveBeenCalled();
    expect(screen.queryByText("content")).not.toBeInTheDocument();
  });

  it("redirects to /unlock (with next) when AUTHENTICATED_LOCKED", () => {
    window.history.replaceState(null, "", "/generator");
    mockVault({
      state: {
        status: "AUTHENTICATED_LOCKED",
        user: { uid: "1", email: "a@b.com" },
      },
    });
    render(
      <VaultLayout>
        <p>content</p>
      </VaultLayout>,
    );
    expect(replace).toHaveBeenCalledWith("/unlock?next=%2Fgenerator");
  });

  it("renders the sidebar and children when UNLOCKED", () => {
    mockVault({
      state: {
        status: "UNLOCKED",
        user: { uid: "1", email: "a@b.com" },
        stretchedMasterKey: new Uint8Array(),
        vaultEncryptionKey: new Uint8Array(),
      },
    });
    render(
      <VaultLayout>
        <p>vault content</p>
      </VaultLayout>,
    );
    expect(replace).not.toHaveBeenCalled();
    expect(screen.getByText("vault content")).toBeInTheDocument();
    expect(screen.getByText("All Items")).toBeInTheDocument();
    expect(screen.getByText("Lock Vault")).toBeInTheDocument();
    const tabs = screen.getByRole("navigation", { name: "Primary" });
    expect(tabs).toHaveTextContent(/Vault.*Generator.*Settings.*More/);
    expect(screen.getByRole("link", { name: "Vault" })).toHaveAttribute(
      "aria-current",
      "page",
    );
  });

  it("does not render children while UNLOCKING", () => {
    mockVault({
      state: {
        status: "UNLOCKING",
        user: { uid: "1", email: "a@b.com" },
      },
    });
    render(
      <VaultLayout>
        <p>vault content</p>
      </VaultLayout>,
    );
    expect(replace).not.toHaveBeenCalled();
    expect(screen.queryByText("vault content")).not.toBeInTheDocument();
  });
});
