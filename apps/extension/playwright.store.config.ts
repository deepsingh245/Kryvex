import { defineConfig } from "@playwright/test";

/** Draws the Chrome Web Store screenshots. Needs the Firebase emulator. */
export default defineConfig({
  testDir: "./tests/store",
  timeout: 60_000,
  workers: 1,
  reporter: "list",
  use: { actionTimeout: 10_000 },
});
