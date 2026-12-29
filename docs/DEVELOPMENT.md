# Kryvex — Development Guide

Status: Phase 2 (Authentication) complete — the commands below are real and
verified. This is the reference for "how do I run/test this" — kept in sync
as tooling is added.

## 1. Confirmed local tooling (this environment)

| Tool                | Version  |
| ------------------- | -------- |
| Node.js             | v24.13.0 |
| npm                 | 11.6.2   |
| pnpm (via Corepack) | 12.3.4   |
| git                 | 2.45.1   |
| firebase-tools      | 15.25.1  |

Mobile: Expo is used via the local per-project `expo` package and
`npx create-expo-app` at scaffolding time rather than the deprecated global
`expo-cli`.

## 2. Package manager & monorepo tooling

- **pnpm workspaces** for dependency management (`pnpm-workspace.yaml`).
- **Turborepo** for task orchestration/caching across `apps/*` and
  `packages/*` (`turbo.json`).
- Enable pnpm via Corepack: `corepack enable` (already available in this
  environment).

## 3. Root scripts

```bash
pnpm install           # install all workspace dependencies
pnpm dev                # run web + mobile dev servers via turbo
pnpm build              # build all apps/packages
pnpm lint                # lint all workspaces, then `prettier --check .`
pnpm format             # `prettier --write .`
pnpm typecheck          # tsc --noEmit across workspaces (apps/web also runs `next typegen` first)
pnpm test               # unit tests (Vitest for packages/apps/web, Jest for apps/mobile)
pnpm test:security      # Firestore/Storage rules tests, run only via `firebase emulators:exec`
pnpm test:auth          # Auth/prelogin flow tests, run only via `firebase emulators:exec` (rebuilds firebase/functions first)
pnpm test:e2e           # Chrome extension in a real Chromium, run only via `firebase emulators:exec` (not in CI)
```

The root unit-test command runs package suites one at a time so the
production-strength Argon2 backup tests do not compete for CPU and memory.
Mobile Jest also runs in-band and exits after its assertions; its 30-second
test limit, the web/UI 15-second limits, and the auth emulator's longer
recovery limit allow for cold starts on CI hosts without weakening KDF settings.

Known TypeScript-6.0.3-under-pnpm quirks worked around in the shared config
(`packages/tsconfig/base.json`, `apps/mobile/tsconfig.json`) rather than left
as recurring friction:

- `@types/node`/`@types/jest` aren't reliably auto-discovered per-package, so
  every package explicitly lists `"types": [...]` instead of relying on
  automatic `@types/*` scanning.
- TS project references/`composite` mode were dropped — they required a
  referenced package's `dist/*.d.ts` to already exist for plain
  `tsc --noEmit`, which conflicted with Turborepo owning build order.
  Cross-package types resolve fine via `package.json`'s `types` field
  pointing straight at `src/index.ts`.
- `firebase/functions/tsconfig.json` uses `"ignoreDeprecations": "6.0"`
  (inherited from the shared base) because tsup's `--dts` step internally
  injects a deprecated `baseUrl` when bundling declarations — not something
  this repo's own config sets.
- `apps/web`'s ESLint config does **not** reuse `@kryvex/eslint-config/react`
  — layering it with `eslint-config-next` throws ("Cannot redefine plugin"),
  since both register their own typescript-eslint/plugin instances under
  flat config. `apps/web/eslint.config.mjs` composes `eslint-config-next`
  directly instead.
- `eslint-plugin-react`'s `settings.react.version` is pinned (e.g. `"19.2"`)
  rather than `"detect"` everywhere: its auto-detection path calls an API
  ESLint 10 removed. `eslint-plugin-react-native` is not wired in yet for
  the same reason (not ESLint 10 compatible as of this writing).
- `apps/mobile` depends on `test-renderer` (not the deprecated
  `react-test-renderer`) to match `@testing-library/react-native@14`'s peer
  dependency, and its `render()` call must be awaited (async as of v14).

Phase 2 additions and gotchas:

- `pnpm test:auth` runs `firebase emulators:exec --only auth,firestore,functions`
  against the new `tests/auth` workspace — real sign-up/sign-in/prelogin
  flow, not mocks. It explicitly rebuilds `firebase/functions` first
  (`pnpm --filter @kryvex/functions build && ...`): the emulator serves
  whatever's already in `dist/`, and neither `firebase emulators:exec` nor
  `emulators:start` rebuilds it for you — editing `firebase/functions/src/*`
  and re-running the emulator without rebuilding silently runs stale code.
  Learned the hard way: a missing `admin.initializeApp()` call (now in
  `firebase/functions/src/index.ts`) manifested as every Admin-SDK-using
  callable returning a raw HTTP 401 `UNAUTHENTICATED` — a very misleading
  symptom for "the Admin SDK was never initialized," discovered only by
  bypassing the Functions SDK and hitting the emulator's raw HTTP endpoint
  directly to see the actual response body.
