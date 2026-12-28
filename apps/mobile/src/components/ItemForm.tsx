import { useState } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { makeStyles, useTheme } from "@/providers/ThemeProvider";
import { radius } from "@/theme/tokens";
import { Card, FormMessage, IconButton, SectionHeader } from "./ui/primitives";
import { useFieldStyles } from "./ui/field";
import type { CustomField, ItemContent, ItemType } from "@kryvex/types";
import { itemContentSchema } from "@kryvex/validation";
import { ITEM_TYPE_FIELD_CONFIG, type ItemFieldConfig } from "@kryvex/ui";
import { BooleanField } from "./BooleanField";
import { Button } from "./Button";
import { CustomFieldsEditor } from "./CustomFieldsEditor";
import { DateField } from "./DateField";
import { MultilineField } from "./MultilineField";
import { PasswordGeneratorPanel } from "./PasswordGeneratorPanel";
import { SecretField } from "./SecretField";
import { TagsInput } from "./TagsInput";
import { TextField } from "./TextField";

export interface ItemFormProps {
  type: ItemType;
  initialContent?: ItemContent;
  onSubmit: (content: ItemContent) => void;
  onCancel: () => void;
  submitting?: boolean;
  /** Existing vault tags, offered as suggestions in the Tags input. */
  tagSuggestions?: string[];
}

interface RecoveryCode {
  code: string;
  used: boolean;
}

function defaultFixedValue(kind: ItemFieldConfig["kind"]): unknown {
  switch (kind) {
    case "multiUrl":
      return [] as string[];
    case "codeList":
      return [] as RecoveryCode[];
    case "boolean":
      return false;
    default:
      return "";
  }
}

function initFixedFields(
  type: ItemType,
  initialContent: ItemContent | undefined,
): Record<string, unknown> {
  const config = ITEM_TYPE_FIELD_CONFIG[type];
  const fields: Record<string, unknown> = {};
  for (const field of config) {
    const existing = initialContent
      ? (initialContent as unknown as Record<string, unknown>)[field.key]
      : undefined;
    fields[field.key] = existing ?? defaultFixedValue(field.kind);
  }
  return fields;
}

/**
 * Generic, data-driven Add/Edit form — RN counterpart of
 * packages/ui/src/components/ItemForm.tsx, same validation logic
 * (itemContentSchema) and same ITEM_TYPE_FIELD_CONFIG-driven field
 * rendering, RN JSX instead of DOM JSX.
 */
