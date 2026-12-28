import type { ReactNode } from "react";
import { Text, View } from "react-native";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { makeStyles, useTheme } from "@/providers/ThemeProvider";
import { BrandLogo } from "../BrandLogo";
import { IconButton } from "../ui/primitives";

/**
 * Screen header. Top-level tabs show the logo; pushed screens show Back.
 * `right` holds screen actions (theme toggle, lock, item menu).
 */
export function TopBar({
  title,
  back,
  right,
  subtitle,
}: {
  title: string;
  back?: boolean;
  right?: ReactNode;
  subtitle?: string;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.bar, { paddingTop: insets.top + 6 }]}>
      {back ? (
        <IconButton
          icon="arrow-left"
          label="Back"
          color={colors.foreground}
          onPress={() => {
            if (router.canGoBack()) router.back();
            else router.replace("/");
          }}
        />
      ) : (
        <BrandLogo size={30} showWordmark={false} />
      )}
      <View style={styles.titles}>
        <Text style={styles.title} numberOfLines={1} accessibilityRole="header">
          {title}
        </Text>
        {subtitle ? (
          <Text style={styles.subtitle} numberOfLines={1}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      <View style={styles.actions}>{right}</View>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  bar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 12,
    paddingBottom: 10,
    backgroundColor: c.background,
  },
  titles: { flex: 1 },
  title: { fontSize: 20, fontWeight: "700", color: c.foreground },
  subtitle: { fontSize: 12, color: c.textSecondary },
  actions: { flexDirection: "row", alignItems: "center" },
}));
