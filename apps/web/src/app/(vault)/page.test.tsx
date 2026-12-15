import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { DecryptedVaultItem } from "@kryvex/vault";
import Home from "./page";
import { useVaultItems } from "@/hooks/useVaultItems";

const searchParamsGet = vi.fn<(key: string) => string | null>(() => null);
const { reminderSettings } = vi.hoisted(() => ({
  reminderSettings: { enabled: false },
}));
vi.mock("next/navigation", () => ({
  useSearchParams: () => ({ get: searchParamsGet, toString: () => "" }),
  useRouter: () => ({ replace: vi.fn() }),
}));

vi.mock("@/providers/VaultProvider", () => ({
  useVault: () => ({
    settings: { passwordChangeRemindersEnabled: reminderSettings.enabled },
  }),
}));

vi.mock("@/hooks/useVaultItems", () => ({
  useVaultItems: vi.fn(),
}));

vi.mock("@/hooks/useSidebarLayout", () => ({
  useSidebarLayout: () => ({
    layout: {
      version: 1,
      links: [{ id: "saved-tag", kind: "tag", value: "kryvex" }],
      groups: [],
    },
    loading: false,
  }),
}));

const mockedUseVaultItems = vi.mocked(useVaultItems);

function loginItem(): DecryptedVaultItem {
  return {
    id: "item1",
    ownerId: "1",
    type: "login",
    revision: 0,
    updatedAt: null,
    createdAt: null,
    deleted: false,
    favorite: false,
    wrappedItemKey: { v: 1, alg: "AES-256-GCM", nonce: "n", ciphertext: "c" },
    encryptedData: { v: 1, alg: "AES-256-GCM", nonce: "n", ciphertext: "c" },
    attachmentRefs: [],
    decryptFailed: false,
    content: {
      type: "login",
      title: "GitHub",
      tags: [],
      customFields: [],
      username: "u",
      password: "p",
      websites: [],
    },
  };
}

function mockVaultItems(
  overrides: Partial<ReturnType<typeof useVaultItems>> = {},
) {
  mockedUseVaultItems.mockReturnValue({
    items: [],
    loading: false,
    loadError: null,
    isOnline: true,
    conflicts: [],
    createItem: vi.fn(),
    updateItem: vi.fn(),
    toggleFavorite: vi.fn(),
    togglePin: vi.fn(),
    softDeleteItem: vi.fn(),
    resolveConflict: vi.fn(),
    importExternalConflict: vi.fn(),
    ...overrides,
  });
}

function emailItem(): DecryptedVaultItem {
  return {
    id: "item2",
    ownerId: "1",
    type: "email",
    revision: 0,
    updatedAt: null,
    createdAt: null,
    deleted: false,
    favorite: false,
    wrappedItemKey: { v: 1, alg: "AES-256-GCM", nonce: "n", ciphertext: "c" },
    encryptedData: { v: 1, alg: "AES-256-GCM", nonce: "n", ciphertext: "c" },
    attachmentRefs: [],
    decryptFailed: false,
    content: {
      type: "email",
      title: "Personal email",
      tags: [],
      customFields: [],
      email: "alice@example.com",
      password: "hunter2",
    },
  };
}

