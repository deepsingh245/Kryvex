"use client";

import { useCallback, useSyncExternalStore } from "react";

export type VaultView = "dense" | "list";

/**
 * Non-sensitive UI preference (which vault list layout to show), per
 * device. localStorage rather than the Firestore settings doc: it must be
 * readable synchronously on first render so the list never flickers between
 * layouts, and it needs no backend change.
 */
export const VAULT_VIEW_STORAGE_KEY = "kryvex-vault-view";
const DEFAULT_VIEW: VaultView = "dense";

const listeners = new Set<() => void>();
// Fallback when storage is blocked (private mode): still switches for the
// lifetime of the page, just doesn't survive a restart.
let memoryView: VaultView = DEFAULT_VIEW;

function read(): VaultView {
  try {
    const stored = localStorage.getItem(VAULT_VIEW_STORAGE_KEY);
    return stored === "dense" || stored === "list" ? stored : DEFAULT_VIEW;
  } catch {
    // Storage unavailable — use the in-memory value for this page.
    return memoryView;
  }
}

function subscribe(onChange: () => void) {
  listeners.add(onChange);
  window.addEventListener("storage", onChange);
  return () => {
    listeners.delete(onChange);
    window.removeEventListener("storage", onChange);
  };
}

export function useVaultViewPreference(): [VaultView, (v: VaultView) => void] {
  const view = useSyncExternalStore(subscribe, read, () => DEFAULT_VIEW);
  const setView = useCallback((next: VaultView) => {
    memoryView = next;
    try {
      localStorage.setItem(VAULT_VIEW_STORAGE_KEY, next);
    } catch {
      // Won't persist, but this session still switches (memoryView).
    }
    listeners.forEach((l) => l());
  }, []);
  return [view, setView];
}
