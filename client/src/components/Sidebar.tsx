import { useState } from "react";
import { NavLink } from "react-router-dom";
import { useAuth } from "../auth";
import { screensFor } from "../routes";
import aeroworksLogo from "../assets/aeroworks-logo.webp";

type SidebarProps = {
  settingsOpen: boolean;
  onOpenSettings: () => void;
};

export default function Sidebar({ settingsOpen, onOpenSettings }: SidebarProps) {
  const { user } = useAuth();
  const [manualOpen, setManualOpen] = useState(false);

  if (!user) return null;

  return (
    <>
      <nav className="sidebar">
        <div className="brand-box">
          <img
            src={aeroworksLogo}
            alt="Aeroworks Manufacturing"
            className="brand-logo"
          />
        </div>

        {screensFor(user.role).map((s) => (
          <NavLink
            key={s.path}
            to={s.path}
            className={({ isActive }) =>
              isActive ? "menu-item active" : "menu-item"
            }
          >
            {s.label}
          </NavLink>
        ))}

        <div className="sidebar-bottom">
          <button
            type="button"
            className="sidebar-util-btn"
            onClick={() => setManualOpen(true)}
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <circle cx="12" cy="12" r="10" fill="#8B95A5" />
              <path
                d="M9.75 9.25a2.25 2.25 0 0 1 4.35.75c0 1.5-2.1 2.1-2.1 3.25"
                stroke="#0D1624"
                strokeWidth="2"
                strokeLinecap="round"
              />
              <circle cx="12" cy="16.75" r="1.15" fill="#0D1624" />
            </svg>
            <span>User Manual</span>
          </button>

          <button
            type="button"
            className={`sidebar-util-btn ${settingsOpen ? "active" : ""}`}
            onClick={onOpenSettings}
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path
                d="M12 15.2a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4Z"
                stroke="#8B95A5"
                strokeWidth="2.2"
              />
              <path
                d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1.08-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1.08 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.604.852.997 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z"
                stroke="#8B95A5"
                strokeWidth="1.9"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            <span>Settings</span>
          </button>

          <div className="sidebar-station">
            <span>This PC: {user.displayName} Station</span>
          </div>
        </div>
      </nav>

      {manualOpen && (
        <div className="overlay" onClick={() => setManualOpen(false)}>
          <div className="dialog" onClick={(e) => e.stopPropagation()}>
            <h3 className="dialog-title">Station User Manual</h3>
            <div className="dialog-rows">
              <div className="dialog-row">
                <span>1. Lookup TRF</span>
                <strong>Enter 4-digit TRF &amp; click Look Up</strong>
              </div>
              <div className="dialog-row">
                <span>2. Generate Labels</span>
                <strong>Click Generate ## labels to assign numbers</strong>
              </div>
              <div className="dialog-row">
                <span>3. Preview &amp; Print</span>
                <strong>Cycle units with &lt; / &gt; or Add to Compiler</strong>
              </div>
              <div className="dialog-row">
                <span>4. Reprint Units</span>
                <strong>Select All or Choose Units, then Reprint</strong>
              </div>
            </div>
            <div className="dialog-actions">
              <button
                type="button"
                className="btn primary"
                onClick={() => setManualOpen(false)}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}