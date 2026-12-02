export type SwitchState = "on" | "off" | "unknown";

type Props = {
  label: string;
  state: SwitchState;
  seenOn: boolean; // has the ON position been seen since the panel opened?
  seenOff: boolean;
};

// One two-position switch: a rocker, a large ON or OFF, and two small tags
// that fill in once each position has been seen.
export default function ToggleSwitch({ label, state, seenOn, seenOff }: Props) {
  return (
    <div className="sw-tile">
      <div className="sw-label">{label}</div>
      <div className="sw-row">
        <div className={`sw-rocker ${state}`}>
          <div className="sw-handle" />
        </div>
        <div className={`sw-state ${state}`}>{state === "unknown" ? "—" : state.toUpperCase()}</div>
      </div>
      <div className="sw-pips">
        <span className={`sw-pip${seenOn ? " seen" : ""}`}>ON</span>
        <span className={`sw-pip${seenOff ? " seen" : ""}`}>OFF</span>
      </div>
    </div>
  );
}