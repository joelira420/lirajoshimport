type Props = {
  label: string;
  value: number | undefined; // axis value from -1 to +1; undefined if the product has no such axis
};

const RADIUS = 42;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;
const SWEEP = CIRCUMFERENCE * 0.75; // the scale covers three quarters of a circle

// A round knob with an arrow that points at the current level, from 0% to 100%.
export default function KnobDial({ label, value }: Props) {
  const known = value !== undefined;
  const pct = known ? Math.min(100, Math.max(0, Math.round(((value + 1) / 2) * 100))) : 0;
  const angle = -135 + (pct / 100) * 270; // 0% points to the lower left, 100% to the lower right

  return (
    <div className="knob">
      <svg className="knob-svg" viewBox="0 0 100 100" role="img" aria-label={label}>
        <g transform="rotate(135 50 50)" fill="none" strokeWidth="4" strokeLinecap="round">
          <circle
            cx="50"
            cy="50"
            r={RADIUS}
            stroke="#2a2d33"
            strokeDasharray={`${SWEEP} ${CIRCUMFERENCE}`}
          />
          <circle
            className="knob-arc"
            cx="50"
            cy="50"
            r={RADIUS}
            stroke="#2f80ed"
            strokeDasharray={`${(SWEEP * pct) / 100} ${CIRCUMFERENCE}`}
            opacity={known && pct > 0 ? 1 : 0}
          />
        </g>
        <circle cx="50" cy="50" r="30" fill="#3a3d44" stroke="#17181b" strokeWidth="3" />
        <circle cx="50" cy="50" r="22" fill="#4a4d55" />
        <g
          className="knob-arrow"
          style={{ transform: `rotate(${angle}deg)`, transformOrigin: "50px 50px" }}
          opacity={known ? 1 : 0.35}
        >
          <line x1="50" y1="26" x2="50" y2="40" stroke="#4da3ff" strokeWidth="3" strokeLinecap="round" />
          <polygon points="50,12 44,26 56,26" fill="#4da3ff" />
        </g>
      </svg>
      <div className="knob-val">{known ? `${pct}%` : "—"}</div>
      <div className="knob-label">{label}</div>
    </div>
  );
}