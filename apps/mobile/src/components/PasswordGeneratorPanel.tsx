import { useState } from "react";
import { Text, View } from "react-native";
import {
  DEFAULT_GENERATOR_OPTIONS,
  generatePassword,
  type GeneratePasswordOptions,
} from "@kryvex/password-generator";
import { copySecret } from "@/lib/clipboard";
import { makeStyles, useTheme } from "@/providers/ThemeProvider";
import { useEffectiveSettings } from "@/providers/vaultSettings";
import { radius } from "@/theme/tokens";
import { BooleanField } from "./BooleanField";
import { Button } from "./Button";
import { FormMessage, IconButton } from "./ui/primitives";

export interface PasswordGeneratorPanelProps {
  // Present when embedded (e.g. in the Login form's password SecretField);
  // omitted on the standalone Generator screen.
  onUse?: (password: string) => void;
}

const LENGTH_STEP = 4;
const MIN_LENGTH = 8;
const MAX_LENGTH = 128;

// +/- stepper instead of a native range slider — avoids a new native
// dependency. Copy goes through copySecret, so the clipboard auto-clears
// like every other vault copy (web fixed the same gap in Phase 8w).
export function PasswordGeneratorPanel({ onUse }: PasswordGeneratorPanelProps) {
  const styles = useStyles();
  const { colors } = useTheme();
  const { clipboardClearSeconds } = useEffectiveSettings();
  const [options, setOptions] = useState<GeneratePasswordOptions>(
    DEFAULT_GENERATOR_OPTIONS,
  );
  const [password, setPassword] = useState(() =>
    generatePassword(DEFAULT_GENERATOR_OPTIONS),
  );
  const [message, setMessage] = useState<string | null>(null);

  function regenerate(next: GeneratePasswordOptions = options) {
    try {
      setPassword(generatePassword(next));
      setMessage(null);
    } catch {
      // Every character set disabled — leave the last valid password
      // displayed rather than clearing it to an empty/invalid value.
      setMessage("Turn on at least one character set.");
    }
  }

  function update(patch: Partial<GeneratePasswordOptions>) {
    const next = { ...options, ...patch };
    setOptions(next);
    regenerate(next);
  }

  async function handleCopy() {
    try {
      await copySecret(password, clipboardClearSeconds);
      setMessage(`Copied. Clears in ${clipboardClearSeconds}s.`);
    } catch {
      setMessage("Couldn't copy. Try again.");
    }
  }

  return (
    <View style={styles.container}>
      <View style={styles.passwordBox}>
        <Text style={styles.password} selectable={false}>
          {password}
        </Text>
      </View>

      <View style={styles.row}>
        <View style={styles.flex}>
          <Button icon="refresh-cw" onPress={() => regenerate()}>
            Regenerate
          </Button>
        </View>
        <View style={styles.flex}>
          <Button icon="copy" onPress={() => void handleCopy()}>
            Copy
          </Button>
        </View>
      </View>
      {onUse && (
        <Button variant="primary" onPress={() => onUse(password)}>
          Use
        </Button>
      )}
      {message && (
        <FormMessage tone={message.startsWith("Copied") ? "success" : "error"}>
          {message}
        </FormMessage>
      )}

      <View style={styles.lengthRow}>
        <Text style={styles.lengthLabel}>Length</Text>
        <View style={styles.stepper}>
          <IconButton
            icon="minus"
            label="Shorter"
            disabled={options.length <= MIN_LENGTH}
            color={colors.foreground}
            onPress={() =>
              update({
                length: Math.max(MIN_LENGTH, options.length - LENGTH_STEP),
              })
            }
          />
          <Text style={styles.lengthValue} accessibilityLiveRegion="polite">
            {options.length}
          </Text>
          <IconButton
            icon="plus"
            label="Longer"
            disabled={options.length >= MAX_LENGTH}
            color={colors.foreground}
            onPress={() =>
              update({
                length: Math.min(MAX_LENGTH, options.length + LENGTH_STEP),
              })
            }
          />
        </View>
      </View>

      <View style={styles.toggles}>
        <BooleanField
          label="Lowercase (a-z)"
          checked={options.includeLowercase}
          onChange={(v) => update({ includeLowercase: v })}
        />
        <BooleanField
          label="Uppercase (A-Z)"
          checked={options.includeUppercase}
          onChange={(v) => update({ includeUppercase: v })}
        />
        <BooleanField
          label="Numbers (0-9)"
          checked={options.includeDigits}
          onChange={(v) => update({ includeDigits: v })}
        />
        <BooleanField
          label="Symbols (!@#)"
          checked={options.includeSymbols}
          onChange={(v) => update({ includeSymbols: v })}
        />
        <BooleanField
          label="Exclude ambiguous"
          description="Skips look-alikes such as l, 1, O and 0."
          checked={options.excludeAmbiguous}
          onChange={(v) => update({ excludeAmbiguous: v })}
        />
      </View>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  container: {
    gap: 12,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.card,
    borderRadius: radius.lg,
    padding: 14,
  },
  passwordBox: {
    backgroundColor: c.surface2,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: c.border,
    padding: 14,
  },
  password: {
    fontFamily: "monospace",
    fontSize: 17,
    lineHeight: 24,
    color: c.foreground,
  },
  row: { flexDirection: "row", gap: 10 },
  flex: { flex: 1 },
  lengthRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  lengthLabel: { fontSize: 15, fontWeight: "500", color: c.foreground },
  stepper: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderWidth: 1,
    borderColor: c.border,
    borderRadius: radius.md,
  },
  lengthValue: {
    minWidth: 36,
    textAlign: "center",
    fontSize: 16,
    fontWeight: "600",
    color: c.foreground,
  },
  toggles: { gap: 14 },
}));
