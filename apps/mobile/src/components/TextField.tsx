import { useState } from "react";
import { Text, TextInput, View } from "react-native";
import { useTheme } from "@/providers/ThemeProvider";
import { useFieldStyles } from "./ui/field";

export interface TextFieldProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  type?: "text" | "email" | "url" | "date" | "number";
  required?: boolean;
  autoComplete?: string;
  placeholder?: string;
  autoFocus?: boolean;
  hint?: string;
}

const KEYBOARD_TYPE: Record<
  NonNullable<TextFieldProps["type"]>,
  "default" | "email-address" | "url" | "numeric"
> = {
  text: "default",
  date: "default",
  email: "email-address",
  url: "url",
  number: "numeric",
};

// `required`/`autoComplete` are accepted for prop-shape parity with the
// web TextField (ItemForm passes them uniformly across platforms) but
// aren't wired to RN visuals: RN has no native form-validation concept,
// and RN's TextInput `autoComplete` only accepts a narrow platform-specific
// token union rather than the free-form HTML autocomplete strings callers
// pass here.
export function TextField({
  label,
  value,
  onChange,
  type = "text",
  placeholder,
  autoFocus,
  hint,
}: TextFieldProps) {
  const styles = useFieldStyles();
  const { colors } = useTheme();
  const [focused, setFocused] = useState(false);
  return (
    <View style={styles.container}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        style={[styles.input, focused && styles.inputFocused]}
        value={value}
        onChangeText={onChange}
        keyboardType={KEYBOARD_TYPE[type]}
        autoCapitalize="none"
        // Off for every field: keyboards learn from autocorrect input.
        autoCorrect={false}
        placeholder={
          placeholder ?? (type === "date" ? "YYYY-MM-DD" : undefined)
        }
        placeholderTextColor={colors.textMuted}
        autoFocus={autoFocus}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        accessibilityLabel={label}
      />
      {hint ? <Text style={styles.hint}>{hint}</Text> : null}
    </View>
  );
}
