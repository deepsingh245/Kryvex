import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import RecoverPage from "./page";
import { initializeKryvexFirebase } from "@kryvex/firebase";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@kryvex/firebase", () => ({
  initializeKryvexFirebase: vi.fn(),
  sendVaultRecoveryEmail: vi.fn(),
}));

describe("RecoverPage", () => {
  it("rejects empty and malformed email before initializing Firebase", () => {
    render(<RecoverPage />);
    const submit = screen.getByRole("button", { name: "Send recovery link" });

    fireEvent.click(submit);
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Enter a valid email address.",
    );
    expect(initializeKryvexFirebase).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText("Email"), {
      target: { value: "not-an-email" },
    });
    fireEvent.click(submit);
    expect(initializeKryvexFirebase).not.toHaveBeenCalled();
  });
});
