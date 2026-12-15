import { fireEvent, render, screen } from "@testing-library/react-native";
import { ItemForm } from "./ItemForm";

describe("ItemForm", () => {
  it("lets users record an existing password's last-changed date", async () => {
    const onSubmit = jest.fn();
    await render(
      <ItemForm
        type="login"
        initialContent={{
          type: "login",
          title: "Account",
          username: "alice",
          password: "secret",
          websites: [],
          tags: [],
          customFields: [],
        }}
        onSubmit={onSubmit}
        onCancel={jest.fn()}
      />,
    );
    await fireEvent.changeText(
      screen.getByLabelText("Password last changed (optional)"),
      "2025-01-01",
    );
    await fireEvent.press(screen.getByText("Save"));
    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({ passwordChangedOn: "2025-01-01" }),
    );
  });
  it("renders the base fields plus the type's fixed fields for a login item", async () => {
    await render(
      <ItemForm type="login" onSubmit={jest.fn()} onCancel={jest.fn()} />,
    );
    expect(screen.getByLabelText("Title")).toBeTruthy();
    expect(screen.getByText("Password")).toBeTruthy();
    expect(screen.getByLabelText("Notes")).toBeTruthy();
  });

  it("submits valid content matching itemContentSchema", async () => {
    const onSubmit = jest.fn();
    await render(
      <ItemForm type="login" onSubmit={onSubmit} onCancel={jest.fn()} />,
    );

    await fireEvent.changeText(screen.getByLabelText("Title"), "My Login");
    await fireEvent.changeText(screen.getByLabelText("Password"), "hunter2");

    await fireEvent.press(screen.getByText("Save"));

    expect(onSubmit).toHaveBeenCalledTimes(1);
    const content = onSubmit.mock.calls[0]![0];
    expect(content).toMatchObject({
      type: "login",
      title: "My Login",
      password: "hunter2",
    });
  });

  it("surfaces a validation error and does not submit when a required field is missing", async () => {
    const onSubmit = jest.fn();
    await render(
      <ItemForm type="login" onSubmit={onSubmit} onCancel={jest.fn()} />,
    );
    // Title (required by itemContentSchema) is left blank.
    await fireEvent.press(screen.getByText("Save"));
    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByText("Title is required.")).toBeTruthy();
  });

  it("keeps fields it doesn't edit (attachmentId) when editing an attachment item", async () => {
    const onSubmit = jest.fn();
    await render(
      <ItemForm
        type="pdf"
        initialContent={{
          type: "pdf",
          title: "Lease",
          tags: [],
          customFields: [],
          attachmentId: "att1",
        }}
        onSubmit={onSubmit}
        onCancel={jest.fn()}
      />,
    );
    await fireEvent.changeText(screen.getByLabelText("Title"), "Lease 2026");
    await fireEvent.press(screen.getByText("Save"));
    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({ title: "Lease 2026", attachmentId: "att1" }),
    );
  });
});
