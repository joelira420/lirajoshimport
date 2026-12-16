import type { LeverTone } from "../products";

type Props = {
  label: string;
  tone: LeverTone;
  value: number | undefined; // axis value from -1 to +1; undefined if the product has no such axis
  invert: boolean; // true if the lever reads backwards on the real product
  ends?: [string, string]; // names for the top and the bottom of the lever, e.g. ["UP", "FULL"]
};

// A vertical lever: the handle sits at the current level, from 0% (bottom) to 100% (top).
export default function LeverBar({ label, tone, value, invert, ends }: Props) {
  const known = value !== undefined;
  const raw = known ? Math.min(100, Math.max(0, Math.round(((value + 1) / 2) * 100))) : 0;
  const pct = invert ? 100 - raw : raw;

  return (
    <div className="lever">
      <div className="lever-track">
         {ends && (
          <>
            <span className="step-mark" style={{ bottom: "100%" }}>
              {ends[0]}
            </span>
            <span className="step-mark" style={{ bottom: "0%" }}>
              {ends[1]}
            </span>
          </>
        )}
        <div className={`lever-fill tone-${tone}`} style={{ height: `${pct}%`, opacity: known ? 1 : 0 }} />
        <div
          className={`lever-handle tone-${tone}`}
          style={{ bottom: `${pct}%`, opacity: known ? 1 : 0.35 }}
        />
      </div>
      <div className="lever-val">{known ? `${pct}%` : "—"}</div>
      <div className="lever-label">{label}</div>
    </div>
  );
}