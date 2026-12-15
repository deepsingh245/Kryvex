import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // Firebase's Installations SDK (used internally by Functions'
    // httpsCallable) needs IndexedDB, which only exists in real
    // browser/React Native environments — not plain Node/Vitest. Without
    // this polyfill, calls to the emulator fail with a misleading
    // "Unauthenticated [401]" even though the function itself runs fine
    // server-side. Test-environment-only; production clients (apps/web,
    // apps/mobile) have real IndexedDB/AsyncStorage and don't need this.
    setupFiles: ["fake-indexeddb/auto"],
    // End-to-end tests derive production-strength Argon2 keys and make
    // requests through cold Auth, Firestore, and Functions emulators.
    // Allow the slowest supported CI hosts to complete those operations.
    testTimeout: 60000,
  },
});
