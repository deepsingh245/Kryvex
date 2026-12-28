import { Redirect, Stack, usePathname } from "expo-router";
import { View } from "react-native";
import { TabBar, TAB_PATHS } from "@/components/layout/TabBar";
import { useTheme } from "@/providers/ThemeProvider";
import { useVault } from "@/providers/VaultProvider";

/**
 * Single access gate for every vault screen (web's (vault)/layout.tsx):
 * signed-out users go to sign-in, locked users to unlock. Top-level
 * destinations also get the bottom tab bar.
 */
export default function VaultLayout() {
  const { state } = useVault();
  const { colors } = useTheme();
  const pathname = usePathname();

  if (state.status === "SIGNED_OUT") return <Redirect href="/sign-in" />;
  if (state.status === "AUTHENTICATED_LOCKED")
    return <Redirect href="/unlock" />;

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.background },
          animation: TAB_PATHS.has(pathname) ? "none" : "default",
        }}
      />
      {state.status === "UNLOCKED" && TAB_PATHS.has(pathname) && <TabBar />}
    </View>
  );
}
