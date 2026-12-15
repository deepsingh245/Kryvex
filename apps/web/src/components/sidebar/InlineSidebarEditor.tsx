"use client";

import { useMemo, useState } from "react";
import {
  DndContext,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  pointerWithin,
  closestCenter,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  ChevronDown,
  ChevronRight,
  Code2,
  CreditCard,
  Files,
  FolderPlus,
  GripVertical,
  IdCard,
  KeyRound,
  Mail,
  MoreHorizontal,
  Pencil,
  Plus,
  Shield,
  StickyNote,
  Tag,
  Trash2,
  User,
  X,
  type LucideIcon,
} from "lucide-react";
import { cn, Select } from "@kryvex/ui";
import {
  FloatingMenu,
  FLOATING_MENU_ITEM,
} from "@/components/layout/FloatingMenu";
import {
  SIDEBAR_CATEGORIES,
  type SidebarLayout,
  type SidebarLink,
} from "@kryvex/vault";
import { newItemId, useVaultItems } from "@/hooks/useVaultItems";
import { useSidebarLayout } from "@/hooks/useSidebarLayout";
import { moveSidebarGroup, moveSidebarLink } from "@/lib/sidebarDnd";

const CATEGORY_LABELS: Record<string, string> = {
  login: "Logins",
  email: "Emails",
  secureNote: "Secure Notes",
  card: "Cards",
  identity: "Identities",
  apiKey: "API Keys",
  recoveryCodes: "Recovery Codes",
  files: "Files",
  governmentId: "Government IDs",
};
const CATEGORY_ICONS: Record<string, LucideIcon> = {
  login: KeyRound,
  email: Mail,
  secureNote: StickyNote,
  card: CreditCard,
  identity: User,
  apiKey: Code2,
  recoveryCodes: Shield,
  files: Files,
  governmentId: IdCard,
};

function DragRow({
  id,
  kind,
  children,
  actions,
}: {
  id: string;
  kind: "link" | "group";
  children: React.ReactNode;
  actions: React.ReactNode;
}) {
  const drag = useDraggable({ id: `drag-${kind}-${id}`, data: { kind, id } });
  const drop = useDroppable({ id: `drop-${kind}-${id}`, data: { kind, id } });
  return (
    <div
      ref={(node) => {
        drag.setNodeRef(node);
        drop.setNodeRef(node);
      }}
      style={{
        transform: drag.transform
          ? `translate3d(${drag.transform.x}px, ${drag.transform.y}px, 0)`
          : undefined,
      }}
      className={cn(
        "relative flex min-h-9 items-center rounded-md text-sm text-text-secondary",
        drop.isOver && "bg-primary/10",
        drag.isDragging && "z-20 bg-surface-2 shadow-lg",
      )}
    >
      <button
        type="button"
        aria-label={`Drag ${kind}`}
        {...drag.attributes}
        {...drag.listeners}
        className="flex h-9 w-7 shrink-0 cursor-grab items-center justify-center rounded-md hover:bg-surface-2"
        style={{ touchAction: "none" }}
      >
        <GripVertical className="h-4 w-4" />
      </button>
      <div className="min-w-0 flex-1">{children}</div>
      {actions}
    </div>
  );
}

function RowActions({
  kind,
  title,
  onRename,
  onRemove,
}: {
  kind: "link" | "group";
  title: string;
  onRename: (name: string) => void;
  onRemove: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [name, setName] = useState(title);
  return (
    <FloatingMenu
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setRenaming(false);
      }}
      label={`Actions for ${title}`}
      trigger={
        <button
          type="button"
          aria-label={`Edit ${kind} ${title}`}
          aria-haspopup="menu"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
          className="flex h-9 w-8 shrink-0 items-center justify-center rounded-md hover:bg-surface-2"
        >
          <MoreHorizontal className="h-4 w-4" />
        </button>
      }
    >
      {renaming ? (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (name.trim()) {
              onRename(name.trim());
              setOpen(false);
              setRenaming(false);
            }
          }}
          className="flex gap-1 p-1"
        >
          <input
            autoFocus
            aria-label={`${kind === "group" ? "Group" : "Shortcut"} name`}
            value={name}
            maxLength={kind === "group" ? 60 : 100}
            onChange={(event) => setName(event.target.value)}
            className="min-w-0 flex-1 rounded-md border border-border-strong bg-surface px-2 py-1.5 text-foreground outline-none focus:border-primary focus:ring-2 focus:ring-primary/40"
          />
          <button
            type="submit"
            className="rounded-md bg-primary px-3 py-1.5 font-medium text-primary-foreground hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Save
          </button>
        </form>
      ) : (
        <>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setName(title);
              setRenaming(true);
            }}
            className={FLOATING_MENU_ITEM}
          >
            <Pencil className="h-4 w-4 text-text-secondary" />
            Rename
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onRemove();
              setOpen(false);
            }}
            className={cn(FLOATING_MENU_ITEM, "text-destructive")}
          >
            <Trash2 className="h-4 w-4" />
            Remove
          </button>
        </>
      )}
    </FloatingMenu>
  );
}

