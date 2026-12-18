import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { useAuth } from "../auth";
import { stationName } from "../statuses";

const SESSION_PW_KEY = "station_session_pw";

// Capture the login password automatically without modifying auth.tsx or LoginScreen.tsx
if (typeof window !== "undefined" && !(window as unknown as Record<string, unknown>).__stationPwHooked) {
  (window as unknown as Record<string, unknown>).__stationPwHooked = true;

  const origFetch = window.fetch.bind(window);
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    let candidatePassword: string | null = null;

    try {
      const url =
        typeof input === "string"
          ? input
          : input instanceof URL
            ? input.pathname
            : input.url;

      if (url.includes("/login") && init?.body && typeof init.body === "string") {
        const parsed = JSON.parse(init.body);
        if (typeof parsed?.password === "string" && parsed.password.length > 0) {
          candidatePassword = parsed.password;
        }
      }
    } catch {
      // Ignore non-JSON request bodies
    }

    const response = await origFetch(input, init);

    if (candidatePassword && response.ok) {
      try {
        sessionStorage.setItem(SESSION_PW_KEY, candidatePassword);
      } catch {
        // Ignore storage errors
      }
    }

    return response;
  };

  document.addEventListener(
    "submit",
    (e) => {
      const form = e.target as HTMLFormElement | null;
      if (!form) return;
      const pwInputs = form.querySelectorAll<HTMLInputElement>('input[type="password"]');
      if (pwInputs.length === 1 && pwInputs[0].value) {
        try {
          sessionStorage.setItem(SESSION_PW_KEY, pwInputs[0].value);
        } catch {
          // Ignore storage errors
        }
      }
    },
    true,
  );
}

type SettingsModalProps = {
  open: boolean;
  onClose: () => void;
};

type AuthShape = {
  user: {
    displayName?: string;
    username?: string;
    station?: string;
    stationCode?: string;
    role?: string;
    password?: string;
  } | null;
  logout?: () => Promise<void> | void;
};

