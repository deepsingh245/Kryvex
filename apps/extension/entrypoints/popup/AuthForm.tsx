import { useState, type FormEvent } from "react";
import {
  errorMessage,
  requestWorker,
  type ExtensionStatus,
} from "../../src/messages";

export function AuthForm({
  status,
  onChange,
}: {
  status: ExtensionStatus;
  onChange: (status: ExtensionStatus) => void;
}) {
  const locked = status.state === "LOCKED";
  const [email, setEmail] = useState("");
  const [masterPassword, setMasterPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const next = await requestWorker<ExtensionStatus>(
        locked
          ? { type: "UNLOCK", masterPassword }
          : { type: "SIGN_IN", email: email.trim(), masterPassword },
      );
      setMasterPassword("");
      if (status.openedFromPage) window.close();
      onChange(next);
    } catch (cause) {
      setMasterPassword("");
      setError(errorMessage(cause));
      setBusy(false);
    }
  }

  return (
    <form className="auth" onSubmit={(event) => void submit(event)}>
      <h1>{locked ? "Unlock Kryvex" : "Sign in to Kryvex"}</h1>
      <p className="muted">
        {locked
          ? status.email
          : "Use the same email and master password as in the Kryvex app."}
      </p>
      {!locked && (
        <label>
          Email
          <input
            type="email"
            autoComplete="username"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            disabled={busy}
            required
            autoFocus
          />
        </label>
      )}
      <label>
        Master password
        <input
          type="password"
          autoComplete="current-password"
          value={masterPassword}
          onChange={(event) => setMasterPassword(event.target.value)}
          disabled={busy}
          required
          autoFocus={locked}
        />
      </label>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <button className="primary" type="submit" disabled={busy}>
        {busy ? "Opening your vault…" : locked ? "Unlock" : "Sign in"}
      </button>
      <p className="hint" aria-live="polite">
        {busy
          ? "Your password is being checked on this device. This takes a few seconds."
          : "Your master password never leaves this device."}
      </p>
    </form>
  );
}
