export {
  initialLockState,
  initializingLockState,
  isAuthenticated,
  isUnlocked,
  lockStateReducer,
} from "./lockStateMachine";
export type { LockAction, LockState } from "./lockStateMachine";

export {
  decryptItemContent,
  encryptItemContent,
  reencryptItemContent,
} from "./itemCrypto";

export {
  attachmentEnvelopeToBlob,
  blobToAttachmentEnvelope,
  decryptAttachmentContent,
  decryptAttachmentFileName,
  encryptAttachment,
} from "./attachmentCrypto";

export { formatRecoveryKey, parseRecoveryKey } from "./recoveryKey";

export { loginWebsiteMatchesOrigin, normalizeLoginOrigin } from "./loginOrigin";
export type {
  NormalizedLoginOrigin,
  NormalizeLoginOriginOptions,
} from "./loginOrigin";

export {
  initialItemCacheState,
  itemCacheReducer,
  selectVisibleItems,
  sortPinnedItems,
} from "./itemCacheReducer";
export type {
  DecryptedVaultItem,
  ItemCacheAction,
  ItemCacheState,
  VisibleItemsFilter,
} from "./itemCacheReducer";

export {
  isPasswordReminderDue,
  PASSWORD_REMINDER_DAYS,
  withPasswordChangeDate,
} from "./passwordReminders";

export {
  SIDEBAR_CATEGORIES,
  defaultSidebarLayout,
  decryptSidebarLayout,
  encryptSidebarLayout,
  sidebarLayoutSchema,
} from "./sidebarLayout";
export type { SidebarLayout, SidebarLink } from "./sidebarLayout";

export {
  decryptPersonalDetails,
  encryptPersonalDetails,
  PERSONAL_DETAILS_LIMITS,
} from "./personalDetails";
export type { PersonalDetails } from "./personalDetails";
