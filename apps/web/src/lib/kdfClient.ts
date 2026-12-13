import { deriveKdfMaterial, type KdfParams } from "@kryvex/crypto";
import type { KdfWorkerRequest, KdfWorkerResponse } from "@/workers/kdf.worker";

export type KdfProgressHandler = (progress: number) => void;

let nextRequestId = 0;
let warmWorker: Worker | null = null;

function createWorker(): Worker | null {
  if (typeof window === "undefined" || typeof Worker === "undefined") {
    return null;
  }
  try {
    return new Worker(new URL("../workers/kdf.worker.ts", import.meta.url), {
      type: "module",
    });
  } catch {
    return null;
  }
}

/**
 * Starts the worker (and loads its Argon2 code) ahead of time, e.g. when the
 * sign-in or unlock page mounts, so the first derivation doesn't pay for it.
 */
export function prewarmKdfWorker(): void {
  if (!warmWorker) warmWorker = createWorker();
}

function takeWorker(): Worker | null {
  const worker = warmWorker ?? createWorker();
  warmWorker = null;
  return worker;
}

/**
 * Argon2id via a Web Worker, falling back to the main thread when workers are
 * unavailable or the worker fails to load. Output is identical either way.
 * Each worker is single-use and terminated afterwards so its memory (64 MiB
 * Argon2 working set) is released.
 */
export function deriveKdfMaterialOffThread(
  masterPassword: string,
  salt: Uint8Array,
  params: KdfParams,
  onProgress?: KdfProgressHandler,
): Promise<{ masterKey: Uint8Array }> {
  const worker = takeWorker();
  if (!worker) {
    return deriveKdfMaterial(masterPassword, salt, params, onProgress);
  }

  const id = ++nextRequestId;
  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (fn: () => void) => {
      if (settled) return;
      settled = true;
      worker.terminate();
      fn();
    };

    worker.onmessage = (event: MessageEvent<KdfWorkerResponse>) => {
      const message = event.data;
      if (message.id !== id) return;
      if (message.type === "progress") {
        onProgress?.(message.progress);
      } else if (message.type === "done") {
        finish(() => resolve({ masterKey: message.masterKey }));
      } else {
        finish(() => reject(new Error("Key derivation failed.")));
      }
    };
    // Worker script failed to load/run (bundling, CSP, old browser): derive
    // on the main thread instead of failing the sign-in.
    worker.onerror = (event) => {
      event.preventDefault();
      finish(() => {
        deriveKdfMaterial(masterPassword, salt, params, onProgress).then(
          resolve,
          reject,
        );
      });
    };

    const request: KdfWorkerRequest = {
      id,
      password: masterPassword,
      salt,
      params,
    };
    worker.postMessage(request);
  });
}
