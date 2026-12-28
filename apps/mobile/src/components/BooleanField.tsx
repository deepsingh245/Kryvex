import { Switch, Text, View } from "react-native";
import { makeStyles, useTheme } from "@/providers/ThemeProvider";

export interface BooleanFieldProps {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  description?: string;
  disabled?: boolean;
}

export function BooleanField({
  label,
  checked,
  onChange,
  description,
  disabled,
}: BooleanFieldProps) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <View style={styles.row}>
      <View style={styles.text}>
        <Text style={styles.label}>{label}</Text>
        {description ? (
          <Text style={styles.description}>{description}</Text>
        ) : null}
      </View>
      <Switch
        value={checked}
        onValueChange={onChange}
        disabled={disabled}
        accessibilityLabel={label}
        trackColor={{ false: colors.borderStrong, true: colors.primary }}
        thumbColor={colors.onPrimary}
      />
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  text: { flex: 1, gap: 2 },
  label: { fontSize: 15, fontWeight: "500", color: c.foreground },
  description: { fontSize: 12, color: c.textSecondary, lineHeight: 17 },
}));
