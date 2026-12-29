# Chrome Web Store Listing Copy

## Name

Kryvex - Private Password Vault

## Short description

Save, fill, and create logins with your locally encrypted Kryvex vault.

## Detailed description

Kryvex gives your logins one secure home across web, mobile, and Chrome.

Sign in to a site as usual. Once the login has worked, Kryvex asks to save it,
or to update the password if it changed. Next time, press the Kryvex icon in the
form and choose your login. New account? The same icon creates a strong password
and keeps it for you.

Tired of two save prompts? One click lets Kryvex take over from Chrome's own
password saving, and one click gives it back.

Your vault is encrypted on your device before it syncs. Signing in to your
Kryvex account does not unlock the vault: the extension requires your master
password and locks again after inactivity. Kryvex never imports Chrome Password
Manager data, fills without a click, or submits a form for you.

- One icon per login form, and one question after a login that worked.
- Updates the right account when you have several on the same site.
- Strong password suggestions for new accounts and password changes.
- Search your vault from the toolbar; copied passwords clear themselves.
- Works with sites that ask for the username and password on separate pages.
- Fills only on the exact site a login was saved for.
- Keeps working offline and syncs later, encrypted.
- Light and dark themes, usable with the keyboard.

## Permission explanations

### Read and change data on websites you visit

Login forms can exist on any site, so Kryvex needs access to HTTPS pages to
locate username and password fields, display its icon and save prompt, and fill
the login the user selects. It does not collect browsing history, stream
keystrokes, fill automatically, or submit forms.

### Storage

Used for the short-lived unlocked session, encrypted drafts, encrypted offline
cache, sync bookkeeping, and the local theme preference. No plaintext
credential is stored in IndexedDB, local storage, or sync storage.

### Alarms

Used to lock the vault after inactivity, even when Chrome has stopped the
extension's service worker, and to retry unsent encrypted changes.

### Clipboard write and offscreen

Used to clear a copied password from the clipboard after a short delay. The
popup closes as soon as the user clicks elsewhere, so a hidden extension page
does this. Kryvex cannot read the clipboard.

### Privacy (optional)

Requested only when the user chooses "Use Kryvex instead of Chrome". It turns
off Chrome's offer to save passwords so that only one prompt appears, and is
given back when the user switches it off.

## Screenshots

Drawn at 1280x800 from the real extension with made-up data. With the Firebase
emulators running (auth, Firestore, functions), `pnpm --filter
@kryvex/extension screenshots` draws them again:

1. [`01-save-login.png`](store-assets/01-save-login.png) - the save prompt
   after signing in.
2. [`02-fill-login.png`](store-assets/02-fill-login.png) - choosing a saved
   login.
3. [`03-strong-password.png`](store-assets/03-strong-password.png) - a strong
   password for a new account.
4. [`04-replace-chrome-saving.png`](store-assets/04-replace-chrome-saving.png) -
   using Kryvex instead of Chrome's password saving.
5. [`05-find-logins.png`](store-assets/05-find-logins.png) - finding any login
   from the toolbar.

Do not use real accounts, domains, emails, passwords, vault titles, or Firebase
project identifiers in screenshots.
