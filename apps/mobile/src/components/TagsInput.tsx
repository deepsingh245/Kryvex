import { useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import { makeStyles, useTheme } from "@/providers/ThemeProvider";
import { radius } from "@/theme/tokens";
import { Icon } from "./ui/Icon";
import { IconButton } from "./ui/primitives";
import { useFieldStyles } from "./ui/field";

export interface TagsInputProps {
  label: string;
  values: string[];
  onChange: (values: string[]) => void;
  placeholder?: string;
  /** Existing vault tags offered as one-tap suggestions (web parity). */
  suggestions?: string[];
}

// Shared by ItemContentBase.tags and LoginContent.websites — both are
// plain string lists edited as removable chips, same as web's TagsInput.
export function TagsInput({
  label,
  values,
  onChange,
  placeholder,
  suggestions = [],
}: TagsInputProps) {
  const field = useFieldStyles();
  const styles = useStyles();
  const { colors } = useTheme();
  const [draft, setDraft] = useState("");

  function add(value: string) {
    const trimmed = value.trim();
    if (trimmed && !values.includes(trimmed)) {
      onChange([...values, trimmed]);
    }
  }

  function commit() {
    add(draft);
    setDraft("");
  }

  function remove(value: string) {
    onChange(values.filter((v) => v !== value));
  }

  const needle = draft.trim().toLowerCase();
  const offered = suggestions
    .filter((s) => !values.includes(s))
    .filter((s) => !needle || s.toLowerCase().includes(needle))
    .slice(0, 8);

  return (
    <View style={field.container}>
      <Text style={field.label}>{label}</Text>
      {values.length > 0 && (
        <View style={styles.chipRow}>
          {values.map((value) => (
            <Pressable
              key={value}
              style={styles.chip}
              onPress={() => remove(value)}
              accessibilityRole="button"
              accessibilityLabel={`Remove ${value}`}
            >
              <Text style={styles.chipText}>{value}</Text>
              <Icon name="x" size={12} color={colors.textSecondary} />
            </Pressable>
          ))}
        </View>
      )}
      <View style={field.inputRow}>
        <TextInput
          style={field.inputInRow}
          value={draft}
          placeholder={placeholder}
          placeholderTextColor={colors.textMuted}
          onChangeText={setDraft}
          onSubmitEditing={commit}
          onBlur={commit}
          autoCapitalize="none"
          autoCorrect={false}
          accessibilityLabel={`Add to ${label}`}
        />
        <IconButton
          icon="plus"
          label="Add"
          size={18}
          color={colors.primarySoft}
          onPress={commit}
        />
      </View>
      {offered.length > 0 && (
        <View style={styles.chipRow}>
          {offered.map((s) => (
            <Pressable
              key={s}
              style={styles.suggestion}
              onPress={() => {
                add(s);
                setDraft("");
              }}
              accessibilityRole="button"
              accessibilityLabel={`Add tag ${s}`}
            >
              <Icon name="plus" size={12} color={colors.textMuted} />
              <Text style={styles.suggestionText}>{s}</Text>
            </Pressable>
          ))}
        </View>
      )}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  chipRow: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: c.primaryTint,
    borderRadius: radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  chipText: { fontSize: 13, color: c.foreground, fontWeight: "500" },
  suggestion: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: c.borderStrong,
    borderRadius: radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  suggestionText: { fontSize: 12, color: c.textSecondary },
}));