- `firebase/functions/tsconfig.build.json` (extends the main tsconfig,
  excludes `**/*.test.ts`) is what `pnpm build` actually uses
  (`tsc -p tsconfig.build.json`) — the plain `tsconfig.json` still includes
  test files for `tsc --noEmit`/typecheck. Without this split, `tsc` compiles
  `*.test.ts` into `dist/`, and Vitest picks up the compiled CommonJS
  `dist/*.test.js` alongside the real `src/*.test.ts`, failing immediately
  ("Vitest cannot be imported in a CommonJS module using require()").
- `tests/auth`'s `vitest.config.ts` loads `fake-indexeddb/auto` as a setup
  file: Firebase's Installations SDK (used internally by
  `httpsCallable`/Functions) needs IndexedDB, which only exists in real
  browser/React-Native environments, not plain Node — without the polyfill,
  every callable request from a Vitest/Node test fails. It also sets
  `testTimeout: 20000`: the _first_ callable request to a freshly-started
  Functions emulator has observed cold-start latency occasionally exceeding
  Vitest's 5s default even though the function itself finishes in the
  emulator's own logs in well under 50ms — a real Cloud Functions
  characteristic, not a hang.
- `apps/web/vitest.config.mts` (note the `.mts`, not `.ts` — same
  CJS-loader-warning fix as `eslint.config.mjs`) sets `resolve.alias` for
  `@` → `./src`: Vitest/Vite don't read `tsconfig.json`'s `"paths"` on their
  own, unlike Next.js itself.
- `apps/mobile/src/types/firebase-auth-rn.d.ts` is a small, deliberate
  ambient module augmentation for `getReactNativePersistence`. Confirmed by
  isolated `tsc` reproduction: `@firebase/auth`'s (and the `firebase`
  wrapper's) `"exports"` map hoists its `"types"` condition outside the
  `node`/`browser`/`react-native` branches, so bundler-mode TypeScript always
  types against the generic build and never sees RN-only exports —
  regardless of `customConditions: ["react-native"]` (already set by
  `expo/tsconfig.base`). Metro resolves the real react-native build
  correctly at runtime either way; this is a types-only gap, patched
  narrowly rather than worked around with a blanket `any`.
- `packages/firebase/src/appNative.ts` exists as a separate entrypoint from
  `app.ts` specifically because calling plain `getAuth(app)` (what `app.ts`
  does) implicitly creates a non-persistent Auth instance — and Firebase
  throws if `initializeAuth()` is called afterward on the same app. React
  Native's persistence-aware setup must run _first_, before anything else
  touches Auth on that app instance.

Phase 3 additions and gotchas:

- `packages/crypto/src/aead.ts` uses `@noble/ciphers` (`gcm()` from
  `@noble/ciphers/aes.js`) for AES-256-GCM — same pure-JS, zero-WASM,
  zero-native-module profile as `@noble/hashes`'s Argon2id, required because
  `apps/mobile` is plain Expo Go with no `expo prebuild`. Verified against
  the actual library source: `gcm(key, nonce).encrypt()` appends the auth tag
  to its output rather than returning it separately, matching
  `EncryptedEnvelope`'s real (tag-less) shape — see
  `docs/CRYPTOGRAPHIC_ARCHITECTURE.md` §3.
- The library only rejects nonces shorter than 8 bytes; it does **not**
  enforce our spec's exact 96-bit (12-byte) requirement. `aead.ts` checks
  `nonce.length === 12` explicitly on both the encrypt and decrypt paths —
  decrypt especially, since a tampered/malformed envelope could otherwise
  carry a wrong-length nonce through to the cipher.
- Base64 encode/decode (`bytesToBase64`/`base64ToBytes` in `aead.ts`) is a
  hand-rolled `btoa`/`atob` byte-loop wrapper, not a new dependency — neither
  `@noble/hashes` nor `@noble/ciphers` exports base64 (only hex). Confirmed
  Hermes has native `btoa`/`atob` since Expo SDK 51 (`apps/mobile` is on 57).
  Uses a byte-at-a-time loop, not `String.fromCharCode(...bytes)`, which
  risks a stack overflow on large inputs (relevant once attachments land in
  a later phase).
