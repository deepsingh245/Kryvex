import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { StyleSheet, useColorScheme } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as SystemUI from "expo-system-ui";
import { StatusBar } from "expo-status-bar";
import { darkColors, lightColors, type ThemeColors } from "@/theme/tokens";

export type ThemePreference = "system" | "light" | "dark";
export type ResolvedScheme = "light" | "dark";

/** Same key web uses in localStorage. A non-sensitive UI preference only. */
export const THEME_STORAGE_KEY = "kryvex-theme";

interface ThemeContextValue {
  scheme: ResolvedScheme;
  colors: ThemeColors;
  preference: ThemePreference;
  setPreference: (next: ThemePreference) => void;
}

const fallback: ThemeContextValue = {
  scheme: "light",
  colors: lightColors,
  preference: "system",
  setPreference: () => undefined,
};

const ThemeContext = createContext<ThemeContextValue>(fallback);

function isPreference(value: unknown): value is ThemePreference {
  return value === "system" || value === "light" || value === "dark";
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const system = useColorScheme();
  const [preference, setPreferenceState] = useState<ThemePreference>("system");

  useEffect(() => {
    let cancelled = false;
    void AsyncStorage.getItem(THEME_STORAGE_KEY)
      .then((stored) => {
        if (!cancelled && isPreference(stored)) setPreferenceState(stored);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  const setPreference = useCallback((next: ThemePreference) => {
    setPreferenceState(next);
    void AsyncStorage.setItem(THEME_STORAGE_KEY, next).catch(() => undefined);
  }, []);

  const scheme: ResolvedScheme =
    preference === "system"
      ? system === "dark"
        ? "dark"
        : "light"
      : preference;
  const colors = scheme === "dark" ? darkColors : lightColors;

  useEffect(() => {
    void SystemUI.setBackgroundColorAsync(colors.background).catch(
      () => undefined,
    );
  }, [colors.background]);

  const value = useMemo(
    () => ({ scheme, colors, preference, setPreference }),
    [scheme, colors, preference, setPreference],
  );

  return (
    <ThemeContext.Provider value={value}>
      <StatusBar style={scheme === "dark" ? "light" : "dark"} />
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme(): ThemeContextValue {
  return useContext(ThemeContext);
}

/**
 * Builds a StyleSheet from theme colors once per scheme:
 *   const useStyles = makeStyles((c) => ({ root: { backgroundColor: c.card } }));
 *   const styles = useStyles();
 */
export function makeStyles<T extends StyleSheet.NamedStyles<T>>(
  factory: (colors: ThemeColors) => T,
) {
  const cache = new Map<ThemeColors, T>();
  return function useStyles(): T {
    const { colors } = useTheme();
    let styles = cache.get(colors);
    if (!styles) {
      styles = StyleSheet.create(factory(colors));
      cache.set(colors, styles);
    }
    return styles;
  };
}
