"use client";

import type { DecryptedVaultItem } from "@kryvex/vault";
import { ItemRowHeader } from "./ItemRow";

interface ItemCardProps {
  item: DecryptedVaultItem;
  onToggleFavorite: () => void;
  onTogglePin?: (() => void) | undefined;
}

/** One-by-one row: compact, scannable; the "…" menu holds Edit/Open. */
export function ItemCard({
  item,
  onToggleFavorite,
  onTogglePin,
}: ItemCardProps) {
  return (
    <li className="rounded-lg border border-border bg-card px-3 py-2.5 transition-[border-color,transform] duration-150 ease-out has-[a:active]:scale-[0.99] hover:border-border-strong">
      <ItemRowHeader
        item={item}
        onToggleFavorite={onToggleFavorite}
        onTogglePin={onTogglePin}
        actions="menu"
      />
    </li>
  );
}
