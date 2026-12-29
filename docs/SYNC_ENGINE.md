# Kryvex — Sync Engine

Status: Phase 5 — implemented for both `apps/web` (`packages/sync`,
`packages/storage`'s `VaultItemLocalStore` interface + `apps/web/src/lib/localItemStore.ts`'s
IndexedDB implementation, `apps/web/src/hooks/useVaultItems.ts`,
`firebase/functions/src/tombstoneGc.ts`) and `apps/mobile` (Phase 5b —
same `packages/sync` engine, `apps/mobile/src/lib/localItemStore.ts`'s
AsyncStorage implementation, `apps/mobile/src/hooks/useVaultItems.ts`,
`apps/mobile/src/hooks/useOnlineStatus.ts` via
`@react-native-community/netinfo`). Two implementation-level scope
decisions made against this doc's design, both revisit-if-needed rather than
open: (1) §6's real-time subscription relies on Firestore's own
`onSnapshot` initial-snapshot-then-live-updates behavior for both first load
and ongoing sync, rather than a separate `updatedAt > lastSyncedAt`
bootstrap query — simpler, revisit only if a real vault size makes the
initial full listener too slow; (2) §7's conflict UI always offers all
three resolutions (keep mine / keep server's / keep both) rather than
attempting to detect "unambiguous" structured-item merges, since that
detection was never specified here — never silently loses data either way.
Both platforms' hooks sequence hydration strictly before the listener
subscribes (the local-cache read must fully dispatch before
`subscribeToVaultItems` is called) — an early implementation raced the two,
letting a live update arrive and then get silently overwritten by a
slow-to-resolve hydration read; see KRYVEX_SOURCE_OF_TRUTH.md §12's
decisions log. Phase 6 (`apps/web`) added attachment sync per §8 below —
simpler than item sync (fetch-on-demand, no real-time listener or conflict
UI for the attachment envelope itself), since attachment content is
effectively write-once this phase. See also: [DATA_MODEL.md](./DATA_MODEL.md),
[FIREBASE_SECURITY.md](./FIREBASE_SECURITY.md).

## 1. Goals

- Multiple devices (web, iOS, Android) can read/write the same vault.
- The app is useful offline; changes made offline sync once connectivity
  returns.
- Conflicting concurrent edits are **never silently overwritten** — the build
  spec is explicit on this point (§69).
- The server never resolves conflicts by inspecting content, since it cannot
  decrypt it — conflict detection is metadata-only (revision numbers,
  timestamps), and resolution is a client-side, user-facing operation.

## 2. Identifiers

- Every item and attachment gets a client-generated UUID (v4) at creation
  time. IDs are never server-assigned, so a device can create records fully
  offline and sync them later without a round-trip to obtain an ID.

## 3. Revisions

- Every `VaultItemDocument`/`AttachmentDocument` carries an integer `revision`,
  starting at `0` on create and incremented by exactly `1` on every
  successful write.
- Firestore security rules enforce `revision == resource.data.revision + 1` on
  update (see FIREBASE_SECURITY.md §2) — this makes the write a
  **compare-and-swap**: a client can only successfully update a document if it
  last read the current revision. A stale client (one that read revision N
  while another device already wrote revision N+1) has its write rejected by
  the rule.

## 4. Timestamps

- `updatedAt`/`createdAt` are set client-side using Firestore server
  timestamps (`FieldValue.serverTimestamp()`) so devices with skewed clocks
  don't corrupt ordering. Timestamps are used for **display and tie-breaking
  UX** (e.g., "last edited 2 minutes ago," which version looks newer to a
  human resolving a conflict) — they are not the mechanism that prevents
  overwrites; the revision compare-and-swap is.

## 5. Deletion — tombstones, not hard deletes

- Deleting an item/attachment is a normal update: `deleted: true`,
  `revision += 1`. The document (envelope only — ciphertext content may be
  cleared/replaced with an empty placeholder at this point since it's no
  longer needed) persists so that other devices which sync less frequently can
  observe "this was deleted" rather than either re-uploading it (resurrecting
  a delete) or having no signal at all.
- Storage blobs for a deleted attachment are removed directly (Storage has no
  tombstone semantics of its own — see FIREBASE_SECURITY.md §3), driven by the
  client (or the scheduled Cloud Function GC) once the tombstone is confirmed
  synced.
- Tombstoned documents are garbage-collected (hard-deleted) after a retention
  window (default: 30 days) by a scheduled Cloud Function, giving offline
  devices a reasonable window to observe the tombstone before it disappears.

## 6. Sync flow (per device, per session)

```
1. Device comes online / app resumes.
2. Client subscribes to `users/{uid}/items` and `.../attachments` (Firestore
   real-time listeners), scoped by `updatedAt > lastSyncedAt` for incremental
   catch-up, falling back to a full listener for the live session.
3. For each incoming envelope:
   a. Validate the envelope schema (Zod) — never trust it structurally.
   b. If not present locally, or incoming revision > local revision: accept,
      decrypt, update local encrypted cache + in-memory/display state.
   c. If incoming revision == local revision: no-op (already synced).
      This includes the device's own pending write coming back: Firestore
      delivers it from its local cache *before* the server has accepted it.
      `isSameWrite` recognises it by its ciphertext envelopes (a fresh random
      nonce makes them unique per write), and it stays pending until the
      server answers. It is neither a conflict nor a confirmation.
   d. If local has unsynced pending changes AND incoming revision > the
      revision the local pending change was based on: CONFLICT (see §7).
4. For each locally pending change (created while offline or mid-edit):
   a. Attempt the write with the revision the client last observed.
   b. If the write succeeds (rule's compare-and-swap passes): mark synced.
   c. If the write is rejected (rule failure due to stale revision):
      re-fetch the current server document. If it is this very write, an
      earlier attempt arrived and only its answer was lost: mark synced.
      Otherwise CONFLICT (see §7).
```

## 7. Conflict resolution

Kryvex does not attempt automatic field-level merging of encrypted content (it
cannot — the server-observable conflict is "two ciphertexts diverged from the
same base revision," and only the client can decrypt either to reason about
merging). Resolution is explicit and user-facing:

1. On detected conflict, the client decrypts both the local pending version
   and the server's current version.
2. The user is shown both (title/summary-level diff at minimum, full content
   where practical) and chooses: **keep mine**, **keep server's**, or (for
   structured items where it's unambiguous, e.g. distinct custom fields added
   on each side) **keep both as separate items**.
