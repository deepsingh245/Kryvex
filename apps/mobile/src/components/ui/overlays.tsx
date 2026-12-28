import type { ReactNode } from "react";
import { Modal, Pressable, Text, View } from "react-native";
import { makeStyles, useTheme } from "@/providers/ThemeProvider";
import { radius } from "@/theme/tokens";
import { Button } from "../Button";
import { Icon, type IconName } from "./Icon";

/** Centered confirmation dialog (RN Modal), e.g. "Delete this item?". */
export function ConfirmDialog({
  visible,
  title,
  description,
  confirmLabel,
  destructive,
  busy,
  onConfirm,
  onCancel,
}: {
  visible: boolean;
  title: string;
  description?: string;
  confirmLabel: string;
  destructive?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const styles = useStyles();
  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onCancel}
    >
      <View style={styles.backdrop}>
        <View style={styles.dialog} accessibilityViewIsModal>
          <Text style={styles.title} accessibilityRole="header">
            {title}
          </Text>
          {description ? (
            <Text style={styles.description}>{description}</Text>
          ) : null}
          <View style={styles.actions}>
            <View style={styles.flex}>
              <Button onPress={onCancel} disabled={busy}>
                Cancel
              </Button>
            </View>
            <View style={styles.flex}>
              <Button
                variant={destructive ? "danger" : "primary"}
                onPress={onConfirm}
                loading={busy}
              >
                {confirmLabel}
              </Button>
            </View>
          </View>
        </View>
      </View>
    </Modal>
  );
}

export interface ActionMenuItem {
  label: string;
  icon: IconName;
  onPress: () => void;
  destructive?: boolean;
}

/** Bottom action sheet — the mobile form of web's floating three-dot menu. */
export function ActionSheet({
  visible,
  title,
  items,
  onClose,
  children,
}: {
  visible: boolean;
  title?: string;
  items: ActionMenuItem[];
  onClose: () => void;
  children?: ReactNode;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <Pressable
        style={styles.sheetBackdrop}
        onPress={onClose}
        accessibilityLabel="Close menu"
      >
        <Pressable style={styles.sheet} onPress={() => undefined}>
          <View style={styles.handle} />
          {title ? <Text style={styles.sheetTitle}>{title}</Text> : null}
          {children}
          {items.map((item) => (
            <Pressable
              key={item.label}
              accessibilityRole="menuitem"
              style={({ pressed }) => [
                styles.sheetItem,
                pressed && styles.sheetItemPressed,
              ]}
              onPress={() => {
                onClose();
                item.onPress();
              }}
            >
              <Icon
                name={item.icon}
                size={18}
                color={
                  item.destructive ? colors.destructive : colors.foreground
                }
              />
              <Text
                style={[
                  styles.sheetItemText,
                  item.destructive && { color: colors.destructive },
                ]}
              >
                {item.label}
              </Text>
            </Pressable>
          ))}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const useStyles = makeStyles((c) => ({
  backdrop: {
    flex: 1,
    backgroundColor: c.overlay,
    justifyContent: "center",
    padding: 24,
  },
  dialog: {
    backgroundColor: c.card,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: c.border,
    padding: 20,
    gap: 12,
  },
  title: { fontSize: 18, fontWeight: "600", color: c.foreground },
  description: { fontSize: 14, color: c.textSecondary, lineHeight: 20 },
  actions: { flexDirection: "row", gap: 10, marginTop: 8 },
  flex: { flex: 1 },
  sheetBackdrop: {
    flex: 1,
    backgroundColor: c.overlay,
    justifyContent: "flex-end",
  },
  sheet: {
    backgroundColor: c.card,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    paddingHorizontal: 12,
    paddingTop: 8,
    paddingBottom: 28,
  },
  handle: {
    alignSelf: "center",
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: c.borderStrong,
    marginBottom: 8,
  },
  sheetTitle: {
    fontSize: 13,
    fontWeight: "600",
    color: c.textMuted,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  sheetItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    paddingHorizontal: 12,
    paddingVertical: 14,
    borderRadius: radius.md,
  },
  sheetItemPressed: { backgroundColor: c.surface2 },
  sheetItemText: { fontSize: 15, color: c.foreground, fontWeight: "500" },
}));
