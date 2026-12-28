import { ScrollView, Text, TextInput, View } from "react-native";
import { makeStyles, useTheme } from "@/providers/ThemeProvider";
import { radius } from "@/theme/tokens";
import { Chip, IconButton } from "./ui/primitives";
import { useFieldStyles } from "./ui/field";
import type { CustomField, CustomFieldType } from "@kryvex/types";
import { randomId } from "@/lib/randomId";
import { BooleanField } from "./BooleanField";
import { Button } from "./Button";
import { DateField } from "./DateField";
import { MultilineField } from "./MultilineField";
import { SecretField } from "./SecretField";
import { TextField } from "./TextField";

const CUSTOM_FIELD_TYPES: CustomFieldType[] = [
  "text",
  "secret",
  "url",
  "email",
  "number",
  "date",
  "multiline",
  "boolean",
  "totp",
];

export interface CustomFieldsEditorProps {
  fields: CustomField[];
  onChange: (fields: CustomField[]) => void;
}

function newFieldId(): string {
  return randomId("field");
}

export function CustomFieldsEditor({
  fields,
  onChange,
}: CustomFieldsEditorProps) {
  const styles = useStyles();
  const field = useFieldStyles();
  const { colors } = useTheme();
  function update(index: number, patch: Partial<CustomField>) {
    const next = [...fields];
    next[index] = { ...next[index]!, ...patch };
    onChange(next);
  }

  function remove(index: number) {
    onChange(fields.filter((_, i) => i !== index));
  }

  function add() {
    onChange([
      ...fields,
      { id: newFieldId(), label: "", type: "text", value: "" },
    ]);
  }

  return (
    <View style={styles.container}>
      <Text style={styles.heading}>Custom fields</Text>
      {fields.map((entry, index) => (
        <View key={entry.id} style={styles.row}>
          <View style={styles.labelRow}>
            <TextInput
              style={[field.input, styles.labelInput]}
              value={entry.label}
              placeholder="Label"
              placeholderTextColor={colors.textMuted}
              accessibilityLabel="Field label"
              autoCorrect={false}
              onChangeText={(label) => update(index, { label })}
            />
            <IconButton
              icon="trash-2"
              label="Remove"
              size={18}
              color={colors.destructive}
              onPress={() => remove(index)}
            />
          </View>

          {/* Field-type picker reuses the tag-chip interaction pattern
              instead of a native <select>/picker dependency. */}
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            <View style={styles.typeChipRow}>
              {CUSTOM_FIELD_TYPES.map((type) => (
                <Chip
                  key={type}
                  label={type}
                  selected={entry.type === type}
                  onPress={() => update(index, { type })}
                />
              ))}
            </View>
          </ScrollView>

          {entry.type === "secret" || entry.type === "totp" ? (
            <SecretField
              label="Value"
              value={entry.value}
              onChange={(value) => update(index, { value })}
            />
          ) : entry.type === "multiline" ? (
            <MultilineField
              label="Value"
              value={entry.value}
              onChange={(value) => update(index, { value })}
            />
          ) : entry.type === "boolean" ? (
            <BooleanField
              label="Value"
              checked={entry.value === "true"}
              onChange={(checked) => update(index, { value: String(checked) })}
            />
          ) : entry.type === "date" ? (
            <DateField
              label="Value"
              value={entry.value}
              onChange={(value) => update(index, { value })}
            />
          ) : (
            <TextField
              label="Value"
              value={entry.value}
              type={
                entry.type === "email"
                  ? "email"
                  : entry.type === "url"
                    ? "url"
                    : entry.type === "number"
                      ? "number"
                      : "text"
              }
              onChange={(value) => update(index, { value })}
            />
          )}
        </View>
      ))}
      <Button onPress={add} icon="plus">
        Add field
      </Button>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  container: { gap: 10 },
  heading: { fontSize: 13, fontWeight: "600", color: c.textSecondary },
  row: {
    gap: 10,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.surface2,
    borderRadius: radius.md,
    padding: 12,
  },
  labelRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  labelInput: { flex: 1 },
  typeChipRow: { flexDirection: "row" },
}));
