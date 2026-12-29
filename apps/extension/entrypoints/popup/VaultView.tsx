import { useEffect, useMemo, useState } from "react";
import { Check, Copy, Search } from "lucide-react";
import {
  chooseKryvexSaving,
  type BrowserSaving,
} from "../../src/browserPasswordSaving";
import { kryvexWebOrigin } from "../../src/config";
import {
  errorCode,
  errorMessage,
  requestWorker,
  type ExtensionStatus,
  type LoginListItem,
} from "../../src/messages";

const MAX_ROWS = 60;
const TAKEOVER_DISMISSED = "kryvex-chrome-saving-dismissed";

/** Address of the page behind the popup, told by Kryvex's own page script. */
async function activeSiteUrl(): Promise<string | undefined> {
  try {
    const [tab] = await chrome.tabs.query({
      active: true,
      currentWindow: true,
    });
    if (tab?.id === undefined) return undefined;
    const reply = (await chrome.tabs.sendMessage(
      tab.id,
      { type: "KRYVEX_PAGE_URL" },
      { frameId: 0 },
    )) as { url?: string } | undefined;
    return reply?.url;
  } catch {
    return undefined;
  }
}

function matches(login: LoginListItem, query: string): boolean {
  const text =
    `${login.title} ${login.username} ${login.website}`.toLowerCase();
  return query
    .toLowerCase()
    .split(/\s+/)
    .every((word) => text.includes(word));
}

function LoginRow({
  login,
  open,
  copied,
  onToggle,
  onCopy,
}: {
  login: LoginListItem;
  open: boolean;
  copied: boolean;
  onToggle: () => void;
  onCopy: (field: "username" | "password") => void;
}) {
  return (
    <li className={open ? "login open" : "login"}>
      <div className="login-line">
        <button
          type="button"
          className="login-main"
          aria-expanded={open}
          onClick={onToggle}
        >
          <span className="tile" aria-hidden="true">
            {login.title.trim().charAt(0).toUpperCase() || "?"}
          </span>
          <span className="login-text">
            <strong>{login.title}</strong>
            <span className="muted">{login.username || "No username"}</span>
          </span>
        </button>
        <button
          type="button"
          className="icon-button"
          aria-label={`Copy password for ${login.title}`}
          title="Copy password"
          onClick={() => onCopy("password")}
        >
          {copied ? <Check size={16} /> : <Copy size={16} />}
        </button>
      </div>
      {open && (
        <div className="login-more">
          <button
            type="button"
            className="quiet"
            disabled={!login.username}
            onClick={() => onCopy("username")}
          >
            Copy username
          </button>
          <button
            type="button"
            className="quiet"
            onClick={() =>
              void chrome.tabs.create({
                url: `${kryvexWebOrigin}/item/${encodeURIComponent(login.itemId)}`,
              })
            }
          >
            Open in Kryvex
          </button>
        </div>
      )}
    </li>
  );
}

