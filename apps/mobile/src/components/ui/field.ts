import { makeStyles } from "@/providers/ThemeProvider";
import { radius } from "@/theme/tokens";

/** Shared label/input styling for every form field component. */
export const useFieldStyles = makeStyles((c) => ({
  container: { gap: 6 },
  label: { fontSize: 13, fontWeight: "600", color: c.textSecondary },
  input: {
    minHeight: 46,
    borderWidth: 1,
    borderColor: c.borderStrong,
    backgroundColor: c.surface,
    color: c.foreground,
    borderRadius: radius.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
  },
  inputFocused: { borderColor: c.primarySoft },
  inputRow: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderColor: c.borderStrong,
    backgroundColor: c.surface,
    borderRadius: radius.md,
    paddingLeft: 12,
    paddingRight: 4,
    minHeight: 46,
  },
  inputInRow: {
    flex: 1,
    color: c.foreground,
    fontSize: 15,
    paddingVertical: 10,
  },
  mono: { fontFamily: "monospace" },
  hint: { fontSize: 12, color: c.textMuted },
}));
