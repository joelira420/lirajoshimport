import { useState } from "react";
import type { ProductDef, SwitchDef } from "../products";
import EncoderKnob from "./EncoderKnob";
import KeyButton from "./KeyButton";
import KnobDial from "./KnobDial";
import LampButton from "./LampButton";
import LeverBar from "./LeverBar";
import SelectorKnob from "./SelectorKnob";
import ToggleSwitch from "./ToggleSwitch";
import type { Lit } from "../useSignalLights";
import type { SwitchState } from "./ToggleSwitch";
import AvionicsPanel from "./AvionicsPanel"
import type { ReactNode } from "react";
import CapButton from "./CapButton";
import PulseLamp from "./PulseLamp";
import StepLever from "./StepLever";
import TrimWheel from "./TrimWheel";
import type { TrimState } from "../useTrimWheel";

type Props = {
  name: string;
  vid: string;
  pid: string;
  def: ProductDef;
  pressed: boolean[]; // pressed[3] is true while button 3 is held
  axes: number[]; // axes[0] is the first axis, from -1 to +1
  lit?: Record<string, Lit | undefined>; // serial products: which signals are lit right now
  screen?: ReactNode;
  trim?: TrimState; // the trim wheel's value, for the trim wheel product
};

type Seen = Record<string, { on: boolean; off: boolean }>;

function switchState(pressed: boolean[], sw: SwitchDef): SwitchState {
  const on = pressed[sw.on] === true;
  const off = pressed[sw.off] === true;
  if (on && !off) return "on";
  if (off && !on) return "off";
  return "unknown";
}

