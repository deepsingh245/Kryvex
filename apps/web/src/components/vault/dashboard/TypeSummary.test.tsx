import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { DecryptedVaultItem } from "@kryvex/vault";
import { TypeSummary } from "./TypeSummary";

const items = [
  { type: "login", favorite: true },
  { type: "login", favorite: false },
  { type: "secureNote", favorite: false },
] as DecryptedVaultItem[];

describe("TypeSummary", () => {
  it("shows all present types on All Items", () => {
    render(
      <TypeSummary items={items} typeFilter={null} favoritesOnly={false} />,
    );
    const nav = screen.getByRole("navigation", { name: "Filter by item type" });
    expect(within(nav).getAllByRole("link")).toHaveLength(4);
    expect(within(nav).getByRole("link", { name: "Login2" })).toHaveAttribute(
      "href",
      "/?type=login",
    );
    expect(
      within(nav).getByRole("link", { name: "Secure Note1" }),
    ).toBeInTheDocument();
  });

  it("limits a category view to its type and retains its sidebar view", () => {
    render(
      <TypeSummary
        items={items.slice(0, 2)}
        typeFilter="login"
        favoritesOnly={false}
        viewId="category-1"
        categoryType="login"
      />,
    );
    const nav = screen.getByRole("navigation", { name: "Filter by item type" });
    expect(within(nav).getAllByRole("link")).toHaveLength(3);
    expect(within(nav).getByRole("link", { name: "All2" })).toHaveAttribute(
      "href",
      "/?view=category-1&type=all",
    );
    expect(
      within(nav).getByRole("link", { name: "Favorites1" }),
    ).toHaveAttribute("href", "/?view=category-1&type=all&favorites=true");
  });

  it("keeps tag context when selecting an item type", () => {
    render(
      <TypeSummary
        items={items}
        typeFilter={null}
        favoritesOnly={false}
        viewId="tag-1"
      />,
    );
    const nav = screen.getByRole("navigation", { name: "Filter by item type" });
    expect(within(nav).getByRole("link", { name: "Login2" })).toHaveAttribute(
      "href",
      "/?view=tag-1&type=login",
    );
    expect(
      within(nav).getByRole("link", { name: "Secure Note1" }),
    ).toHaveAttribute("href", "/?view=tag-1&type=secureNote");
    expect(within(nav).getByRole("link", { name: "All3" })).toHaveAttribute(
      "href",
      "/?view=tag-1",
    );
  });
});
