import { useEffect, useRef, useState } from "react";
import { Text, TextInput, View } from "react-native";
import { copySecret } from "@/lib/clipboard";
import { useTheme } from "@/providers/ThemeProvider";
import { useEffectiveSettings } from "@/providers/vaultSettings";
import { IconButton } from "./ui/primitives";
import { useFieldStyles } from "./ui/field";

export interface SecretFieldProps {
  label: string;
  value: string;
  onChange?: (value: string) => void;
  readOnly?: boolean;
  required?: boolean;
  /** Hide the copy button (e.g. master-password entry). */
  copyable?: boolean;
  autoFocus?: boolean;
  onSubmitEditing?: () => void;
}

// Copy clears the clipboard after the account's clipboardClearSeconds, but
// only if it still holds this value — see src/lib/clipboard.ts.
export function SecretField({
  label,
  value,
  onChange,
  readOnly,
  copyable = true,
  autoFocus,
  onSubmitEditing,
}: SecretFieldProps) {
  const styles = useFieldStyles();
  const { colors } = useTheme();
  const [revealed, setRevealed] = useState(false);
  const [copied, setCopied] = useState(false);
  const { clipboardClearSeconds } = useEffectiveSettings();
  const copiedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (copiedTimer.current) clearTimeout(copiedTimer.current);
    },
    [],
  );

  async function handleCopy() {
    try {
      await copySecret(value, clipboardClearSeconds);
      setCopied(true);
      if (copiedTimer.current) clearTimeout(copiedTimer.current);
      copiedTimer.current = setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard can be unavailable/denied — no-op; no secret is exposed
      // either way.
    }
  }

  return (
    <View style={styles.container}>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.inputRow}>
        <TextInput
          style={[styles.inputInRow, revealed && styles.mono]}
          value={value}
          onChangeText={onChange}
          editable={!readOnly}
          secureTextEntry={!revealed}
          autoCapitalize="none"
          autoCorrect={false}
          autoFocus={autoFocus}
          onSubmitEditing={onSubmitEditing}
          importantForAutofill="no"
          placeholderTextColor={colors.textMuted}
          accessibilityLabel={label}
        />
        <IconButton
          icon={revealed ? "eye-off" : "eye"}
          label={revealed ? "Hide" : "Reveal"}
          size={18}
          color={colors.textSecondary}
          onPress={() => setRevealed((r) => !r)}
        />
        {copyable && (
          <IconButton
            icon={copied ? "check" : "copy"}
            label="Copy"
            size={18}
            color={copied ? colors.success : colors.textSecondary}
            disabled={!value}
            onPress={() => void handleCopy()}
          />
        )}
      </View>
      {copied ? (
        <Text style={styles.hint} accessibilityLiveRegion="polite">
          Copied. Clears in {clipboardClearSeconds}s.
        </Text>
      ) : null}
    </View>
  );
}