- This phase's crypto code initially shipped without new automated tests,
  per explicit direction for the initial Phase 3 landing — flagged
  deliberately as a gap, then closed as the immediate follow-up:
  `packages/crypto/src/aead.test.ts` covers round-trips and every
  fail-closed tamper path from `CRYPTOGRAPHIC_ARCHITECTURE.md` §11 (wrong
  key, modified tag/ciphertext, modified/short nonce, unknown version/alg,
  malformed base64, no partial-plaintext leakage on failure). The
  `VaultProvider` VEK wiring itself is covered indirectly but realistically:
  `tests/auth/authFlow.test.ts` exercises the same generate/wrap/fetch/
  unwrap sequence against the real Auth/Firestore/Functions emulators
  (including the wrong-password-fails-to-unwrap case), rather than
  mocking Firebase to render the React provider directly — consistent with
  this repo's existing pattern of testing business logic at the
  package/flow level, not through component rendering against a live
  backend.

## 4. Firebase Emulator Suite

Development and rule tests run against the local emulator, never production
Firebase, per build spec §44. The project is configured for the `demo-kryvex`
project ID (`.firebaserc`) — a `demo-*` ID the emulator suite treats as fully
offline, so no real GCP project or credentials are needed for any of this:

```bash
firebase emulators:start --only auth,firestore,storage,functions   # interactive, for manual testing
pnpm test:security                                                  # `firebase emulators:exec` + the rules test suite (tests/security)
```

`firebase.json` declares emulator ports (auth 9099, firestore 8080, storage
9199, functions 5001, ui 4000); `firebase/firestore.rules` and
`firebase/storage.rules` are the real, deployable rules (transcribed from
`docs/FIREBASE_SECURITY.md` §2–3).

### Manual demo vault

Run `npm run emulator` from the repo root. It builds Functions, starts the
local `demo-kryvex` Auth/Firestore/Storage/Functions emulators, and creates one
encrypted sample of every vault item type on first launch. Five small fake
attachments cover image, PDF, file, and both sides of a government ID. The
emulator snapshot is kept in ignored `.local-emulator/data` and imported on
the next launch. Stop the command with Ctrl+C and let its export finish. On
Windows, `npm run emulator:save` explicitly saves your latest local edits
before stopping if the terminal ends before Firebase completes its export.

In another terminal, run `npm run dev:emulator` for the web app. It loads
`apps/web/.env.emulator` into the child process, overriding any real-project
values in `.env.local` without editing that file. Stop any other `next dev`
server for this repo first. Sign in with `demo@kryvex.test` and the local-only
master password `KryvexDemo2026!`.

With the emulators running, `npm run emulator:reset` deletes only the demo
account, its items, and encrypted attachment blobs, then recreates the sample
vault and saves the snapshot. Other emulator accounts remain. These scripts
refuse to reset a non-`demo-kryvex` project; the credentials and sample data
must never be used for a real account.

`packages/firebase`'s `resolveFirebaseEmulatorConfig()` is a pure function
that decides _whether/where_ a client should point at the emulator, given
already-resolved env values — it does not itself call `initializeApp`/
`connectFirestoreEmulator`. Those calls (and picking the host automatically
based on environment) are Phase 2 work, once there's an actual Firebase app
config to initialize.

## 5. Environment variables

`.env.example` (committed) documents required variables, split explicitly per
build spec §45. Both apps need the same values under their own bundler's
public-env prefix — Next.js only inlines `NEXT_PUBLIC_*`, Expo only inlines
`EXPO_PUBLIC_*`:

```
# PUBLIC CONFIG (safe in the client bundle — Firebase web config is not a secret)
NEXT_PUBLIC_FIREBASE_API_KEY=
NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=
NEXT_PUBLIC_FIREBASE_PROJECT_ID=demo-kryvex
NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET=
NEXT_PUBLIC_FIREBASE_APP_ID=
NEXT_PUBLIC_USE_FIREBASE_EMULATOR=true
NEXT_PUBLIC_FIREBASE_EMULATOR_HOST=localhost

EXPO_PUBLIC_FIREBASE_API_KEY=
EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN=
EXPO_PUBLIC_FIREBASE_PROJECT_ID=demo-kryvex
EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET=
EXPO_PUBLIC_FIREBASE_APP_ID=
EXPO_PUBLIC_USE_FIREBASE_EMULATOR=true
EXPO_PUBLIC_FIREBASE_EMULATOR_HOST=localhost

WXT_FIREBASE_API_KEY=
WXT_FIREBASE_AUTH_DOMAIN=
WXT_FIREBASE_PROJECT_ID=demo-kryvex
WXT_FIREBASE_STORAGE_BUCKET=
WXT_FIREBASE_APP_ID=
WXT_USE_FIREBASE_EMULATOR=true
WXT_FIREBASE_EMULATOR_HOST=localhost
WXT_KRYVEX_WEB_ORIGIN=http://localhost:3000

# SECRET CONFIG (server-only; never referenced from client bundles)
FIREBASE_SERVICE_ACCOUNT_JSON=   # used only by Cloud Functions / CI, never shipped to apps/web or apps/mobile
```

