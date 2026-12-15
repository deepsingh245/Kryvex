import { describe, expect, it } from "vitest";
import type { SidebarLayout } from "@kryvex/vault";
import { moveSidebarGroup, moveSidebarLink } from "./sidebarDnd";

const layout: SidebarLayout = {
  version: 1,
  links: [
    { id: "a", kind: "tag", value: "a" },
    { id: "b", kind: "tag", value: "b" },
    { id: "c", kind: "tag", value: "c" },
  ],
  groups: [
    { id: "g1", name: "First", links: [{ id: "d", kind: "tag", value: "d" }] },
    { id: "g2", name: "Second", links: [] },
  ],
};

describe("sidebar drag order", () => {
  it("reorders links in one section", () => {
    const next = moveSidebarLink(layout, "a", { kind: "link", linkId: "c" });
    expect(next.links.map((link) => link.id)).toEqual(["b", "c", "a"]);
    expect(layout.links.map((link) => link.id)).toEqual(["a", "b", "c"]);
  });

  it("moves a link into another group, including an empty group", () => {
    const next = moveSidebarLink(layout, "b", { kind: "zone", groupId: "g2" });
    expect(next.links.map((link) => link.id)).toEqual(["a", "c"]);
    expect(next.groups[1]?.links.map((link) => link.id)).toEqual(["b"]);
  });

  it("reorders groups", () => {
    expect(
      moveSidebarGroup(layout, "g1", "g2").groups.map((group) => group.id),
    ).toEqual(["g2", "g1"]);
  });
});
