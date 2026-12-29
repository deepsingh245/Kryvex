import { defineConfig } from "@playwright/test";

/**
 * Needs the Firebase emulator; `pnpm test:e2e` in the repository root
 * starts it. Files run side by side, each with its own browser and account.
 */
export default defineConfig({
  testDir: "./tests/e2e",
  timeout: 45_000,
  fullyParallel: false,
  workers: 3,
  reporter: "list",
  use: { actionTimeout: 10_000 },
});
