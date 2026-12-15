/**
 * Runs Argon2id off the main thread so sign-in/unlock keep the UI responsive
 * and can show real progress. Same @kryvex/crypto implementation and the
 * same server-supplied parameters as the main-thread path — this file only
 * moves where the work happens. Never logs or echoes its inputs.
 */
import { deriveKdfMaterial, type KdfParams } from "@kryvex/crypto";

export interface KdfWorkerRequest {
  id: number;
  password: string;
  salt: Uint8Array;
  params: KdfParams;
}

export type KdfWorkerResponse =
  | { id: number; type: "progress"; progress: number }
  | { id: number; type: "done"; masterKey: Uint8Array }
  | { id: number; type: "error" };

const scope = self as unknown as {
  onmessage: ((event: MessageEvent<KdfWorkerRequest>) => void) | null;
  postMessage: (message: KdfWorkerResponse, transfer?: Transferable[]) => void;
};

scope.onmessage = (event) => {
  const { id, password, salt, params } = event.data;
  let reported = 0;
  deriveKdfMaterial(password, salt, params, (progress) => {
    // Throttle: progress fires per Argon2 block; the UI only needs ~50 steps.
    if (progress - reported >= 0.02 || progress >= 1) {
      reported = progress;
      scope.postMessage({ id, type: "progress", progress });
    }
  })
    .then(({ masterKey }) => {
      // Transferring detaches the buffer here, so no copy stays in the worker.
      scope.postMessage({ id, type: "done", masterKey }, [masterKey.buffer]);
    })
    .catch(() => {
      scope.postMessage({ id, type: "error" });
    });
};
