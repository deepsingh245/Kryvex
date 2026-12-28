import "@/polyfills";
import type { ReactNode } from "react";
import { Stack } from "expo-router";
import { PrivacyGuard } from "@/components/PrivacyGuard";
import { ThemeProvider, useTheme } from "@/providers/ThemeProvider";
import { useVault, VaultProvider } from "@/providers/VaultProvider";

/**
 * Screens: sign-up (with Emergency Kit), sign-in, unlock, recover /
 * recover-confirm at the root; everything behind the vault lives in the
 * (vault) group, whose layout is the single lock-state gate — see
 * docs/ARCHITECTURE.md §5. PrivacyGuard wraps everything: capture
 * protection, the app-switcher cover, and the touch signal that resets the
 * auto-lock idle timer.
 */
export default function RootLayout() {
  return (
    <ThemeProvider>
      <VaultProvider>
        <GuardedApp>
          <ThemedStack />
        </GuardedApp>
      </VaultProvider>
    </ThemeProvider>
  );
}

function ThemedStack() {
  const { colors } = useTheme();
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: colors.background },
      }}
    />
  );
}

function GuardedApp({ children }: { children: ReactNode }) {
  const { reportActivity } = useVault();
  return <PrivacyGuard onTouch={reportActivity}>{children}</PrivacyGuard>;
}
