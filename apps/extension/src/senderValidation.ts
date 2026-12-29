import { normalizeLoginOrigin } from "@kryvex/vault";

export interface ContentSenderClaim {
  extensionId: string | undefined;
  runtimeId: string;
  frameId: number | undefined;
  tabId: number | undefined;
  senderUrl: string | undefined;
  requestUrl: string;
  allowLocalhostHttp: boolean;
}

export function validateContentSender(claim: ContentSenderClaim): {
  tabId: number;
  url: string;
} {
  if (
    claim.extensionId !== claim.runtimeId ||
    claim.frameId !== 0 ||
    typeof claim.tabId !== "number" ||
    !claim.senderUrl
  ) {
    throw new Error("This request must come from the active page.");
  }
  const sent = normalizeLoginOrigin(claim.senderUrl, {
    allowLocalhostHttp: claim.allowLocalhostHttp,
  });
  const requested = normalizeLoginOrigin(claim.requestUrl, {
    allowLocalhostHttp: claim.allowLocalhostHttp,
  });
  if (!sent || !requested || sent.origin !== requested.origin) {
    throw new Error("The page origin changed. Try again.");
  }
  return { tabId: claim.tabId, url: claim.senderUrl };
}

export interface ExtensionPageSenderClaim {
  extensionId: string | undefined;
  runtimeId: string;
  /** Browser-reported origin of the sending document (not page-controlled). */
  origin: string | undefined;
  senderUrl: string | undefined;
  /** `chrome-extension://<id>`, without a trailing slash. */
  extensionOrigin: string;
}

/**
 * True only for this extension's own pages (popup, or the popup opened in a
 * tab). A content script shares the extension id but reports the web page's
 * origin and URL, so it can never pass. Kryvex exposes no web-accessible
 * page, so a website cannot frame one of these documents either.
 */
export function isExtensionPageSender(
  claim: ExtensionPageSenderClaim,
): boolean {
  return (
    claim.extensionId === claim.runtimeId &&
    claim.origin === claim.extensionOrigin &&
    claim.senderUrl?.startsWith(`${claim.extensionOrigin}/`) === true
  );
}
