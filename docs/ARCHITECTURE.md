# Kryvex — Architecture Overview

Status: Phase 0 draft. This document ties together the other Phase 0 docs; it
does not re-derive their detail. See:
[SECURITY_THREAT_MODEL.md](./SECURITY_THREAT_MODEL.md) ·
[CRYPTOGRAPHIC_ARCHITECTURE.md](./CRYPTOGRAPHIC_ARCHITECTURE.md) ·
[DATA_MODEL.md](./DATA_MODEL.md) ·
[FIREBASE_SECURITY.md](./FIREBASE_SECURITY.md) ·
[SYNC_ENGINE.md](./SYNC_ENGINE.md) ·
[AUTOFILL_ARCHITECTURE.md](./AUTOFILL_ARCHITECTURE.md) ·
[RECOVERY.md](./RECOVERY.md)

## 1. System diagram

```
┌────────────────────┐        ┌────────────────────┐
│   apps/web          │        │   apps/mobile       │
│   (Next.js)          │        │   (Expo/RN)          │
└─────────┬────────────┘        └─────────┬────────────┘
          │  both consume the same shared packages:
          │  packages/{crypto,vault,sync,firebase,types,
          │            validation,password-generator,storage,security,ui}
          ▼
┌──────────────────────────────────────────────────────┐
│  Client-side vault engine (runs on-device)             │
│  - unlock/lock state machine                            │
│  - key hierarchy (Argon2id → Vault Encryption Key)       │
│  - item CRUD, encrypt-before-write / decrypt-after-read  │
│  - local encrypted cache (offline-first)                 │
│  - sync engine (revision-based compare-and-swap)          │
└─────────────────────────┬────────────────────────────┘
                           │ ciphertext + non-secret metadata only
                           ▼
┌──────────────────────────────────────────────────────┐
│  Firebase                                               │
│  - Auth: identity only, never vault decryption            │
│  - Firestore: users/{uid}/{items,attachments}, profile doc │
│  - Storage: encrypted attachment blobs                     │
│  - Cloud Functions: account deletion, tombstone GC only     │
│  - Security rules: ownership-enforced, default-deny         │
└──────────────────────────────────────────────────────┘
```

The server-side box never contains a decryption capability. This is the
architectural invariant everything else is checked against (see build spec
§8, §63).

## 2. Client state machine

Two states are tracked and kept explicitly separate, per
CRYPTOGRAPHIC_ARCHITECTURE.md §4:

```
SIGNED_OUT
   │ Firebase sign-in
   ▼
AUTHENTICATED_LOCKED   ←──────────┐
   │ master password / biometric   │ auto-lock timeout,
   │ unlock succeeds                │ explicit lock, backgrounding,
   ▼                                │ session expiry
UNLOCKED ───────────────────────────┘
```

`AUTHENTICATED_LOCKED` is a first-class, expected state, not an error
condition — a user can be fully signed in to Firebase with a locked vault.
Implementation uses an explicit state machine (not scattered booleans like
`isLoggedIn`/`isUnlocked`), per build spec §61.

**`INITIALIZING` (web).** `apps/web` starts in `INITIALIZING`
(`initializingLockState`), not `SIGNED_OUT`: Firebase restores a persisted
session asynchronously, and route gates that treated the first render as
signed out bounced every refreshed page to the public site. Gates wait (and
render a skeleton) until the first `FIREBASE_SIGNED_IN`/`FIREBASE_SIGNED_OUT`.
`apps/mobile` still starts at `SIGNED_OUT` (unchanged).

**Sign-out wipes keys.** `FIREBASE_SIGNED_OUT` from `UNLOCKED` now
`wipeBytes` the stretched key and Vault Encryption Key in the reducer itself
(same best-effort wipe as `LOCK_REQUESTED`), so every sign-out path — Log Out
button, revoked session, another tab — clears them. The web provider's
`signOut()` additionally clears the in-flight unlock key, cached KDF
parameters/profile, settings, the biometric envelope and this account's
encrypted IndexedDB item cache.

**Return-to-page.** When the `(vault)` gate redirects to `/sign-in` or
`/unlock` it appends `?next=<path>`; after authenticating the user lands back
there. `next` is attacker-controllable, so only same-origin, path-only values
that aren't auth pages are honored (`apps/web/src/lib/nextPath.ts`). An
explicit Log Out returns to plain `/sign-in`.

`/sign-in` and `/sign-up` send a visitor who arrives with an active session
to the vault (unlocked) or `/unlock` (locked), honoring a valid `next`. On
`/sign-up` this stops for good once the form is submitted: `signUp()`
unlocks the vault before it returns, and the Emergency Kit
(`docs/RECOVERY.md` §2) must still be shown, as must any error.

## 3. Data flow (create → sync → read on another device)

```
Create (device A)
  → validate input (Zod)
  → encrypt (per-item DEK, wrapped by Vault Encryption Key)
  → persist to local encrypted cache
  → sync engine writes envelope to Firestore (compare-and-swap on revision)
  → Firestore
  → device B's listener receives the envelope
  → device B validates envelope schema (never trusts it structurally)
  → device B decrypts locally (its own copy of the unwrapped Vault Encryption Key,
    derived from the same master password)
  → display
```

