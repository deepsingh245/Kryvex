import type { SidebarLayout, SidebarLink } from "@kryvex/vault";

export type LinkDropTarget =
  { kind: "link"; linkId: string } | { kind: "zone"; groupId: string };

function linksIn(
  layout: SidebarLayout,
  groupId: string,
): SidebarLink[] | undefined {
  return groupId === "root"
    ? layout.links
    : layout.groups.find((group) => group.id === groupId)?.links;
}

function groupForLink(
  layout: SidebarLayout,
  linkId: string,
): string | undefined {
  if (layout.links.some((link) => link.id === linkId)) return "root";
  return layout.groups.find((group) =>
    group.links.some((link) => link.id === linkId),
  )?.id;
}

export function moveSidebarLink(
  layout: SidebarLayout,
  linkId: string,
  target: LinkDropTarget,
): SidebarLayout {
  const sourceGroup = groupForLink(layout, linkId);
  const targetGroup =
    target.kind === "zone"
      ? target.groupId
      : groupForLink(layout, target.linkId);
  if (
    !sourceGroup ||
    !targetGroup ||
    (target.kind === "link" && target.linkId === linkId)
  )
    return layout;
  const sourceLinks = linksIn(layout, sourceGroup);
  const destinationLinks = linksIn(layout, targetGroup);
  if (!sourceLinks || !destinationLinks) return layout;
  const sourceIndex = sourceLinks.findIndex((link) => link.id === linkId);
  const targetIndex =
    target.kind === "zone"
      ? destinationLinks.length
      : destinationLinks.findIndex((link) => link.id === target.linkId);
  if (
    sourceIndex < 0 ||
    targetIndex < 0 ||
    (sourceGroup !== targetGroup && destinationLinks.length >= 100)
  )
    return layout;

  const next: SidebarLayout = {
    ...layout,
    links: [...layout.links],
    groups: layout.groups.map((group) => ({
      ...group,
      links: [...group.links],
    })),
  };
  const source = linksIn(next, sourceGroup)!;
  const [link] = source.splice(sourceIndex, 1);
  const destination = linksIn(next, targetGroup)!;
  destination.splice(Math.min(targetIndex, destination.length), 0, link!);
  return next;
}

export function moveSidebarGroup(
  layout: SidebarLayout,
  groupId: string,
  targetGroupId: string,
): SidebarLayout {
  if (groupId === targetGroupId) return layout;
  const sourceIndex = layout.groups.findIndex((group) => group.id === groupId);
  const targetIndex = layout.groups.findIndex(
    (group) => group.id === targetGroupId,
  );
  if (sourceIndex < 0 || targetIndex < 0) return layout;
  const groups = [...layout.groups];
  const [group] = groups.splice(sourceIndex, 1);
  groups.splice(targetIndex, 0, group!);
  return { ...layout, groups };
}
