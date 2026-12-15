import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ImportPage from "./page";

const { createItem, currentItems } = vi.hoisted(() => ({
  createItem: vi.fn(),
  currentItems: { value: [] as Array<Record<string, unknown>> },
}));

vi.mock("@/providers/VaultProvider", () => ({
  useVault: () => ({
    state: {
      status: "UNLOCKED",
      user: { uid: "test-user" },
      vaultEncryptionKey: new Uint8Array(32),
    },
  }),
}));
vi.mock("@/hooks/useVaultItems", () => ({
  newItemId: () => "imported-item",
  useVaultItems: () => ({
    items: currentItems.value,
    loading: false,
    isOnline: true,
    conflicts: [],
    createItem,
  }),
}));
vi.mock("@/hooks/useCreateAttachment", () => ({
  useCreateAttachment: () => vi.fn(),
}));
vi.mock("@/hooks/useSidebarLayout", () => ({
  useSidebarLayout: () => ({
    layout: { version: 1, links: [], groups: [] },
    revision: 0,
    save: vi.fn(),
  }),
}));

describe("ImportPage", () => {
  beforeEach(() => {
    createItem.mockReset().mockResolvedValue("imported-item");
    currentItems.value = [];
  });

  it("previews CSV locally and confirms each selected encrypted write", async () => {
    render(<ImportPage />);
    const csv =
      "name,url,username,password\nExample,https://example.test,alice,secret";
    const file = new File([csv], "chrome.csv", { type: "text/csv" });
    Object.defineProperty(file, "text", { value: async () => csv });
    fireEvent.change(screen.getByLabelText("Import file"), {
      target: { files: [file] },
    });
    fireEvent.click(screen.getByRole("button", { name: "Preview import" }));
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: "Import 1 selected" }),
      ).toBeInTheDocument(),
    );
    expect(screen.getByText("Example")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Import 1 selected" }));
    await waitFor(() =>
      expect(createItem).toHaveBeenCalledWith(
        "login",
        expect.objectContaining({
          title: "Example",
          username: "alice",
          password: "secret",
        }),
        [],
        "imported-item",
        false,
        true,
      ),
    );
    expect(await screen.findByText("1 item imported.")).toBeInTheDocument();
  });

  it("skips a likely match unless the user selects a copy", async () => {
    currentItems.value = [
      {
        deleted: false,
        decryptFailed: false,
        content: {
          type: "login",
          title: "Example",
          username: "alice",
          password: "old",
          websites: ["https://example.test"],
          tags: [],
          customFields: [],
        },
      },
    ];
    render(<ImportPage />);
    const csv =
      "name,url,username,password\nExample,https://example.test,alice,new";
    const file = new File([csv], "chrome.csv", { type: "text/csv" });
    Object.defineProperty(file, "text", { value: async () => csv });
    fireEvent.change(screen.getByLabelText("Import file"), {
      target: { files: [file] },
    });
    fireEvent.click(screen.getByRole("button", { name: "Preview import" }));
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: "Import 0 selected" }),
      ).toBeDisabled(),
    );
    expect(screen.getByRole("checkbox")).not.toBeChecked();
  });
});