export function ItemForm({
  type,
  initialContent,
  onSubmit,
  onCancel,
  submitting,
  tagSuggestions,
}: ItemFormProps) {
  const styles = useStyles();
  const fieldStyles = useFieldStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const [title, setTitle] = useState(initialContent?.title ?? "");
  const [passwordChangedOn, setPasswordChangedOn] = useState(
    initialContent?.type === "login" || initialContent?.type === "email"
      ? (initialContent.passwordChangedOn ?? "")
      : "",
  );
  const [tags, setTags] = useState<string[]>(initialContent?.tags ?? []);
  const [notes, setNotes] = useState(initialContent?.notes ?? "");
  const [customFields, setCustomFields] = useState<CustomField[]>(
    initialContent?.customFields ?? [],
  );
  const [fixedFields, setFixedFields] = useState<Record<string, unknown>>(() =>
    initFixedFields(type, initialContent),
  );
  const [showGenerator, setShowGenerator] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const config = ITEM_TYPE_FIELD_CONFIG[type];

  function updateFixed(key: string, value: unknown) {
    setFixedFields((prev) => ({ ...prev, [key]: value }));
  }

  function handleSubmit() {
    setError(null);

    // Spread initialContent FIRST, same as packages/ui's ItemForm: it carries
    // fields this form never edits (attachmentId, front/backAttachmentId).
    // Without it, editing an attachment item fails validation or would drop
    // its file reference. Everything the form edits is spread after and wins.
    const candidate = {
      ...(initialContent ?? {}),
      type,
      title,
      tags,
      notes: notes || undefined,
      customFields,
      ...fixedFields,
      ...(type === "login" || type === "email"
        ? { passwordChangedOn: passwordChangedOn || undefined }
        : {}),
    };

    const parsed = itemContentSchema.safeParse(candidate);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Invalid item.");
      return;
    }
    onSubmit(parsed.data);
  }

  function renderFixedField(field: ItemFieldConfig) {
    const value = fixedFields[field.key];

    switch (field.kind) {
      case "secret": {
        const stringValue = typeof value === "string" ? value : "";
        return (
          <View key={field.key} style={{ gap: 8 }}>
            <SecretField
              label={field.label}
              value={stringValue}
              onChange={(v) => updateFixed(field.key, v)}
            />
            {type === "login" && field.key === "password" && (
              <View style={{ gap: 8 }}>
                <Button
                  size="sm"
                  variant="ghost"
                  icon="refresh-cw"
                  onPress={() => setShowGenerator((s) => !s)}
                >
                  {showGenerator ? "Hide generator" : "Generate password"}
                </Button>
                {showGenerator && (
                  <PasswordGeneratorPanel
                    onUse={(generated) => {
                      updateFixed(field.key, generated);
                      setShowGenerator(false);
                    }}
                  />
                )}
              </View>
            )}
          </View>
        );
      }
      case "multiline":
        return (
          <MultilineField
            key={field.key}
            label={field.label}
            value={typeof value === "string" ? value : ""}
            onChange={(v) => updateFixed(field.key, v)}
          />
        );
      case "boolean":
        return (
          <BooleanField
            key={field.key}
            label={field.label}
            checked={value === true}
            onChange={(v) => updateFixed(field.key, v)}
          />
        );
      case "date":
        return (
          <DateField
            key={field.key}
            label={field.label}
            value={typeof value === "string" ? value : ""}
            onChange={(v) => updateFixed(field.key, v)}
          />
        );
      case "multiUrl":
        return (
          <TagsInput
            key={field.key}
            label={field.label}
            values={Array.isArray(value) ? (value as string[]) : []}
            onChange={(v) => updateFixed(field.key, v)}
            placeholder="Add a URL"
          />
        );
      case "codeList": {
        const codes = Array.isArray(value) ? (value as RecoveryCode[]) : [];
        return (
          <View key={field.key} style={{ gap: 6 }}>
            <Text style={fieldStyles.label}>{field.label}</Text>
            {codes.map((code, index) => (
              <View key={index} style={styles.codeRow}>
                <TextInput
                  style={[fieldStyles.input, styles.codeInput]}
                  value={code.code}
                  autoCapitalize="none"
                  autoCorrect={false}
                  accessibilityLabel={`Recovery code ${index + 1}`}
                  onChangeText={(text) => {
                    const next = [...codes];
                    next[index] = { ...next[index]!, code: text };
                    updateFixed(field.key, next);
                  }}
                />
                <IconButton
                  icon="trash-2"
                  label="Remove"
                  size={18}
                  color={colors.destructive}
                  onPress={() =>
                    updateFixed(
                      field.key,
                      codes.filter((_, i) => i !== index),
                    )
                  }
                />
              </View>
            ))}
            <Button
              icon="plus"
              size="sm"
              onPress={() =>
                updateFixed(field.key, [...codes, { code: "", used: false }])
              }
            >
              Add code
            </Button>
          </View>
        );
      }
      case "url":
      case "email":
      case "number":
      case "text":
      default:
        return (
          <TextField
            key={field.key}
            label={field.label}
            value={typeof value === "string" ? value : ""}
            type={
              field.kind === "url"
                ? "url"
                : field.kind === "email"
                  ? "email"
                  : field.kind === "number"
                    ? "number"
                    : "text"
            }
            onChange={(v) => updateFixed(field.key, v)}
          />
        );
    }
  }

  return (
    <KeyboardAvoidingView
      style={styles.root}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <ScrollView
        contentContainerStyle={styles.form}
        keyboardShouldPersistTaps="handled"
      >
        <Card>
          <SectionHeader title="Details" />
          <TextField label="Title" value={title} onChange={setTitle} />
          {config.map((field) => renderFixedField(field))}
          {(type === "login" || type === "email") && (
            <DateField
              label="Password last changed (optional)"
              value={passwordChangedOn}
              onChange={setPasswordChangedOn}
            />
          )}
        </Card>

        <Card>
          <SectionHeader title="Organize" />
          <TagsInput
            label="Tags"
            values={tags}
            onChange={setTags}
            placeholder="Add a tag"
            {...(tagSuggestions ? { suggestions: tagSuggestions } : {})}
          />
          <MultilineField
            label="Notes"
            value={notes}
            onChange={setNotes}
            rows={3}
          />
          <CustomFieldsEditor
            fields={customFields}
            onChange={setCustomFields}
          />
        </Card>

        {error && <FormMessage>{error}</FormMessage>}
      </ScrollView>

      <View
        style={[styles.actions, { paddingBottom: Math.max(insets.bottom, 12) }]}
      >
        <View style={styles.flex}>
          <Button onPress={onCancel} disabled={submitting}>
            Cancel
          </Button>
        </View>
        <View style={styles.flex}>
          <Button
            variant="primary"
            onPress={handleSubmit}
            disabled={submitting}
          >
            {submitting ? "Saving…" : "Save"}
          </Button>
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1 },
  form: { gap: 16, padding: 16, paddingBottom: 24 },
  actions: {
    flexDirection: "row",
    gap: 10,
    paddingHorizontal: 16,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: c.border,
    backgroundColor: c.surface,
  },
  flex: { flex: 1 },
  codeRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  codeInput: { flex: 1, fontFamily: "monospace", borderRadius: radius.md },
}));
