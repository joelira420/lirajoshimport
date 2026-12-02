import type { Lit } from "../useSignalLights";

type Props = {
  outer: Lit | undefined; // the outer ring turning left or right
  inner: Lit | undefined; // the inner knob turning left or right
  push: Lit | undefined; // the push button
};

function Turn({ label, lit }: { label: string; lit: Lit | undefined }) {
  return (
    <div className="enc-read">
      <span className="enc-read-label">{label}</span>
      <span className={`enc-arrow${lit === "left" ? " on" : ""}`}>◀</span>
      <span className={`enc-arrow${lit === "right" ? " on" : ""}`}>▶</span>
    </div>
  );
}

// A dual knob (outer ring, inner knob, push button). Whatever is turned or pushed lights up.
export default function EncoderKnob({ outer, inner, push }: Props) {
  return (
    <div className="enc">
      <svg className="enc-svg" viewBox="0 0 140 140" role="img" aria-label="Volume and squelch knob">
        <circle className={`enc-outer${outer ? " lit" : ""}`} cx="70" cy="70" r="60" />
        <circle className={`enc-inner${inner ? " lit" : ""}`} cx="70" cy="70" r="40" />
        <circle className={`enc-push${push ? " lit" : ""}`} cx="70" cy="70" r="16" />
      </svg>
      <div className="enc-reads">
        <Turn label="OUTER" lit={outer} />
        <Turn label="INNER" lit={inner} />
        <div className="enc-read">
          <span className="enc-read-label">PUSH</span>
          <span className={`enc-dot${push ? " on" : ""}`} />
        </div>
      </div>
    </div>
  );
}