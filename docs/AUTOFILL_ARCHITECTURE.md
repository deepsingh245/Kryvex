# Kryvex - Autofill Architecture

Status: Chrome Manifest V3 extension implemented in `apps/extension`, not yet
published. Android Autofill and the iOS Credential Provider remain future
work. See also [DATA_MODEL.md](./DATA_MODEL.md),
[SYNC_ENGINE.md](./SYNC_ENGINE.md), and
[SECURITY_THREAT_MODEL.md](./SECURITY_THREAT_MODEL.md) §8.

## 1. Shared vault contract

The extension is an independent Kryvex client, not a password relay from the
web app. It reuses `LoginContent`, `VaultItemDocument`, the Argon2id -> HKDF ->
wrapped VEK hierarchy, per-item DEKs, validation, Firestore paths, revision
compare-and-swap rules, and the shared sync state machine. The server receives
only the existing ciphertext envelope.

`LoginContent.websites` stores a normalized origin. Matching is by exact
normalized hostname: sibling subdomains do not share credentials, and `www.`
is a hostname of its own. Production accepts HTTPS only. Development
additionally accepts HTTP on `localhost`, `127.0.0.1`, and `[::1]`. Paths,
queries, fragments, and default ports are removed; Unicode hostnames use the
URL parser's ASCII/punycode representation.

## 2. Runtime

`apps/extension` uses WXT, React, TypeScript, and Manifest V3.

| Part                                              | Role                                                                                               |
| ------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| Service worker (`entrypoints/background.ts`)      | Owns Firebase, cryptography, decrypted access, the encrypted cache, pending writes and conflicts   |
| Popup (`entrypoints/popup`)                       | Sign-in, unlock, search and copy, settings, sync, conflict hand-off, sign-out                      |
| Page script (`entrypoints/content.ts`, `content`) | Runs in the top frame of HTTPS pages; finds login forms, shows the icon and cards, reports submits |
| Offscreen page (`entrypoints/offscreen`)          | Clears a copied password after the popup has closed; holds no data                                 |

Permissions are `storage`, `alarms`, `offscreen`, and `clipboardWrite`.
`privacy` is optional and requested only when the user turns off Chrome's own
password saving (§9). Site access comes from the HTTPS content-script match.
There is no tabs, cookies, history, webRequest, clipboard-read, notification,
native messaging, or external messaging permission, and no file is exposed to
websites.

Requests are split by sender. The worker accepts popup requests only from the
extension's own origin and page requests only from the top frame of a tab, and
validates each with its own schema (`src/requestSchemas.ts`). A page can
therefore never ask for the vault list, the account, or a password by item ID.

The page script stays off Kryvex's own web origin (`WXT_KRYVEX_WEB_ORIGIN`),
except for the conflict bridge (§10): that site asks for the master password,
which must never be offered for saving. It also waits for pages Chrome only
loads ahead of time, and starts afresh when the Back button restores a page.

Incognito, browser-internal pages, production HTTP, and login forms inside
iframes are unsupported.

## 3. Authentication and key custody

Firebase Auth uses `firebase/auth/web-extension`. Its persisted session means
only `AUTHENTICATED_LOCKED`; it never grants vault access by itself. Sign-in or
unlock derives the existing keys from the master password and unwraps the VEK
locally. While a master-password change is staged but unfinished, either
password may be live; Firebase decides which, as on web and mobile.

The extension never writes the user profile. Completing a password change is a
Firestore transaction, which needs `XMLHttpRequest` and so cannot run in an
extension worker; web and mobile complete it.

The raw VEK is stored only in `chrome.storage.session`, restricted to
`TRUSTED_CONTEXTS`. Content scripts never receive it. Reading and rewriting it
to extend the session takes turns with locking, so a lock cannot be undone by
work already in progress. An alarm records the inactivity deadline so worker
suspension cannot defeat auto-lock. Lock, sign-out, install/update, browser or
extension restart, an invalid auth/session pairing, a master-password change on
another device (higher `credentialEpoch`), and timeout clear the VEK, fill
grants, conflict handoff, and encrypted drafts, except for a created password
that is not saved yet (§7). Key buffers are wiped on a
best-effort basis after each worker operation; JavaScript and browser-managed
storage cannot offer guaranteed physical memory erasure.

