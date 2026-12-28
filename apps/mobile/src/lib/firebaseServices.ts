import AsyncStorage from "@react-native-async-storage/async-storage";
// Scoped package import — see providers/VaultProvider.tsx for why.
import { getReactNativePersistence } from "@firebase/auth";
import {
  initializeKryvexFirebaseNative,
  type KryvexFirebaseServices,
} from "@kryvex/firebase";
import {
  mobileFirebaseConfig,
  mobileFirebaseEmulatorEnv,
} from "@/lib/firebaseConfig";

/** Same idempotent initializer VaultProvider and useVaultItems call. */
export function getMobileFirebaseServices(): KryvexFirebaseServices {
  return initializeKryvexFirebaseNative(
    mobileFirebaseConfig,
    mobileFirebaseEmulatorEnv,
    getReactNativePersistence(AsyncStorage),
  );
}
