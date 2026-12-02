import type { ReactNode } from "react";
import type { AvPart, KeyDef } from "../products";
import type { Lit } from "../useSignalLights";
import KeyButton from "./KeyButton";
import KnobDisc from "./KnobDisc";

type LitMap = Record<string, Lit | undefined>;

type Props = {
  left: AvPart[];
  right: AvPart[];
  softkeys: KeyDef[];
  lit: LitMap;
  screen?: ReactNode; // what to show in the screen (the Data Inspector)
};

// The two arrows that show which way a knob was turned.
function Arrows({ tag, lit }: { tag?: string; lit: Lit | undefined }) {
  return (
    <span className="av-ring">
      {tag && <span className="av-ring-tag">{tag}</span>}
      <span className={`enc-arrow${lit === "left" ? " on" : ""}`}>◀</span>
      <span className={`enc-arrow${lit === "right" ? " on" : ""}`}>▶</span>
    </span>
  );
}

function Part({ p, lit }: { p: AvPart; lit: LitMap }) {
  if (p.part === "volume") {
    return (
      <div className="av-part">
        <div className="av-vol-row">
          <KnobDisc small dual={false} outer={lit[p.knob]} push={lit[p.push]} />
          <KeyButton label="SWAP" on={lit[p.swap] !== undefined} />
        </div>
        <div className="av-arrows">
          <Arrows lit={lit[p.knob]} />
        </div>
        <div className="av-label">VOL</div>
      </div>
    );
  }

  if (p.part === "knob") {
    const dual = p.inner !== undefined;
    return (
      <div className="av-part">
        <div className="av-label">{p.label}</div>
        <KnobDisc
          dual={dual}
          outer={lit[p.outer]}
          inner={p.inner ? lit[p.inner] : undefined}
          push={lit[p.push.signal]}
        />
        <div className="av-arrows">
          <Arrows tag={dual ? "OUT" : undefined} lit={lit[p.outer]} />
          {p.inner && <Arrows tag="IN" lit={lit[p.inner]} />}
        </div>
        <span className={`av-push${lit[p.push.signal] ? " on" : ""}`}>{p.push.label}</span>
      </div>
    );
  }

  if (p.part === "keys") {
    return (
      <div className="av-part">
        <div className="key-grid">
          {p.keys.map((k, i) =>
            k ? (
              <KeyButton key={k.signal} label={k.label} on={lit[k.signal] !== undefined} />
            ) : (
              <div key={`gap${i}`} />
            ),
          )}
        </div>
      </div>
    );
  }

  // range joystick
  const dir = (signal: string, glyph: string) => (
    <span className={`av-dir${lit[signal] ? " on" : ""}`}>{glyph}</span>
  );
  return (
    <div className="av-part">
      <div className="av-label">RANGE</div>
      <div className="av-range">
        <span />
        {dir(p.up, "▲")}
        <span />
        {dir(p.left, "◀")}
        <KnobDisc dual={false} small outer={lit[p.knob]} push={lit[p.push]} />
        {dir(p.right, "▶")}
        <span />
        {dir(p.down, "▼")}
        <span />
      </div>
      <div className="av-arrows">
        <Arrows lit={lit[p.knob]} />
      </div>
      <span className={`av-push${lit[p.push] ? " on" : ""}`}>PUSH PAN</span>
    </div>
  );
}

// Knobs and keys down both sides, a screen in the middle, soft keys under the screen.
export default function AvionicsPanel({ left, right, softkeys, lit, screen }: Props) {
  return (
    <div className="av-scroll">
      <div className="av">
        <div className="av-col">
          {left.map((p, i) => (
            <Part key={i} p={p} lit={lit} />
          ))}
        </div>

        <div className="av-center">
          <div className="av-screen">{screen}</div>
          <div className="av-soft">
            {softkeys.map((k) => (
              <KeyButton key={k.signal} label={k.label} on={lit[k.signal] !== undefined} />
            ))}
          </div>
        </div>

        <div className="av-col">
          {right.map((p, i) => (
            <Part key={i} p={p} lit={lit} />
          ))}
        </div>
      </div>
    </div>
  );
}