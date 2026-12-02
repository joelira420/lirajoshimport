import { useState } from "react";
import type { FormEvent } from "react";

type Props = {
  onAttempt?: () => void; // called when the person presses the button
  onDone: () => void; // called when the password was changed
};

export default function ChangePasswordForm({ onAttempt, onDone }: Props) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    onAttempt?.();
    setError("");
    if (next.length < 8) {
      setError("The new password must be at least 8 characters.");
      return;
    }
    if (next !== confirm) {
      setError("The new password and the confirmation do not match.");
      return;
    }

    setBusy(true);
    try {
      const res = await fetch("/api/auth/password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ current, next }),
      });
      const body = await res.json();
      if (!res.ok) {
        setError(body.error ?? "Could not change the password.");
      } else {
        setCurrent("");
        setNext("");
        setConfirm("");
        onDone();
      }
    } catch {
      setError("Cannot reach the server. Check that it is running.");
    }
    setBusy(false);
  }

  return (
    <form onSubmit={handleSubmit}>
      <label className="field-label" htmlFor="pw-current">
        Current password
      </label>
      <input
        id="pw-current"
        className="input"
        type="password"
        value={current}
        onChange={(e) => setCurrent(e.target.value)}
        autoComplete="current-password"
      />

      <label className="field-label" htmlFor="pw-new">
        New password (at least 8 characters)
      </label>
      <input
        id="pw-new"
        className="input"
        type="password"
        value={next}
        onChange={(e) => setNext(e.target.value)}
        autoComplete="new-password"
      />

      <label className="field-label" htmlFor="pw-confirm">
        Confirm new password
      </label>
      <input
        id="pw-confirm"
        className="input"
        type="password"
        value={confirm}
        onChange={(e) => setConfirm(e.target.value)}
        autoComplete="new-password"
      />

      {error && <p className="error">{error}</p>}

      <button
        className="btn primary"
        type="submit"
        disabled={busy || !current || !next || !confirm}
      >
        {busy ? "Saving…" : "Change password"}
      </button>
    </form>
  );
}