Edit/delete/restore/conflict/offline/reconnect/logout/lock/account-deletion
flows are detailed in SYNC_ENGINE.md and CRYPTOGRAPHIC_ARCHITECTURE.md §9 —
this section is the index, not a duplicate.

## 4. Monorepo structure

```
kryvex/
├── apps/
│   ├── web/        # Next.js + TypeScript
│   └── mobile/     # Expo/React Native + TypeScript
├── packages/
│   ├── crypto/               # KDF, AEAD, key wrapping — platform-specific impls behind one interface
│   ├── vault/                # item CRUD, lock state machine, business logic
│   ├── sync/                 # revision/tombstone/conflict engine
│   ├── firebase/             # Firestore/Storage/Auth client wrappers
│   ├── types/                # shared TS types (VaultItemDocument, ItemContent, etc.)
│   ├── validation/           # Zod schemas for every boundary
│   ├── password-generator/   # CSPRNG-based generator
│   ├── storage/              # local encrypted cache abstraction (IndexedDB / SecureStore)
│   ├── security/             # secureLogger, clipboard-clear, auto-lock timers
│   └── ui/                   # shared design primitives where web/mobile can share
├── firebase/
│   ├── firestore.rules
│   ├── storage.rules
│   └── functions/
├── docs/
├── tests/
├── package.json
├── pnpm-workspace.yaml
└── turbo.json
```

`packages/crypto` and `packages/storage` expose one platform-agnostic
interface with separate web/native implementations underneath (Web Crypto API
vs. native modules), so `packages/vault` and application code never branch on
platform for security-sensitive operations.

## 5. Information architecture (screens)

```
Onboarding → Create Master Password → Confirm → Recovery Kit → Biometric opt-in → Done
                                                                      │
                                                                      ▼
                                          Vault Home (search, favorites, categories, + Add)
                                                │
                        ┌───────────────────────┼───────────────────────┐
                        ▼                       ▼                       ▼
                  Item Detail             Add/Edit Item            Generator
                  (reveal/copy/           (type picker →           (length, charset
                   edit/delete/            structured or           toggles, copy)
                   favorite/tags)          custom fields)

Settings: auto-lock, clipboard timeout, biometric unlock, devices, export, account deletion
```

Web Vault Home also links to Import and Backup. CSV preview and `.kryvex`
backup import/export run in the unlocked browser; Firebase receives only the
normal encrypted item and attachment writes. Pin/Unpin is a web item action,
with encrypted pin state displayed in pinned-first order on web and mobile.
The dashboard credential table groups Pin, Copy username, Copy password,
Favorite, and Delete in each row's three-dot menu. Delete uses the normal
confirmed soft-delete flow.
Optional 180-day reminders for saved login and email passwords are calculated
from encrypted item content on unlocked web and mobile clients. The opt-in
setting is stored in the profile; no server job or background notification
processes vault contents.
Web users edit category and tag navigation links directly in the sidebar,
drag links into named groups, and drag groups into order. Completed edits save
with revision checks; removal offers Undo. Existing tags are suggested when
adding a shortcut. Groups collapse locally. A shortcut's optional label is
separate from its category or tag filter; renaming it never changes item tags.
Sidebar, account, and vault-item actions share a floating menu; the Add form
floats above the sidebar. Settings and Profile use a section rail on desktop
and compact section navigation on phones.
The layout is encrypted under the vault key,
synced through a revisioned profile field, shown as saved views on native
mobile, and included in encrypted backups. Web tag links use an opaque link
ID in the URL, never the tag name. Concurrent edits require an
explicit choice instead of silently replacing another device's layout.
The sidebar footer keeps Generator and Lock Vault visible and places Profile,
Settings, and Log out in the account menu. Add opens New item and Import;
Sort is an icon menu on desktop and web phones.

Web Profile stores name and optional contact phone in one VEK-encrypted,
revisioned profile envelope. Firebase Auth remains the authority for email;
the new address must be verified before it is adopted. Master-password change
stages a new wrapped vault key and KDF parameters before changing the derived
Firebase Auth secret. The prelogin response advertises both KDF candidates
while a change is pending, so either completed or interrupted sign-in can
finish safely. A credential epoch locks other online clients and invalidates
device biometric enrollments after the change.

Full screen-level detail (copy, layout ASCII) lives in the build spec §22–§27;
this doc references it rather than duplicating it, per build spec §73's
instruction not to repeatedly re-derive answered questions.

## 6. Why this shape

Every cross-cutting decision here traces back to one constraint
(SECURITY_THREAT_MODEL.md §2): the server never needs plaintext. The
monorepo/package boundaries exist specifically so that boundary is enforced by
_structure_ (only `packages/crypto`/`packages/vault` touch key material; only
`packages/firebase` touches the network) rather than by convention alone.
