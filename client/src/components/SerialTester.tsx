import { useEffect, useRef } from "react";
import { PRODUCTS } from "../products";
import { MAX_LOG, useSerialDevice } from "../useSerialDevice";
import type { InputRow, LogLine } from "../useSerialDevice";
import { useSignalLights } from "../useSignalLights";
import { useTrimWheel } from "../useTrimWheel";
import DataInspector from "./DataInspector";
import ProductPanel from "./ProductPanel";
import { useFlapsServo } from "../useFlapsServo";
import FlapsSerialPanel from "./FlapsSerialPanel";

// The table of every signal name the product has sent.
function InputsTable({ inputs }: { inputs: Record<string, InputRow> }) {
  const names = Object.keys(inputs).sort();
  return (
    <>
      <div className="pad-label">Inputs seen ({names.length})</div>
      {names.length === 0 ? (
        <p className="note">Nothing yet. Press or turn a control on the product.</p>
      ) : (
        <table className="table">
          <thead>
            <tr>
              <th>Name</th>
              <th>Last state</th>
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

// The plain view for a serial product that does not have its own panel yet.
function RawView({ inputs, log }: { inputs: Record<string, InputRow>; log: LogLine[] }) {
  return (
    <>
      <InputsTable inputs={inputs} />
      <div className="pad-label">Received (newest first, last {MAX_LOG})</div>
      <pre className="serial-log">
        {log.length === 0 ? "No lines received yet." : log.map((l) => `${l.at}  ${l.text}`).join("\n")}
      </pre>
    </>
  );
}

const TRIM_KEY = "371D:DECF";
const FLAPS_KEY = "371D:DED0";

export default function SerialTester() {
  const lights = useSignalLights();

  // The trim wheel needs to write to the port, and the port hook needs the trim wheel's messages.
  // This little box lets them find each other.
  const sender = useRef<(text: string) => void>(() => undefined);
  const trim = useTrimWheel((text) => sender.current(text));
  const dev = useSerialDevice((e) => {
    lights.handle(e);
    trim.handle(e);
  });

  // Let the trim wheel write to the port.
  useEffect(() => {
    sender.current = dev.send;
  });
  // When the trim wheel connects, move its servo to where the screen says it should be.
  const isTrimWheel = dev.status === "connected" && dev.productKey === TRIM_KEY;
  const syncServo = trim.syncServo;
  useEffect(() => {
    if (isTrimWheel) syncServo();
  }, [isTrimWheel, syncServo]);
    // The flaps panel: the servo indicator follows the lever.
  const isFlaps = dev.status === "connected" && dev.productKey === FLAPS_KEY;
  const flapsPosition = dev.inputs["Position"]?.state;
  useFlapsServo(flapsPosition, isFlaps, dev.send);

  if (!dev.supported) {
    return (
      <div className="card">
        <h3 className="card-title">Device tester: serial device</h3>
        <p className="note">
          This browser cannot read serial devices. Use Chrome or Edge, on localhost or a secure
          (HTTPS) address.
        </p>
      </div>
    );
  }

  const connected = dev.status === "connected";
  const def = connected ? PRODUCTS[dev.productKey] : undefined;
  const [vid, pid] = dev.productKey.split(":");
  // A G1000-style panel has a screen, and the Data Inspector goes inside it.
  const hasScreen = def?.sections.some((s) => s.kind === "avionics") ?? false;
  // The trim wheel has no Data Inspector: its panel is shown on its own.
  const noInspector = def?.sections.some((s) => s.kind === "trim") ?? false;

  return (
    <div className="card">
      <h3 className="card-title">Device tester: serial device</h3>
      <p className="note">
        For products that are not game controllers (for example the audio panel). Click Connect
        and choose the device once.
      </p>

      <div className="serial-actions">
        <button
          className="btn primary"
          type="button"
          disabled={dev.status !== "idle"}
          onClick={() => dev.connect("click")}
        >
          {dev.status === "connecting" ? "Connecting…" : "Connect"}
        </button>
        <button
          className="btn"
          type="button"
          disabled={dev.status !== "idle"}
          onClick={() => dev.connect("choose")}
        >
          Choose another device
        </button>
        <button className="btn" type="button" disabled={!connected} onClick={dev.disconnect}>
          Disconnect
        </button>
      </div>

      {connected && <p className="msg ok">Connected: {dev.info}</p>}
      {dev.error && <p className="msg error">{dev.error}</p>}

      {def ? (
        <>
          {isFlaps ? (
            <div className="serial-split">
              <FlapsSerialPanel position={flapsPosition} />
              <DataInspector log={dev.log} onClear={dev.clearLog} />
            </div>
          ) : noInspector ? (
            <ProductPanel name={def.name} vid={vid} pid={pid} def={def} pressed={[]} axes={[]} lit={lights.lit} trim={trim} />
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
            <div className="serial-split">
              <ProductPanel name={def.name} vid={vid} pid={pid} def={def} pressed={[]} axes={[]} lit={lights.lit} />
              <DataInspector log={dev.log} onClear={dev.clearLog} />
            </div>
          )}
          <details className="raw-details">
            <summary>Signals seen (table)</summary>
            <InputsTable inputs={dev.inputs} />
          </details>
        </>
      ) : (
        connected && <RawView inputs={dev.inputs} log={dev.log} />
      )}
    </div>
  );
}