import { Text, View } from "react-native";
import type { ItemType } from "@kryvex/types";
import { ITEM_TYPE_LABELS } from "@kryvex/ui";
import { makeStyles, useTheme } from "@/providers/ThemeProvider";
import { radius } from "@/theme/tokens";
import { Icon, ITEM_TYPE_ICON } from "./ui/Icon";

/** Text badge with the type's icon, e.g. on Item Detail. */
export function ItemTypeBadge({ type }: { type: ItemType }) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <View style={styles.badge}>
      <Icon
        name={ITEM_TYPE_ICON[type]}
        size={12}
        color={colors.textSecondary}
      />
      <Text style={styles.text}>{ITEM_TYPE_LABELS[type]}</Text>
    </View>
  );
}

/** Neutral square icon tile used in lists (calm style, no per-type colors). */
export function ItemTypeTile({
  type,
  size = 40,
}: {
  type: ItemType;
  size?: number;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <View
      style={[styles.tile, { width: size, height: size }]}
      accessible
      accessibilityLabel={ITEM_TYPE_LABELS[type]}
    >
      <Icon
        name={ITEM_TYPE_ICON[type]}
        size={Math.round(size * 0.45)}
        color={colors.primarySoft}
      />
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  badge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: c.surface2,
    borderRadius: radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 4,
    alignSelf: "flex-start",
  },
  text: { fontSize: 12, fontWeight: "600", color: c.textSecondary },
  tile: {
    borderRadius: radius.md,
    backgroundColor: c.surface2,
    borderWidth: 1,
    borderColor: c.border,
    alignItems: "center",
    justifyContent: "center",
  },
}));
