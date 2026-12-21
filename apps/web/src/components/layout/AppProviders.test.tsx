import { render, screen } from "@testing-library/react";
import { useEffect, type ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AppProviders } from "./AppProviders";

const nav = vi.hoisted(() => ({ pathname: "/welcome" }));
const vault = vi.hoisted(() => ({ moduleLoaded: false, mounts: 0 }));

vi.mock("next/navigation", () => ({
  usePathname: () => nav.pathname,
}));

// The factory runs only when the module is first imported, so it records
// whether the vault (Firebase + crypto) bundle was ever requested.
vi.mock("@/providers/VaultProvider", () => {
  vault.moduleLoaded = true;
  return {
    VaultProvider: ({ children }: { children: ReactNode }) => {
      useEffect(() => {
        vault.mounts += 1;
      }, []);
      return <div data-testid="vault-provider">{children}</div>;
    },
  };
});
vi.mock("@/components/layout/ThemedToaster", () => ({
  ThemedToaster: () => <div data-testid="toaster" />,
}));

describe("AppProviders", () => {
  beforeEach(() => {
    nav.pathname = "/welcome";
    vault.mounts = 0;
  });

  // Runs first: once any test imports the vault module, the flag stays set.
  it("renders /welcome without loading the vault provider", async () => {
    render(
      <AppProviders>
        <p>Marketing</p>
      </AppProviders>,
    );

    expect(screen.getByText("Marketing")).toBeInTheDocument();
    // Give a wrongly scheduled dynamic import time to resolve.
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.queryByTestId("vault-provider")).not.toBeInTheDocument();
    expect(screen.queryByTestId("toaster")).not.toBeInTheDocument();
    expect(vault.moduleLoaded).toBe(false);
  });

  it("wraps app routes in the vault provider and toaster", async () => {
    nav.pathname = "/";
    render(
      <AppProviders>
        <p>Vault</p>
      </AppProviders>,
    );

    const provider = await screen.findByTestId("vault-provider");
    expect(provider).toHaveTextContent("Vault");
    expect(await screen.findByTestId("toaster")).toBeInTheDocument();
  });

  it("keeps the vault provider mounted when returning to /welcome", async () => {
    nav.pathname = "/";
    const { rerender } = render(
      <AppProviders>
        <p>Vault</p>
      </AppProviders>,
    );
    await screen.findByTestId("vault-provider");

    nav.pathname = "/welcome";
    rerender(
      <AppProviders>
        <p>Marketing</p>
      </AppProviders>,
    );

    expect(screen.getByTestId("vault-provider")).toHaveTextContent(
      "Marketing",
    );
    expect(vault.mounts).toBe(1);
  });

  it("mounts the provider on leaving /welcome and keeps it after", async () => {
    const { rerender } = render(
      <AppProviders>
        <p>Marketing</p>
      </AppProviders>,
    );
    expect(screen.queryByTestId("vault-provider")).not.toBeInTheDocument();

    nav.pathname = "/sign-in";
    rerender(
      <AppProviders>
        <p>Sign in</p>
      </AppProviders>,
    );

    expect(await screen.findByTestId("vault-provider")).toHaveTextContent(
      "Sign in",
    );

    // Back on /welcome after entering the app: the session must survive.
    nav.pathname = "/welcome";
    rerender(
      <AppProviders>
        <p>Marketing again</p>
      </AppProviders>,
    );

    expect(screen.getByTestId("vault-provider")).toHaveTextContent(
      "Marketing again",
    );
    expect(vault.mounts).toBe(1);
  });
});
