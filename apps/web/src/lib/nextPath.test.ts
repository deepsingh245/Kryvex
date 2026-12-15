import { describe, expect, it } from "vitest";
import { safeNextPath, withNextParam } from "./nextPath";

describe("safeNextPath", () => {
  it("keeps same-origin paths with query and hash", () => {
    expect(safeNextPath("/settings")).toBe("/settings");
    expect(safeNextPath("/?type=login")).toBe("/?type=login");
    expect(safeNextPath("/item/abc/edit#x")).toBe("/item/abc/edit#x");
  });

  it.each([
    null,
    "",
    "settings",
    "https://evil.example/",
    "//evil.example",
    "/\\evil.example",
    "\\\\evil.example",
    "javascript:alert(1)",
    "/foo\nbar",
  ])("rejects %j", (raw) => {
    expect(safeNextPath(raw)).toBeNull();
  });

  it("rejects auth pages to avoid redirect loops", () => {
    expect(safeNextPath("/sign-in")).toBeNull();
    expect(safeNextPath("/unlock?x=1")).toBeNull();
    expect(safeNextPath("/recover/confirm")).toBeNull();
  });
});

describe("withNextParam", () => {
  it("appends an encoded next for non-root paths", () => {
    expect(withNextParam("/sign-in", "/item/1?x=2")).toBe(
      "/sign-in?next=%2Fitem%2F1%3Fx%3D2",
    );
  });

  it("omits next for the root or unsafe values", () => {
    expect(withNextParam("/sign-in", "/")).toBe("/sign-in");
    expect(withNextParam("/sign-in", "//evil.example")).toBe("/sign-in");
  });
});
