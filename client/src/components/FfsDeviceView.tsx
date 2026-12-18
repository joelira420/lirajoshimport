import { useState } from "react";
import { PRODUCTS } from "../products";
import type { FfsComponentMeta } from "../ffsComponents";
import type { SlotTelemetry } from "../useMultiSerial";
import type { TrimState } from "../useTrimWheel";
import CapButton from "./CapButton";
import KeyButton from "./KeyButton";
import KnobDial from "./KnobDial";
import KnobDisc from "./KnobDisc";
import LampButton from "./LampButton";
import LeverBar from "./LeverBar";
import ProductPanel from "./ProductPanel";
import SelectorKnob from "./SelectorKnob";
import StepLever from "./StepLever";


type Props = {
  meta: FfsComponentMeta;
  telemetry?: SlotTelemetry;
  trimState: TrimState;
  rxVerdict: "pass" | "fail" | null;
  onRxVerdict: (v: "pass" | "fail") => void;
  onSend: (slotKey: string, jsonText: string) => boolean;
  onSwapG1000: () => void;
};

// Map raw ADC value (0..4095 typical) to -1..+1 for LeverBar / KnobDial
function adcToNorm(val: number | undefined, max = 4095): number {
  if (val === undefined) return 0;
  const clamped = Math.max(0, Math.min(max, val));
  return (clamped / max) * 2 - 1;
}

function AxisReadout({
  label,
  value,
  max = 4095,
  invert = false,
}: {
  label: string;
  value?: number;
  max?: number;
  invert?: boolean;
}) {
  const raw = value === undefined ? 0 : Math.max(0, Math.min(100, Math.round((value / max) * 100)));
  const pct = invert ? 100 - raw : raw;

  return (
    <div className="pad-axis">
      <span className="ffs-axis-name">{label}</span>
      <div className="pad-bar">
        <div className="pad-marker" style={{ left: `${pct}%` }} />
      </div>
      <span className="pad-axis-val">{value !== undefined ? value : "—"}</span>
    </div>
  );
}

