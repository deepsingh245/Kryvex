import {
  chromium,
  expect,
  type BrowserContext,
  type CDPSession,
  type Page,
  type Worker,
} from "@playwright/test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import type { TestAccount } from "./emulator";

const extensionPath = resolve(".output/e2e/chrome-mv3-dev");

export interface ExtensionBrowser {
  context: BrowserContext;
  extensionId: string;
  worker(): Promise<Worker>;
  /**
   * Opens the popup document in its own tab; headless Chrome has no toolbar
   * to open the real one from. `over` names the site it should believe to be
   * in front of.
   */
  openPopup(options?: { over?: string }): Promise<Page>;
  /** Signs in through the popup and closes it again. */
  signIn(account: TestAccount): Promise<void>;
  /** A new tab with Kryvex's in-page interface ready to drive. */
  visit(url: string): Promise<{ page: Page; ui: KryvexUi }>;
  /** What the extension keeps in chrome.storage, by area. */
  storage(area: "local" | "session"): Promise<Record<string, unknown>>;
  close(): Promise<void>;
}

export async function launchExtension(): Promise<ExtensionBrowser> {
  const profile = await mkdtemp(join(tmpdir(), "kryvex-extension-e2e-"));
  const context = await chromium.launchPersistentContext(profile, {
    channel: "chromium",
    headless: true,
    viewport: { width: 1100, height: 760 },
    // Playwright turns off the instant Back button that everyone else has.
    ignoreDefaultArgs: ["--disable-back-forward-cache"],
    args: [
      `--disable-extensions-except=${extensionPath}`,
      `--load-extension=${extensionPath}`,
      // Nothing outside this machine can be reached, whatever a build says.
      "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1, EXCLUDE localhost",
    ],
  });
  async function worker(): Promise<Worker> {
    return (
      context.serviceWorkers()[0] ??
      (await context.waitForEvent("serviceworker"))
    );
  }
  const extensionId = new URL((await worker()).url()).host;

  async function openPopup({ over }: { over?: string } = {}): Promise<Page> {
    const page = await context.newPage();
    if (over) {
      await page.addInitScript((origin) => {
        const { query, sendMessage } = chrome.tabs;
        const reply = async (id: number) =>
          sendMessage(id, { type: "KRYVEX_PAGE_URL" }).catch(() => undefined);
        chrome.tabs.query = (async () => {
          for (const tab of await query({})) {
            const page = tab.id === undefined ? undefined : await reply(tab.id);
            if (page?.url.startsWith(origin)) return [tab];
          }
          return [];
        }) as typeof chrome.tabs.query;
      }, over);
    }
    await page.goto(`chrome-extension://${extensionId}/popup.html`);
    return page;
  }

  return {
    context,
    extensionId,
    worker,
    openPopup,
    async signIn(account) {
      const popup = await openPopup();
      await popup.getByLabel("Email").fill(account.email);
      await popup.getByLabel("Master password").fill(account.masterPassword);
      await popup.getByRole("button", { name: "Sign in" }).click();
      await expect(popup.getByLabel("Search logins")).toBeVisible({
        timeout: 20_000,
      });
      await popup.close();
    },
    async visit(url) {
      const page = await context.newPage();
      await page.goto(url);
      return { page, ui: new KryvexUi(page) };
    },
    async storage(area) {
      return (await worker()).evaluate(
        (name) => chrome.storage[name].get(null),
        area,
      );
    },
    async close() {
      await context.close();
      await rm(profile, { recursive: true, force: true }).catch(
        () => undefined,
      );
    },
  };
}

export type SiteHandler = (request: {
  method: string;
  path: string;
  form: URLSearchParams;
}) => string;

/** Serves a pretend HTTPS site without any network or certificate. */
export async function serveSite(
  context: BrowserContext,
  origin: string,
  handler: SiteHandler,
  headers: Record<string, string> = {},
): Promise<void> {
  await context.route(`${origin}/**`, async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.pathname === "/favicon.ico") {
      await route.fulfill({ status: 404, body: "" });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: "text/html; charset=utf-8",
      headers,
      body: handler({
        method: request.method(),
        path: url.pathname,
        form: new URLSearchParams(request.postData() ?? ""),
      }),
    });
  });
}

interface DomNode {
  nodeId: number;
  nodeType: number;
  nodeName: string;
  nodeValue?: string;
  attributes?: string[];
  children?: DomNode[];
  shadowRoots?: DomNode[];
  contentDocument?: DomNode;
}

function attribute(node: DomNode, name: string): string | undefined {
  const list = node.attributes ?? [];
  for (let index = 0; index < list.length; index += 2) {
    if (list[index] === name) return list[index + 1] ?? "";
  }
  return undefined;
}

function descendants(node: DomNode): DomNode[] {
  const below = [...(node.children ?? []), ...(node.shadowRoots ?? [])];
  return below.flatMap((child) => [child, ...descendants(child)]);
}