// SIGNED_OUT/AUTHENTICATED_LOCKED redirect gating is exercised once in
// (vault)/layout.test.tsx — this page no longer has that logic itself.
describe("Home", () => {
  beforeEach(() => {
    reminderSettings.enabled = false;
    searchParamsGet.mockReset();
    searchParamsGet.mockImplementation(() => null);
    localStorage.clear();
  });

  it("shows due passwords only when reminders are enabled", () => {
    const oldItem = {
      ...loginItem(),
      createdAt: { toDate: () => new Date("2025-01-01T00:00:00Z") },
    };
    mockVaultItems({ items: [oldItem] });
    const { rerender } = render(<Home />);
    expect(screen.queryByText(/180-day review/)).not.toBeInTheDocument();
    reminderSettings.enabled = true;
    rerender(<Home />);
    expect(screen.getByText(/180-day review/)).toBeInTheDocument();
    expect(
      screen
        .getByText(/180-day review/)
        .closest('[role="status"]')
        ?.querySelector('a[href="/item/item1"]'),
    ).toBeTruthy();
  });

  it("keeps the chosen layout across remounts (persisted preference)", () => {
    mockVaultItems({ items: [loginItem()] });
    const { unmount } = render(<Home />);
    fireEvent.click(screen.getByRole("button", { name: "One by one" }));
    expect(localStorage.getItem("kryvex-vault-view")).toBe("list");
    unmount();

    render(<Home />);
    expect(screen.getByRole("button", { name: "One by one" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.queryByLabelText("Username")).not.toBeInTheDocument();
  });

  it("gives every All-at-once card a direct Edit link", () => {
    mockVaultItems({ items: [loginItem()] });
    render(<Home />);
    expect(screen.getByRole("link", { name: "Edit GitHub" })).toHaveAttribute(
      "href",
      "/item/item1/edit",
    );
  });

  it("shows the empty-vault message with no items", () => {
    mockVaultItems();
    render(<Home />);
    expect(screen.getByText("Your vault is empty.")).toBeInTheDocument();
    expect(screen.getByText("Your vault")).toBeInTheDocument();
  });

  it("renders decrypted items in the list", () => {
    mockVaultItems({ items: [loginItem()] });
    render(<Home />);
    expect(screen.getByText("GitHub")).toBeInTheDocument();
  });

  it("shows a conflicts banner when there are unresolved conflicts", () => {
    mockVaultItems({
      conflicts: [
        { itemId: "item1", localContent: undefined, serverContent: undefined },
      ],
    });
    render(<Home />);
    expect(screen.getByText(/sync/i)).toBeInTheDocument();
  });

  it("does not show a conflicts banner when there are none", () => {
    mockVaultItems();
    render(<Home />);
    expect(screen.queryByText(/sync conflict/i)).not.toBeInTheDocument();
  });

  it("shows a load-error banner when the item listener fails", () => {
    mockVaultItems({
      loadError:
        "Unable to sync your vault right now. Showing the last saved copy.",
    });
    render(<Home />);
    expect(
      screen.getByText(
        "Unable to sync your vault right now. Showing the last saved copy.",
      ),
    ).toBeInTheDocument();
  });

  it("does not show a load-error banner when there is none", () => {
    mockVaultItems();
    render(<Home />);
    expect(screen.queryByText(/unable to sync/i)).not.toBeInTheDocument();
  });

  it("Add menu includes new item and import", () => {
    mockVaultItems();
    render(<Home />);
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    expect(screen.getByRole("menuitem", { name: "New item" })).toHaveAttribute(
      "href",
      "/item/new",
    );
    expect(screen.getByRole("menuitem", { name: "Import" })).toHaveAttribute(
      "href",
      "/import",
    );
  });

  it("Add link carries the active category through to /item/new", () => {
    searchParamsGet.mockImplementation((key) =>
      key === "type" ? "email" : null,
    );
    mockVaultItems({ items: [emailItem()] });
    render(<Home />);
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    expect(screen.getByRole("menuitem", { name: "New item" })).toHaveAttribute(
      "href",
      "/item/new?type=email",
    );
  });

  it("opens a saved tag view across item types", () => {
    searchParamsGet.mockImplementation((key) =>
      key === "view" ? "saved-tag" : null,
    );
    const tagged = loginItem();
    if (tagged.decryptFailed) throw new Error("Test item is unreadable.");
    tagged.content.tags = ["kryvex"];
    mockVaultItems({ items: [tagged, emailItem()] });
    render(<Home />);
    expect(screen.getByText("GitHub")).toBeInTheDocument();
    expect(screen.queryByText("Personal email")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    expect(screen.getByRole("menuitem", { name: "New item" })).toHaveAttribute(
      "href",
      "/item/new?view=saved-tag",
    );
  });

  it("defaults the Email category to the dense view, showing Email/Password inline", () => {
    searchParamsGet.mockImplementation((key) =>
      key === "type" ? "email" : null,
    );
    mockVaultItems({ items: [emailItem()] });
    render(<Home />);
    expect(screen.getByLabelText("Email")).toHaveValue("alice@example.com");
    expect(screen.getByLabelText("Password")).toBeInTheDocument();
  });

  it("switches to the one-by-one list when toggled", () => {
    searchParamsGet.mockImplementation((key) =>
      key === "type" ? "email" : null,
    );
    mockVaultItems({ items: [emailItem()] });
    render(<Home />);
    fireEvent.click(screen.getByRole("button", { name: "One by one" }));
    expect(screen.queryByLabelText("Email")).not.toBeInTheDocument();
    expect(screen.getByText("Personal email")).toBeInTheDocument();
  });

  it("defaults the Login category to the dense view, showing Username/Password inline", () => {
    searchParamsGet.mockImplementation((key) =>
      key === "type" ? "login" : null,
    );
    mockVaultItems({ items: [loginItem()] });
    render(<Home />);
    expect(screen.getByLabelText("Username")).toHaveValue("u");
    expect(screen.getByLabelText("Password")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "One by one" }));
    expect(screen.queryByLabelText("Username")).not.toBeInTheDocument();
  });

  it("shows the dense view for every non-file category (e.g. Secure Notes)", () => {
    searchParamsGet.mockImplementation((key) =>
      key === "type" ? "secureNote" : null,
    );
    const noteItem = {
      ...loginItem(),
      id: "note1",
      type: "secureNote",
      decryptFailed: false,
      content: {
        type: "secureNote",
        title: "Wifi",
        tags: [],
        customFields: [],
        body: "the wifi password is hunter2",
      },
    } as DecryptedVaultItem;
    mockVaultItems({ items: [noteItem] });
    render(<Home />);
    expect(
      screen.getByRole("button", { name: "One by one" }),
    ).toBeInTheDocument();
    const note = screen.getByLabelText("Note");
    expect(note).toHaveValue("the wifi password is hunter2");
    // Masked until the user explicitly reveals it — every note is on screen.
    expect(note).toHaveAttribute("type", "password");
  });

  it("does not show the dense view toggle for the Files category", () => {
    searchParamsGet.mockImplementation((key) =>
      key === "type" ? "files" : null,
    );
    mockVaultItems({ items: [] });
    render(<Home />);
    expect(
      screen.queryByRole("button", { name: "One by one" }),
    ).not.toBeInTheDocument();
  });
});
