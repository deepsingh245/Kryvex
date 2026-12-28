import type { ReactNode } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { makeStyles, useTheme } from "@/providers/ThemeProvider";
import { radius } from "@/theme/tokens";
import { Icon, type IconName } from "./ui/Icon";

export interface ButtonProps {
  children: ReactNode;
  onPress: () => void;
  variant?: "primary" | "secondary" | "ghost" | "danger";
  disabled?: boolean | undefined;
  loading?: boolean | undefined;
  icon?: IconName;
  size?: "md" | "sm";
  accessibilityLabel?: string;
}

export function Button({
  children,
  onPress,
  variant = "secondary",
  disabled,
  loading,
  icon,
  size = "md",
  accessibilityLabel,
}: ButtonProps) {
  const styles = useStyles();
  const { colors } = useTheme();
  const textColor =
    variant === "primary" || variant === "danger"
      ? colors.onPrimary
      : variant === "ghost"
        ? colors.primarySoft
        : colors.foreground;
  const inactive = Boolean(disabled || loading);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: inactive, busy: Boolean(loading) }}
      onPress={onPress}
      disabled={inactive}
      style={({ pressed }) => [
        styles.button,
        size === "sm" && styles.small,
        styles[variant],
        pressed && styles.pressed,
        inactive && styles.disabled,
      ]}
    >
      <View style={styles.content}>
        {loading ? (
          <ActivityIndicator size="small" color={textColor} />
        ) : (
          icon && <Icon name={icon} size={16} color={textColor} />
        )}
        <Text
          style={[
            styles.text,
            size === "sm" && styles.smallText,
            { color: textColor },
          ]}
        >
          {children}
        </Text>
      </View>
    </Pressable>
  );
}

const useStyles = makeStyles((c) => ({
  button: {
    minHeight: 46,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: 16,
    justifyContent: "center",
  },
  small: { minHeight: 36, paddingHorizontal: 12 },
  content: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  primary: { backgroundColor: c.primary, borderColor: c.primary },
  secondary: { backgroundColor: c.card, borderColor: c.borderStrong },
  ghost: { backgroundColor: "transparent", borderColor: "transparent" },
  danger: { backgroundColor: c.destructive, borderColor: c.destructive },
  pressed: { opacity: 0.82 },
  disabled: { opacity: 0.5 },
  text: { fontSize: 15, fontWeight: "600" },
  smallText: { fontSize: 13 },
}));
