import { Pressable, Text, View } from "react-native";
import { usePathname, useRouter, type Href } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { makeStyles, useTheme } from "@/providers/ThemeProvider";
import { Icon, type IconName } from "../ui/Icon";

const TABS: { href: Href; path: string; label: string; icon: IconName }[] = [
  { href: "/", path: "/", label: "Vault", icon: "lock" },
  {
    href: "/generator",
    path: "/generator",
    label: "Generator",
    icon: "refresh-cw",
  },
  { href: "/settings", path: "/settings", label: "Settings", icon: "settings" },
];

/** Paths that show the bottom tab bar (top-level destinations only). */
export const TAB_PATHS = new Set(TABS.map((t) => t.path));

/** Phone bottom tab bar — mirrors web's MobileTabBar. */
export function TabBar() {
  const styles = useStyles();
  const { colors } = useTheme();
  const pathname = usePathname();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  return (
    <View
      style={[styles.bar, { paddingBottom: Math.max(insets.bottom, 8) }]}
      accessibilityRole="tablist"
    >
      {TABS.map((tab) => {
        const active = pathname === tab.path;
        const color = active ? colors.primarySoft : colors.textMuted;
        return (
          <Pressable
            key={tab.path}
            style={styles.tab}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            accessibilityLabel={tab.label}
            onPress={() => {
              if (!active) router.replace(tab.href);
            }}
          >
            <Icon name={tab.icon} size={21} color={color} />
            <Text style={[styles.label, { color }]}>{tab.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  bar: {
    flexDirection: "row",
    borderTopWidth: 1,
    borderTopColor: c.border,
    backgroundColor: c.surface,
    paddingTop: 8,
  },
  tab: { flex: 1, alignItems: "center", gap: 3, paddingVertical: 2 },
  label: { fontSize: 11, fontWeight: "600" },
}));
