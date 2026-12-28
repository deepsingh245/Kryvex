import { Text, TextInput, View } from "react-native";
import { useTheme } from "@/providers/ThemeProvider";
import { useFieldStyles } from "./ui/field";

export interface MultilineFieldProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  rows?: number;
}

export function MultilineField({
  label,
  value,
  onChange,
  rows = 4,
}: MultilineFieldProps) {
  const styles = useFieldStyles();
  const { colors } = useTheme();
  return (
    <View style={styles.container}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        style={[styles.input, { minHeight: rows * 22 }]}
        value={value}
        onChangeText={onChange}
        multiline
        textAlignVertical="top"
        placeholderTextColor={colors.textMuted}
        accessibilityLabel={label}
      />
    </View>
  );
}
