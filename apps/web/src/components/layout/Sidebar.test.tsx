import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { SidebarNav } from "./Sidebar";

vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams("view=tag"),
}));
vi.mock("@/providers/VaultProvider", () => ({
  useVault: () => ({
    state: { status: "SIGNED_OUT" },
    lock: vi.fn(),
    signOut: vi.fn(),
  }),
}));
vi.mock("@/hooks/useSidebarLayout", () => ({
  useSidebarLayout: () => ({
    layout: {
      version: 1,
      links: [{ id: "category", kind: "category", value: "login" }],
      groups: [
        {
          id: "work",
          name: "Work",
          links: [{ id: "tag", kind: "tag", value: "kryvex" }],
        },
      ],
    },
  }),
}));

describe("SidebarNav", () => {
  it("shows category and tag links inside saved groups", () => {
    render(<SidebarNav />);
    expect(screen.getByRole("link", { name: "Logins" })).toHaveAttribute(
      "href",
      "/?view=category",
    );
    expect(screen.getByText("Work")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "kryvex" })).toHaveAttribute(
      "href",
      "/?view=tag",
    );
    expect(
      screen.getByRole("button", { name: "Edit sidebar" }),
    ).toBeInTheDocument();
  });
});
