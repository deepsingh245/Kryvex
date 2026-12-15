"use client";

import { Toaster } from "sonner";
import { useTheme } from "@/providers/ThemeProvider";

export function ThemedToaster() {
  const { resolved } = useTheme();
  return (
    <Toaster
      theme={resolved}
      richColors
      closeButton
      // Phones: clear the bottom tab bar and the gesture-bar safe area.
      mobileOffset={{
        bottom:
          "calc(var(--mobile-tab-bar-height) + var(--safe-bottom) + 0.75rem)",
      }}
    />
  );
}
