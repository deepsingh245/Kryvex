import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { DateField } from "./DateField";

describe("DateField", () => {
  it("accepts a typed valid date and ignores an invalid date", () => {
    const onChange = vi.fn();
    render(<DateField label="Last changed" value="" onChange={onChange} />);
    const input = screen.getByRole("textbox", { name: "Last changed" });
    fireEvent.change(input, { target: { value: "2025-02-30" } });
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.change(input, { target: { value: "2025-02-28" } });
    expect(onChange).toHaveBeenCalledWith("2025-02-28");
  });

  it("selects a date from the themed calendar", () => {
    const onChange = vi.fn();
    render(
      <DateField label="Last changed" value="2025-01-01" onChange={onChange} />,
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Choose last changed" }),
    );
    expect(
      screen.getByRole("dialog", { name: "Last changed calendar" }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "2025-01-15" }));
    expect(onChange).toHaveBeenCalledWith("2025-01-15");
  });
});
