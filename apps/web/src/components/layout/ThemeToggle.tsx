"use client";

import { Monitor, Moon, Sun } from "lucide-react";
import { cn, SegmentedControl } from "@kryvex/ui";
import {
  getNextTheme,
  THEME_CONFIG,
  type ThemePreference,
} from "@/config/theme.config";
import { useTheme } from "@/providers/ThemeProvider";

const THEME_ICONS: Record<ThemePreference, typeof Sun> = {
  light: Sun,
  dark: Moon,
  system: Monitor,
};

interface ThemeToggleProps {
  className?: string;
  size?: "default" | "touch";
}

/** Compact one-tap toggle: flips between light and dark. */
export function ThemeToggle({ className, size = "default" }: ThemeToggleProps) {
  const { resolved, setPreference } = useTheme();
  const next = getNextTheme(resolved);
  return (
    <button
      type="button"
      onClick={() => setPreference(next)}
      aria-label={`Switch to ${next} theme`}
      title={`Switch to ${next} theme`}
      className={cn(
        "flex items-center justify-center rounded-md text-text-secondary transition-colors hover:bg-surface-2 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        size === "touch" ? "h-11 w-11" : "h-10 w-10",
        className,
      )}
    >
      {resolved === "dark" ? (
        <Sun className="h-5 w-5" strokeWidth={1.75} />
      ) : (
        <Moon className="h-5 w-5" strokeWidth={1.75} />
      )}
    </button>
  );
}

/** Shared top-level placement for full-page layouts such as authentication. */
export function PageThemeToggle({ className }: { className?: string }) {
  return (
    <ThemeToggle
      className={cn(
        "absolute top-[max(1.25rem,var(--safe-top))] right-[max(1.25rem,var(--safe-right))] z-30 sm:right-8 lg:right-6 lg:top-8 xl:right-7",
        className,
      )}
    />
  );
}

const THEME_SEGMENTS = THEME_CONFIG.options.map(({ value, label }) => ({
  value,
  label,
  icon: THEME_ICONS[value],
}));

/** Three-way selector (light / dark / system) for settings. */
export function ThemeSelector() {
  const { preference, setPreference } = useTheme();
  return (
    <SegmentedControl
      aria-label="Theme"
      value={preference}
      onChange={setPreference}
      options={THEME_SEGMENTS}
    />
  );
}
