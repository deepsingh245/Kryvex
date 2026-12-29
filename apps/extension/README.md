# Kryvex Chrome Extension

Manifest V3 client that saves, updates, and fills logins, creates strong
passwords, and searches the vault from Chrome's toolbar. The cryptographic and
document formats are shared with the Kryvex web and mobile clients; the
extension does not define a second vault. Design and reasoning:
[docs/AUTOFILL_ARCHITECTURE.md](../../docs/AUTOFILL_ARCHITECTURE.md).

## Configure

The extension needs its own `apps/extension/.env.local` because WXT only
bundles `WXT_*` variables; it does not automatically reuse the web app's
`NEXT_PUBLIC_*` variables. When using the deployed Firebase project, copy the
same public Firebase web configuration with the corresponding `WXT_*` names
and set `WXT_USE_FIREBASE_EMULATOR=false`. You do not need to run local Firebase
emulators in that configuration.

`WXT_KRYVEX_WEB_ORIGIN` must be the exact trusted deployed web origin. It is
used for conflict resolution, "Open in Kryvex", and CSV import, and it is the
one site where the extension never offers to save or fill, so your master
password stays out of the vault. Production configuration must use HTTPS. After
changing environment values, rebuild the extension and reload its card from
`chrome://extensions`. If the popup says "Not connected", the build had no
configuration.

The Firebase Auth provider must allow email/password sign-in. Do not enforce
Firebase App Check for extension-required endpoints until a supported Chrome
extension attestation design or an explicitly reviewed exception exists.

## Develop

```bash
pnpm --filter @kryvex/extension dev
```

Development adds only `http://localhost/*` and `http://127.0.0.1/*` to the
HTTPS sites supported by production.

## Load the unpacked extension in Chrome

1. Build the extension from the repository root:

   ```bash
   pnpm --filter @kryvex/extension build
   ```

2. Open `chrome://extensions` in Chrome.
3. Turn on **Developer mode** in the top-right corner.
4. Select **Load unpacked**.
5. Choose this directory, not the ZIP file or its parent directory:

   ```text
   C:\Users\simra\Documents\repos\Kryvex\apps\extension\.output\chrome-mv3
   ```

6. Confirm that **Kryvex** appears without an error. You can pin it from
   Chrome's Extensions menu for easier access.
7. Open the Kryvex popup, sign in, and unlock the vault with your master
   password. Authentication alone does not unlock vault contents.

For localhost testing, keep the development command running and load
`.output/chrome-mv3-dev/` instead. If it was already loaded, select the reload
button on the Kryvex card in `chrome://extensions` after rebuilding.

Reload open tabs after installing or updating; Chrome does not start a new
version in pages that were already open.

### Quick manual test

Use a test account on a real website, not a real password.

1. Open the popup and unlock. Choose **Use Kryvex** under "Use Kryvex instead
   of Chrome?" and accept Chrome's request. From then on only Kryvex asks to
   save.
2. Open a site's login page. One Kryvex icon appears in the form; nothing is
   filled by itself.
3. Sign in with a wrong password: nothing is offered. Sign in correctly:
   "Save login?" appears once you are in. Save it, then look for it in the web
   or mobile vault.
4. Sign out of the site, press the icon, and choose the login.
5. On a sign-up form, press the icon to create a strong password.
6. Change a password on a site: Kryvex offers to update the saved one.
7. Lock Kryvex and sign in somewhere: it only suggests unlocking.

The switch for Chrome's own saving is in the popup under Settings. Passwords
already stored in Chrome stay there until you remove them.

The extension does not run on `chrome://` pages, production HTTP pages, inside
iframes, or in incognito mode. If no icon appears, first confirm that the page
is HTTPS and was reloaded since the last update. If Kryvex misreads a form, add
its shape to `src/knownSites.test.ts` and adjust `src/formDetection.ts`.

## Verify and package

```bash
pnpm --filter @kryvex/extension typecheck
pnpm --filter @kryvex/extension lint
pnpm --filter @kryvex/extension test
pnpm test:e2e    # from the repository root: starts the emulators it needs
pnpm --filter @kryvex/extension build
pnpm --filter @kryvex/extension zip
```

- Unpacked output: `.output/chrome-mv3/`
- Chrome Web Store archive: `.output/kryvexextension-0.1.0-chrome.zip`

The ZIP must be rebuilt from a clean, reviewed commit immediately before
submission. Follow [RELEASE_CHECKLIST.md](./RELEASE_CHECKLIST.md).
