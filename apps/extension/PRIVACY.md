# Kryvex Chrome Extension Privacy Disclosure

Last updated: 2026-12-29

Kryvex fills a login only after you click it, and offers to save one only when
you submit a login form while your vault is unlocked. It does not read or import
passwords from Chrome Password Manager.

## Data handled

- **The page you are on.** Its exact hostname is used on your device to find
  matching logins. Kryvex does not keep a history of the sites you visit.
- **Logins you submit.** Username or email and password are read when you submit
  the form, not while you type, and encrypted on your device at once. They are
  forgotten if the site refuses them, and after five minutes unless you save
  them. On sites that ask for the username first, it is kept encrypted for up to
  five minutes for the next step.
- **Passwords Kryvex creates for you.** Until you save one, it is kept encrypted
  in memory for up to an hour, also while the vault is locked, because nobody
  else knows it.
- **While the vault is locked.** The login is not kept. Kryvex remembers the
  site's name in memory until Chrome closes, so that it suggests unlocking only
  once per site.
- **Your vault.** Encrypted items and sync metadata are stored on your device
  and synced to your Firebase-backed Kryvex account.
- **Your account.** Firebase keeps you signed in. That does not unlock or
  decrypt the vault.
- **The clipboard.** Kryvex writes to it when you copy a login, and clears it
  after the delay in your account settings. It never reads it.

Kryvex does not sell data, use it for advertising, or send plaintext vault
content to Kryvex servers, analytics, crash reporting, or third parties.

## Site access rationale

Kryvex requests access to HTTPS pages because login forms can appear on any
site you choose. That access is used only to detect login fields, show the
Kryvex icon and save prompt, and fill a login after an explicit click. Kryvex
does not inspect browsing history, continuously collect field values,
automatically submit forms, or run on browser-internal pages.

## Chrome's own password saving

If you choose "Use Kryvex instead of Chrome", Kryvex asks for permission to
change Chrome's privacy settings and uses it for one thing: turning off Chrome's
offer to save passwords. You can switch this back at any time, and Chrome
restores its own setting if you remove Kryvex. Passwords already stored in
Chrome are not read, changed, or deleted.

## Local storage

The unlocked vault key exists only in memory (`chrome.storage.session`),
readable by the extension alone, and is cleared by locking, signing out,
restarting or updating Chrome, or inactivity. The on-device database holds
encrypted items, encrypted unsent changes, encrypted conflict records, and your
encrypted list of sites where Kryvex never offers to save. Your theme and
whether you dismissed the suggestion about Chrome are the only preferences
stored unencrypted.

## Your controls

- Lock or sign out from the popup at any time. Signing out deletes the encrypted
  copy of your vault from this browser.
- Choose "Never" for a site in the save prompt, and undo it in Settings.
- Removing the extension deletes everything it stored on this device.
- Deleting or editing vault items is done in the Kryvex web or mobile app and
  follows the account's normal sync and retention behavior.

Before publishing, replace this paragraph with the operator's legal identity,
support email, privacy-policy URL, applicable retention details, and account
deletion instructions. This repository document is release copy, not legal
advice.
