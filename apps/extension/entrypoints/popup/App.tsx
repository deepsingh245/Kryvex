import { useCallback, useEffect, useState } from "react";
import { ArrowLeft, Lock, Settings } from "lucide-react";
import markOnDark from "../../assets/mark-on-dark.png";
import markOnLight from "../../assets/mark-on-light.png";
import {
  browserSaving,
  type BrowserSaving,
} from "../../src/browserPasswordSaving";
import {
  errorMessage,
  requestWorker,
  type ExtensionStatus,
} from "../../src/messages";
import { AuthForm } from "./AuthForm";
import { SettingsView } from "./SettingsView";
import { useTheme } from "./theme";
import { VaultView } from "./VaultView";

export function App() {
  const [status, setStatus] = useState<ExtensionStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const [saving, setSaving] = useState<BrowserSaving | null>(null);
  const [theme, themeChoice, setThemeChoice] = useTheme();

  const refreshSaving = useCallback(() => {
    browserSaving().then(setSaving, () => setSaving(null));
  }, []);

  const loadStatus = useCallback(() => {
    setError(null);
    requestWorker<ExtensionStatus>({ type: "GET_STATUS" }).then(
      setStatus,
      (cause: unknown) => setError(errorMessage(cause)),
    );
  }, []);

  useEffect(() => {
    loadStatus();
    refreshSaving();
  }, [loadStatus, refreshSaving]);

  const signedIn = status?.state === "LOCKED" || status?.state === "UNLOCKED";

  return (
    <main>
      <header>
        {showSettings ? (
          <button
            type="button"
            className="icon-button"
            aria-label="Back"
            onClick={() => setShowSettings(false)}
          >
            <ArrowLeft size={18} />
          </button>
        ) : (
          <img src={theme === "dark" ? markOnDark : markOnLight} alt="" />
        )}
        <span className="wordmark">Kryvex</span>
        {status?.state === "UNLOCKED" && (
          <button
            type="button"
            className="icon-button"
            aria-label="Lock"
            title="Lock"
            onClick={() => {
              setShowSettings(false);
              requestWorker<ExtensionStatus>({ type: "LOCK" }).then(
                setStatus,
                (cause: unknown) => setError(errorMessage(cause)),
              );
            }}
          >
            <Lock size={17} />
          </button>
        )}
        {signedIn && !showSettings && (
          <button
            type="button"
            className="icon-button"
            aria-label="Settings"
            title="Settings"
            onClick={() => setShowSettings(true)}
          >
            <Settings size={17} />
          </button>
        )}
      </header>

      {error ? (
        <div className="notice">
          <p className="error" role="alert">
            {error}
          </p>
          <button type="button" className="link" onClick={loadStatus}>
            Try again
          </button>
        </div>
      ) : !status ? (
        <p className="empty muted" aria-live="polite">
          Loading…
        </p>
      ) : status.state === "NOT_CONFIGURED" ? (
        <div className="notice">
          <h1>Not connected</h1>
          <p className="muted">
            This build has no server settings. Add them to the extension’s
            .env.local file, build it again and reload it in Chrome.
          </p>
        </div>
      ) : showSettings && signedIn ? (
        <SettingsView
          status={status}
          saving={saving}
          theme={themeChoice}
          onTheme={setThemeChoice}
          onSavingChanged={refreshSaving}
          onStatus={(next) => {
            setStatus(next);
            if (next.state === "SIGNED_OUT") setShowSettings(false);
          }}
        />
      ) : status.state === "UNLOCKED" ? (
        <VaultView
          status={status}
          saving={saving}
          onStatus={setStatus}
          onSavingChanged={refreshSaving}
        />
      ) : (
        <AuthForm key={status.state} status={status} onChange={setStatus} />
      )}
    </main>
  );
}