export function VaultView({
  status,
  saving,
  onStatus,
  onSavingChanged,
}: {
  status: ExtensionStatus;
  saving: BrowserSaving | null;
  onStatus: (status: ExtensionStatus) => void;
  onSavingChanged: () => void;
}) {
  const [logins, setLogins] = useState<LoginListItem[] | null>(null);
  const [query, setQuery] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [message, setMessage] = useState<{
    text: string;
    error: boolean;
  } | null>(null);
  const [offerTakeover, setOfferTakeover] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let current = true;
    void activeSiteUrl()
      .then((siteUrl) =>
        requestWorker<LoginListItem[]>({
          type: "LIST_LOGINS",
          ...(siteUrl && /^https?:/.test(siteUrl) ? { siteUrl } : {}),
        }),
      )
      .then(
        (list) => current && setLogins(list),
        (cause: unknown) => {
          if (!current) return;
          setLogins([]);
          setMessage({ text: errorMessage(cause), error: true });
        },
      );
    void chrome.storage.local
      .get(TAKEOVER_DISMISSED)
      .then(
        (stored) => current && setOfferTakeover(!stored[TAKEOVER_DISMISSED]),
      );
    return () => {
      current = false;
    };
  }, []);

  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => setMessage(null), 5_000);
    return () => clearTimeout(timer);
  }, [message]);

  const found = useMemo(
    () => (logins ?? []).filter((login) => matches(login, query.trim())),
    [logins, query],
  );
  const here = query ? [] : found.filter((login) => login.onThisSite);
  const rest = query ? found : found.filter((login) => !login.onThisSite);
  const shown = rest.slice(0, MAX_ROWS);

  async function copy(login: LoginListItem, field: "username" | "password") {
    try {
      const value = await requestWorker<string>({
        type: "GET_LOGIN_FIELD",
        itemId: login.itemId,
        field,
      });
      await navigator.clipboard.writeText(value);
      if (field === "username") {
        setMessage({ text: "Username copied.", error: false });
        return;
      }
      setCopiedId(login.itemId);
      setTimeout(() => setCopiedId(null), 1_800);
      const seconds = await requestWorker<number>({
        type: "CLIPBOARD_WRITTEN",
      });
      setMessage({
        text: `Password copied. It clears in ${seconds} seconds.`,
        error: false,
      });
    } catch (cause) {
      if (errorCode(cause) === "locked") {
        onStatus(await requestWorker<ExtensionStatus>({ type: "GET_STATUS" }));
        return;
      }
      setMessage({ text: errorMessage(cause), error: true });
    }
  }

  async function sync() {
    setBusy(true);
    try {
      onStatus(await requestWorker<ExtensionStatus>({ type: "SYNC_NOW" }));
    } catch (cause) {
      setMessage({ text: errorMessage(cause), error: true });
    } finally {
      setBusy(false);
    }
  }

  function dismissTakeover() {
    setOfferTakeover(false);
    void chrome.storage.local.set({ [TAKEOVER_DISMISSED]: true });
  }

  const row = (login: LoginListItem) => (
    <LoginRow
      key={login.itemId}
      login={login}
      open={openId === login.itemId}
      copied={copiedId === login.itemId}
      onToggle={() =>
        setOpenId((id) => (id === login.itemId ? null : login.itemId))
      }
      onCopy={(field) => void copy(login, field)}
    />
  );

  // One banner at most, most important first.
  const banner =
    status.conflictCount > 0 ? (
      <button
        type="button"
        className="banner warn"
        onClick={() => void requestWorker({ type: "OPEN_CONFLICTS" })}
      >
        <strong>
          {status.conflictCount === 1
            ? "1 login needs your review"
            : `${status.conflictCount} logins need your review`}
        </strong>
        <span className="muted">Changed in two places. Open to choose.</span>
      </button>
    ) : status.pendingCount > 0 ? (
      <div className="banner">
        <strong>
          {status.pendingCount === 1
            ? "1 login is waiting to sync"
            : `${status.pendingCount} logins are waiting to sync`}
        </strong>
        <button
          type="button"
          className="link"
          disabled={busy}
          onClick={() => void sync()}
        >
          {busy ? "Syncing…" : "Sync now"}
        </button>
      </div>
    ) : offerTakeover && saving === "chrome" ? (
      <div className="banner">
        <strong>Use Kryvex instead of Chrome?</strong>
        <span className="muted">
          Chrome stops asking to save passwords, so you only see one prompt.
        </span>
        <div className="banner-actions">
          <button
            type="button"
            className="primary small"
            onClick={() => {
              // Chrome needs the request to come straight from this click.
              void chooseKryvexSaving().then(onSavingChanged, () => undefined);
            }}
          >
            Use Kryvex
          </button>
          <button type="button" className="quiet" onClick={dismissTakeover}>
            Not now
          </button>
        </div>
      </div>
    ) : null;

  return (
    <section className="vault">
      <div className="search">
        <Search size={16} aria-hidden="true" />
        <input
          type="search"
          placeholder="Search logins"
          aria-label="Search logins"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          autoFocus
        />
      </div>
      {banner}
      <div className="lists">
        {logins === null ? (
          <p className="empty muted">Loading logins…</p>
        ) : found.length === 0 ? (
          <p className="empty muted">
            {logins.length === 0
              ? "No logins yet. Sign in to a site and Kryvex will offer to save it."
              : "Nothing matches your search."}
          </p>
        ) : (
          <>
            {here.length > 0 && (
              <>
                <h2>This site</h2>
                <ul>{here.map(row)}</ul>
              </>
            )}
            {shown.length > 0 && (
              <>
                {here.length > 0 && <h2>All logins</h2>}
                <ul>{shown.map(row)}</ul>
              </>
            )}
            {rest.length > shown.length && (
              <p className="empty muted">
                {rest.length - shown.length} more. Search to narrow the list.
              </p>
            )}
          </>
        )}
      </div>
      {message && (
        <p
          className={message.error ? "toast error" : "toast"}
          role={message.error ? "alert" : "status"}
        >
          {message.text}
        </p>
      )}
    </section>
  );
}
