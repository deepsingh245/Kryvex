/**
 * Kryvex semantic color tokens for React Native. Values mirror
 * apps/web/src/app/globals.css's light-dark() pairs, so a role means the same
 * thing on both platforms. Components read roles via useTheme(), never raw hex.
 */
export interface ThemeColors {
  background: string;
  surface: string;
  surface2: string;
  card: string;
  foreground: string;
  textSecondary: string;
  textMuted: string;
  border: string;
  borderStrong: string;
  primary: string;
  primaryPressed: string;
  primarySoft: string;
  /** Low-alpha primary fill for selected chips and icon tiles. */
  primaryTint: string;
  onPrimary: string;
  destructive: string;
  destructiveTint: string;
  success: string;
  warning: string;
  warningTint: string;
  warningText: string;
  info: string;
  overlay: string;
}

export const lightColors: ThemeColors = {
  background: "#f4f6fc",
  surface: "#fcfdff",
  surface2: "#eef2ff",
  card: "#ffffff",
  foreground: "#0f172a",
  textSecondary: "#475569",
  textMuted: "#64748b",
  border: "#dce3f1",
  borderStrong: "#c7d2e5",
  primary: "#4f46e5",
  primaryPressed: "#4338ca",
  primarySoft: "#6366f1",
  primaryTint: "rgba(79, 70, 229, 0.10)",
  onPrimary: "#ffffff",
  destructive: "#dc2626",
  destructiveTint: "rgba(220, 38, 38, 0.08)",
  success: "#059669",
  warning: "#f59e0b",
  warningTint: "#fffbeb",
  warningText: "#92400e",
  info: "#0284c7",
  overlay: "rgba(15, 23, 42, 0.45)",
};

export const darkColors: ThemeColors = {
  background: "#080b14",
  surface: "#111827",
  surface2: "#151c2b",
  card: "#1a2332",
  foreground: "#f8fafc",
  textSecondary: "#94a3b8",
  textMuted: "#7c8aa0",
  border: "#1f2937",
  borderStrong: "#334155",
  primary: "#6366f1",
  primaryPressed: "#4f46e5",
  primarySoft: "#818cf8",
  primaryTint: "rgba(129, 140, 248, 0.16)",
  onPrimary: "#ffffff",
  destructive: "#ef4444",
  destructiveTint: "rgba(239, 68, 68, 0.12)",
  success: "#10b981",
  warning: "#f59e0b",
  warningTint: "rgba(245, 158, 11, 0.12)",
  warningText: "#fbbf24",
  info: "#38bdf8",
  overlay: "rgba(0, 0, 0, 0.6)",
};

/** KRYVEX_UI_README.md radius scale (sm/md/lg/xl). */
export const radius = { sm: 4, md: 12, lg: 16, xl: 20, pill: 999 } as const;

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24 } as const;

export const font = {
  mono: "monospace",
  size: { xs: 12, sm: 13, md: 15, lg: 17, xl: 22, xxl: 28 },
} as const;
