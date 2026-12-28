import type { ReactNode } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { makeStyles } from "@/providers/ThemeProvider";
import { radius } from "@/theme/tokens";
import { BrandLogo } from "../BrandLogo";
import { ThemeToggleButton } from "./HeaderActions";

/** Centered single-column auth layout (web's AuthPageShell on phones). */
export function AuthShell({
  title,
  subtitle,
  children,
  footer,
}: {
  title: string;
  subtitle?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
}) {
  const styles = useStyles();
  return (
    <SafeAreaView style={styles.root} edges={["top", "bottom"]}>
      <View style={styles.topRow}>
        <ThemeToggleButton />
      </View>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
        >
          <BrandLogo size={56} style={styles.brand} />
          <View style={styles.heading}>
            <Text style={styles.title} accessibilityRole="header">
              {title}
            </Text>
            {subtitle ? (
              typeof subtitle === "string" ? (
                <Text style={styles.subtitle}>{subtitle}</Text>
              ) : (
                subtitle
              )
            ) : null}
          </View>
          <View style={styles.card}>{children}</View>
          {footer ? <View style={styles.footer}>{footer}</View> : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

export function TextLink({
  children,
  onPress,
}: {
  children: string;
  onPress: () => void;
}) {
  const styles = useStyles();
  return (
    <Pressable onPress={onPress} accessibilityRole="link" hitSlop={6}>
      <Text style={styles.link}>{children}</Text>
    </Pressable>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.background },
  flex: { flex: 1 },
  topRow: { flexDirection: "row", justifyContent: "flex-end", padding: 8 },
  content: {
    flexGrow: 1,
    justifyContent: "center",
    paddingHorizontal: 20,
    paddingBottom: 32,
    gap: 20,
  },
  brand: { alignSelf: "center" },
  heading: { gap: 6, alignItems: "center" },
  title: {
    fontSize: 26,
    fontWeight: "700",
    color: c.foreground,
    textAlign: "center",
  },
  subtitle: {
    fontSize: 14,
    color: c.textSecondary,
    textAlign: "center",
    lineHeight: 20,
  },
  card: {
    backgroundColor: c.card,
    borderWidth: 1,
    borderColor: c.border,
    borderRadius: radius.xl,
    padding: 18,
    gap: 14,
  },
  footer: { alignItems: "center", gap: 12 },
  link: { fontSize: 14, fontWeight: "600", color: c.primarySoft },
}));
