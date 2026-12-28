import Feather from "@expo/vector-icons/Feather";
import type { ComponentProps } from "react";
import type { ItemType } from "@kryvex/types";
import { useTheme } from "@/providers/ThemeProvider";

/** Feather is the icon set Lucide (web) was forked from, so glyphs match. */
export type IconName = ComponentProps<typeof Feather>["name"];

export function Icon({
  name,
  size = 20,
  color,
}: {
  name: IconName;
  size?: number;
  color?: string;
}) {
  const { colors } = useTheme();
  return (
    <Feather
      name={name}
      size={size}
      color={color ?? colors.foreground}
      accessibilityElementsHidden
      importantForAccessibility="no"
    />
  );
}

/** Same per-type meaning as packages/ui getItemTypeIcon (Lucide on web). */
export const ITEM_TYPE_ICON: Record<ItemType, IconName> = {
  login: "key",
  email: "mail",
  secureNote: "file-text",
  identity: "user",
  card: "credit-card",
  pin: "grid",
  apiKey: "code",
  recoveryCodes: "shield",
  image: "image",
  pdf: "file-text",
  file: "file",
  governmentId: "credit-card",
  custom: "sliders",
};