3. The chosen resolution is written as a new revision building on the
   server's current revision (so the compare-and-swap succeeds), never as a
   blind overwrite of whatever revision happens to be current.
4. Until resolved, the conflicting local change is kept in a local "pending
   conflicts" queue — it is not discarded and not silently merged.

This mirrors the build spec's requirement (§16): "Do not silently overwrite
data. Define a deterministic conflict-resolution strategy."

## 8. Attachment sync

- An `AttachmentDocument`'s envelope carries the same revision/tombstone
  fields as a `VaultItemDocument`, CAS-enforced identically by
  `firestore.rules`.
- **Implementation (Phase 6, `apps/web`):** unlike items, an attachment's
  envelope is fetched on demand (`fetchAttachmentDocument`, a plain one-shot
  read whenever the owning item renders) rather than through a real-time
  listener or the full `packages/sync` conflict-bookkeeping engine — no
  offline hydration, no conflict UI for attachments specifically. This is a
  deliberate scope simplification: an attachment's content is effectively
  write-once (this phase has no "replace the file" edit flow — see
  `KRYVEX_SOURCE_OF_TRUTH.md`'s decisions log), so there's no realistic
  concurrent-edit surface to detect a conflict on. The owning item's own
  `attachmentRefs`/`ItemContent.attachmentId` still go through the full item
  sync engine as normal.
- The encrypted blob itself is uploaded/downloaded independently via Firebase
  Storage, addressed by `storagePath`. A device only downloads the blob when
  the user actually opens/previews the attachment (lazy — see build spec §56
  performance guidance), not eagerly for every synced envelope.
- If an attachment's envelope syncs but the blob download fails/is deferred
  (offline), the item shows a "not yet downloaded" state rather than an error.

## 9. Offline behavior

- All reads/writes go through a local-first store: the UI always renders from
  the local encrypted cache + in-memory decrypted state, never blocks on
  network.
- Writes made offline are queued with an optimistic local `revision` bump and
  flushed in order once connectivity returns, following the sync flow in §6.
- The local cache stores ciphertext (envelopes) at rest; decryption happens
  on read into memory, consistent with CRYPTOGRAPHIC_ARCHITECTURE.md §7.

## 10. Corrupted / replayed data handling

- Any envelope that fails schema validation, fails AEAD decryption, or has an
  internally inconsistent revision/tombstone state is rejected and never
  displayed or merged into local state (see SECURITY_THREAT_MODEL.md #21/#22).
- A "replay" of an old ciphertext (e.g., a stale device pushing revision 3
  after revision 5 already exists) is rejected by the same compare-and-swap
  rule that handles ordinary conflicts — replay and conflict are the same
  mechanism at the protocol level.

## 11. Chrome extension persistence and handoff

`apps/extension` serializes the shared `SyncState` beside its encrypted item
cache in IndexedDB because an MV3 service worker may terminate at any time.
Pending writes contain only `VaultItemDocument` ciphertext envelopes and
revision metadata. State and documents change together in one IndexedDB
transaction, so overlapping saves, listener updates, and retries cannot
overwrite each other's bookkeeping.

- **Receiving.** Chrome restarts the worker many times an hour, so it does not
  re-read the vault each time. It stores the newest server `updatedAt` it has
  seen and listens from there, with a minute of overlap. A complete read runs
  on first use, on "Sync now", and weekly; only that can prove that an item was
  purged on the server.
- **Sending.** A save is stored first, then sent. After eight seconds without
  an answer, or offline, it is reported as saved on this device. An alarm
  retries after 1, 2, 4 … 30 minutes and needs no unlocked vault, since the
  write is already encrypted.
- **Stacked offline edits.** If an edit is rejected while the server is still
  behind the version it was based on, an earlier edit of this device never
  arrived and nobody else changed the item. The edit is sent again on top of
  the server's revision instead of being reported as a conflict.
- **Signing out** deletes the cache. The user is warned first if anything is
  pending or in conflict, and answers that arrive later are not stored.

The shared `importConflict(state, conflict)` action lets an external ciphertext
pair enter the normal conflict resolver without changing the Firestore schema.
The extension keeps both envelopes until the user resolves them. Its trusted
web handoff is limited to the exact configured Kryvex origin and the tab the
extension opened. Its expiring routing record survives worker suspension in
trusted `chrome.storage.session`; it transfers no plaintext or keys. The web
resolver sends an acknowledgment only after keep-mine, keep-server, or
keep-both succeeds, after which the extension deletes that conflict record.
