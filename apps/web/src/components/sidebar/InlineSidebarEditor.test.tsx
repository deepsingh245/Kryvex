import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { InlineSidebarEditor } from "./InlineSidebarEditor";

const { save, existingTags } = vi.hoisted(() => ({
  save: vi.fn().mockResolvedValue(undefined),
  existingTags: { values: ["kryvex"] as string[] },
}));
vi.mock("@/hooks/useSidebarLayout", () => ({
  useSidebarLayout: () => ({
    layout: { version: 1, links: [], groups: [] },
    revision: 0,
    loading: false,
    error: null,
    save,
  }),
}));
vi.mock("@/hooks/useVaultItems", () => ({
  newItemId: () => "new-link",
  useVaultItems: () => ({
    items: existingTags.values.map((tag) => ({
      deleted: false,
      decryptFailed: false,
      content: { tags: [tag] },
    })),
  }),
}));

describe("inline sidebar editor", () => {
  beforeEach(() => save.mockClear());

  it("adds an existing tag shortcut and saves it immediately", async () => {
    render(<InlineSidebarEditor onDone={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Add to sidebar" }));
    fireEvent.click(screen.getByRole("button", { name: "Tag" }));
    const input = screen.getByRole("textbox", { name: "Tag name" });
    fireEvent.focus(input);
    expect(
      screen.getByRole("listbox", { name: "Existing tags" }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("option", { name: "kryvex" }));
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    await waitFor(() =>
      expect(save).toHaveBeenCalledWith(
        {
          version: 1,
          links: [{ id: "new-link", kind: "tag", value: "kryvex" }],
          groups: [],
        },
        0,
      ),
    );
  });
});