export default function FfsDeviceView({
  meta,
  telemetry,
  trimState,
  rxVerdict,
  onRxVerdict,
  onSend,
  onSwapG1000,
}: Props) {
  const [compassAngle, setCompassAngle] = useState(0);
  const [customJson, setCustomJson] = useState("");
  const [seqBusy, setSeqBusy] = useState(false);

  const connected = telemetry?.connected ?? false;
  const lit = telemetry?.lit ?? {};
  const axes = telemetry?.axes ?? {};
  const kv = telemetry?.kv ?? {};
  const inputs = telemetry?.inputs ?? {};
  const inputCount = Object.keys(inputs).length;

  async function runEltSequence() {
    if (seqBusy) return;
    setSeqBusy(true);
    const cmds = [
      '{"Action":"Acquire"}',
      '{"Action":[1,2,500,500]}',
      '{"Action":[1,1,150,0]}',
      '{"Action":[0,1,150,0]}',
      '{"Status":"On"}',
    ];
    for (const c of cmds) {
      onSend(meta.slotKey, c);
      await new Promise((r) => window.setTimeout(r, 600));
    }
    setSeqBusy(false);
  }

  function renderVisual() {
    const sk = meta.slotKey;

    if (sk === "G1T-XFD-1" || sk === "G1T-XFD-2") {
      const def = PRODUCTS["371D:DED5"];
      const screenSummary = (
        <div className="ffs-g1000-screen">
          <div className="ffs-g1000-role">{sk === "G1T-XFD-1" ? "PFD (G1000 1)" : "MFD (G1000 2)"}</div>
          <div className="ffs-g1000-stat">
            {connected ? `${inputCount} controls seen` : "Not connected"}
          </div>
          <button type="button" className="btn ffs-mini-btn" onClick={onSwapG1000}>
            Swap PFD / MFD Ports
          </button>
        </div>
      );
      return (
        <ProductPanel
          name={meta.name}
          vid="371D"
          pid={meta.pid}
          def={def}
          pressed={[]}
          axes={[]}
          lit={lit}
          screen={screenSummary}
        />
      );
    }

    if (sk === "G1T-ADP") {
      return (
        <ProductPanel
          name={meta.name}
          vid="371D"
          pid={meta.pid}
          def={PRODUCTS["371D:DED6"]}
          pressed={[]}
          axes={[]}
          lit={lit}
        />
      );
    }

    if (sk === "TRW-IND") {
      return (
        <ProductPanel
          name={meta.name}
          vid="371D"
          pid={meta.pid}
          def={PRODUCTS["371D:DECF"]}
          pressed={[]}
          axes={[]}
          lit={lit}
          trim={trimState}
        />
      );
    }

    if (sk === "ELT-STD") {
      const st = (kv.Status ?? "").toLowerCase();
      return (
        <div className="pt-panel">
          <div className="pt-head">
            <div className="pt-name">{meta.name}</div>
            <div className="pt-badges">
              <span className="pt-badge">PID <b>{meta.pid}</b></span>
            </div>
          </div>
          <div className="pt-section">
            <div className="pt-section-title">ELT Switch State</div>
            <div className="pt-lamps">
              <LampButton label="ON" tone="red" on={st === "on"} />
              <LampButton label="ARMED" tone="green" on={st === "armed"} />
            </div>
            <p className="note ffs-subnote">Status: <strong>{kv.Status || "—"}</strong></p>
          </div>
        </div>
      );
    }

    if (sk === "HBM-STD") {
      const st = (kv.Status ?? "").toLowerCase();
      return (
        <div className="pt-panel">
          <div className="pt-head">
            <div className="pt-name">{meta.name}</div>
            <div className="pt-badges">
              <span className="pt-badge">PID <b>{meta.pid}</b></span>
            </div>
          </div>
          <div className="pt-section">
            <div className="pt-section-title">Hobbs Meter</div>
            <div className="pt-lamps">
              <LampButton label="ACTIVE" tone="amber" on={st === "on"} />
              <LampButton label="OFF" tone="green" on={st === "off"} />
            </div>
            <p className="note ffs-subnote">Status: <strong>{kv.Status || "—"}</strong></p>
          </div>
        </div>
      );
    }

    if (sk === "PBK-PUL") {
      const st = (kv["Parking Brake"] ?? "").toLowerCase();
      return (
        <div className="pt-panel">
          <div className="pt-head">
            <div className="pt-name">{meta.name}</div>
            <div className="pt-badges">
              <span className="pt-badge">PID <b>{meta.pid}</b></span>
            </div>
          </div>
          <div className="pt-section">
            <div className="cap-row">
              <CapButton label="ENGAGED" text="BRAKE" tone="red" on={st === "on"} />
              <CapButton label="DISENGAGED" text="BRAKE" tone="green" on={st === "off"} />
            </div>
          </div>
        </div>
      );
    }

    if (sk === "FTS-STD") {
      const sel = (kv.Selected ?? "").toLowerCase();
      const valve = (kv.Valve ?? "").toLowerCase();
      return (
        <div className="pt-panel">
          <div className="pt-head">
            <div className="pt-name">{meta.name}</div>
            <div className="pt-badges">
              <span className="pt-badge">PID <b>{meta.pid}</b></span>
            </div>
          </div>
          <div className="pt-section">
            <div className="pt-section-title">Fuel Valve</div>
            <div className="pt-lamps">
              <LampButton label="ON" tone="green" on={valve === "on"} />
              <LampButton label="OFF" tone="red" on={valve === "off"} />
            </div>
          </div>
          <div className="pt-section">
            <div className="pt-section-title">Tank Selector</div>
            <SelectorKnob
              positions={[
                { label: "LEFT", angle: -45, on: sel === "left" },
                { label: "BOTH", angle: 0, on: sel === "both" },
                { label: "RIGHT", angle: 45, on: sel === "right" },
              ]}
            />
          </div>
        </div>
      );
    }

    if (sk === "FLP-IND") {
      const pos = (kv.Position ?? "").toLowerCase();
      return (
        <div className="pt-panel">
          <div className="pt-head">
            <div className="pt-name">{meta.name}</div>
            <div className="pt-badges">
              <span className="pt-badge">PID <b>{meta.pid}</b></span>
            </div>
          </div>
          <div className="pt-section">
            <div className="pt-section-title">Flaps Position</div>
            <div className="lever-row">
              <StepLever
                label="FLAPS DETENT"
                tone="amber"
                steps={[
                  { label: "RETRACT", on: pos === "retract" },
                  { label: "10° (TEN)", on: pos === "ten" },
                  { label: "20° (TWENTY)", on: pos === "twenty" },
                  { label: "FULL", on: pos === "full" },
                ]}
              />
            </div>
          </div>
        </div>
      );
    }

    if (sk === "THR-172") {
      return (
        <div className="pt-panel">
          <div className="pt-head">
            <div className="pt-name">{meta.name}</div>
            <div className="pt-badges">
              <span className="pt-badge">PID <b>{meta.pid}</b></span>
            </div>
          </div>
          <div className="pt-section">
            <div className="pt-section-title">Throttle & Mixture Axes</div>
            <div className="lever-row">
              <LeverBar label="MIXTURE (X)" tone="red" value={adcToNorm(axes.X)} invert={false} />
              <LeverBar label="THROTTLE (Y)" tone="grey" value={adcToNorm(axes.Y)} invert={false} />
            </div>
            <div className="ffs-raw-axes">
              <AxisReadout label="X (Mix)" value={axes.X} />
              <AxisReadout label="Y (Thr)" value={axes.Y} />
            </div>
          </div>
        </div>
      );
    }

    if (sk === "RUD-STD") {
      return (
        <div className="pt-panel">
          <div className="pt-head">
            <div className="pt-name">{meta.name}</div>
            <div className="pt-badges">
              <span className="pt-badge">PID <b>{meta.pid}</b></span>
            </div>
          </div>
          <div className="pt-section">
            <div className="pt-section-title">Rudder & Toe Brake Axes</div>
            <div className="ffs-raw-axes">
              <AxisReadout label="X (L Brake)" value={axes.X} />
              <AxisReadout label="Y (Rudder)" value={axes.Y} />
              <AxisReadout label="Z (R Brake)" value={axes.Z} />
            </div>
          </div>
        </div>
      );
    }

    if (sk === "YOK-STD") {
      const px = axes.X === undefined ? 50 : 100 - Math.max(0, Math.min(100, (axes.X / 4095) * 100));
      const py = axes.Y === undefined ? 50 : Math.max(0, Math.min(100, (axes.Y / 4095) * 100));
      const yokeButtons = [
        { label: "TrimUP1", sig: "TrimUP1" },
        { label: "TrimUP2", sig: "TrimUP2" },
        { label: "TrimDN1", sig: "TrimDOWN1" },
        { label: "TrimDN2", sig: "TrimDOWN2" },
        { label: "AutoPilot", sig: "AutoPilot" },
        { label: "PTT", sig: "PushtoTalk" },
      ];
      return (
        <div className="pt-panel">
          <div className="pt-head">
            <div className="pt-name">{meta.name}</div>
            <div className="pt-badges">
              <span className="pt-badge">PID <b>{meta.pid}</b></span>
            </div>
          </div>
          <div className="pt-section">
            <div className="pt-section-title">Roll (X) & Pitch (Y)</div>
            <div className="ffs-yoke-wrap">
              <div className="ffs-yoke-grid">
                <div className="ffs-yoke-cross-h" />
                <div className="ffs-yoke-cross-v" />
                <div className="ffs-yoke-dot" style={{ left: `${px}%`, top: `${py}%` }} />
              </div>
              <div className="ffs-raw-axes" style={{ flex: 1 }}>
                <AxisReadout label="X (Roll)" value={axes.X} invert />
                <AxisReadout label="Y (Pitch)" value={axes.Y} />
              </div>
            </div>
          </div>
          <div className="pt-section">
            <div className="pt-section-title">Yoke Buttons</div>
            <div className="ffs-key-strip">
              {yokeButtons.map((b) => (
                <KeyButton key={b.sig} label={b.label} on={lit[b.sig] !== undefined} />
              ))}
            </div>
          </div>
        </div>
      );
    }

    if (sk === "SWP-172") {
      const swButtons = [
        "LED_Button",
        "SB_Button",
        "MB_Button",
        "AG_Button",
        "AV1_Button",
        "AV2_Button",
        "B0",
        "B1",
        "B2",
        "B3",
        "B4",
        "B5",
        "B6",
        "B7",
      ];
      return (
        <div className="pt-panel wide">
          <div className="pt-head">
            <div className="pt-name">{meta.name}</div>
            <div className="pt-badges">
              <span className="pt-badge">PID <b>{meta.pid}</b></span>
            </div>
          </div>
          <div className="pt-section left">
            <div className="pt-section-title">Dimmers (X, Y, Z, W)</div>
            <div className="knob-row">
              <KnobDial label="CH 1 (X)" value={adcToNorm(axes.X, 4095)} />
              <KnobDial label="CH 2 (Y)" value={adcToNorm(axes.Y, 4095)} />
              <KnobDial label="CH 3 (Z)" value={adcToNorm(axes.Z, 4095)} />
              <KnobDial label="CH 4 (W)" value={adcToNorm(axes.W, 4095)} />
            </div>
          </div>
          <div className="pt-section left">
            <div className="pt-section-title">TEST Light (Standby Battery)</div>
            <div className="ffs-rx-btns">
              <button
                type="button"
                className="btn primary ffs-rx-btn"
                disabled={!connected}
                onClick={() => onSend("SWP-172", '{"Lights":1}')}
              >
                TEST Light ON
              </button>
              <button
                type="button"
                className="btn ffs-rx-btn"
                disabled={!connected}
                onClick={() => onSend("SWP-172", '{"Lights":0}')}
              >
                TEST Light OFF
              </button>
            </div>
            {!connected && <p className="note ffs-subnote">Connect the Switch Panel to send.</p>}
          </div>
          <div className="pt-section left">
            <div className="pt-section-title">Switches & Buttons</div>
            <div className="ffs-key-strip wrap">
              {swButtons.map((b) => (
                <KeyButton key={b} label={b.replace("_Button", "")} on={lit[b] !== undefined} />
              ))}
            </div>
          </div>
        </div>
      );
    }

    if (sk === "MIP-172") {
      const encs = ["ASEN", "ATTEN", "ALTEN"];
      return (
        <div className="pt-panel">
          <div className="pt-head">
            <div className="pt-name">{meta.name}</div>
            <div className="pt-badges">
              <span className="pt-badge">PID <b>{meta.pid}</b></span>
            </div>
          </div>
          <div className="pt-section">
            <div className="pt-section-title">MIP Encoders</div>
            <div className="ffs-mip-row">
              {encs.map((name) => (
                <div key={name} className="ffs-mip-item">
                  <div className="av-label">{name}</div>
                  <KnobDisc dual={false} outer={lit[name]} />
                  <div className="av-arrows">
                    <span className={`enc-arrow${lit[name] === "left" ? " on" : ""}`}>◀</span>
                    <span className={`enc-arrow${lit[name] === "right" ? " on" : ""}`}>▶</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      );
    }

    if (sk === "CMP-STD") {
      const move = (kv.Move ?? "").toLowerCase();
      return (
        <div className="pt-panel">
          <div className="pt-head">
            <div className="pt-name">{meta.name}</div>
            <div className="pt-badges">
              <span className="pt-badge">PID <b>{meta.pid}</b></span>
            </div>
          </div>
          <div className="pt-section">
            <div className="pt-section-title">Compass Movement</div>
            <div className="pt-lamps">
              <LampButton label="LEFT" tone="amber" on={move === "left"} />
              <LampButton label="RIGHT" tone="amber" on={move === "right"} />
            </div>
            <p className="note ffs-subnote">
              Last Move: <strong>{kv.Move || "—"}</strong> · Commanded Angle: <strong>{compassAngle}</strong>
            </p>
          </div>
        </div>
      );
    }

    // BRK-FUS
    const keyMap = [
      { label: "OFF", angle: -90, sig: "KEY2" },
      { label: "RIGHT", angle: -45, sig: "KEY3" },
      { label: "LEFT", angle: 0, sig: "KEY4" },
      { label: "BOTH", angle: 45, sig: "KEY1" },
      { label: "START", angle: 90, sig: "KEY5" },
    ];
    const switches = Array.from({ length: 31 }, (_, i) => `SW${i + 1}`);
    return (
      <div className="pt-panel wide">
        <div className="pt-head">
          <div className="pt-name">{meta.name}</div>
          <div className="pt-badges">
            <span className="pt-badge">PID <b>{meta.pid}</b></span>
          </div>
        </div>
        <div className="pt-section">
          <div className="pt-section-title">Magneto & Alt Static Air</div>
          <div className="ffs-brk-top">
            <SelectorKnob
              arc
              positions={keyMap.map((k) => ({
                label: k.label,
                angle: k.angle,
                on: lit[k.sig] !== undefined,
              }))}
            />
            <KeyButton label="ALT_STAT" on={lit["ALT_STAT"] !== undefined} />
          </div>
        </div>
        <div className="pt-section left">
          <div className="pt-section-title">Fuse Switches (SW1–SW31)</div>
          <div className="ffs-brk-grid">
            {switches.map((sw) => (
              <span key={sw} className={`pad-btn${lit[sw] ? " on" : ""}`}>
                {sw}
              </span>
            ))}
          </div>
        </div>
      </div>
    );
  }

  function renderRxCommands() {
    if (!meta.hasRx) return null;
    const sk = meta.slotKey;

    return (
      <div className="ffs-rx-box">
        <div className="ffs-rx-head">
          <span>TX Commands (PC → Device)</span>
          {!connected && <span className="ffs-rx-warn">Connect device to send</span>}
        </div>

        <div className="ffs-rx-btns">
          {sk === "ELT-STD" && (
            <>
              <button type="button" className="btn ffs-rx-btn" disabled={!connected} onClick={() => onSend(sk, '{"Action":"Acquire"}')}>
                Acquire
              </button>
              <button type="button" className="btn ffs-rx-btn" disabled={!connected} onClick={() => onSend(sk, '{"Action":[1,2,500,500]}')}>
                Blink 2x (500ms)
              </button>
              <button type="button" className="btn ffs-rx-btn" disabled={!connected} onClick={() => onSend(sk, '{"Action":[1,1,150,0]}')}>
                Pulse ON
              </button>
              <button type="button" className="btn ffs-rx-btn" disabled={!connected} onClick={() => onSend(sk, '{"Action":[0,1,150,0]}')}>
                Pulse OFF
              </button>
              <button type="button" className="btn ffs-rx-btn" disabled={!connected} onClick={() => onSend(sk, '{"Status":"On"}')}>
                Status: On
              </button>
              <button type="button" className="btn primary ffs-rx-btn" disabled={!connected || seqBusy} onClick={runEltSequence}>
                {seqBusy ? "Sending…" : "Send All 5 Sequence"}
              </button>
            </>
          )}

          {(sk === "G1T-XFD-1" || sk === "G1T-XFD-2") && (
            <>
              <button type="button" className="btn ffs-rx-btn" disabled={!connected} onClick={() => onSend(sk, '{"Lights":0}')}>
                Lights: 0
              </button>
              <button type="button" className="btn ffs-rx-btn" disabled={!connected} onClick={() => onSend(sk, '{"Lights":20}')}>
                Lights: 20
              </button>
              <button type="button" className="btn ffs-rx-btn" disabled={!connected} onClick={() => onSend(sk, '{"Lights":100}')}>
                Lights: 100
              </button>
            </>
          )}

          {sk === "G1T-ADP" && (
            <>
              <button type="button" className="btn ffs-rx-btn" disabled={!connected} onClick={() => onSend(sk, '{"AudioLights":20}')}>
                AudioLights: 20
              </button>
              <button type="button" className="btn ffs-rx-btn" disabled={!connected} onClick={() => onSend(sk, '{"AudioLights":100}')}>
                AudioLights: 100
              </button>
              <button
                type="button"
                className="btn ffs-rx-btn"
                disabled={!connected}
                onClick={() => onSend(sk, '{"Value":[1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1]}')}
              >
                All 24 LEDs ON
              </button>
              <button
                type="button"
                className="btn ffs-rx-btn"
                disabled={!connected}
                onClick={() => onSend(sk, '{"Value":[0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0]}')}
              >
                All 24 LEDs OFF
              </button>
            </>
          )}

          {sk === "BRK-FUS" && (
            <>
              <button
                type="button"
                className="btn ffs-rx-btn"
                disabled={!connected}
                onClick={() => onSend(sk, '{"Value":"1111111111111111111111111111111111"}')}
              >
                All 34 Lights ON
              </button>
              <button
                type="button"
                className="btn ffs-rx-btn"
                disabled={!connected}
                onClick={() => onSend(sk, '{"Value":"0000000000000000000000000000000000"}')}
              >
                All 34 Lights OFF
              </button>
              <button
                type="button"
                className="btn ffs-rx-btn"
                disabled={!connected}
                onClick={() => onSend(sk, '{"Value":"1110000000000000000000000000000000"}')}
              >
                Test Pattern (111000…)
              </button>
            </>
          )}

          {sk === "CMP-STD" && (
            <div className="ffs-cmp-controls">
              {[0, 130, 260, 390, 520].map((a) => (
                <button
                  key={a}
                  type="button"
                  className="btn ffs-rx-btn"
                  disabled={!connected}
                  onClick={() => {
                    setCompassAngle(a);
                    onSend(sk, `{"angle":${a}}`);
                  }}
                >
                  Angle {a}
                </button>
              ))}
              <input
                type="range"
                min={0}
                max={520}
                value={compassAngle}
                disabled={!connected}
                onChange={(e) => {
                  const a = Number(e.target.value);
                  setCompassAngle(a);
                  onSend(sk, `{"angle":${a}}`);
                }}
              />
            </div>
          )}

          {sk === "TRW-IND" && (
            <>
              <button type="button" className="btn ffs-rx-btn" disabled={!connected} onClick={() => onSend(sk, '{"Value":450}')}>
                Servo MIN (450)
              </button>
              <button type="button" className="btn ffs-rx-btn" disabled={!connected} onClick={() => onSend(sk, '{"Value":760}')}>
                Servo CENTER (760)
              </button>
              <button type="button" className="btn ffs-rx-btn" disabled={!connected} onClick={() => onSend(sk, '{"Value":1100}')}>
                Servo MAX (1100)
              </button>
            </>
          )}

          {sk === "FLP-IND" && (
            <div className="ffs-custom-json">
              <input
                className="input"
                value={customJson}
                onChange={(e) => setCustomJson(e.target.value)}
                placeholder='Send JSON to Flaps, e.g. {"Position":"Ten"}'
              />
              <button
                type="button"
                className="btn ffs-rx-btn"
                disabled={!connected || !customJson.trim()}
                onClick={() => onSend(sk, customJson)}
              >
                Send JSON
              </button>
            </div>
          )}
        </div>

        <div className="ffs-rx-verdict-row">
          <span>Did the lights / indicator / card respond?</span>
          <div className="ffs-rx-verdict-btns">
            <button
              type="button"
              className={`mark pass${rxVerdict === "pass" ? " active" : ""}`}
              onClick={() => onRxVerdict("pass")}
            >
              Pass
            </button>
            <button
              type="button"
              className={`mark fail${rxVerdict === "fail" ? " active" : ""}`}
              onClick={() => onRxVerdict("fail")}
            >
              Fail
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="ffs-device-wrap">
      <div className="ffs-device-status-row">
        <span className={`ffs-conn-pill${connected ? " on" : ""}`}>
          {connected ? `Connected · VID 371D PID ${meta.pid}` : `Disconnected · Expected PID ${meta.pid}`}
        </span>
        <span className="ffs-signals-count">
          {inputCount} signal{inputCount === 1 ? "" : "s"} observed ({telemetry?.eventCount ?? 0} events)
        </span>
      </div>

      {renderVisual()}
      {renderRxCommands()}

      {inputCount > 0 && (
        <details className="raw-details">
          <summary>Signals seen ({inputCount})</summary>
          <table className="table dt-compact-table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Last state</th>
                <th>Events</th>
              </tr>
            </thead>
            <tbody>
              {Object.keys(inputs)
                .sort()
                .map((n) => (
                  <tr key={n} className={inputs[n].state === "On" ? "input-on" : ""}>
                    <td>{n}</td>
                    <td>{inputs[n].state}</td>
                    <td>{inputs[n].events}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </details>
      )}
    </div>
  );
}
