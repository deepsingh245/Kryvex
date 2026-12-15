import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { LockState } from "@kryvex/vault";
import WelcomePage from "./page";

let lockState: LockState = { status: "SIGNED_OUT" };
vi.mock("@/providers/VaultProvider", () => ({
  useVault: () => ({ state: lockState }),
}));

describe("WelcomePage", () => {
  beforeEach(() => {
    lockState = { status: "SIGNED_OUT" };
  });

  it("shows Open vault instead of Sign in once the vault is unlocked", () => {
    lockState = {
      status: "UNLOCKED",
      user: { uid: "1", email: "a@b.com" },
      stretchedMasterKey: new Uint8Array(),
      vaultEncryptionKey: new Uint8Array(),
    };
    render(<WelcomePage />);
    expect(screen.getByRole("link", { name: "Open vault" })).toHaveAttribute(
      "href",
      "/",
    );
  });

  it("shows Unlock for a signed-in but locked session", () => {
    lockState = {
      status: "AUTHENTICATED_LOCKED",
      user: { uid: "1", email: "a@b.com" },
    };
    render(<WelcomePage />);
    expect(screen.getByRole("link", { name: "Unlock" })).toHaveAttribute(
      "href",
      "/unlock",
    );
  });

  it("shows the public marketing value proposition", () => {
    render(<WelcomePage />);
    expect(
      screen.getByRole("heading", {
        name: "The secure home for everything you need to remember.",
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Privacy is the architecture, not a setting."),
    ).toBeInTheDocument();
  });

  it("links every primary conversion action to /sign-up", () => {
    render(<WelcomePage />);
    const links = screen.getAllByRole("link", { name: /Create a free vault/i });
    expect(links.length).toBeGreaterThan(1);
    for (const link of links) expect(link).toHaveAttribute("href", "/sign-up");
  });

  it("links sign in to /sign-in", () => {
    render(<WelcomePage />);
    const links = screen.getAllByRole("link", { name: "Sign in" });
    expect(links.length).toBeGreaterThan(0);
    for (const link of links) expect(link).toHaveAttribute("href", "/sign-in");
  });
});
