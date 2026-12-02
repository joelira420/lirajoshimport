import { useState } from "react";
import type { LogLine } from "../useSerialDevice";

type Props = {
  log: LogLine[];
  onClear: () => void;
  embedded?: boolean; // true: fills the screen of a product panel
};

export default function DataInspector({ log, onClear, embedded = false }: Props) {
  const [size, setSize] = useState(12);

  return (
    <div className="di">
      <div className="di-head">
        <span className="di-title">DATA INSPECTOR</span>
        <span className="di-tools">
          <button className="di-btn" type="button" onClick={() => setSize((s) => Math.max(9, s - 1))}>
            A-
          </button>
          <button className="di-btn" type="button" onClick={() => setSize((s) => Math.min(20, s + 1))}>
            A+
          </button>
          <button className="di-btn" type="button" onClick={onClear}>
            Clear
          </button>
        </span>
      </div>
      <div className="di-log" style={{ fontSize: size }}>
        {log.length === 0 ? (
          <div className="di-empty">Waiting for the product. Press or turn a control.</div>
        ) : (
          log.map((l) => (
            <div className={`di${embedded ? " embedded" : ""}`}>
              <span className="di-time">{l.at}</span> {l.text}
            </div>
          ))
        )}
      </div>
    </div>
  );
}