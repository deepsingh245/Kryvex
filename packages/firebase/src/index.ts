export { resolveFirebaseEmulatorConfig } from "./emulatorConfig";
export type {
  FirebaseEmulatorConfig,
  FirebaseEmulatorPorts,
  ResolveFirebaseEmulatorConfigInput,
} from "./emulatorConfig";

export {
  connectServicesToEmulator,
  getOrCreateFirebaseApp,
  initializeKryvexFirebase,
} from "./app";

export { initializeKryvexFirebaseExtension } from "./appExtension";
export type { KryvexFirebaseExtensionServices } from "./appExtension";
export type {
  KryvexAppCheckOptions,
  KryvexFirebaseConfig,
  KryvexFirebaseServices,
} from "./app";

// apps/mobile only — see appNative.ts's top comment for why this can't be
// folded into initializeKryvexFirebase above.
export { initializeKryvexFirebaseNative } from "./appNative";

export {
  confirmVaultRecovery,
  observeAuthState,
  reauthenticateWithAuthSecret,
  reloadAuthenticatedUser,
  requestVerifiedEmailChange,
  sendVaultRecoveryEmail,
  signInWithAuthSecret,
  signOutKryvex,
  signUpWithAuthSecret,
  updateAuthSecret,
  verifyRecoveryCode,
} from "./auth";

export {
  isConnectionError,
  isRateLimitError,
  isWrongAuthSecretError,
} from "./authErrors";

export {
  observeExtensionAuthState,
  reauthenticateWithAuthSecretExtension,
  signInWithAuthSecretExtension,
  signOutKryvexExtension,
} from "./authExtension";

export {
  createUserProfileDocument,
  fetchUserProfileDocument,
  finishCredentialChange,
  saveEncryptedSidebarLayout,
  saveEncryptedPersonalDetails,
  SidebarLayoutConflictError,
  stageCredentialChange,
  subscribeUserProfileDocument,
  updateUserProfileDocument,
} from "./userProfile";

export { resolveKdfParamsForEmail } from "./prelogin";
export { resolveRecoveryEnvelopeForEmail } from "./recovery";

export {
  createVaultItem,
  fetchVaultItem,
  fetchVaultItemFromServer,
  fetchVaultItems,
  fetchVaultItemsFromServer,
  softDeleteVaultItem,
  subscribeToVaultItemChanges,
  subscribeToVaultItems,
  updateVaultItem,
} from "./vaultItems";

export {
  createAttachmentDocument,
  downloadAttachmentBlob,
  fetchAttachmentDocument,
  softDeleteAttachmentDocument,
  uploadAttachmentBlob,
} from "./attachments";
