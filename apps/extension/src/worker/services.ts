import {
  initializeKryvexFirebaseExtension,
  type KryvexFirebaseExtensionServices,
} from "@kryvex/firebase/extension";
import {
  extensionFirebaseConfig,
  extensionFirebaseEmulatorEnv,
  isExtensionConfigured,
} from "../config";
import { ExtensionError } from "../errors";

let cached: KryvexFirebaseExtensionServices | null = null;

/**
 * Created on first use, not at import: Firebase throws on a missing API key,
 * which used to stop the whole worker and leave the popup loading forever.
 */
export function getServices(): KryvexFirebaseExtensionServices {
  if (!isExtensionConfigured) {
    throw new ExtensionError(
      "not-configured",
      "This build of Kryvex has no server configuration.",
    );
  }
  cached ??= initializeKryvexFirebaseExtension(
    extensionFirebaseConfig,
    extensionFirebaseEmulatorEnv,
  );
  return cached;
}
