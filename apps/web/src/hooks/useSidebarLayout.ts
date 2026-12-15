"use client";

import { useEffect, useState } from "react";
import {
  initializeKryvexFirebase,
  saveEncryptedSidebarLayout,
  subscribeUserProfileDocument,
} from "@kryvex/firebase";
import { encryptedEnvelopeSchema } from "@kryvex/validation";
import {
  defaultSidebarLayout,
  decryptSidebarLayout,
  encryptSidebarLayout,
  type SidebarLayout,
} from "@kryvex/vault";
import {
  webFirebaseAppCheckOptions,
  webFirebaseConfig,
  webFirebaseEmulatorEnv,
} from "@/lib/firebaseConfig";
import { useVault } from "@/providers/VaultProvider";

export function useSidebarLayout() {
  const { state } = useVault();
  const uid = state.status === "UNLOCKED" ? state.user.uid : undefined;
  const vaultKey =
    state.status === "UNLOCKED" ? state.vaultEncryptionKey : undefined;
  const [layout, setLayout] = useState<SidebarLayout>(defaultSidebarLayout);
  const [revision, setRevision] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!uid || !vaultKey) return;
    const firestore = initializeKryvexFirebase(
      webFirebaseConfig,
      webFirebaseEmulatorEnv,
      webFirebaseAppCheckOptions,
    ).firestore;
    return subscribeUserProfileDocument(
      firestore,
      uid,
      (profile) => {
        try {
          const raw = profile.sidebarLayout;
          const next = raw
            ? decryptSidebarLayout(vaultKey, encryptedEnvelopeSchema.parse(raw))
            : defaultSidebarLayout();
          setLayout(next);
          setRevision(
            typeof profile.sidebarLayoutRevision === "number"
              ? profile.sidebarLayoutRevision
              : 0,
          );
          setError(null);
        } catch {
          setError("Unable to load the encrypted sidebar layout.");
        } finally {
          setLoading(false);
        }
      },
      () => {
        setError("Unable to sync the sidebar layout.");
        setLoading(false);
      },
    );
  }, [uid, vaultKey]);

  async function save(next: SidebarLayout, expectedRevision = revision) {
    if (!uid || !vaultKey) throw new Error("Vault is locked.");
    if (error) throw new Error(error);
    const firestore = initializeKryvexFirebase(
      webFirebaseConfig,
      webFirebaseEmulatorEnv,
      webFirebaseAppCheckOptions,
    ).firestore;
    await saveEncryptedSidebarLayout(
      firestore,
      uid,
      expectedRevision,
      encryptSidebarLayout(vaultKey, next),
    );
    setLayout(next);
    setRevision(expectedRevision + 1);
  }

  return uid && vaultKey
    ? { layout, revision, loading, error, save }
    : {
        layout: defaultSidebarLayout(),
        revision: 0,
        loading: false,
        error: null,
        save,
      };
}
