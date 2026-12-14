"use client";

import { useMemo, useState } from "react";
import {
  DndContext,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  closestCenter,
  pointerWithin,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  Code2,
  CreditCard,
  Files,
  FolderClosed,
  GripVertical,
  IdCard,
  KeyRound,
  Mail,
  PanelLeft,
  Plus,
  RotateCcw,
  Save,
  Shield,
  StickyNote,
  Tag,
  Trash2,
  User,
  type LucideIcon,
} from "lucide-react";
import { Alert, Button, IconButton, Input, Select, cn } from "@kryvex/ui";
import {
  SIDEBAR_CATEGORIES,
  type SidebarLayout,
  type SidebarLink,
} from "@kryvex/vault";
import { BackLink } from "@/components/layout/BackLink";
import { PageHero } from "@/components/layout/PageHero";
import { useSidebarLayout } from "@/hooks/useSidebarLayout";
import { newItemId, useVaultItems } from "@/hooks/useVaultItems";
import { moveSidebarGroup, moveSidebarLink } from "@/lib/sidebarDnd";

const CATEGORY_DETAILS: Record<string, { label: string; icon: LucideIcon }> = {
  login: { label: "Logins", icon: KeyRound },
  email: { label: "Emails", icon: Mail },
  secureNote: { label: "Secure Notes", icon: StickyNote },
  card: { label: "Cards", icon: CreditCard },
  identity: { label: "Identities", icon: User },
  apiKey: { label: "API Keys", icon: Code2 },
  recoveryCodes: { label: "Recovery Codes", icon: Shield },
  files: { label: "Files", icon: Files },
  governmentId: { label: "Government IDs", icon: IdCard },
};

type DragData =
  { kind: "link"; linkId: string } | { kind: "group"; groupId: string };
type DropData = DragData | { kind: "zone"; groupId: string };

const sidebarCollisionDetection: CollisionDetection = (args) => {
  const active = args.active.data.current as DragData | undefined;
  const allowed = args.droppableContainers.filter((container) => {
    const target = container.data.current as DropData | undefined;
    return active?.kind === "group"
      ? target?.kind === "group"
      : target?.kind === "link" || target?.kind === "zone";
  });
  const filtered = { ...args, droppableContainers: allowed };
  const pointerHits = pointerWithin(filtered);
  if (active?.kind === "link") {
    const linkHits = pointerHits.filter((hit) =>
      allowed.some(
        (container) =>
          container.id === hit.id && container.data.current?.kind === "link",
      ),
    );
    if (linkHits.length > 0) return linkHits;
  }
  return pointerHits.length > 0 ? pointerHits : closestCenter(filtered);
};

function LinkRow({
  link,
  onRename,
  onRemove,
}: {
  link: SidebarLink;
  onRename: (name: string) => void;
  onRemove: () => void;
}) {
  const {
    setNodeRef: setDragNodeRef,
    attributes,
    listeners,
    transform,
    isDragging,
  } = useDraggable({
    id: `drag-link-${link.id}`,
    data: { kind: "link", linkId: link.id } satisfies DragData,
  });
  const droppable = useDroppable({
    id: `drop-link-${link.id}`,
    data: { kind: "link", linkId: link.id } satisfies DropData,
  });
  const detail =
    link.kind === "category" ? CATEGORY_DETAILS[link.value] : undefined;
  const Icon = detail?.icon ?? Tag;
  return (
    <div
      ref={(node) => {
        setDragNodeRef(node);
        droppable.setNodeRef(node);
      }}
      style={{
        transform: transform
          ? `translate3d(${transform.x}px, ${transform.y}px, 0)`
          : undefined,
        zIndex: isDragging ? 20 : undefined,
      }}
      className={cn(
        "relative flex min-h-14 items-center gap-2 rounded-lg border border-border bg-surface px-2.5 py-2 transition-colors",
        droppable.isOver && "border-primary bg-primary/5",
        isDragging && "shadow-lg ring-2 ring-primary/30",
      )}
    >
      <button
        type="button"
        aria-label={`Drag ${link.value}`}
        title="Drag to reorder or move to a group"
        {...attributes}
        {...listeners}
        className="flex h-10 w-9 shrink-0 cursor-grab items-center justify-center rounded-md text-text-muted hover:bg-surface-2 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring active:cursor-grabbing"
        style={{ touchAction: "none" }}
      >
        <GripVertical className="h-4.5 w-4.5" strokeWidth={1.75} />
      </button>
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary">
        <Icon className="h-4.5 w-4.5" strokeWidth={1.75} />
      </span>
      {link.kind === "tag" ? (
        <Input
          aria-label="Tag link name"
          value={link.value}
          maxLength={100}
          onChange={(event) => onRename(event.target.value)}
          className="h-9 min-w-0 flex-1 border-transparent bg-transparent px-2 shadow-none hover:border-border-strong focus-visible:bg-surface"
        />
      ) : (
        <span className="min-w-0 flex-1 truncate text-sm font-medium text-foreground">
          {detail?.label ?? link.value}
        </span>
      )}
      <IconButton
        aria-label={`Remove ${link.value} from sidebar`}
        title="Remove from sidebar"
        size="sm"
        onClick={onRemove}
        className="text-text-muted hover:bg-destructive/10 hover:text-destructive"
      >
        <Trash2 className="h-4 w-4" strokeWidth={1.75} />
      </IconButton>
    </div>
  );
}