IndexedDB contains only encrypted vault documents, serializable sync state, and
the encrypted never-save list. A persistence guard rejects plaintext
credential/key field names. Signing out deletes the account's cache, after a
warning if some logins exist only in this browser.

## 4. Understanding login forms

`src/formDetection.ts` is one pure classifier used by the icon, filling, and
capture, so they can never disagree. It returns the form kind and its fields:

| Kind              | Icon offers                                | Submit                          |
| ----------------- | ------------------------------------------ | ------------------------------- |
| `signin`          | Fill username and password                 | Captured                        |
| `signup`          | Create a strong password                   | Captured                        |
| `password-change` | Fill the current, or create a new password | Captured                        |
| `username-step`   | Fill the username                          | Username kept for the next step |
| `signup-step`     | Nothing                                    | Username kept for the next step |

Evidence is weighed in order: `autocomplete` tokens, input type, name and
label, the wording of the form, its button, heading and URL, then field order.
One-time codes, PINs, cards, API keys, search, newsletter, and contact forms
are excluded, as are disabled fields and those a person cannot see, including
a password box that the site keeps folded away until the second step. Without
enough evidence the
answer is "nothing here": a missing icon is a smaller problem than a password
in the wrong box. `src/knownSites.test.ts` holds the form shapes of 27
well-known sites; add a shape there when a real site is misread.

Each form gets one icon, on its password field or on the username while that
has the focus. Icons and cards are closed shadow roots in the browser's top
layer, so page styles cannot move, fade, or clip them. They are attached inside
the dialog, drop-down, or popover that holds the field: many sites close or
block those on clicks outside. Sites also move fields by script, which no event
reports, so the icon's place is checked four times a second while a login form
is on the page.

## 5. Click-to-fill

Nothing fills automatically. Clicking the icon requests matches. The worker
returns labels and usernames only, plus a random one-minute grant bound to the
tab, exact origin, and permitted item IDs. A selection consumes that one-time
grant; the worker revalidates tab, top frame, origin, grant, expiry, and item
membership before returning only the part the form needs (a username step never
receives the password). The page script uses native input setters and
dispatches `input`/`change`; it never submits the form.

A selection counts only if Chrome confirms (IntersectionObserver
`trackVisibility`) that the list was visible both when the button was pressed
and when it was released. A page that covers or fades the list to steal a click
gets nothing filled.

Both the click on the icon and the fill look the form up again
(`src/content/currentForm.ts`). If the page has moved on to another step, that
step is filled; a field that is no longer on screen never is.

## 6. Save and update

Trusted submit events, Enter, and clicks on the form's own submit button count
as a submit; "show password", "forgot password", and social-login buttons do
not. Values are read at that moment only, never while typing.

While a login is being typed, the page keeps a port to the worker open
(`src/content/submitLine.ts`). Chrome drops a one-off message if the page is
gone before the message has opened its own connection, and fast sites lost
logins that way.

Unlocked, the worker encrypts the login into one draft per tab, kept for five
minutes. The card appears only once the login appears to have worked
(`src/content/outcome.ts`):

- the form is gone for a second, on this page or the next one. Signing in has no
  other proof: while its form is there, Kryvex does not ask; or
- a sign-up moves to a step without a password, with no sign of a refusal; or
- a password-change page reports success, or still shows its form after five
  seconds with no sign of a refusal.

Signs of a refusal are a marked or emptied field and new error text around the
form (`src/content/reaction.ts`). Beside a sign-in form, any new message counts.
Disabled fields mean the site is still busy. A sign-in form that is back after
a navigation means the attempt failed. If a slow site brings the form back with
a refusal within ten seconds, the card is taken away again.

A login that was refused is forgotten after five seconds, or as soon as the user
goes on: a mistyped password must not come up on a later page and replace
one that is right. Any newer attempt in the tab, even one that needs no card,
has the same effect. When the page allows both readings, for example a second
sign-up step with a message, nothing happens until the next page tells.

The draft is found by tab, because signing in at `accounts.example.com` often
lands on `www.example.com`; the card always names the site the login belongs to.

What the card offers, from `src/captureDecision.ts`:

