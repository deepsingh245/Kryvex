import { Text, View } from "react-native";
import { evaluateMasterPassword } from "@kryvex/validation";
import { makeStyles, useTheme } from "@/providers/ThemeProvider";
import { Icon } from "./ui/Icon";

const STRENGTH_LABELS = ["Too weak", "Weak", "Fair", "Good", "Strong"];

/**
 * Strength meter + checklist. Both derive from the shared
 * evaluateMasterPassword(), which mirrors masterPasswordSchema exactly, so
 * the screen can never mark a password "Strong" that sign-up would reject.
 */
export function PasswordRequirements({ password }: { password: string }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const { requirements, metCount } = evaluateMasterPassword(password);
  const barColor =
    metCount >= 4
      ? colors.success
      : metCount >= 2
        ? colors.warning
        : colors.destructive;
  return (
    <View style={styles.root}>
      <View style={styles.meterRow}>
        <View style={styles.track}>
          {[0, 1, 2, 3].map((i) => (
            <View
              key={i}
              style={[
                styles.segment,
                { backgroundColor: i < metCount ? barColor : colors.border },
              ]}
            />
          ))}
        </View>
        <Text style={styles.strength} accessibilityLiveRegion="polite">
          {password ? STRENGTH_LABELS[metCount] : ""}
        </Text>
      </View>
      {requirements.map((r) => (
        <View key={r.id} style={styles.item}>
          <Icon
            name={r.met ? "check-circle" : "circle"}
            size={14}
            color={r.met ? colors.success : colors.textMuted}
          />
          <Text style={[styles.itemText, r.met && styles.itemMet]}>
            {r.label}
          </Text>
        </View>
      ))}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { gap: 6 },
  meterRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  track: { flex: 1, flexDirection: "row", gap: 4 },
  segment: { flex: 1, height: 5, borderRadius: 3 },
  strength: {
    width: 64,
    fontSize: 12,
    fontWeight: "600",
    color: c.textSecondary,
    textAlign: "right",
  },
  item: { flexDirection: "row", alignItems: "center", gap: 8 },
  itemText: { fontSize: 13, color: c.textSecondary },
  itemMet: { color: c.foreground },
}));
