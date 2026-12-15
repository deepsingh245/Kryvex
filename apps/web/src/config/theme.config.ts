export const THEME_PREFERENCES = ["light", "dark", "system"] as const;

export type ThemePreference = (typeof THEME_PREFERENCES)[number];
export type ResolvedTheme = Exclude<ThemePreference, "system">;

/**
 * Single configuration source for theme persistence, labels, defaults, and
 * toggle behavior. Palette values live beside Tailwind's semantic tokens in
 * app/globals.css so components never need theme-specific colors.
 */
interface ThemeConfig {
  storageKey: string;
  transitionGuardClass: string;
  defaultPreference: ThemePreference;
  defaultResolvedTheme: ResolvedTheme;
  options: ReadonlyArray<{ value: ThemePreference; label: string }>;
  next: Record<ResolvedTheme, ResolvedTheme>;
}

export const THEME_CONFIG: ThemeConfig = {
  storageKey: "kryvex-theme",
  transitionGuardClass: "theme-change-in-progress",
  defaultPreference: "system",
  defaultResolvedTheme: "dark",
  options: [
    { value: "light", label: "Light" },
    { value: "dark", label: "Dark" },
    { value: "system", label: "System" },
  ],
  next: {
    light: "dark",
    dark: "light",
  },
};

export function isResolvedTheme(value: string | null): value is ResolvedTheme {
  return value === "light" || value === "dark";
}

export function getNextTheme(current: ResolvedTheme): ResolvedTheme {
  return THEME_CONFIG.next[current];
}

/**
 * Browser/OS chrome color per resolved theme (Android status bar and task
 * switcher in the installed PWA). Must equal `--background` in globals.css so
 * the system bar reads as part of the app header.
 */
export const THEME_CHROME_COLORS: Record<ResolvedTheme, string> = {
  light: "#f4f6fc",
  dark: "#080b14",
};

/**
 * Runs before first paint: applies a saved explicit choice (preventing a
 * theme flash) and points `<meta name="theme-color">` at the resolved theme,
 * so the system status bar matches from the very first frame.
 */
export const THEME_INIT_SCRIPT = `try{var d=document.documentElement,t=localStorage.getItem("${THEME_CONFIG.storageKey}");if(t==="light"||t==="dark")d.setAttribute("data-theme",t);var r=t==="light"||t==="dark"?t:(window.matchMedia&&window.matchMedia("(prefers-color-scheme: light)").matches?"light":"dark");var m=document.querySelector('meta[name="theme-color"]');if(m)m.setAttribute("content",r==="light"?"${THEME_CHROME_COLORS.light}":"${THEME_CHROME_COLORS.dark}")}catch(e){}`;
