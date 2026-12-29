/**
 * A connection to the worker that is already open when a login is submitted.
 *
 * A one-off message has to open its own connection first, and Chrome drops it
 * if the page is gone by then. Fast sites lost logins that way, most of all
 * when the worker had gone to sleep and had to start up again.
 */
import {
  readResponse,
  requestWorker,
  SUBMIT_PORT,
  type ContentRequest,
  type ExtensionResponse,
} from "../messages";

/** Chrome stops a worker after 30 quiet seconds. */
const PING_MS = 20_000;
/** After this long without activity the worker may sleep again. */
const IDLE_MS = 5 * 60_000;

export class SubmitLine {
  private port: chrome.runtime.Port | null = null;
  private timer: ReturnType<typeof setInterval> | undefined;
  private lastActivity = 0;
  private lastPing = 0;
  private nextId = 0;
  private readonly waiting = new Map<
    number,
    (response: ExtensionResponse | undefined) => void
  >();

  /** The user is busy with a login form, so a submit may follow. */
  keepReady(): void {
    this.lastActivity = Date.now();
    if (this.port && this.lastActivity - this.lastPing < PING_MS) return;
    this.ping();
    this.timer ??= setInterval(() => {
      if (Date.now() - this.lastActivity > IDLE_MS) this.close();
      else this.ping();
    }, PING_MS);
  }

  async send<T>(request: ContentRequest): Promise<T> {
    const port = this.open();
    if (!port) return requestWorker<T>(request);
    const id = this.nextId;
    this.nextId += 1;
    const response = await new Promise<ExtensionResponse | undefined>(
      (resolve) => {
        this.waiting.set(id, resolve);
        port.postMessage({ id, request });
      },
    );
    return readResponse(response as ExtensionResponse<T> | undefined);
  }

  private ping(): void {
    this.open()?.postMessage({});
    this.lastPing = Date.now();
  }

  /** Null once this script has outlived an update of the extension. */
  private open(): chrome.runtime.Port | null {
    if (this.port) return this.port;
    try {
      const port = chrome.runtime.connect({ name: SUBMIT_PORT });
      port.onMessage.addListener(
        (message: { id: number; response: ExtensionResponse }) => {
          this.waiting.get(message.id)?.(message.response);
          this.waiting.delete(message.id);
        },
      );
      port.onDisconnect.addListener(() => this.forget(port));
      this.port = port;
      return port;
    } catch {
      return null;
    }
  }

  /** Drops the connection; the next request opens a new one. */
  close(): void {
    const { port } = this;
    if (!port) return;
    port.disconnect();
    this.forget(port);
  }

  private forget(port: chrome.runtime.Port): void {
    if (this.port !== port) return;
    this.port = null;
    clearInterval(this.timer);
    this.timer = undefined;
    for (const answer of this.waiting.values()) answer(undefined);
    this.waiting.clear();
  }
}