function LinkZone({
  groupId,
  links,
  onRename,
  onRemove,
}: {
  groupId: string;
  links: SidebarLink[];
  onRename: (id: string, name: string) => void;
  onRemove: (id: string) => void;
}) {
  const { setNodeRef, isOver } = useDroppable({
    id: `zone-${groupId}`,
    data: { kind: "zone", groupId } satisfies DropData,
  });
  return (
    <div
      ref={setNodeRef}
      aria-label={`Drop links in ${groupId === "root" ? "Quick access" : "group"}`}
      className={cn(
        "flex min-h-14 flex-col gap-2 rounded-lg border border-dashed border-transparent p-1 transition-colors",
        isOver && "border-primary bg-primary/5",
      )}
    >
      {links.length === 0 && (
        <p className="px-3 py-3 text-sm text-text-muted">
          Drag a link here or add one below.
        </p>
      )}
      {links.map((link) => (
        <LinkRow
          key={link.id}
          link={link}
          onRename={(name) => onRename(link.id, name)}
          onRemove={() => onRemove(link.id)}
        />
      ))}
    </div>
  );
}

function GroupSection({
  group,
  onRename,
  onRemove,
  onRenameLink,
  onRemoveLink,
}: {
  group: SidebarLayout["groups"][number];
  onRename: (name: string) => void;
  onRemove: () => void;
  onRenameLink: (id: string, name: string) => void;
  onRemoveLink: (id: string) => void;
}) {
  const {
    setNodeRef: setDragNodeRef,
    attributes,
    listeners,
    transform,
    isDragging,
  } = useDraggable({
    id: `drag-group-${group.id}`,
    data: { kind: "group", groupId: group.id } satisfies DragData,
  });
  const droppable = useDroppable({
    id: `drop-group-${group.id}`,
    data: { kind: "group", groupId: group.id } satisfies DropData,
  });
  return (
    <section
      ref={(node) => {
        setDragNodeRef(node);
        droppable.setNodeRef(node);
      }}
      style={{
        transform: transform
          ? `translate3d(${transform.x}px, ${transform.y}px, 0)`
          : undefined,
        zIndex: isDragging ? 20 : undefined,
      }}
      className={cn(
        "relative rounded-xl border border-border bg-card p-4 shadow-sm sm:p-5",
        droppable.isOver && "border-primary",
        isDragging && "shadow-lg ring-2 ring-primary/30",
      )}
    >
      <div className="mb-3 flex items-center gap-2">
        <button
          type="button"
          aria-label={`Drag ${group.name} group`}
          title="Drag to reorder groups"
          {...attributes}
          {...listeners}
          className="flex h-10 w-9 shrink-0 cursor-grab items-center justify-center rounded-md text-text-muted hover:bg-surface-2 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring active:cursor-grabbing"
          style={{ touchAction: "none" }}
        >
          <GripVertical className="h-4.5 w-4.5" strokeWidth={1.75} />
        </button>
        <FolderClosed
          className="h-4.5 w-4.5 shrink-0 text-primary"
          strokeWidth={1.75}
        />
        <Input
          aria-label="Group name"
          value={group.name}
          maxLength={60}
          onChange={(event) => onRename(event.target.value)}
          className="h-10 min-w-0 flex-1 border-transparent bg-transparent px-2 font-semibold shadow-none hover:border-border-strong focus-visible:bg-surface"
        />
        <IconButton
          aria-label={`Delete ${group.name} group`}
          title="Delete group; links move to Quick access"
          size="sm"
          onClick={onRemove}
          className="text-text-muted hover:bg-destructive/10 hover:text-destructive"
        >
          <Trash2 className="h-4 w-4" strokeWidth={1.75} />
        </IconButton>
      </div>
      <LinkZone
        groupId={group.id}
        links={group.links}
        onRename={onRenameLink}
        onRemove={onRemoveLink}
      />
    </section>
  );
}

