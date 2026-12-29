import { useEffect, useState } from "react";

export type ThemeChoice = "system" | "light" | "dark";
const KEY = "kryvex-theme";

const systemTheme = () =>
  matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";

/** Stored per browser; also followed by Kryvex's cards on web pages. */
export function useTheme(): [
  "light" | "dark",
  ThemeChoice,
  (choice: ThemeChoice) => void,
] {
  const [choice, setChoice] = useState<ThemeChoice>("system");
  const theme = choice === "system" ? systemTheme() : choice;

  useEffect(() => {
    void chrome.storage.local.get(KEY).then((stored) => {
      const saved = stored[KEY];
      if (saved === "light" || saved === "dark") setChoice(saved);
    });
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  return [
    theme,
    choice,
    (next) => {
      setChoice(next);
      void (next === "system"
        ? chrome.storage.local.remove(KEY)
        : chrome.storage.local.set({ [KEY]: next }));
    },
  ];
}
