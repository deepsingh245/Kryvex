import { describe, expect, it } from "vitest";
import {
  decideCapture,
  mergeCapturedLogin,
  type CapturedLogin,
  type SavedLogin,
} from "./captureDecision";

const captured = (values: Partial<CapturedLogin>): CapturedLogin => ({
  username: "me@shop.test",
  password: "new-password",
  kind: "signin",
  ...values,
});
const saved = (id: string, username: string, password: string): SavedLogin => ({
  id,
  username,
  password,
});

describe("decideCapture", () => {
  it("saves a login for a site or account it has not seen", () => {
    expect(decideCapture(captured({}), [])).toEqual({
      mode: "save",
      candidateIds: [],
    });
    expect(
      decideCapture(captured({}), [saved("a", "other@shop.test", "x")]).mode,
    ).toBe("save");
  });

  it("stays silent when nothing changed, ignoring case in email addresses", () => {
    expect(
      decideCapture(captured({ username: "ME@Shop.test" }), [
        saved("a", "me@shop.test", "new-password"),
      ]).mode,
    ).toBe("unchanged");
  });

  it("updates exactly the account that signed in", () => {
    expect(
      decideCapture(captured({}), [
        saved("a", "other@shop.test", "x"),
        saved("b", "me@shop.test", "old"),
      ]),
    ).toEqual({ mode: "update", candidateIds: ["b"] });
  });

  it("asks which one when the same account is saved twice", () => {
    expect(
      decideCapture(captured({}), [
        saved("a", "me@shop.test", "one"),
        saved("b", "me@shop.test", "two"),
      ]),
    ).toEqual({ mode: "choose", candidateIds: ["a", "b"] });
  });

  it("finds the account of a password change by its old password", () => {
    const change = captured({
      username: "",
      kind: "password-change",
      currentPassword: "two",
    });
    const site = [saved("a", "a@shop.test", "one"), saved("b", "b", "two")];
    expect(decideCapture(change, site)).toEqual({
      mode: "update",
      candidateIds: ["b"],
    });
    // An unknown old password is no reason to guess.
    expect(decideCapture({ ...change, currentPassword: "typo" }, site)).toEqual(
      { mode: "choose", candidateIds: ["a", "b"] },
    );
  });

  it("does not offer to save a known password just because the username is missing", () => {
    expect(
      decideCapture(captured({ username: "" }), [
        saved("a", "a@shop.test", "x"),
        saved("b", "b@shop.test", "new-password"),
      ]).mode,
    ).toBe("unchanged");
  });

  it("completes a login saved earlier without a username", () => {
    expect(
      decideCapture(captured({}), [saved("a", " ", "new-password")]),
    ).toEqual({ mode: "update", candidateIds: ["a"] });
  });
});

describe("mergeCapturedLogin", () => {
  const existing = {
    type: "login" as const,
    title: "Personal account",
    username: "saved@example.com",
    password: "old-password",
    websites: ["https://accounts.example.com"],
    notes: "Kept locally",
    customFields: [
      {
        id: "field-1",
        label: "Account",
        type: "text" as const,
        value: "primary",
      },
    ],
    tags: ["important"],
  };

  it("updates credentials without discarding existing metadata", () => {
    expect(
      mergeCapturedLogin(existing, {
        ...existing,
        title: "accounts.example.com",
        username: "new@example.com",
        password: "new-password",
        notes: "",
        tags: [],
      }),
    ).toEqual({
      ...existing,
      username: "new@example.com",
      password: "new-password",
      passwordChangedOn: new Date().toISOString().slice(0, 10),
    });
  });

  it("keeps the stored username for password-change forms without one", () => {
    expect(
      mergeCapturedLogin(existing, {
        ...existing,
        username: "",
        password: "new-password",
      }).username,
    ).toBe("saved@example.com");
  });
});
