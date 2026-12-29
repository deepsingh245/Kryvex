/**
 * Builds the extension for browser tests, always against the local Firebase
 * emulator. Explicit process variables win over any `.env.local` in WXT, so a
 * developer's real project configuration can never leak into this build; the
 * check below fails the run if that ever stops being true.
 */
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const appRoot = resolve(fileURLToPath(new URL("../..", import.meta.url)));
const outDir = ".output/e2e";

const testEnvironment = {
  KRYVEX_EXTENSION_OUT_DIR: outDir,
  WXT_FIREBASE_API_KEY: "demo-api-key",
  WXT_FIREBASE_AUTH_DOMAIN: "demo-kryvex.firebaseapp.com",
  WXT_FIREBASE_PROJECT_ID: "demo-kryvex",
  WXT_FIREBASE_STORAGE_BUCKET: "demo-kryvex.appspot.com",
  WXT_FIREBASE_APP_ID: "demo-extension-app-id",
  WXT_USE_FIREBASE_EMULATOR: "true",
  WXT_FIREBASE_EMULATOR_HOST: "127.0.0.1",
  WXT_KRYVEX_WEB_ORIGIN: "https://vault.kryvex.test",
};

const result = spawnSync("pnpm exec wxt build -b chrome --mode development", {
  cwd: appRoot,
  env: { ...process.env, ...testEnvironment },
  shell: true,
  stdio: "inherit",
});
if (result.status !== 0) process.exit(result.status ?? 1);

const worker = readFileSync(
  join(appRoot, outDir, "chrome-mv3-dev", "background.js"),
  "utf8",
);
// Bundlers may emit any quote style for string literals.
const projectIds = [...worker.matchAll(/projectId:\s*(["'`])([^"'`]+)\1/g)].map(
  (match) => match[2],
);
const foreign = projectIds.filter((id) => id !== "demo-kryvex");
if (!projectIds.includes("demo-kryvex") || foreign.length > 0) {
  process.stderr.write(
    "Refusing to run browser tests: the build is not pinned to the emulator.\n",
  );
  process.exit(1);
}
