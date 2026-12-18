import { useEffect, useRef, useState } from "react";
import { PRODUCTS, parsePadId } from "../products";
import { useSerialDevice } from "../useSerialDevice";
import type { InputRow, LogLine } from "../useSerialDevice";
import { useSignalLights } from "../useSignalLights";
import { useTrimWheel } from "../useTrimWheel";
import DataInspector from "./DataInspector";
import ProductPanel from "./ProductPanel";
import { useFlapsServo } from "../useFlapsServo";
import FlapsSerialPanel from "./FlapsSerialPanel";

type PadSnapshot = {
  index: number;
  id: string;
  buttons: { pressed: boolean; value: number }[];
  axes: number[];
};

type WebSerialApi = {
  getPorts: () => Promise<unknown[]>;
  addEventListener: (type: string, listener: EventListener) => void;
  removeEventListener: (type: string, listener: EventListener) => void;
};

const TRIM_KEY = "371D:DECF";
const FLAPS_KEY = "371D:DED0";

// Reads every game controller the browser can see, right now.
function readPads(): PadSnapshot[] {
  const pads = navigator.getGamepads ? navigator.getGamepads() : [];
  const out: PadSnapshot[] = [];
  for (const p of pads) {
    if (!p) continue;
    out.push({
      index: p.index,
      id: p.id,
      buttons: p.buttons.map((b) => ({ pressed: b.pressed, value: b.value })),
      axes: p.axes.map((a) => Math.round(a * 100) / 100),
    });
  }
  return out;
}

// Numbered buttons and axis bars displayed beside the product panel.
function RawPad({ pad }: { pad: PadSnapshot }) {
  return (
    <div className="pad dt-raw-pad">
      <div className="pad-label">Buttons ({pad.buttons.length})</div>
      <div className="pad-buttons">
        {pad.buttons.map((b, i) => (
          <span key={i} className={b.pressed ? "pad-btn on" : "pad-btn"}>
            {i}
          </span>
        ))}
      </div>

      {pad.axes.length > 0 && (
        <>
          <div className="pad-label">Axes ({pad.axes.length})</div>
          {pad.axes.map((a, i) => (
            <div className="pad-axis" key={i}>
              <span className="pad-axis-no">{i}</span>
              <div className="pad-bar">
                <div className="pad-marker" style={{ left: `${((a + 1) / 2) * 100}%` }} />
              </div>
              <span className="pad-axis-val">{a.toFixed(2)}</span>
            </div>
          ))}
        </>
      )}
    </div>
  );
}