export function SidebarEditor() {
  const {
    layout,
    revision,
    loading,
    error: loadError,
    save,
  } = useSidebarLayout();
  const { items } = useVaultItems();
  const [edited, setEdited] = useState<{
    baseRevision: number;
    layout: SidebarLayout;
  } | null>(null);
  const [groupName, setGroupName] = useState("");
  const [tagName, setTagName] = useState("");
  const [tagPickerOpen, setTagPickerOpen] = useState(false);
  const [highlightedTag, setHighlightedTag] = useState(0);
  const [category, setCategory] = useState<string>(SIDEBAR_CATEGORIES[0]);
  const [destination, setDestination] = useState("root");
  const [busy, setBusy] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const draft = edited?.layout ?? layout;
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, {
      activationConstraint: { delay: 180, tolerance: 6 },
    }),
    useSensor(KeyboardSensor),
  );
  const tags = useMemo(() => {
    const values = new Set<string>();
    for (const item of items)
      if (!item.deleted && !item.decryptFailed)
        for (const tag of item.content.tags) values.add(tag);
    for (const link of [
      ...draft.links,
      ...draft.groups.flatMap((group) => group.links),
    ])
      if (link.kind === "tag") values.add(link.value);
    return [...values].sort((a, b) => a.localeCompare(b));
  }, [items, draft]);
  const matchingTags = tags.filter((tag) =>
    tag.toLocaleLowerCase().includes(tagName.trim().toLocaleLowerCase()),
  );

  function change(next: SidebarLayout) {
    if (next === draft) return;
    setEdited({ baseRevision: edited?.baseRevision ?? revision, layout: next });
    setSaveError(null);
  }

  function updateLinks(
    groupId: string,
    transform: (links: SidebarLink[]) => SidebarLink[],
  ) {
    if (groupId === "root") change({ ...draft, links: transform(draft.links) });
    else
      change({
        ...draft,
        groups: draft.groups.map((group) =>
          group.id === groupId
            ? { ...group, links: transform(group.links) }
            : group,
        ),
      });
  }

  function addLink(kind: SidebarLink["kind"], value: string) {
    const trimmed = value.trim();
    const current =
      destination === "root"
        ? draft.links
        : draft.groups.find((group) => group.id === destination)?.links;
    if (!trimmed || trimmed.length > 100 || !current || current.length >= 100)
      return;
    updateLinks(destination, (links) => [
      ...links,
      { id: newItemId(), kind, value: trimmed },
    ]);
    if (kind === "tag") {
      setTagName("");
      setTagPickerOpen(false);
    }
  }

  function deleteGroup(groupId: string) {
    const group = draft.groups.find((entry) => entry.id === groupId);
    if (!group) return;
    if (draft.links.length + group.links.length > 100) {
      setSaveError(
        "Quick access is full. Move or remove some links before deleting this group.",
      );
      return;
    }
    change({
      ...draft,
      links: [...draft.links, ...group.links],
      groups: draft.groups.filter((entry) => entry.id !== groupId),
    });
    if (destination === groupId) setDestination("root");
  }

  function handleDragEnd(event: DragEndEvent) {
    const active = event.active.data.current as DragData | undefined;
    const over = event.over?.data.current as DropData | undefined;
    if (!active || !over) return;
    if (active.kind === "group" && over.kind === "group") {
      change(moveSidebarGroup(draft, active.groupId, over.groupId));
    } else if (
      active.kind === "link" &&
      (over.kind === "link" || over.kind === "zone")
    ) {
      change(
        moveSidebarLink(
          draft,
          active.linkId,
          over.kind === "link"
            ? { kind: "link", linkId: over.linkId }
            : { kind: "zone", groupId: over.groupId },
        ),
      );
    }
  }

  async function saveChanges(expectedRevision: number) {
    setBusy(true);
    setSaveError(null);
    try {
      await save(draft, expectedRevision);
      setEdited(null);
    } catch (error) {
      setSaveError(
        error instanceof Error ? error.message : "Could not save sidebar.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-5 px-4 pt-5 pb-8 sm:px-8 sm:py-8">
      <BackLink href="/" label="Back to vault" />
      <PageHero
        icon={PanelLeft}
        title="Customize sidebar"
        subtitle="Drag links into groups and arrange the views you use most."
      />
      {loading && (
        <p className="text-sm text-text-secondary">Loading sidebar…</p>
      )}
      {loadError && <Alert variant="destructive">{loadError}</Alert>}

      <DndContext
        sensors={sensors}
        collisionDetection={sidebarCollisionDetection}
        onDragEnd={handleDragEnd}
      >
        <div className="flex flex-col gap-4">
          <section className="rounded-xl border border-border bg-card p-4 shadow-sm sm:p-5">
            <div className="mb-2 flex items-center gap-2">
              <PanelLeft
                className="h-4.5 w-4.5 text-primary"
                strokeWidth={1.75}
              />
              <h2 className="font-semibold text-foreground">Quick access</h2>
            </div>
            <LinkZone
              groupId="root"
              links={draft.links}
              onRename={(id, name) =>
                updateLinks("root", (links) =>
                  links.map((link) =>
                    link.id === id ? { ...link, value: name } : link,
                  ),
                )
              }
              onRemove={(id) =>
                updateLinks("root", (links) =>
                  links.filter((link) => link.id !== id),
                )
              }
            />
          </section>
          {draft.groups.map((group) => (
            <GroupSection
              key={group.id}
              group={group}
              onRename={(name) =>
                change({
                  ...draft,
                  groups: draft.groups.map((entry) =>
                    entry.id === group.id ? { ...entry, name } : entry,
                  ),
                })
              }
              onRemove={() => deleteGroup(group.id)}
              onRenameLink={(id, name) =>
                updateLinks(group.id, (links) =>
                  links.map((link) =>
                    link.id === id ? { ...link, value: name } : link,
                  ),
                )
              }
              onRemoveLink={(id) =>
                updateLinks(group.id, (links) =>
                  links.filter((link) => link.id !== id),
                )
              }
            />
          ))}
        </div>
      </DndContext>

      <section className="rounded-xl border border-border bg-card p-4 shadow-sm sm:p-5">
        <div className="mb-4 flex items-center gap-2">
          <Plus className="h-4.5 w-4.5 text-primary" strokeWidth={1.75} />
          <h2 className="font-semibold text-foreground">Add to sidebar</h2>
        </div>
        <div className="grid gap-4">
          <div className="flex flex-col gap-2 sm:flex-row">
            <Input
              aria-label="New group name"
              placeholder="New group name"
              value={groupName}
              onChange={(event) => setGroupName(event.target.value)}
              maxLength={60}
            />
            <Button
              type="button"
              variant="secondary"
              className="sm:shrink-0"
              disabled={!groupName.trim() || draft.groups.length >= 30}
              onClick={() => {
                change({
                  ...draft,
                  groups: [
                    ...draft.groups,
                    { id: newItemId(), name: groupName.trim(), links: [] },
                  ],
                });
                setGroupName("");
              }}
            >
              <Plus className="h-4 w-4" /> Add group
            </Button>
          </div>
          <div className="grid gap-4 border-t border-border pt-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-text-secondary">
                Place new links in
              </label>
              <Select
                aria-label="Place links in"
                value={destination}
                onChange={setDestination}
              >
                <option value="root">Quick access</option>
                {draft.groups.map((group) => (
                  <option key={group.id} value={group.id}>
                    {group.name}
                  </option>
                ))}
              </Select>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-text-secondary">
                Category
              </label>
              <div className="flex gap-2">
                <div className="min-w-0 flex-1">
                  <Select
                    aria-label="Category to add"
                    value={category}
                    onChange={setCategory}
                  >
                    {SIDEBAR_CATEGORIES.map((value) => (
                      <option key={value} value={value}>
                        {CATEGORY_DETAILS[value]?.label ?? value}
                      </option>
                    ))}
                  </Select>
                </div>
                <Button
                  type="button"
                  variant="secondary"
                  size="icon"
                  aria-label="Add category"
                  title="Add category"
                  onClick={() => addLink("category", category)}
                >
                  <Plus className="h-4 w-4" />
                </Button>
              </div>
            </div>
          </div>
          <div className="space-y-1.5">
            <label
              htmlFor="sidebar-tag-picker"
              className="text-xs font-medium text-text-secondary"
            >
              Tag
            </label>
            <div className="flex gap-2">
              <div className="relative min-w-0 flex-1">
                <Input
                  id="sidebar-tag-picker"
                  role="combobox"
                  aria-label="Tag to add"
                  aria-autocomplete="list"
                  aria-expanded={tagPickerOpen && matchingTags.length > 0}
                  aria-controls="sidebar-existing-tags"
                  value={tagName}
                  maxLength={100}
                  placeholder="Choose an existing tag or type a new one"
                  onFocus={() => {
                    setTagPickerOpen(true);
                    setHighlightedTag(0);
                  }}
                  onBlur={() => setTagPickerOpen(false)}
                  onChange={(event) => {
                    setTagName(event.target.value);
                    setTagPickerOpen(true);
                    setHighlightedTag(0);
                  }}
                  onKeyDown={(event) => {
                    if (event.key === "Escape") setTagPickerOpen(false);
                    if (event.key === "ArrowDown" && matchingTags.length > 0) {
                      event.preventDefault();
                      setTagPickerOpen(true);
                      setHighlightedTag((index) =>
                        Math.min(index + 1, matchingTags.length - 1),
                      );
                    }
                    if (event.key === "ArrowUp" && matchingTags.length > 0) {
                      event.preventDefault();
                      setHighlightedTag((index) => Math.max(index - 1, 0));
                    }
                    if (
                      event.key === "Enter" &&
                      tagPickerOpen &&
                      matchingTags[highlightedTag]
                    ) {
                      event.preventDefault();
                      setTagName(matchingTags[highlightedTag]);
                      setTagPickerOpen(false);
                    }
                  }}
                />
                {tagPickerOpen && matchingTags.length > 0 && (
                  <ul
                    id="sidebar-existing-tags"
                    role="listbox"
                    className="absolute z-30 mt-1.5 max-h-52 w-full overflow-y-auto rounded-md border border-border bg-card p-1 shadow-lg"
                  >
                    {matchingTags.map((tag, index) => (
                      <li key={tag}>
                        <button
                          type="button"
                          role="option"
                          aria-selected={index === highlightedTag}
                          onPointerDown={(event) => event.preventDefault()}
                          onClick={() => {
                            setTagName(tag);
                            setTagPickerOpen(false);
                          }}
                          className={cn(
                            "flex w-full items-center gap-2 rounded-sm px-3 py-2 text-left text-sm text-foreground hover:bg-surface-2",
                            index === highlightedTag &&
                              "bg-primary/10 text-primary",
                          )}
                        >
                          <Tag
                            className="h-4 w-4 shrink-0"
                            strokeWidth={1.75}
                          />
                          {tag}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <Button
                type="button"
                variant="secondary"
                size="icon"
                aria-label="Add tag"
                title="Add tag"
                disabled={!tagName.trim()}
                onClick={() => addLink("tag", tagName)}
              >
                <Plus className="h-4 w-4" />
              </Button>
            </div>
            <p className="text-xs text-text-muted">
              Sidebar labels do not rename tags on vault items.
            </p>
          </div>
        </div>
      </section>

      {edited && edited.baseRevision !== revision && (
        <Alert variant="warning">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p>
              The sidebar changed on another device. Choose which layout to
              keep.
            </p>
            <div className="flex gap-2">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => setEdited(null)}
              >
                Use latest
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={() => void saveChanges(revision)}
              >
                Keep mine
              </Button>
            </div>
          </div>
        </Alert>
      )}
      {saveError && <Alert variant="destructive">{saveError}</Alert>}
      <div className="flex flex-wrap gap-3">
        <Button
          type="button"
          disabled={
            !edited ||
            busy ||
            loading ||
            Boolean(loadError) ||
            edited.baseRevision !== revision
          }
          onClick={() => void saveChanges(edited?.baseRevision ?? revision)}
        >
          <Save className="h-4 w-4" />
          {busy ? "Saving…" : "Save sidebar"}
        </Button>
        <Button
          type="button"
          variant="secondary"
          disabled={!edited || busy}
          onClick={() => setEdited(null)}
        >
          <RotateCcw className="h-4 w-4" />
          Discard changes
        </Button>
      </div>
    </main>
  );
}