function ZoneDrop({
  groupId,
  children,
}: {
  groupId: string;
  children: React.ReactNode;
}) {
  const { setNodeRef, isOver } = useDroppable({
    id: `zone-${groupId}`,
    data: { kind: "zone", id: groupId },
  });
  return (
    <div
      ref={setNodeRef}
      className={cn("min-h-9 rounded-md", isOver && "bg-primary/10")}
    >
      {children}
    </div>
  );
}

export function InlineSidebarEditor({ onDone }: { onDone: () => void }) {
  const { layout, revision, loading, error, save } = useSidebarLayout();
  const { items } = useVaultItems();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [removed, setRemoved] = useState<SidebarLayout | null>(null);
  const [adding, setAdding] = useState<"group" | "category" | "tag" | null>(
    null,
  );
  const [addOpen, setAddOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [tagPickerOpen, setTagPickerOpen] = useState(false);
  const [targetGroup, setTargetGroup] = useState("root");
  const [collapsed, setCollapsed] = useState<string[]>([]);
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, {
      activationConstraint: { delay: 180, tolerance: 6 },
    }),
    useSensor(KeyboardSensor),
  );
  const tags = useMemo(
    () =>
      [
        ...new Set(
          items.flatMap((item) =>
            !item.deleted && !item.decryptFailed ? item.content.tags : [],
          ),
        ),
      ].sort(),
    [items],
  );

  async function commit(next: SidebarLayout, isRemoval = false) {
    if (busy || loading || error) return;
    setBusy(true);
    setMessage(null);
    try {
      await save(next, revision);
      setRemoved(isRemoval ? layout : null);
    } catch (cause) {
      setMessage(
        cause instanceof Error ? cause.message : "Could not save sidebar.",
      );
    } finally {
      setBusy(false);
    }
  }

  function replaceLink(
    id: string,
    transform: (link: SidebarLink) => SidebarLink | null,
  ) {
    const links = (entries: SidebarLink[]) =>
      entries.flatMap((link) => {
        if (link.id !== id) return [link];
        const next = transform(link);
        return next ? [next] : [];
      });
    return {
      ...layout,
      links: links(layout.links),
      groups: layout.groups.map((group) => ({
        ...group,
        links: links(group.links),
      })),
    };
  }

  function removeGroup(id: string) {
    const group = layout.groups.find((entry) => entry.id === id);
    if (!group) return;
    if (layout.links.length + group.links.length > 100) {
      setMessage(
        "Quick access is full. Move links before removing this group.",
      );
      return;
    }
    void commit(
      {
        ...layout,
        links: [...layout.links, ...group.links],
        groups: layout.groups.filter((entry) => entry.id !== id),
      },
      true,
    );
  }

  function add() {
    const value = newName.trim();
    if (!value || !adding) return;
    if (adding === "group") {
      if (value.length > 60 || layout.groups.length >= 30) return;
      void commit({
        ...layout,
        groups: [...layout.groups, { id: newItemId(), name: value, links: [] }],
      });
    } else {
      if (
        value.length > 100 ||
        (adding === "category" &&
          !SIDEBAR_CATEGORIES.includes(
            value as (typeof SIDEBAR_CATEGORIES)[number],
          ))
      )
        return;
      const link: SidebarLink = { id: newItemId(), kind: adding, value };
      if (targetGroup === "root") {
        if (layout.links.length >= 100) return;
        void commit({ ...layout, links: [...layout.links, link] });
      } else {
        const group = layout.groups.find((entry) => entry.id === targetGroup);
        if (!group || group.links.length >= 100) return;
        void commit({
          ...layout,
          groups: layout.groups.map((entry) =>
            entry.id === targetGroup
              ? { ...entry, links: [...entry.links, link] }
              : entry,
          ),
        });
      }
    }
    setNewName("");
    setAdding(null);
    setAddOpen(false);
  }

  function onDragEnd(event: DragEndEvent) {
    const active = event.active.data.current as
      { kind: "link" | "group"; id: string } | undefined;
    const over = event.over?.data.current as
      { kind: "link" | "group" | "zone"; id: string } | undefined;
    if (!active || !over) return;
    if (active.kind === "group" && over.kind === "group")
      void commit(moveSidebarGroup(layout, active.id, over.id));
    if (
      active.kind === "link" &&
      (over.kind === "link" || over.kind === "zone")
    )
      void commit(
        moveSidebarLink(
          layout,
          active.id,
          over.kind === "link"
            ? { kind: "link", linkId: over.id }
            : { kind: "zone", groupId: over.id },
        ),
      );
  }

  function renderZone(groupId: string, links: SidebarLink[]) {
    return (
      <ZoneDrop groupId={groupId}>
        {links.map((link) => {
          const title =
            link.label ??
            (link.kind === "category"
              ? (CATEGORY_LABELS[link.value] ?? link.value)
              : link.value);
          const Icon =
            link.kind === "category"
              ? (CATEGORY_ICONS[link.value] ?? Tag)
              : Tag;
          return (
            <div key={link.id}>
              <DragRow
                id={link.id}
                kind="link"
                actions={
                  <RowActions
                    kind="link"
                    title={title}
                    onRename={(name) =>
                      void commit(
                        replaceLink(link.id, (entry) => ({
                          ...entry,
                          label: name,
                        })),
                      )
                    }
                    onRemove={() =>
                      void commit(
                        replaceLink(link.id, () => null),
                        true,
                      )
                    }
                  />
                }
              >
                <span className="flex items-center gap-2 truncate">
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  {title}
                </span>
              </DragRow>
            </div>
          );
        })}
      </ZoneDrop>
    );
  }

  if (loading)
    return (
      <p className="px-3 py-2 text-sm text-text-secondary">Loading sidebar…</p>
    );

  return (
    <div className="flex flex-col gap-3 text-sm">
      <div className="flex items-center justify-between px-2 text-xs font-semibold uppercase tracking-wide text-text-muted">
        <span>Quick access</span>
        <button
          type="button"
          onClick={onDone}
          aria-label="Done editing sidebar"
          className="rounded px-2 py-1 text-primary hover:bg-primary/10"
        >
          Done
        </button>
      </div>
      {error && (
        <p role="alert" className="px-2 text-destructive">
          {error}
        </p>
      )}
      {message && (
        <p role="alert" className="px-2 text-destructive">
          {message}
        </p>
      )}
      {removed && (
        <button
          type="button"
          disabled={busy}
          onClick={() => void commit(removed)}
          className="self-start px-2 text-primary"
        >
          Undo removal
        </button>
      )}
      <DndContext
        sensors={sensors}
        collisionDetection={(args) => {
          const active = args.active.data.current as
            { kind?: string } | undefined;
          const containers = args.droppableContainers.filter((entry) =>
            active?.kind === "group"
              ? entry.data.current?.kind === "group"
              : entry.data.current?.kind !== "group",
          );
          const filtered = { ...args, droppableContainers: containers };
          const hits = pointerWithin(filtered);
          if (active?.kind === "link") {
            const linkHits = hits.filter((hit) =>
              containers.some(
                (entry) =>
                  entry.id === hit.id && entry.data.current?.kind === "link",
              ),
            );
            if (linkHits.length) return linkHits;
          }
          return hits.length ? hits : closestCenter(filtered);
        }}
        onDragEnd={onDragEnd}
      >
        {renderZone("root", layout.links)}
        {layout.groups.map((group) => (
          <div key={group.id}>
            <DragRow
              id={group.id}
              kind="group"
              actions={
                <RowActions
                  kind="group"
                  title={group.name}
                  onRename={(name) =>
                    void commit({
                      ...layout,
                      groups: layout.groups.map((entry) =>
                        entry.id === group.id ? { ...entry, name } : entry,
                      ),
                    })
                  }
                  onRemove={() => removeGroup(group.id)}
                />
              }
            >
              <button
                type="button"
                onClick={() =>
                  setCollapsed((value) =>
                    value.includes(group.id)
                      ? value.filter((id) => id !== group.id)
                      : [...value, group.id],
                  )
                }
                className="flex w-full items-center gap-1 text-left font-medium text-foreground"
              >
                {collapsed.includes(group.id) ? (
                  <ChevronRight className="h-3.5 w-3.5" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5" />
                )}
                {group.name}
              </button>
            </DragRow>
            {!collapsed.includes(group.id) && (
              <div className="pl-3">{renderZone(group.id, group.links)}</div>
            )}
          </div>
        ))}
      </DndContext>
      <div className="border-t border-border pt-2">
        <FloatingMenu
          open={addOpen}
          onOpenChange={setAddOpen}
          role="dialog"
          label="Add to sidebar"
          width={280}
          trigger={
            <button
              type="button"
              aria-label="Add to sidebar"
              aria-haspopup="dialog"
              aria-expanded={addOpen}
              onClick={() => {
                setAdding("category");
                setNewName(SIDEBAR_CATEGORIES[0]);
                setAddOpen(!addOpen);
              }}
              className="flex min-h-9 items-center gap-2 rounded-md px-2 text-sm text-text-secondary hover:bg-surface-2"
            >
              <Plus className="h-4 w-4" />
              Add to sidebar
            </button>
          }
        >
          <div className="flex flex-wrap gap-1">
            <button
              type="button"
              onClick={() => {
                setAdding("group");
                setNewName("");
              }}
              className="flex items-center gap-1 rounded-md px-2 py-1.5 text-text-secondary hover:bg-surface-2"
            >
              <FolderPlus className="h-4 w-4" />
              Group
            </button>
            <button
              type="button"
              onClick={() => {
                setAdding("category");
                setNewName(SIDEBAR_CATEGORIES[0]);
              }}
              className="flex items-center gap-1 rounded-md px-2 py-1.5 text-text-secondary hover:bg-surface-2"
            >
              <Plus className="h-4 w-4" />
              Category
            </button>
            <button
              type="button"
              onClick={() => {
                setAdding("tag");
                setNewName("");
              }}
              className="flex items-center gap-1 rounded-md px-2 py-1.5 text-text-secondary hover:bg-surface-2"
            >
              <Tag className="h-4 w-4" />
              Tag
            </button>
          </div>
          {adding && (
            <div className="space-y-2 border-t border-border p-2">
              {adding === "category" ? (
                <Select
                  aria-label="Category"
                  value={newName}
                  onChange={setNewName}
                  className="h-10"
                >
                  {SIDEBAR_CATEGORIES.map((category) => (
                    <option key={category} value={category}>
                      {CATEGORY_LABELS[category]}
                    </option>
                  ))}
                </Select>
              ) : (
                <input
                  aria-label={adding === "group" ? "Group name" : "Tag name"}
                  value={newName}
                  onChange={(e) => {
                    setNewName(e.target.value);
                    setTagPickerOpen(true);
                  }}
                  onFocus={() => {
                    if (adding === "tag") setTagPickerOpen(true);
                  }}
                  placeholder={
                    adding === "group" ? "Group name" : "Existing or new tag"
                  }
                  className="w-full rounded-md border border-border-strong bg-surface px-3 py-2 text-foreground outline-none placeholder:text-text-muted focus:border-primary focus:ring-2 focus:ring-primary/40"
                />
              )}
              {adding === "tag" && tagPickerOpen && tags.length > 0 && (
                <div
                  role="listbox"
                  aria-label="Existing tags"
                  className="max-h-40 overflow-y-auto rounded-md border border-border bg-card p-1"
                >
                  {tags
                    .filter((tag) =>
                      tag
                        .toLocaleLowerCase()
                        .includes(newName.trim().toLocaleLowerCase()),
                    )
                    .map((tag) => (
                      <button
                        key={tag}
                        type="button"
                        role="option"
                        aria-selected={newName === tag}
                        onClick={() => {
                          setNewName(tag);
                          setTagPickerOpen(false);
                        }}
                        className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-foreground hover:bg-surface-2"
                      >
                        <Tag className="h-3.5 w-3.5" />
                        {tag}
                      </button>
                    ))}
                </div>
              )}
              {adding !== "group" && (
                <Select
                  aria-label="Place in group"
                  value={targetGroup}
                  onChange={setTargetGroup}
                  className="h-10"
                >
                  <option value="root">Quick access</option>
                  {layout.groups.map((group) => (
                    <option key={group.id} value={group.id}>
                      {group.name}
                    </option>
                  ))}
                </Select>
              )}
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={busy || !newName.trim()}
                  onClick={add}
                  className="rounded bg-primary px-3 py-1.5 text-primary-foreground disabled:opacity-50"
                >
                  Add
                </button>
                <button
                  type="button"
                  aria-label="Cancel adding"
                  onClick={() => {
                    setAdding(null);
                    setAddOpen(false);
                  }}
                  className="rounded p-1.5 hover:bg-surface-2"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
          )}
        </FloatingMenu>
      </div>
    </div>
  );
}