// Compact table of signals seen for serial devices.
function InputsTable({ inputs }: { inputs: Record<string, InputRow> }) {
  const allNames = Object.keys(inputs).sort((a, b) => {
    const aOn = inputs[a].state === "On" ? 0 : 1;
    const bOn = inputs[b].state === "On" ? 0 : 1;
    if (aOn !== bOn) return aOn - bOn;
    return a.localeCompare(b);
  });
  const names = allNames.slice(0, 10);

  return (
    <>
      <div className="pad-label">Inputs seen ({allNames.length})</div>
      {names.length === 0 ? (
        <p className="note dt-note">Nothing yet. Press or turn a control on the product.</p>
      ) : (
        <table className="table dt-compact-table">
          <thead>
            <tr>
              <th>Name</th>
              <th>State</th>
              <th>Events</th>
            </tr>
          </thead>
          <tbody>
            {names.map((n) => (
              <tr key={n} className={inputs[n].state === "On" ? "input-on" : ""}>
                <td>{n}</td>
                <td>{inputs[n].state}</td>
                <td>{inputs[n].events}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}

// Compact log view for serial devices without a dedicated ProductPanel.
function RawSerialLog({ log }: { log: LogLine[] }) {
  const recent = log.slice(0, 6);
  return (
    <>
      <div className="pad-label">Received (latest {recent.length})</div>
      <pre className="serial-log dt-compact-log">
        {recent.length === 0
          ? "No lines received yet."
          : recent.map((l) => `${l.at}  ${l.text}`).join("\n")}
      </pre>
    </>
  );
}

export default function DeviceTester() {
  const [pads, setPads] = useState<PadSnapshot[]>([]);

  const lights = useSignalLights();
  const sender = useRef<(text: string) => void>(() => undefined);
  const trim = useTrimWheel((text) => sender.current(text));
  const dev = useSerialDevice((e) => {
    lights.handle(e);
    trim.handle(e);
  });

  const statusRef = useRef(dev.status);
  const connectRef = useRef(dev.connect);

  useEffect(() => {
    sender.current = dev.send;
    statusRef.current = dev.status;
    connectRef.current = dev.connect;
  });

  // 1. Auto-detect game controllers via events + 20Hz polling
  useEffect(() => {
    let last = "";
    const syncPads = () => {
      const now = readPads();
      const key = JSON.stringify(now);
      if (key !== last) {
        last = key;
        setPads(now);
      }
    };

    syncPads();
    const timer = window.setInterval(syncPads, 50);
    window.addEventListener("gamepadconnected", syncPads);
    window.addEventListener("gamepaddisconnected", syncPads);

    return () => {
      window.clearInterval(timer);
      window.removeEventListener("gamepadconnected", syncPads);
      window.removeEventListener("gamepaddisconnected", syncPads);
    };
  }, []);

  // 2. Auto-connect previously authorized serial devices on mount and on USB plug-in
  useEffect(() => {
    const serial = (navigator as Navigator & { serial?: WebSerialApi }).serial;
    if (!dev.supported || !serial) return;

    let cancelled = false;

    const tryAutoConnect = async () => {
      if (cancelled || statusRef.current !== "idle") return;
      try {
        const ports = await serial.getPorts();
        if (!cancelled && ports.length > 0 && statusRef.current === "idle") {
          connectRef.current("click");
        }
      } catch {
        // Ignore permission/port enumeration errors and stay idle
      }
    };

    const bootTimer = window.setTimeout(() => {
      void tryAutoConnect();
    }, 100);

    const onSerialConnect = () => {
      void tryAutoConnect();
    };

    serial.addEventListener("connect", onSerialConnect);
    return () => {
      cancelled = true;
      window.clearTimeout(bootTimer);
      serial.removeEventListener("connect", onSerialConnect);
    };
  }, [dev.supported]);

  // Sync trim wheel servo when connected
  const isTrimWheel = dev.status === "connected" && dev.productKey === TRIM_KEY;
  const syncServo = trim.syncServo;
  useEffect(() => {
    if (isTrimWheel) syncServo();
  }, [isTrimWheel, syncServo]);
    // Flaps panel (serial): the servo indicator follows the lever.
  const isFlaps = dev.status === "connected" && dev.productKey === FLAPS_KEY;
  const flapsPosition = dev.inputs["Position"]?.state;
  useFlapsServo(flapsPosition, isFlaps, dev.send);
  
    

  const hasController = pads.length > 0;
  const hasSerial = dev.status === "connected";
  const isConnected = hasController || hasSerial;

  const connectionLabel =
    hasController && hasSerial
      ? "Game controller · Serial device"
      : hasController
        ? "Game controller"
        : hasSerial
          ? "Serial device"
          : null;

  const def = hasSerial ? PRODUCTS[dev.productKey] : undefined;
  const [vid, pid] = dev.productKey.split(":");
  const hasScreen = def?.sections.some((s) => s.kind === "avionics") ?? false;
  const noInspector = def?.sections.some((s) => s.kind === "trim") ?? false;

  // Idle state: no Connect button; only Choose device for initial serial port pairing
  if (!isConnected) {
    return (
      <div className="dt-unified">
        <div className="dt-idle-box">
          <div className="dt-idle-title">
            {dev.status === "connecting" ? "Connecting device…" : "Connect a device"}
          </div>

          {dev.supported && (
            <button
              className="btn dt-choose-btn"
              type="button"
              disabled={dev.status !== "idle"}
              onClick={() => dev.connect("choose")}
            >
              Choose device
            </button>
          )}

          {dev.error && <p className="msg error">{dev.error}</p>}
        </div>
      </div>
    );
  }

  // Connected state: Product panel on the left, Buttons & Axes / Signals on the right
  return (
    <div className="dt-unified">
      <div className="dt-header">
        <span className="dt-device-info">
          {hasSerial && dev.info ? dev.info : ""}
        </span>
        <div className="dt-header-right">
          {hasSerial && dev.supported && (
            <button
              className="btn dt-switch-btn"
              type="button"
              onClick={() => dev.connect("choose")}
            >
              Choose another device
            </button>
          )}
          <span className="dt-conn-badge">{connectionLabel}</span>
        </div>
      </div>

      {dev.error && <p className="msg error">{dev.error}</p>}

       <div className={`dt-split${hasScreen || def?.wide ? " full" : ""}`}>
        {/* Left column: Visual product panel */}
        <div className="dt-main-col">
          {hasController &&
            pads.map((p) => {
              const info = parsePadId(p.id);
              const padDef = info ? PRODUCTS[info.key] : undefined;

              if (!info || !padDef) {
                return (
                  <div key={p.index} className="dt-unmapped-card">
                    <div className="dt-unmapped-title">{p.id}</div>
                    <p className="note dt-note">No custom panel mapped for this controller.</p>
                  </div>
                );
              }

              return (
                <ProductPanel
                  key={p.index}
                  name={info.name}
                  vid={info.vid}
                  pid={info.pid}
                  def={padDef}
                  pressed={p.buttons.map((b) => b.pressed)}
                  axes={p.axes}
                />
              );
            })}

            {hasSerial &&
            (def ? (
              isFlaps ? (
                <FlapsSerialPanel position={flapsPosition} />
              ) : noInspector ? (
                <ProductPanel
                  name={def.name}
                  vid={vid}
                  pid={pid}
                  def={def}
                  pressed={[]}
                  axes={[]}
                  lit={lights.lit}
                  trim={trim}
                />
              ) : hasScreen ? (
                <ProductPanel
                  name={def.name}
                  vid={vid}
                  pid={pid}
                  def={def}
                  pressed={[]}
                  axes={[]}
                  lit={lights.lit}
                  screen={<DataInspector embedded log={dev.log} onClear={dev.clearLog} />}
                />
              ) : (
                <ProductPanel
                  name={def.name}
                  vid={vid}
                  pid={pid}
                  def={def}
                  pressed={[]}
                  axes={[]}
                  lit={lights.lit}
                />
              )
            ) : (
              <div className="dt-unmapped-card">
                <div className="dt-unmapped-title">{dev.info || "Serial Device"}</div>
                <p className="note dt-note">No custom panel mapped for this serial device.</p>
              </div>
            ))}
        </div>

        {/* Right column (or collapsed drawer for wide/screen products) */}
        <div className="dt-raw-col">
          {hasController && pads.map((p) => <RawPad key={p.index} pad={p} />)}

          {hasSerial && (
            <>
              {def && !hasScreen && !noInspector && (
                <DataInspector log={dev.log} onClear={dev.clearLog} />
              )}
              {def ? (
                <details className="raw-details">
                  <summary>Signals seen ({Object.keys(dev.inputs).length})</summary>
                  <InputsTable inputs={dev.inputs} />
                </details>
              ) : (
                <>
                  <InputsTable inputs={dev.inputs} />
                  <RawSerialLog log={dev.log} />
                </>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}