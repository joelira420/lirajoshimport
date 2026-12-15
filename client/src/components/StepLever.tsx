type Step = { label: string; on: boolean };

type Props = {
  label: string; // the name under the lever, e.g. "FLAPS SWITCH"
  steps: Step[]; // from the top position to the bottom position
  tone: "red" | "blue" | "grey" | "amber";
};

// A lever that snaps to a few fixed positions. The handle sits at the position whose button is pressed.
export default function StepLever({ label, steps, tone }: Props) {
  const active = steps.findIndex((s) => s.on);
  const known = active >= 0;
  const last = steps.length - 1;
  // 0% = bottom position, 100% = top position
  const pct = known ? ((last - active) / last) * 100 : 0;

  return (
    <div className="lever step">
      <div className="lever-track">
        {steps.map((s, i) => (
          <span key={s.label} className={`step-mark${i === active ? " on" : ""}`} style={{ bottom: `${((last - i) / last) * 100}%` }}>
            {s.label}
          </span>
        ))}
        <div className={`lever-handle tone-${tone}`} style={{ bottom: `${pct}%`, opacity: known ? 1 : 0.35 }} />
      </div>
      <div className="lever-val">{known ? steps[active].label : "—"}</div>
      <div className="lever-label">{label}</div>
    </div>
  );
}