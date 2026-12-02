type Position = { label: string; angle: number; on: boolean };

type Props = {
  positions: Position[];
  arc?: boolean; // true: draw the labels around the knob; false: in a row under it
};

const LABEL_RADIUS = 88; // how far the labels sit from the center of the knob, in px
const KNOB_CENTER_Y = 105; // must match the knob's position in .selector-arc

// A round selector knob. The pointer dot turns to the position that is "on",
// and that position's label lights up.
export default function SelectorKnob({ positions, arc = false }: Props) {
  const active = positions.find((p) => p.on);
  const angle = active ? active.angle : 0;

  const knob = (
    <svg className="selector" viewBox="0 0 120 120" role="img" aria-label="Selector knob">
      <circle cx="60" cy="60" r="56" fill="#2a2d33" stroke="#4a4e57" strokeWidth="2" />
      <circle
        cx="60"
        cy="60"
        r="40"
        fill="#12263a"
        stroke="#2f80ed"
        strokeWidth="2"
        opacity={active ? 1 : 0.5}
      />
      <circle cx="60" cy="60" r="27" fill="#47494f" stroke="#2b2d31" strokeWidth="3" />
      <circle cx="60" cy="60" r="15" fill="#1b1c1f" />
      <g
        className="selector-pointer"
        style={{ transform: `rotate(${angle}deg)`, transformOrigin: "60px 60px" }}
      >
        <circle cx="60" cy="22" r="3.5" fill="#4da3ff" />
      </g>
    </svg>
  );

  if (!arc) {
    return (
      <>
        {knob}
        <div className="selector-labels">
          {positions.map((p) => (
            <span key={p.label} className={`selector-label${p.on ? " on" : ""}`}>
              {p.label}
            </span>
          ))}
        </div>
      </>
    );
  }

  return (
    <div className="selector-arc">
      <div className="selector-arc-knob">{knob}</div>
      {positions.map((p) => {
        const rad = (p.angle * Math.PI) / 180;
        return (
          <span
            key={p.label}
            className={`selector-label arc${p.on ? " on" : ""}`}
            style={{
              left: `calc(50% + ${Math.sin(rad) * LABEL_RADIUS}px)`,
              top: `${KNOB_CENTER_Y - Math.cos(rad) * LABEL_RADIUS}px`,
            }}
          >
            {p.label}
          </span>
        );
      })}
    </div>
  );
}