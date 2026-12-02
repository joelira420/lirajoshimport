import { TRIM_MAX } from "../useTrimWheel";
import type { WheelFlash } from "../useTrimWheel";

type Props = {
  value: number; // -10 to +10
  sensitivity: number;
  servo: number; // the number the servo is being told to go to
  flash: WheelFlash; // which way the wheel was just turned
  takeoff: [number, number]; // the T.O. band, from low to high
  onReset: () => void;
};

const PX_PER_UNIT = 40; // how far the scale moves for one unit

// The trim wheel: a readout, a rail with a pointer, a scrolling scale and a reset button.
export default function TrimWheel({ value, sensitivity, servo, flash, takeoff, onReset }: Props) {
  const span = TRIM_MAX * 2;
  const pointerTop = ((TRIM_MAX - value) / span) * 100;
  const bandTop = ((TRIM_MAX - takeoff[1]) / span) * 100;
  const bandHeight = ((takeoff[1] - takeoff[0]) / span) * 100;
  const shift = -value * PX_PER_UNIT;

  return (
    <div className="trim">
      <div className="trim-main">
        <div className="trim-readout">
          <div className="trim-cap">VALUE</div>
          <div className="trim-num">{value.toFixed(1)}</div>
          <div className="trim-unit">UNITS</div>
        </div>

        <div className="trim-window">
          <div className="trim-rail">
            <span className="trim-end top">UP</span>
            <span className="trim-end bottom">DN</span>
            <div className="trim-track" />
            <div className="trim-band" style={{ top: `${bandTop}%`, height: `${bandHeight}%` }}>
              <span>T.O.</span>
            </div>
            <span className="trim-ptr" style={{ top: `${pointerTop}%` }}>
              ▶
            </span>
          </div>
          <div className="trim-tape" style={{ backgroundPosition: `0 ${shift}px, 0 ${shift}px` }}>
            <span className={`trim-dir up${flash === "Up" ? " on" : ""}`}>▲</span>
            <span className={`trim-dir down${flash === "Down" ? " on" : ""}`}>▼</span>
            <div className="trim-line" />
          </div>
        </div>

        <button className="trim-reset" type="button" onClick={onReset}>
          RESET
        </button>
      </div>
      <div className="trim-sens">
        SENSITIVITY: <b>{sensitivity.toFixed(1)}</b> · SERVO: <b>{servo}</b>
      </div>
    </div>
  );
}