// Draws one product from its definition and the live button and axis states.
export default function ProductPanel({ name, vid, pid, def, pressed, axes, lit = {}, screen, trim }: Props) {
  const isOn = (n: number) => pressed[n] === true;

  // Remember which switch positions have been seen since the panel opened.
  // (Updating state while drawing is allowed here because it only depends on the
  // current buttons, and React redraws at once.)
  const [seen, setSeen] = useState<Seen>({});
  let nextSeen = seen;
  for (const s of def.sections) {
    if (s.kind !== "switches") continue;
    for (const g of s.groups) {
      for (const sw of g.switches) {
        const st = switchState(pressed, sw);
        if (st === "unknown") continue;
        const cur = nextSeen[sw.label] ?? { on: false, off: false };
        if (!cur[st]) nextSeen = { ...nextSeen, [sw.label]: { ...cur, [st]: true } };
      }
    }
  }
  if (nextSeen !== seen) setSeen(nextSeen);

  return (
    <div className={`pt-panel${def.wide ? " wide" : ""}${def.wide === "xl" ? " xl" : ""}`}>
      <div className="pt-head">
        <div className="pt-name">{name}</div>
        <div className="pt-badges">
          <span className="pt-badge">
            VID <b>{vid}</b>
          </span>
          <span className="pt-badge">
            PID <b>{pid}</b>
          </span>
        </div>
      </div>

      {def.sections.map((s) => {
        if (s.kind === "lamps") {
          return (
            <div className="pt-section" key={s.title}>
              <div className="pt-section-title">{s.title}</div>
              <div className="pt-lamps">
                {s.lamps.map((l) => (
                  <LampButton key={l.label} label={l.label} tone={l.tone} on={isOn(l.button)} />
                ))}
              </div>
            </div>
          );
        }

        if (s.kind === "selector") {
          return (
            <div className="pt-section" key={s.title}>
              <div className="pt-section-title">{s.title}</div>
              <SelectorKnob
                arc={s.arc}
                positions={s.positions.map((p) => ({
                  label: p.label,
                  angle: p.angle,
                  on: isOn(p.button),
                }))}
              />
            </div>
          );
        }

        if (s.kind === "keys") {
          return (
            <div className="pt-section" key={s.title}>
              <div className="pt-section-title">{s.title}</div>
              <div className="keypad">
                {s.groups.map((g, gi) => (
                  <div className="key-group" key={gi}>
                    <div className={`key-grid${g.columns === 1 ? " one" : ""}`}>
                      {g.keys.map((k, ki) =>
                        k ? (
                          <KeyButton key={k.signal} label={k.label} tone={k.tone} on={lit[k.signal] !== undefined} />
                        ) : (
                          <div key={`gap${ki}`} />
                        ),
                      )}
                    </div>
                    {g.caption && <div className="key-caption">{g.caption}</div>}
                  </div>
                ))}
              </div>
            </div>
          );
        }

        if (s.kind === "encoder") {
          return (
            <div className="pt-section" key={s.title}>
              <div className="pt-section-title">{s.title}</div>
              <EncoderKnob outer={lit[s.outer.signal]} inner={lit[s.inner.signal]} push={lit[s.push.signal]} />
            </div>
          );
        }
        
        if (s.kind === "avionics") {
          return (
            <div className="pt-section" key={s.title}>
              <AvionicsPanel left={s.left} right={s.right} softkeys={s.softkeys} lit={lit} screen={screen} />
            </div>
          );
        }
        if (s.kind === "trim") {
          return (
            <div className="pt-section" key={s.title}>
              {trim ? (
                <TrimWheel
                  value={trim.value}
                  sensitivity={trim.sensitivity}
                  servo={trim.servo}
                  flash={trim.flash}
                  takeoff={s.takeoff}
                  onReset={trim.reset}
                />
              ) : (
                <p className="note">The trim wheel only works through the serial device tester.</p>
              )}
            </div>
          );
        }
        if (s.kind === "stepped") {
          return (
            <div className="pt-section" key={s.title}>
              <div className="pt-section-title">{s.title}</div>
              <div className="lever-row wide-gap">
                <StepLever
                  label={s.stepsLabel}
                  tone="amber"
                  steps={s.steps.map((st) => ({ label: st.label, on: isOn(st.button) }))}
                />
                {s.levers.map((l) => (
                  <LeverBar
                    key={l.label}
                    label={l.label}
                    tone={l.tone}
                    value={axes[l.axis]}
                    invert={l.invert === true}
                    ends={l.ends}
                  />
                ))}
              </div>
            </div>
          );
        }

        if (s.kind === "pulses") {
          return (
            <div className="pt-section" key={s.title}>
              <div className="pt-section-title">{s.title}</div>
              <div className="pt-lamps">
                {s.lamps.map((l) => (
                  <PulseLamp key={l.label} label={l.label} tone={l.tone} active={isOn(l.button)} />
                ))}
              </div>
            </div>
          );
        }
        if (s.kind === "levers") {
          return (
            <div className="pt-section" key={s.title}>
              <div className="pt-section-title">{s.title}</div>
              <div className="lever-row">
                {s.levers.map((l) => (
                  <LeverBar
                    key={l.label}
                    label={l.label}
                    tone={l.tone}
                    value={axes[l.axis]}
                    invert={l.invert === true}
                    ends={l.ends}
                  />
                ))}
              </div>
            </div>
          );
        }
        if (s.kind === "caps") {
          return (
            <div className="pt-section" key={s.title}>
              <div className="cap-row">
                {s.caps.map((c) => (
                  <CapButton key={c.label} label={c.label} text={c.text} tone={c.tone} on={isOn(c.button)} />
                ))}
              </div>
            </div>
          );
        }
        if (s.kind === "knobs") {
          return (
            <div className="pt-section left" key={s.title}>
              <div className="pt-title-row">
                <div className="pt-section-title">{s.title}</div>
                <span className="pt-note">shown as percent, 0% = fully down</span>
              </div>
              <div className="knob-row">
                {s.knobs.map((k) => (
                  <KnobDial key={k.label} label={k.label} value={axes[k.axis]} />
                ))}
              </div>
            </div>
          );
        }

        // switches
        const all = s.groups.flatMap((g) => g.switches);
        const both = all.filter((sw) => seen[sw.label]?.on && seen[sw.label]?.off).length;
        return (
          <div className="pt-section left" key={s.title}>
            <div className="pt-title-row">
              <div className="pt-section-title">{s.title}</div>
              <span className="pt-note">
                both positions seen: {both} of {all.length}
                <button className="pt-reset" type="button" onClick={() => setSeen({})}>
                  Reset
                </button>
              </span>
            </div>
            {s.groups.map((g) => (
              <div className="sw-group" key={g.title}>
                <div className="sw-group-title">{g.title}</div>
                <div className="sw-grid">
                  {g.switches.map((sw) => (
                    <ToggleSwitch
                      key={sw.label}
                      label={sw.label}
                      state={switchState(pressed, sw)}
                      seenOn={seen[sw.label]?.on === true}
                      seenOff={seen[sw.label]?.off === true}
                    />
                  ))}
                </div>
              </div>
            ))}
          </div>
        );
      })}
    </div>
  );
}