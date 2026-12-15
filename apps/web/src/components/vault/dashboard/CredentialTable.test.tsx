import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { DecryptedVaultItem } from "@kryvex/vault";
import { CredentialTable } from "./CredentialTable";

const copyWithAutoClear = vi.fn().mockResolvedValue(undefined);
vi.mock("@kryvex/security", () => ({
  clipboard: {
    copyWithAutoClear: (...args: unknown[]) => copyWithAutoClear(...args),
  },
}));

const login = {
  id: "1",
  type: "login",
  favorite: false,
  deleted: false,
  decryptFailed: false,
  updatedAt: null,
  content: {
    type: "login",
    title: "GitHub",
    username: "alex@kryvex.dev",
    password: "hunter2-secret",
    websites: ["https://github.com/login"],
    tags: [],
    customFields: [],
  },
} as unknown as DecryptedVaultItem;

describe("CredentialTable", () => {
  it("shows title, username and host but never the password", () => {
    render(
      <CredentialTable
        items={[login]}
        selectedId={null}
        onSelect={() => {}}
        onToggleFavorite={() => {}}
      />,
    );
    expect(screen.getByText("GitHub")).toBeInTheDocument();
    expect(screen.getByText("alex@kryvex.dev")).toBeInTheDocument();
    expect(screen.getByText("github.com")).toBeInTheDocument();
    expect(screen.queryByText("hunter2-secret")).not.toBeInTheDocument();
  });

  it("keeps item actions in the menu without rendering the password", () => {
    const onSelect = vi.fn();
    const onToggleFavorite = vi.fn();
    const onTogglePin = vi.fn();
    render(
      <CredentialTable
        items={[login]}
        selectedId={null}
        onSelect={onSelect}
        onToggleFavorite={onToggleFavorite}
        onTogglePin={onTogglePin}
        clipboardClearSeconds={10}
      />,
    );

    fireEvent.click(screen.getByText("GitHub"));
    expect(onSelect).toHaveBeenCalledWith("1");

    expect(
      screen.queryByRole("button", { name: "Favorite" }),
    ).not.toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("button", { name: "More actions for GitHub" }),
    );
    const menu = screen.getByRole("menu", { name: "Actions for GitHub" });
    fireEvent.click(
      within(menu).getByRole("menuitem", { name: "Copy password" }),
    );
    expect(copyWithAutoClear).toHaveBeenCalledWith(
      expect.anything(),
      "hunter2-secret",
      10_000,
    );
    // Copying must not also select the row.
    expect(onSelect).toHaveBeenCalledTimes(1);

    expect(screen.queryByText("hunter2-secret")).not.toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("button", { name: "More actions for GitHub" }),
    );
    fireEvent.click(screen.getByRole("menuitem", { name: "Pin to top" }));
    expect(onTogglePin).toHaveBeenCalledWith("1");
    fireEvent.click(
      screen.getByRole("button", { name: "More actions for GitHub" }),
    );
    fireEvent.click(screen.getByRole("menuitem", { name: "Favorite" }));
    expect(onToggleFavorite).toHaveBeenCalledWith("1");
  });

  it("sends Delete from the menu to the confirmation owner", () => {
    const onRequestDelete = vi.fn();
    render(
      <CredentialTable
        items={[login]}
        selectedId={null}
        onSelect={() => {}}
        onToggleFavorite={() => {}}
        onRequestDelete={onRequestDelete}
      />,
    );
    fireEvent.click(
      screen.getByRole("button", { name: "More actions for GitHub" }),
    );
    fireEvent.click(screen.getByRole("menuitem", { name: "Delete" }));
    expect(onRequestDelete).toHaveBeenCalledWith("1");
  });
});
