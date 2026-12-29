import { defineConfig } from "wxt";
export default defineConfig({
  modules: ["@wxt-dev/module-react"],
  // Browser tests build into their own folder so they never replace an
  // unpacked build you have loaded in Chrome.
  outDir: process.env.KRYVEX_EXTENSION_OUT_DIR ?? ".output",
  manifest: () => ({
    name: "Kryvex - Private Password Vault",
    short_name: "Kryvex",
    description:
      "Save, fill, and create logins with your locally encrypted Kryvex vault.",
    version: "0.1.0",
    minimum_chrome_version: "127",
    // storage: unlocked session and encrypted cache. alarms: auto-lock and
    // sync retry. offscreen + clipboardWrite: clear a copied password later.
    permissions: ["storage", "alarms", "offscreen", "clipboardWrite"],
    // Asked for only when the user chooses Kryvex over Chrome for saving.
    optional_permissions: ["privacy"],
    incognito: "not_allowed",
    icons: {
      16: "icon/16.png",
      32: "icon/32.png",
      48: "icon/48.png",
      128: "icon/128.png",
    },
    action: {
      default_title: "Open Kryvex",
      default_icon: { 16: "icon/16.png", 32: "icon/32.png" },
    },
  }),
});
