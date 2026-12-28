import { useTheme } from "@/providers/ThemeProvider";
import { useVault } from "@/providers/VaultProvider";
import { IconButton } from "../ui/primitives";

/** Theme toggle — cycles light/dark (web's ThemeToggle). */
export function ThemeToggleButton() {
  const { scheme, colors, setPreference } = useTheme();
  return (
    <IconButton
      icon={scheme === "dark" ? "sun" : "moon"}
      label={
        scheme === "dark" ? "Switch to light theme" : "Switch to dark theme"
      }
      color={colors.textSecondary}
      onPress={() => setPreference(scheme === "dark" ? "light" : "dark")}
    />
  );
}

export function LockButton() {
  const { lock } = useVault();
  const { colors } = useTheme();
  return (
    <IconButton
      icon="lock"
      label="Lock vault"
      color={colors.textSecondary}
      onPress={() => lock("manual")}
    />
  );
}