- no matching account: Save;
- one match with a changed password: Update (or Save as new, under More);
- same password: no card;
- several possible accounts: choose one, with none preselected.

More also holds "Edit username" and "Never for this site". The never list is
encrypted with the VEK, stays in this browser, and is managed in the popup's
settings. Cards never display the password, and ignore synthetic clicks.

Locked, nothing is kept. The page reports only the fact that a login was
submitted, and a notice suggests unlocking, once per site and browser session.
A page that has not heard yet whether the vault is locked leaves that to the
worker, which then discards the values.

The item remains the shared `login` type. Its default title is the hostname and
`websites` receives only the normalized origin.

## 7. New passwords and two-step logins

On sign-up and password-change forms the icon suggests a password from
`@kryvex/password-generator`: 20 characters, or fewer if the field declares a
limit. "Use password" fills the new and repeat fields and stores the draft at
once, so the password survives even if the submit is missed.

Nobody else knows such a password, so losing the draft would lock the user out
of the new account. It is therefore kept for an hour, is not forgotten when the
site seems to refuse it, and Escape does not close its card. It also outlives
the "Never for this site" list, which is about logins the user typed, and
locking: only ciphertext remains, as in the cache, and a notice asks to unlock
and save it. It goes away when it is saved or declined, when another login is
submitted in that tab, on sign-out, and when Chrome closes.

When a site asks for the username first, it is kept encrypted for five minutes
for the same tab, account, and hostname. It ranks matches on the password step
and completes a capture that has no username of its own.

## 8. Popup and clipboard

The popup lists login and email items with the open site's first, and searches
title, username, and website. The list never contains passwords; one is sent
per copy, and only to the popup.

Copying starts the account's clipboard countdown in the offscreen page, because
the popup closes on the next click. Unlike the web app, it clears without
checking what the clipboard holds: checking would need permission to read
everything the user copies.

## 9. Using Kryvex instead of Chrome's password saving

After the first unlock the popup offers, once, to turn off Chrome's "Save
password?" prompt. Accepting triggers Chrome's own permission request; the
worker then sets `chrome.privacy.services.passwordSavingEnabled` to false.
Holding the permission means the user wants this. The switch in settings clears
the value and returns the permission, and Chrome restores its own value if the
extension is disabled or removed. Settings controlled by an organisation or by
another extension are shown as such and left alone.

This stops Chrome from offering to save. Passwords already stored in Chrome
stay there and can still be filled by Chrome; Kryvex does not read, change, or
delete them. Settings links to Kryvex's CSV import and to Chrome's password
settings.

Chrome also shows a warning of its own when a password that was just used is
known from a data breach. Extensions cannot turn that off. It blocks the page,
so the save card can be answered once the warning is closed.

## 10. Offline sync and conflicts

A save is stored encrypted before it is sent. If the server does not answer
within eight seconds, or the browser is offline, the card says it is saved on
this device, and an alarm retries after 1, 2, 4 … 30 minutes, also while
locked. Revision failures preserve both ciphertext envelopes as a conflict;
they never silently overwrite. An item with an unresolved conflict is not
offered for filling. See [SYNC_ENGINE.md](./SYNC_ENGINE.md) §11.

`@kryvex/sync` exposes `importConflict` for the existing web resolver. "Review"
opens the configured web `/conflicts?source=extension` page and creates a
short-lived handoff bound to that newly opened tab and exact Kryvex origin. Its
routing record is kept in trusted `chrome.storage.session`, so a service-worker
restart cannot silently break the handoff. A content-script bridge transfers
only the two ciphertext envelopes. After keep-mine, keep-server, or keep-both
succeeds, the web page acknowledges the conflict ID and the extension removes
that record. No plaintext or key crosses through `window.postMessage`.

## 11. Boundaries

Chrome MV3 only. No automatic fill or submission, import from Chrome Password
Manager, TOTP fill, passkeys, cards, addresses, iframe logins, extension
biometrics, Firefox/Safari packaging, or mobile OS autofill. Firebase App Check
must not be enforced for extension-required endpoints until the extension has a
supported attestation strategy or a documented and reviewed exception.

Android Autofill and the iOS Credential Provider must reuse the same item
schema and key hierarchy. Their app/domain association and platform key
custody require separate platform security reviews before implementation.
