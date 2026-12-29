export {
  applyRemoteDoc,
  beginLocalWrite,
  confirmLocalWrite,
  dismissConflict,
  importConflict,
  initialSyncState,
  isSameWrite,
  rejectLocalWrite,
} from "./syncState";
export type {
  PendingWrite,
  SyncConflict,
  SyncItemStatus,
  SyncState,
} from "./syncState";
