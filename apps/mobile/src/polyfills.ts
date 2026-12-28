/**
 * Must be imported FIRST, before any @kryvex/crypto import — Hermes has no
 * crypto.getRandomValues, and @noble/hashes' randomBytes() throws rather
 * than silently degrading if it's missing. expo-standard-web-crypto wraps
 * the native module already present inside the Expo Go binary, so no
 * `expo prebuild` is needed. See docs/DEVELOPMENT.md / the Phase 2 plan for
 * why a WASM/native Argon2id isn't used here instead.
 */
import { polyfillWebCrypto } from "expo-standard-web-crypto";

polyfillWebCrypto();

// zip.js (encrypted .kryvex backups, @kryvex/vault/backup) is built on the
// WHATWG streams API, which Hermes lacks, and subclasses TransformStream when
// it loads. Install pure-JS streams here, before anything can import zip.js
// (this module must not import it itself: imports are hoisted above the
// assignment below). zip.js is configured in src/lib/backupFiles.ts.
// Loaded by explicit file path: the package has no exports map, and its
// `ponyfill/es2018` subpath (a nested package.json pointing outside its
// folder) resolves to nothing under Metro.
const g = globalThis as Record<string, unknown>;
if (typeof g.ReadableStream === "undefined") {
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- conditional polyfill
  const streams = require("web-streams-polyfill/dist/ponyfill.es2018.js") as {
    ReadableStream: unknown;
    WritableStream: unknown;
    TransformStream: unknown;
  };
  g.ReadableStream = streams.ReadableStream;
  g.WritableStream = streams.WritableStream;
  g.TransformStream = streams.TransformStream;
}
