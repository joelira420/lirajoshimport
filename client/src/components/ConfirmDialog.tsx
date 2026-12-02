import { useEffect, useRef } from "react";
import type { ReactNode } from "react";

type Props = {
  title: string;
  children: ReactNode;
  confirmLabel: string;
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => void;
};

// A confirmation popup inside the app (not the browser's own box).
export default function ConfirmDialog({ title, children, confirmLabel, busy, onCancel, onConfirm }: Props) {
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    boxRef.current?.focus();
  }, []);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape" && !busy) onCancel();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, onCancel]);

  return (
    <div className="overlay">
      <div ref={boxRef} className="dialog" role="dialog" aria-modal="true" tabIndex={-1}>
        <h3 className="dialog-title">{title}</h3>
        <div className="dialog-text">{children}</div>
        <div className="dialog-actions">
          <button className="btn" type="button" disabled={busy} onClick={onCancel}>
            Cancel
          </button>
          <button className="btn primary" type="button" disabled={busy} onClick={onConfirm}>
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}