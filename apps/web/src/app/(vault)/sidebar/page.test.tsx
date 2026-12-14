import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import CustomizeSidebarPage from "./page";

const { save, existingTags } = vi.hoisted(() => ({
  save: vi.fn().mockResolvedValue(undefined),
  existingTags: { values: [] as string[] },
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
  newItemId: (() => {
    let id = 0;
    return () => `id-${++id}`;
  })(),
  useVaultItems: () => ({
    items: existingTags.values.map((tag) => ({
      deleted: false,
      decryptFailed: false,
      content: { tags: [tag] },
    })),
  }),
}));

describe("CustomizeSidebarPage", () => {
  beforeEach(() => {
    existingTags.values = [];
    save.mockClear();
  });

  it("saves a named group with a new tag link", async () => {
    render(<CustomizeSidebarPage />);
    fireEvent.change(screen.getByLabelText("New group name"), {
      target: { value: "Work" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add group" }));
    expect(
      screen.getByRole("button", { name: "Drag Work group" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Quick access" }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Place links in" }));
    fireEvent.click(screen.getByRole("option", { name: "Work" }));
    fireEvent.change(screen.getByLabelText("Tag to add"), {
      target: { value: "kryvex" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add tag" }));
    fireEvent.click(screen.getByRole("button", { name: "Save sidebar" }));
    await waitFor(() =>
      expect(save).toHaveBeenCalledWith(
        {
          version: 1,
          links: [],
          groups: [
            {
              id: "id-1",
              name: "Work",
              links: [{ id: "id-2", kind: "tag", value: "kryvex" }],
            },
          ],
        },
        0,
      ),
    );
  });

  it("shows existing tags in a themed dropdown", () => {
    existingTags.values = ["kryvex", "personal"];
    render(<CustomizeSidebarPage />);
    fireEvent.focus(screen.getByRole("combobox", { name: "Tag to add" }));
    expect(screen.getByRole("listbox")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("option", { name: "kryvex" }));
    expect(screen.getByRole("combobox", { name: "Tag to add" })).toHaveValue(
      "kryvex",
    );
  });
});