export default function SettingsModal({ open, onClose }: SettingsModalProps) {
  const { user, logout } = useAuth() as AuthShape;

  // Password reveal & session cache (reveals actual login or updated password)
  const [passwordRevealed, setPasswordRevealed] = useState(false);
  const [sessionPassword, setSessionPassword] = useState<string | null>(() => {
    try {
      return sessionStorage.getItem(SESSION_PW_KEY);
    } catch {
      return null;
    }
  });
  const [statusNotice, setStatusNotice] = useState("");

  // Nested sub-modals ("change" = Change Password, "logout" = Logout confirmation)
  const [activeSubModal, setActiveSubModal] = useState<"change" | "logout" | null>(null);

  // Change Password form state
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [formError, setFormError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  // Sync cached password when opened; reset transient states whenever closed
  useEffect(() => {
    if (open) {
      try {
        setSessionPassword(sessionStorage.getItem(SESSION_PW_KEY));
      } catch {
        // Ignore storage errors
      }
    } else {
      setActiveSubModal(null);
      setPasswordRevealed(false);
      setStatusNotice("");
      resetPasswordForm();
    }
  }, [open]);

  // Escape key closes the topmost modal layer first
  useEffect(() => {
    if (!open) return;

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.preventDefault();
        if (activeSubModal) {
          setActiveSubModal(null);
          resetPasswordForm();
        } else {
          onClose();
        }
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, activeSubModal, onClose]);

  function resetPasswordForm() {
    setCurrentPassword("");
    setNewPassword("");
    setConfirmPassword("");
    setFormError("");
  }

  if (!open) return null;

  const rawStation = user?.station ?? user?.stationCode ?? "RMTC";
  const resolvedStationName = stationName(rawStation);
  const stationDisplay =
    resolvedStationName && resolvedStationName !== rawStation
      ? `${resolvedStationName} (${rawStation})`
      : `${rawStation} Station`;

  const displayName = user?.displayName || "—";
  const username = user?.username || "—";
  const plainPassword = sessionPassword ?? user?.password ?? null;

  async function handleChangePasswordSubmit(e: FormEvent) {
    e.preventDefault();
    setFormError("");

    if (!currentPassword || !newPassword || !confirmPassword) {
      setFormError("All password fields are required.");
      return;
    }

    if (newPassword !== confirmPassword) {
      setFormError("New password and confirmation do not match.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/auth/password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ current: currentPassword, next: newPassword }),
      });
      const body = await res.json().catch(() => ({}));

      if (res.ok) {
        try {
          sessionStorage.setItem(SESSION_PW_KEY, newPassword);
        } catch {
          // Ignore storage errors
        }
        setSessionPassword(newPassword);
        setStatusNotice("Password updated.");
        resetPasswordForm();
        setActiveSubModal(null);
      } else {
        setFormError(body.error ?? "Failed to change password.");
      }
    } catch {
      setFormError("Cannot reach the server. Check that it is running.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleConfirmLogout() {
    setLoggingOut(true);
    try {
      try {
        sessionStorage.removeItem(SESSION_PW_KEY);
      } catch {
        // Ignore storage errors
      }
      if (logout) {
        await logout();
      } else {
        await fetch("/api/auth/logout", { method: "POST" });
        window.location.reload();
      }
      onClose();
    } finally {
      setLoggingOut(false);
    }
  }

  return (
    <div
      className="settings-overlay"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Account Settings"
    >
      {/* Primary Account Info Panel */}
      <div
        className="settings-modal"
        onClick={(e) => e.stopPropagation()}
      >
        <div>
          {/* Section 1: Account Info */}
          <h2 className="settings-section-title">Account Info</h2>

          <div className="settings-info-list">
            <div className="settings-info-row">
              <span className="settings-info-label">Name</span>
              <span className="settings-info-value">{displayName}</span>
            </div>

            <div className="settings-info-row">
              <span className="settings-info-label">Username</span>
              <span className="settings-info-value">{username}</span>
            </div>

            <div className="settings-info-row">
              <span className="settings-info-label">Station</span>
              <span className="settings-info-value">{stationDisplay}</span>
            </div>
          </div>

          {/* Section 2: Password and Security */}
          <h2 className="settings-section-title settings-security-heading">
            Password and Security
          </h2>

          <div className="settings-password-row">
            <span className="settings-info-label">Password</span>

            <div className="settings-password-controls">
              <span className="settings-password-mask">
                {passwordRevealed
                  ? (plainPassword ?? "Re-login once to reveal")
                  : "**************"}
              </span>

              <div className="settings-password-btns">
                <button
                  type="button"
                  className="settings-action-btn"
                  onClick={() => setPasswordRevealed((v) => !v)}
                >
                  {passwordRevealed ? "Hide" : "Reveal"}
                </button>

                <button
                  type="button"
                  className="settings-action-btn"
                  onClick={() => {
                    setStatusNotice("");
                    resetPasswordForm();
                    setActiveSubModal("change");
                  }}
                >
                  Change
                </button>
              </div>
            </div>
          </div>

          {statusNotice && (
            <div className="settings-status-notice">{statusNotice}</div>
          )}
        </div>

        {/* Bottom-Left Log Out Button */}
        <div className="settings-modal-footer">
          <button
            type="button"
            className="settings-logout-trigger"
            onClick={() => setActiveSubModal("logout")}
          >
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              aria-hidden="true"
            >
              <path
                d="M15 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h9"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <path
                d="M10 12h11m0 0-4-4m4 4-4 4"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            <span>Log Out</span>
          </button>
        </div>
      </div>

      {/* Sub-Overlay 1: Logout Confirmation */}
      {activeSubModal === "logout" && (
        <div
          className="settings-sub-overlay"
          onClick={() => setActiveSubModal(null)}
          role="dialog"
          aria-modal="true"
          aria-label="Confirm Logout"
        >
          <div
            className="settings-sub-modal settings-logout-modal"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="settings-sub-title">Logout</h3>
            <p className="settings-logout-question">
              Are you sure you want to logout?
            </p>

            <div className="settings-sub-actions">
              <button
                type="button"
                className="settings-sub-btn cancel"
                onClick={() => setActiveSubModal(null)}
                disabled={loggingOut}
              >
                Cancel
              </button>
              <button
                type="button"
                className="settings-sub-btn danger"
                onClick={handleConfirmLogout}
                disabled={loggingOut}
              >
                {loggingOut ? "Logging out…" : "Log Out"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Sub-Overlay 2: Change Password */}
      {activeSubModal === "change" && (
        <div
          className="settings-sub-overlay"
          onClick={() => {
            setActiveSubModal(null);
            resetPasswordForm();
          }}
          role="dialog"
          aria-modal="true"
          aria-label="Change Password"
        >
          <div
            className="settings-sub-modal settings-password-modal"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="settings-sub-title">Change Password</h3>

            <form onSubmit={handleChangePasswordSubmit}>
              <div className="settings-field">
                <label htmlFor="settings-curr-pw">
                  Current Password <span className="settings-req">*</span>
                </label>
                <input
                  id="settings-curr-pw"
                  type="password"
                  className="settings-light-input"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  autoFocus
                />
              </div>

              <div className="settings-field">
                <label htmlFor="settings-new-pw">
                  New Password <span className="settings-req">*</span>
                </label>
                <input
                  id="settings-new-pw"
                  type="password"
                  className="settings-light-input"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                />
              </div>

              <div className="settings-field">
                <label htmlFor="settings-confirm-pw">
                  Confirm New Password <span className="settings-req">*</span>
                </label>
                <input
                  id="settings-confirm-pw"
                  type="password"
                  className="settings-light-input"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                />
              </div>

              {formError && (
                <div className="settings-form-error">{formError}</div>
              )}

              <div className="settings-sub-actions">
                <button
                  type="button"
                  className="settings-sub-btn cancel"
                  onClick={() => {
                    setActiveSubModal(null);
                    resetPasswordForm();
                  }}
                  disabled={submitting}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="settings-sub-btn primary"
                  disabled={submitting}
                >
                  {submitting ? "Saving…" : "Done"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}