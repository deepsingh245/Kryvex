# Chrome Extension Release Checklist

## Build and review

- [ ] Release commit is clean and reviewed; lockfile is committed.
- [ ] `pnpm build`, `pnpm typecheck`, `pnpm lint`, and `pnpm test` pass.
- [ ] Firebase emulator auth/sync/security suites pass.
- [ ] `pnpm test:e2e` (extension in Chromium against the emulator) passes.
- [ ] `pnpm --filter @kryvex/extension zip` produces the reviewed archive.
- [ ] Unzip and inspect the manifest, CSP, scripts, source maps, and bundled
      files; no `.env`, secret, test fixture, or development host is present.

## Security

- [ ] Manifest permissions are only `storage`, `alarms`, `offscreen`, and
      `clipboardWrite`, with `privacy` optional; there are no web-accessible
      files, production content matches are HTTPS only, and incognito is
      disabled.
- [ ] Content script cannot read the VEK and cannot serve a stale tab, origin,
      frame, item, or grant.
- [ ] Test secrets do not appear in extension logs, URLs, analytics,
      `storage.local`, `storage.sync`, `storage.session` drafts, or IndexedDB.
- [ ] Fill requires a click on a list the user can see, and never submits the
      form.
- [ ] `WXT_KRYVEX_WEB_ORIGIN` is the live Kryvex site, and signing in there
      shows no Kryvex icon or save prompt.
- [ ] Lock, sign-out, restart/update, invalid session, and auto-lock clear key
      custody and pending drafts, except that an unsaved created password
      survives a lock as ciphertext; sign-out also empties the encrypted cache.
- [ ] App Check enforcement remains off for extension-required Firebase calls
      unless the release has a separately reviewed extension strategy.

## By hand in a normal Chrome

Automation cannot press Chrome's own permission prompt, so check it here.

- [ ] "Use Kryvex" in the popup shows Chrome's request. After **Allow**, Chrome
      no longer offers to save a password, and its password settings name Kryvex
      as the one in control.
- [ ] After **Deny**, nothing changes and Kryvex can be asked again.
- [ ] The switch in the popup's settings gives control back to Chrome. So does
      disabling or removing the extension.
- [ ] On several real sites with a test account: sign-in, wrong password first,
      sign-up with a created password, password change, two-step login, and two
      accounts on one site. Kryvex shows one icon per form and one prompt.
- [ ] Offline save and later sync, restart, timeout, locked submit, and conflict
      handoff.

## Store submission

- [ ] Privacy policy is published at a stable HTTPS URL and matches behavior.
- [ ] Broad site-access and each API permission are explained plainly.
- [ ] Store data-use answers disclose authentication, encrypted sync, and
      exact-hostname processing without claiming the extension collects less
      than it actually handles.
- [ ] Listing copy, support URL/email, icons, and the five screenshots in
      `store-assets/` are final.
- [ ] Chrome Web Store ZIP version matches `package.json` and the manifest.
