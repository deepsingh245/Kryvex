/** Passes encrypted conflicts to the Kryvex web app, and nowhere else. */
import { kryvexWebOrigin } from "../config";
import { errorMessage, requestWorker } from "../messages";

interface BridgeMessage {
  type?: unknown;
  requestId?: unknown;
  conflictId?: unknown;
}

export function connectConflictPage(): void {
  if (
    location.origin !== kryvexWebOrigin ||
    location.pathname !== "/conflicts"
  ) {
    return;
  }
  window.addEventListener("message", (event) => {
    if (event.source !== window || event.origin !== kryvexWebOrigin) return;
    const message = event.data as BridgeMessage | null;
    if (typeof message?.requestId !== "string") return;
    const { requestId } = message;
    const conflictId =
      typeof message.conflictId === "string" ? message.conflictId : undefined;

    if (message.type === "KRYVEX_EXTENSION_PULL_CONFLICT") {
      requestWorker<unknown>({
        type: "PULL_CONFLICT",
        url: location.href,
        ...(conflictId ? { conflictId } : {}),
      })
        .then(
          (data) => ({ ok: true, data }),
          (error: unknown) => ({ ok: false, error: errorMessage(error) }),
        )
        .then((response) =>
          window.postMessage(
            { type: "KRYVEX_EXTENSION_CONFLICT", requestId, response },
            kryvexWebOrigin,
          ),
        );
    }
    if (message.type === "KRYVEX_EXTENSION_CONFLICT_RESOLVED" && conflictId) {
      void requestWorker({
        type: "CONFLICT_RESOLVED",
        url: location.href,
        conflictId,
      }).catch(() => undefined);
    }
  });
}
