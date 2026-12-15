import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { DecryptedVaultItem } from "@kryvex/vault";
import { VaultDashboard } from "./VaultDashboard";

vi.mock("@/hooks/useMediaQuery", () => ({ useIsDesktopUp: () => true }));
vi.mock("@/components/layout/ThemeToggle", () => ({ ThemeToggle: () => null }));
vi.mock("./ItemDetailPane", () => ({ ItemDetailPane: () => null }));

const item = {
  id: "item1",
  type: "login",
  favorite: false,
  deleted: false,
  decryptFailed: false,
  updatedAt: null,
  content: {
    type: "login",
    title: "GitHub",
    username: "alex",
    password: "secret",
    websites: [],
    tags: [],
    customFields: [],
  },
} as unknown as DecryptedVaultItem;

function dashboard(
  items: DecryptedVaultItem[],
  onDelete: (id: string) => Promise<void>,
) {
  return (
    <VaultDashboard
      heading="Your vault"
      allItems={items}
      visible={items}
      loading={false}
      loadError={null}
      conflictCount={0}
      query=""
      onQueryChange={() => {}}
      tags={[]}
      tagFilter={undefined}
      onTagFilterChange={() => {}}
      typeFilter={null}
      favoritesOnly={false}
      addHref="/item/new"
      onToggleFavorite={() => {}}
      onDelete={onDelete}
    />
  );
}

describe("VaultDashboard delete menu", () => {
  it("confirms before deleting and keeps the dialog while the last row disappears", async () => {
    let finishDelete: (() => void) | undefined;
    const onDelete = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          finishDelete = resolve;
        }),
    );
    const { rerender } = render(dashboard([item], onDelete));

    fireEvent.click(
      screen.getByRole("button", { name: "More actions for GitHub" }),
    );
    fireEvent.click(screen.getByRole("menuitem", { name: "Delete" }));
    let dialog = screen.getByRole("dialog", { name: "Delete this item?" });
    expect(onDelete).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(onDelete).not.toHaveBeenCalled();

    fireEvent.click(
      screen.getByRole("button", { name: "More actions for GitHub" }),
    );
    fireEvent.click(screen.getByRole("menuitem", { name: "Delete" }));
    dialog = screen.getByRole("dialog", { name: "Delete this item?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Delete" }));
    expect(onDelete).toHaveBeenCalledWith("item1");

    rerender(dashboard([], onDelete));
    expect(
      screen.getByRole("dialog", { name: "Delete this item?" }),
    ).toBeInTheDocument();
    finishDelete?.();
    await waitFor(() =>
      expect(
        screen.queryByRole("dialog", { name: "Delete this item?" }),
      ).not.toBeInTheDocument(),
    );
  });
});
