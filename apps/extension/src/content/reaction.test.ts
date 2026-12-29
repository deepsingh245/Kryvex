import { describe, expect, it } from "vitest";
import { toneOf } from "./reaction";

describe("toneOf", () => {
  it.each([
    ["good", "Password updated"],
    ["good", "Successfully saved!"],
    ["good", "Account created"],
    ["good", "Logged in successfully. Redirecting…"],
    ["bad", "Wrong password"],
    ["bad", "Error, please try again..."],
    ["bad", "Password must be changed"],
    ["bad", "Your password was not updated"],
    ["bad", "Password couldn’t be saved"],
    ["bad", "We were unable to save your changes"],
    ["bad", "This email is already registered"],
    ["mixed", "Password changed. If this wasn’t you, contact us."],
    ["mixed", "An account with this email has already been created"],
    ["busy", "Signing you in"],
    ["busy", "Einen Moment…"],
    ["plain", "Check your inbox"],
    ["plain", "Falsches Passwort"],
  ])("hears %s news in “%s”", (tone, text) => {
    expect(toneOf(text)).toBe(tone);
  });
});