No `.env` file with real values is ever committed. `.env.example` contains
placeholder values only.

## 6. Secure logging

`packages/security` exposes `secureLogger.{info,warn,error}` (build spec §38).
Application code must not call `console.log` on vault objects, item content,
or any decrypted secret in non-test code. Lint rule to be added in Phase 1 to
flag raw `console.log` usage outside `packages/security` itself and test
files.

## 7. Testing strategy summary

Full detail lives in the build spec §41–§43; the short version enforced from
Phase 1 onward:

- Unit tests for `packages/crypto`, `packages/password-generator`,
  `packages/validation`, `packages/sync` are mandatory before those packages
  are considered done, not added retroactively.
- Firestore/Storage rule tests run against the emulator in CI on every change
  to `firebase/*.rules`.
- No PR that touches encryption, authentication, authorization, storage,
  sync, key management, or attachment handling merges without the security
  review step in build spec §63 having been done and noted in the PR/commit
  description.

## 7a. Sign-in / unlock performance

**Measuring.** Open any page with `?perf=1` (sticks for the tab), then sign
in or unlock: the console prints a table of step durations —
`getKdfParams`, `argon2id`, `firebaseSignIn`, `profileRead` and the total.
Durations and step names only; never inputs, emails or key material. The
same marks show in DevTools' Performance panel as `kryvex:*` measures.

**Where the time goes.** Steps are inherently sequential (salt → Argon2 →
Firebase auth → profile unwrap), so the floor is one Argon2 run plus ~4
network round trips:

| Step             | Kind           | Notes                                                                                                                                                                                           |
| ---------------- | -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `getKdfParams`   | Cloud Function | Cold start when idle (no `minInstances`); server does `getUserByEmail` + a Firestore read                                                                                                       |
| `argon2id`       | CPU            | **Dominant cost.** Pure-JS Argon2id, m=64 MiB, t=3. Measured 2.4–4.7 s per run on a desktop CPU (Node 24, same `@noble/hashes` 2.4.0 build); mid-range Android phones are typically 2–4× slower |
| `firebaseSignIn` | network ×2     | `signInWithPassword` + Firebase's own `accounts:lookup`                                                                                                                                         |
| `profileRead`    | Firestore      | First Firestore op of the session (connection setup)                                                                                                                                            |

**What changed (Nov 2026).**

- Argon2 runs in a Web Worker (`apps/web/src/workers/kdf.worker.ts`), with
  a main-thread fallback. Same implementation and parameters. It is **not
  faster**, but the UI no longer freezes and the button shows real progress.
- KDF parameters are prefetched when the email field loses focus, so the
  Cloud Function round trip (including any cold start) overlaps with typing
  the password.
- The worker is prewarmed when the sign-in/unlock page mounts.
- Unlock reuses a profile read started when the vault locked, instead of
  reading it after the password is submitted. If decryption fails and the
  prefetched salt is stale (password changed or recovered elsewhere), it
  re-reads once.
- Refreshing a vault page (or reopening the installed app) now goes
  straight to Unlock and back to the same page. It used to bounce a
  still-signed-in user to `/welcome`, from where the natural next tap was a
  full Sign in (extra Cloud Function call + Firebase auth) rather than an
  Unlock.

**Not changed, and why.** KDF parameters, App Check, rate limiting and the
Firestore `kdfParams` floor are untouched. Lowering Argon2 cost for speed
is out of scope by design.

**Recommended next step.** Most of the remaining wall-clock is Argon2 CPU
time. A WebAssembly Argon2id (same algorithm and parameters) is typically
several times faster than pure JS, especially on phones. It's a new crypto
dependency, so it needs a decisions-log entry and a security review. The
remainder is hosting: a `minInstances: 1` on `getKdfParams` removes cold
starts for a small monthly cost.

