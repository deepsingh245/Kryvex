import type { ReactNode } from "react";
import {
  Pressable,
  ScrollView,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { SafeAreaView, type Edge } from "react-native-safe-area-context";
import { makeStyles, useTheme } from "@/providers/ThemeProvider";
import { radius } from "@/theme/tokens";
import { Icon, type IconName } from "./Icon";

/** Full-screen themed container with safe-area padding and optional scroll. */
export function Screen({
  children,
  scroll = true,
  edges = ["top", "bottom"],
  contentStyle,
  footer,
}: {
  children: ReactNode;
  scroll?: boolean;
  edges?: Edge[];
  contentStyle?: StyleProp<ViewStyle>;
  footer?: ReactNode;
}) {
  const styles = useStyles();
  return (
    <SafeAreaView style={styles.screen} edges={edges}>
      {scroll ? (
        <ScrollView
          contentContainerStyle={[styles.content, contentStyle]}
          keyboardShouldPersistTaps="handled"
        >
          {children}
        </ScrollView>
      ) : (
        <View style={[styles.content, styles.fill, contentStyle]}>
          {children}
        </View>
      )}
      {footer}
    </SafeAreaView>
  );
}

export function Card({
  children,
  style,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const styles = useStyles();
  return <View style={[styles.card, style]}>{children}</View>;
}

export function SectionHeader({
  title,
  description,
}: {
  title: string;
  description?: string;
}) {
  const styles = useStyles();
  return (
    <View style={styles.sectionHeader}>
      <Text style={styles.sectionTitle} accessibilityRole="header">
        {title}
      </Text>
      {description ? (
        <Text style={styles.sectionDescription}>{description}</Text>
      ) : null}
    </View>
  );
}

export function Chip({
  label,
  selected,
  onPress,
  icon,
}: {
  label: string;
  selected?: boolean;
  onPress: () => void;
  icon?: IconName;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: Boolean(selected) }}
      onPress={onPress}
      style={[styles.chip, selected && styles.chipSelected]}
    >
      {icon && (
        <Icon
          name={icon}
          size={14}
          color={selected ? colors.primarySoft : colors.textSecondary}
        />
      )}
      <Text style={[styles.chipText, selected && styles.chipTextSelected]}>
        {label}
      </Text>
    </Pressable>
  );
}

export function Banner({
  tone = "warning",
  children,
  onPress,
  icon,
}: {
  tone?: "warning" | "error" | "info";
  children: ReactNode;
  onPress?: () => void;
  icon?: IconName;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  const toneColor =
    tone === "error"
      ? colors.destructive
      : tone === "info"
        ? colors.primarySoft
        : colors.warningText;
  const body = (
    <View
      style={[
        styles.banner,
        tone === "error" && styles.bannerError,
        tone === "info" && styles.bannerInfo,
      ]}
      accessibilityRole={tone === "error" ? "alert" : undefined}
    >
      <Icon
        name={icon ?? (tone === "info" ? "info" : "alert-triangle")}
        size={16}
        color={toneColor}
      />
      <View style={styles.fill}>
        {typeof children === "string" ? (
          <Text style={[styles.bannerText, { color: toneColor }]}>
            {children}
          </Text>
        ) : (
          children
        )}
      </View>
    </View>
  );
  return onPress ? (
    <Pressable accessibilityRole="button" onPress={onPress}>
      {body}
    </Pressable>
  ) : (
    body
  );
}

export function IconButton({
  icon,
  label,
  onPress,
  color,
  size = 20,
  disabled,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
  color?: string;
  size?: number;
  disabled?: boolean;
}) {
  const styles = useStyles();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={8}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.iconButton,
        pressed && styles.iconButtonPressed,
        disabled && styles.disabled,
      ]}
    >
      <Icon name={icon} size={size} {...(color ? { color } : {})} />
    </Pressable>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon: IconName;
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <View style={styles.empty}>
      <View style={styles.emptyIcon}>
        <Icon name={icon} size={24} color={colors.primarySoft} />
      </View>
      <Text style={styles.emptyTitle}>{title}</Text>
      {description ? (
        <Text style={styles.emptyDescription}>{description}</Text>
      ) : null}
      {action}
    </View>
  );
}

/** Small error/status line under a form, matching web's inline pattern. */
export function FormMessage({
  tone = "error",
  children,
}: {
  tone?: "error" | "success" | "muted";
  children: ReactNode;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  const color =
    tone === "error"
      ? colors.destructive
      : tone === "success"
        ? colors.success
        : colors.textSecondary;
  return (
    <Text
      style={[styles.message, { color }]}
      accessibilityRole={tone === "error" ? "alert" : undefined}
    >
      {children}
    </Text>
  );
}

const useStyles = makeStyles((c) => ({
  screen: { flex: 1, backgroundColor: c.background },
  content: { padding: 20, gap: 16, paddingBottom: 32 },
  fill: { flex: 1 },
  card: {
    backgroundColor: c.card,
    borderColor: c.border,
    borderWidth: 1,
    borderRadius: radius.lg,
    padding: 16,
    gap: 14,
  },
  sectionHeader: { gap: 2 },
  sectionTitle: { fontSize: 16, fontWeight: "600", color: c.foreground },
  sectionDescription: { fontSize: 13, color: c.textSecondary, lineHeight: 18 },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.card,
    borderRadius: radius.pill,
    paddingHorizontal: 12,
    paddingVertical: 7,
    marginRight: 8,
  },
  chipSelected: { backgroundColor: c.primaryTint, borderColor: c.primarySoft },
  chipText: { fontSize: 13, fontWeight: "500", color: c.textSecondary },
  chipTextSelected: { color: c.primarySoft, fontWeight: "600" },
  banner: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
    borderWidth: 1,
    borderColor: c.warning,
    backgroundColor: c.warningTint,
    borderRadius: radius.md,
    padding: 12,
  },
  bannerError: {
    borderColor: c.destructive,
    backgroundColor: c.destructiveTint,
  },
  bannerInfo: { borderColor: c.primarySoft, backgroundColor: c.primaryTint },
  bannerText: { fontSize: 13, fontWeight: "600", lineHeight: 18 },
  iconButton: {
    width: 40,
    height: 40,
    borderRadius: radius.md,
    alignItems: "center",
    justifyContent: "center",
  },
  iconButtonPressed: { backgroundColor: c.surface2 },
  disabled: { opacity: 0.4 },
  empty: { alignItems: "center", gap: 8, paddingVertical: 40 },
  emptyIcon: {
    width: 52,
    height: 52,
    borderRadius: radius.lg,
    backgroundColor: c.primaryTint,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 4,
  },
  emptyTitle: { fontSize: 16, fontWeight: "600", color: c.foreground },
  emptyDescription: {
    fontSize: 13,
    color: c.textSecondary,
    textAlign: "center",
    maxWidth: 280,
  },
  message: { fontSize: 13, lineHeight: 18 },
}));
