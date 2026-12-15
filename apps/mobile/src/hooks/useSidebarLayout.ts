import { useEffect, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { getReactNativePersistence } from "@firebase/auth";
import {
  initializeKryvexFirebaseNative,
  subscribeUserProfileDocument,
} from "@kryvex/firebase";
import { encryptedEnvelopeSchema } from "@kryvex/validation";
import {
  defaultSidebarLayout,
  decryptSidebarLayout,
  type SidebarLayout,
} from "@kryvex/vault";
import {
  mobileFirebaseConfig,
  mobileFirebaseEmulatorEnv,
} from "@/lib/firebaseConfig";
import { useVault } from "@/providers/VaultProvider";

export function useSidebarLayout(): SidebarLayout {
  const { state } = useVault();
  const uid = state.status === "UNLOCKED" ? state.user.uid : undefined;
  const vaultKey =
    state.status === "UNLOCKED" ? state.vaultEncryptionKey : undefined;
  const [layout, setLayout] = useState<SidebarLayout>(defaultSidebarLayout);

  useEffect(() => {
    if (!uid || !vaultKey) return;
    const firestore = initializeKryvexFirebaseNative(
      mobileFirebaseConfig,
      mobileFirebaseEmulatorEnv,
      getReactNativePersistence(AsyncStorage),
    ).firestore;
    return subscribeUserProfileDocument(
      firestore,
      uid,
      (profile) => {
        try {
          setLayout(
            profile.sidebarLayout
              ? decryptSidebarLayout(
                  vaultKey,
                  encryptedEnvelopeSchema.parse(profile.sidebarLayout),
                )
              : defaultSidebarLayout(),
          );
        } catch {
          // Do not show untrusted navigation content if decryption fails.
          setLayout(defaultSidebarLayout());
        }
      },
      () => undefined,
    );
  }, [uid, vaultKey]);

  return uid && vaultKey ? layout : defaultSidebarLayout();
}