## 8. Contributing workflow (once code exists)

1. Read `CLAUDE.md` and `KRYVEX_SOURCE_OF_TRUTH.md` first.
2. Inspect only the relevant part of the codebase for the task at hand.
3. Implement with small, logically-scoped commits (build spec §68 commit
   message conventions: `feat(scope): ...`, `fix(scope): ...`).
4. Run `pnpm lint && pnpm typecheck && pnpm test` (and `pnpm test:security` if
   Firebase rules/functions changed) before considering a change done.
5. Update the relevant `docs/*.md` and `KRYVEX_SOURCE_OF_TRUTH.md` if the
   change affects architecture or behavior described there.

## 9. Chrome extension

`apps/extension` is a WXT/React/TypeScript Manifest V3 workspace. Use
`pnpm --filter @kryvex/extension dev` for the unpacked development build,
`build` for `.output/chrome-mv3`, and `zip` for the Web Store archive.

`pnpm test:e2e` starts the auth, Firestore, and functions emulators, builds the
extension into `.output/e2e`, and drives it in fresh Chromium profiles against
pretend websites (`tests/e2e/support/sites.ts`). That build is pinned to the
emulator whatever `.env.local` says, and the browsers cannot reach anything
outside this computer. With emulators already running, `pnpm --filter
@kryvex/extension test:e2e` is enough. Install the browser once with `pnpm
--filter @kryvex/extension exec playwright install chromium`.

Playwright cannot press Chrome's own permission prompt, so the switch that turns
off Chrome's password saving is on the manual release checklist.

Production builds inject only on HTTPS. The development build adds localhost
so emulator flows can be tested. See `apps/extension/README.md` and its release
checklist before packaging.

## 10. Android app: local build and device testing (no Android Studio)

`apps/mobile` is a dev build (`expo prebuild`), not Expo Go: it uses native
modules (`expo-screen-capture`, SecureStore with biometrics). The generated
`apps/mobile/android/` folder is gitignored and recreated by prebuild.

Requirements: JDK 17 or 21, the Android SDK (platform 36, build-tools), and a
phone with USB debugging authorized (`adb devices` lists it). Android Studio
itself is not needed. Point the tools at them for the shell you build in, for
example in Git Bash:

```bash
export JAVA_HOME="$HOME/.jdks/temurin-21.0.8"
export ANDROID_HOME="$LOCALAPPDATA/Android/Sdk"
```

```bash
cd apps/mobile
npx expo prebuild -p android --no-install   # regenerate android/ after app.json/plugin changes
# android/local.properties: sdk.dir=<path to the SDK> (prebuild removes it)
cd android && ./gradlew assembleDebug        # or assembleRelease
adb install -r app/build/outputs/apk/debug/app-debug.apk
adb reverse tcp:8081 tcp:8081 && cd .. && npx expo start   # debug builds load JS from Metro
```

The release APK (`app/build/outputs/apk/release/app-release.apk`) embeds the
JS bundle and runs without Metro. It is signed with the debug keystore, which
is fine for sideloading and testing; Play Store needs a real upload key (10m).

Build settings (all in the repo, re-applied by prebuild):

- `expo-build-properties`: arm64-v8a only, R8 minify and resource shrinking.
  Add ABIs in `app.json` if you need emulators (x86_64) or old 32-bit phones.
- `react-native.config.js` excludes Reanimated/Worklets from autolinking.
  They are optional peers of expo-router that Kryvex never imports.
- `plugins/withWindowsNativeBuild.js` (Windows only): pins SDK CMake 3.31.6,
  whose Ninja is long-path aware, and moves CMake staging folders under
  `C:/kx` (override with `KRYVEX_CXX_ROOT`). pnpm's `.pnpm/<name>_<hash>`
  paths otherwise push codegen and object files past 260 characters, and the
  build fails with "Filename longer than 260 characters" or "build.ninja
  still dirty". Also requires Windows `LongPathsEnabled=1`. Install the
  CMake package once with
  `sdkmanager "cmake;3.31.6"` (from cmd, quote the argument: cmd splits on `;`).

The first native build downloads the NDK and Gradle dependencies (several
GB) and takes about an hour on a laptop; later builds are incremental.

Debug-only testing aid: `EXPO_PUBLIC_DEV_ALLOW_SCREENSHOTS=true` in the dev
environment lets `adb exec-out screencap` capture debug builds (FLAG_SECURE
is skipped only when `__DEV__` is true). Release builds always block
capture; use `adb shell uiautomator dump` to inspect their UI.
