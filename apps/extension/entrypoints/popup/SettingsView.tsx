import { useEffect, useState } from "react";
import { X } from "lucide-react";
import {
  chooseKryvexSaving,
  restoreChromeSaving,
  type BrowserSaving,
} from "../../src/browserPasswordSaving";
import { kryvexWebOrigin } from "../../src/config";
import {
  errorCode,
  errorMessage,
  requestWorker,
  type ExtensionStatus,
} from "../../src/messages";
import type { ThemeChoice } from "./theme";

const savingText: Record<BrowserSaving, string> = {
  chrome: "Chrome also offers to save passwords, so you may see two prompts.",
  kryvex: "Chrome no longer offers to save passwords.",
  off: "Saving is already turned off in Chrome’s own settings.",
  managed: "Your organisation manages this setting.",
  "other-extension": "Another extension controls this setting.",
};

export function SettingsView({
  status,
  saving,
  theme,
  onTheme,
  onStatus,
  onSavingChanged,
}: {
  status: ExtensionStatus;
  saving: BrowserSaving | null;
  theme: ThemeChoice;
  onTheme: (choice: ThemeChoice) => void;
  onStatus: (status: ExtensionStatus) => void;
  onSavingChanged: () => void;
}) {
  const unlocked = status.state === "UNLOCKED";
  const [neverSites, setNeverSites] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmSignOut, setConfirmSignOut] = useState(false);

  useEffect(() => {
    if (!unlocked) return;
    requestWorker<string[]>({ type: "LIST_NEVER_SITES" }).then(
      setNeverSites,
      () => undefined,
    );
  }, [unlocked]);

  async function run(task: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await task();
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  const signOut = (discardUnsynced: boolean) =>
    run(async () => {
      try {
        onStatus(
          await requestWorker<ExtensionStatus>({
            type: "SIGN_OUT",
            discardUnsynced,
          }),
        );
      } catch (cause) {
        if (errorCode(cause) !== "unsynced") throw cause;
        setConfirmSignOut(true);
      }
    });

  const unsynced = status.pendingCount + status.conflictCount;
  const usesKryvex = saving === "kryvex";

  return (
    <section className="settings">
      <h1>Settings</h1>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}

      <div className="group">
        <label className="switch-row">
          <span>
            <strong>Use Kryvex instead of Chrome</strong>
            <span className="muted">{saving ? savingText[saving] : ""}</span>
          </span>
          <input
            type="checkbox"
            role="switch"
            checked={usesKryvex}
            disabled={saving !== "chrome" && saving !== "kryvex"}
            onChange={() => {
              // Chrome needs the request to come straight from this click.
              const change = usesKryvex
                ? restoreChromeSaving()
                : chooseKryvexSaving();
              void change.then(onSavingChanged, onSavingChanged);
            }}
          />
        </label>
        <p className="muted note">
          Passwords already stored in Chrome stay there and may still be filled.
          Import them into Kryvex first, then remove them in Chrome.
        </p>
        <div className="links">
          <button
            type="button"
            className="link"
            onClick={() =>
              void chrome.tabs.create({ url: `${kryvexWebOrigin}/import` })
            }
          >
            Import into Kryvex
          </button>
          <button
            type="button"
            className="link"
            onClick={() =>
              void chrome.tabs.create({
                url: "chrome://password-manager/settings",
              })
            }
          >
            Chrome’s password settings
          </button>
        </div>
      </div>

      {neverSites.length > 0 && (
        <div className="group">
          <strong>Never save on</strong>
          <ul className="sites">
            {neverSites.map((hostname) => (
              <li key={hostname}>
                <span>{hostname}</span>
                <button
                  type="button"
                  className="icon-button"
                  aria-label={`Allow saving on ${hostname} again`}
                  title="Allow saving again"
                  onClick={() =>
                    void run(async () =>
                      setNeverSites(
                        await requestWorker<string[]>({
                          type: "REMOVE_NEVER_SITE",
                          hostname,
                        }),
                      ),
                    )
                  }
                >
                  <X size={15} />
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="group">
        <label className="switch-row">
          <strong>Theme</strong>
          <select
            value={theme}
            onChange={(event) => onTheme(event.target.value as ThemeChoice)}
          >
            <option value="system">System</option>
            <option value="light">Light</option>
            <option value="dark">Dark</option>
          </select>
        </label>
      </div>

      <div className="group">
        <strong>{status.email}</strong>
        <p className="muted note">
          {unsynced > 0
            ? `${unsynced} not synced yet.`
            : status.lastSync && !status.lastSync.ok
              ? "The last sync did not go through."
              : "Everything is synced."}
        </p>
        {confirmSignOut ? (
          <>
            <p className="error" role="alert">
              {unsynced === 1
                ? "1 login exists only in this browser. Signing out deletes it."
                : `${unsynced} logins exist only in this browser. Signing out deletes them.`}
            </p>
            <div className="links">
              <button
                type="button"
                className="link danger"
                disabled={busy}
                onClick={() => void signOut(true)}
              >
                Sign out and delete
              </button>
              <button
                type="button"
                className="link"
                onClick={() => setConfirmSignOut(false)}
              >
                Cancel
              </button>
            </div>
          </>
        ) : (
          <div className="links">
            {unlocked && (
              <button
                type="button"
                className="link"
                disabled={busy}
                onClick={() =>
                  void run(async () =>
                    onStatus(
                      await requestWorker<ExtensionStatus>({
                        type: "SYNC_NOW",
                      }),
                    ),
                  )
                }
              >
                {busy ? "Working…" : "Sync now"}
              </button>
            )}
            <button
              type="button"
              className="link danger"
              disabled={busy}
              onClick={() => void signOut(false)}
            >
              Sign out
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
