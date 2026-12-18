import { flapServoNorm } from "../flapsServo";
import LeverBar from "./LeverBar";
import StepLever from "./StepLever";

// The flaps panel for a serial device: the lever position and the servo indicator.
export default function FlapsSerialPanel({ position }: { position: string | undefined }) {
  const pos = (position ?? "").toLowerCase();
  return (
    <div className="pt-panel">
      <div className="pt-head">
        <div className="pt-name">Flaps Panel with Indicator</div>
        <div className="pt-badges">
          <span className="pt-badge">VID <b>371D</b></span>
          <span className="pt-badge">PID <b>DED0</b></span>
        </div>
      </div>
      <div className="pt-section">
        <div className="pt-section-title">Flaps</div>
        <div className="lever-row wide-gap">
          <StepLever
            label="FLAPS SWITCH"
            tone="amber"
            steps={[
              { label: "UP", on: pos === "retract" },
              { label: "10°", on: pos === "ten" },
              { label: "20°", on: pos === "twenty" },
              { label: "FULL", on: pos === "full" },
            ]}
          />
          <LeverBar
            label="SERVO INDICATOR"
            tone="blue"
            value={flapServoNorm(pos)}
            invert={false}
            ends={["UP", "FULL"]}
          />
        </div>
      </div>
    </div>
  );
}