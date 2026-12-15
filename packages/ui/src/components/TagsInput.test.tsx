import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { TagsInput } from "./TagsInput";

describe("TagsInput suggestions", () => {
  it("filters existing tags and lets users select one", () => {
    const onChange = vi.fn();
    render(
      <TagsInput
        label="Tags"
        values={["work"]}
        suggestions={["work", "kryvex", "personal"]}
        onChange={onChange}
      />,
    );
    const input = screen.getByRole("combobox", { name: "Tags" });
    fireEvent.focus(input);
    expect(
      screen.queryByRole("option", { name: "work" }),
    ).not.toBeInTheDocument();
    fireEvent.change(input, { target: { value: "kry" } });
    expect(screen.getByRole("option", { name: "kryvex" })).toBeInTheDocument();
    expect(
      screen.queryByRole("option", { name: "personal" }),
    ).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("option", { name: "kryvex" }));
    expect(onChange).toHaveBeenCalledWith(["work", "kryvex"]);
  });

  it("still creates a new tag with Enter", () => {
    const onChange = vi.fn();
    render(
      <TagsInput
        label="Tags"
        values={[]}
        suggestions={["kryvex"]}
        onChange={onChange}
      />,
    );
    const input = screen.getByRole("combobox", { name: "Tags" });
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: "new tag" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onChange).toHaveBeenCalledWith(["new tag"]);
  });
});
