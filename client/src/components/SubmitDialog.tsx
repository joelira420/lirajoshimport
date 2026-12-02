import { useEffect, useRef, useState } from "react";

type Props = {
  destination: string; // e.g. "Clearing"
  trf: string;
  po: string;
  wipCode: string;
  productNumber: string;
  failedTexts: string[]; // full text of each failed item
  busy: boolean;
  onCancel: () => void;
  onConfirm: (comment: string) => void;
};

export default function SubmitDialog(p: Props) {
  const [comment, setComment] = useState("");
  const boxRef = useRef<HTMLDivElement>(null);
  const passed = p.failedTexts.length === 0;

  // Put the cursor on the popup itself, not on a button or the comment box. That
  // way a scanner typing (and pressing Enter) cannot press Confirm or fill in the comment.
  useEffect(() => {
    boxRef.current?.focus();
  }, []);

  // Escape closes the popup.
  const { busy, onCancel } = p;
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape" && !busy) onCancel();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, onCancel]);

  return (
    <div className="overlay">
      <div
        ref={boxRef}
        className={passed ? "dialog dialog-pass" : "dialog dialog-fail"}
        role="dialog"
        aria-modal="true"
        aria-labelledby="submit-title"
        tabIndex={-1}
      >
        <h3 id="submit-title" className="dialog-title">
          Proceed to {p.destination}
        </h3>

        <div className="dialog-rows">
          <div className="dialog-row">
            <span>TRF</span>
            <strong>{p.trf}</strong>
          </div>
          <div className="dialog-row">
            <span>PO</span>
            <strong>{p.po}</strong>
          </div>
          <div className="dialog-row">
            <span>WIP code</span>
            <strong>{p.wipCode}</strong>
          </div>
          <div className="dialog-row">
            <span>Product number</span>
            <strong>{p.productNumber}</strong>
          </div>
          <div className="dialog-row dialog-result">
            <span>Result</span>
            {passed ? (
              <strong className="res-pass">Pass</strong>
            ) : (
              <ul className="res-fail">
                {p.failedTexts.map((t, i) => (
                  <li key={i}>{t}</li>
                ))}
              </ul>
            )}
          </div>
        </div>

        <label className="field-label" htmlFor="submit-comment">
          Comment (optional)
        </label>
        <textarea
          id="submit-comment"
          className="input comment"
          rows={3}
          maxLength={500}
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          placeholder="Describe the defect, or what was done, if needed"
        />

        <div className="dialog-actions">
          <button className="btn" type="button" disabled={p.busy} onClick={p.onCancel}>
            Cancel
          </button>
          <button
            className="btn primary"
            type="button"
            disabled={p.busy}
            onClick={() => p.onConfirm(comment)}
          >
            Confirm Submit
          </button>
        </div>
      </div>
    </div>
  );
}