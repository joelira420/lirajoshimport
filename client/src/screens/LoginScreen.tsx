import { useState } from "react";
import type { FormEvent } from "react";
import { useAuth } from "../auth";
import aeroworksLogo from "../assets/aeroworks-logo.webp";

export default function LoginScreen() {
  const { login } = useAuth();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const problem = await login(username, password);
    if (problem) setError(problem);
    setBusy(false);
  }

  return (
    <div className="login-page">
      <form className="card login-card" onSubmit={handleSubmit}>
        <div className="login-logo-wrap">
          <img
            src={aeroworksLogo}
            alt="Aeroworks Manufacturing Corporation"
            className="login-logo"
          />
        </div>

        <h1 className="login-title">Log In</h1>
        <p className="login-subtitle">Access the Product Tracker</p>

        <div className="login-fields">
          <div className="login-field">
            <label className="login-label" htmlFor="username">
              Username
            </label>
            <input
              id="username"
              className="input"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              autoComplete="username"
              autoFocus
            />
          </div>

          <div className="login-field">
            <label className="login-label" htmlFor="password">
              Password
            </label>
            <input
              id="password"
              className="input"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
            />
          </div>
        </div>

        {error && <p className="error">{error}</p>}

        <button
          className="btn primary login-submit-btn"
          type="submit"
          disabled={busy || !username || !password}
        >
          {busy ? "Logging in…" : "Log In"}
        </button>
      </form>
    </div>
  );
}