function textOf(node: DomNode): string {
  if (node.nodeType === 3) return node.nodeValue ?? "";
  if (node.nodeName === "STYLE") return "";
  return [...(node.children ?? []), ...(node.shadowRoots ?? [])]
    .map(textOf)
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
}

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

const middle = (box: Box) => ({
  x: box.x + box.width / 2,
  y: box.y + box.height / 2,
});

/**
 * Drives Kryvex's in-page interface. It lives in closed shadow roots, which
 * page scripts and Playwright locators cannot see; the DevTools protocol can.
 * Clicks go through the real mouse, so `event.isTrusted` checks still apply.
 */
export class KryvexUi {
  private session: CDPSession | undefined;

  constructor(private readonly page: Page) {}

  private async cdp(): Promise<CDPSession> {
    this.session ??= await this.page.context().newCDPSession(this.page);
    return this.session;
  }

  private async layers(kind?: "icon" | "panel"): Promise<DomNode[]> {
    const cdp = await this.cdp();
    const { root } = (await cdp.send("DOM.getDocument", {
      depth: -1,
      pierce: true,
    })) as unknown as { root: DomNode };
    return descendants(root).filter((node) => {
      const layer = attribute(node, "data-kryvex-ui");
      return layer !== undefined && (!kind || layer === kind);
    });
  }

  private async box(nodeId: number): Promise<Box | null> {
    try {
      const cdp = await this.cdp();
      const { model } = await cdp.send("DOM.getBoxModel", { nodeId });
      if (model.width === 0 || model.height === 0) return null;
      const [x = 0, y = 0] = model.border;
      return { x, y, width: model.width, height: model.height };
    } catch {
      return null;
    }
  }

  /** Text of the open Kryvex card, or an empty string without one. */
  async text(): Promise<string> {
    return (await this.layers("panel")).map(textOf).join(" | ");
  }

  /** Waits until the open card contains this text. */
  async shows(text: string): Promise<void> {
    await expect
      .poll(() => this.text(), { timeout: 12_000, intervals: [100, 200] })
      .toContain(text);
  }

  /** Waits long enough for a card to have appeared if one was coming. */
  async staysQuiet(milliseconds = 2_500): Promise<void> {
    await this.page.waitForTimeout(milliseconds);
    expect(await this.text()).toBe("");
  }

  /** The card is unchanged after a moment, so the last click did nothing. */
  async staysOpen(text: string): Promise<void> {
    await this.page.waitForTimeout(600);
    expect(await this.text()).toContain(text);
  }

  async closes(): Promise<void> {
    await expect.poll(() => this.text(), { timeout: 8_000 }).toBe("");
  }

  /** Visible field icons, in page order. */
  async icons(): Promise<(Box & { label: string })[]> {
    const found: (Box & { label: string })[] = [];
    for (const layer of await this.layers("icon")) {
      const button = descendants(layer).find(
        (node) => node.nodeName === "BUTTON",
      );
      const box = button ? await this.box(button.nodeId) : null;
      if (box) {
        found.push({ ...box, label: attribute(button!, "aria-label") ?? "" });
      }
    }
    return found;
  }

  async hasIcons(count: number): Promise<void> {
    await expect
      .poll(async () => (await this.icons()).length, { timeout: 8_000 })
      .toBe(count);
  }

  async clickIcon(index = 0): Promise<void> {
    let icon: Box | undefined;
    await expect
      .poll(
        async () => {
          icon = (await this.icons())[index];
          return icon !== undefined;
        },
        { timeout: 8_000 },
      )
      .toBe(true);
    const { x, y } = middle(icon!);
    await this.page.mouse.click(x, y);
  }

  /** Natural width of the first image Kryvex shows; 0 if it did not load. */
  async markWidth(): Promise<number> {
    const image = (await this.layers())
      .flatMap(descendants)
      .find((node) => node.nodeName === "IMG");
    if (!image) return 0;
    const cdp = await this.cdp();
    const { object } = await cdp.send("DOM.resolveNode", {
      nodeId: image.nodeId,
    });
    const { result } = await cdp.send("Runtime.callFunctionOn", {
      objectId: object.objectId!,
      functionDeclaration: "function () { return this.naturalWidth; }",
      returnByValue: true,
    });
    return Number(result.value);
  }

  private async control(name: string | RegExp): Promise<Box | null> {
    const matches = (value: string) =>
      typeof name === "string" ? value === name : name.test(value);
    for (const layer of await this.layers("panel")) {
      for (const node of descendants(layer)) {
        if (!["BUTTON", "INPUT", "LABEL"].includes(node.nodeName)) continue;
        if (!matches(attribute(node, "aria-label") ?? textOf(node))) continue;
        const box = await this.box(node.nodeId);
        if (box) return box;
      }
    }
    return null;
  }

  /** Presses a button in the card, found by its text or accessible name. */
  async click(name: string | RegExp, { holdFor = 0 } = {}): Promise<void> {
    const box = await this.control(name);
    if (!box) {
      throw new Error(`No control ${name} in: "${await this.text()}"`);
    }
    const { x, y } = middle(box);
    await this.page.mouse.click(x, y, { delay: holdFor });
  }
}
