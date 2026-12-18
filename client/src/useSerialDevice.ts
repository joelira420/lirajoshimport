import { useEffect, useRef, useState } from "react";

// The browser's serial API is not in TypeScript's built-in types, so these are
// just the few pieces we use.
type SerialPortInfo = { usbVendorId?: number; usbProductId?: number };
type SerialPortLike = {
  readable: ReadableStream<Uint8Array> | null;
  writable: WritableStream<Uint8Array> | null;
  open(options: { baudRate: number }): Promise<void>;
  close(): Promise<void>;
  getInfo(): SerialPortInfo;
};
type SerialLike = {
  requestPort(options?: { filters?: SerialPortInfo[] }): Promise<SerialPortLike>;
  getPorts(): Promise<SerialPortLike[]>;
};

function getSerial(): SerialLike | null {
  const s = (navigator as unknown as { serial?: SerialLike }).serial;
  return s ?? null;
}

const VENDOR = 0x371d; // all Aeroworks products
const BAUD = 9600;
export const MAX_LOG = 100;

// One message from the product, for example { name: "FMS", state: "Left" }.
export type DeviceEvent = { name: string; state: string };
export type InputRow = { state: string; events: number };
export type LogLine = { id: number; at: string; text: string };

function hex4(n: number | undefined): string {
  return n === undefined ? "????" : n.toString(16).toUpperCase().padStart(4, "0");
}

// Everything about talking to a serial product: connecting, reading lines,
// keeping the table of names and the log. onEvent is called once for every
// message, in order, as it arrives.
export function useSerialDevice(onEvent: (e: DeviceEvent) => void) {
  const serial = getSerial();
  const [status, setStatus] = useState<"idle" | "connecting" | "connected">("idle");
  const [productKey, setProductKey] = useState(""); // for example "371D:DED6"
  const [info, setInfo] = useState("");
  const [error, setError] = useState("");
  const [inputs, setInputs] = useState<Record<string, InputRow>>({});
  const [log, setLog] = useState<LogLine[]>([]);

  const portRef = useRef<SerialPortLike | null>(null);
  const readerRef = useRef<ReadableStreamDefaultReader<Uint8Array> | null>(null);
  const writerRef = useRef<WritableStreamDefaultWriter<Uint8Array> | null>(null);
  const stopRef = useRef(false);
  const lineNo = useRef(0);
  const onEventRef = useRef(onEvent);
  useEffect(() => {
    onEventRef.current = onEvent;
  });

  // Closing the panel lets go of the port, so another program can use it.
  useEffect(() => {
    return () => {
      stopRef.current = true;
      void readerRef.current?.cancel().catch(() => undefined);
    };
  }, []);

  // One line of text from the product.
  function handleLine(line: string) {
    const at = new Date().toLocaleTimeString("en-GB");
    lineNo.current += 1;
    const id = lineNo.current;
    setLog((old) => [{ id, at, text: line }, ...old].slice(0, MAX_LOG));

    try {
      const data: unknown = JSON.parse(line);
      if (typeof data === "object" && data !== null) {
        // Most products send {"ButtonName":"...","ButtonState":"..."}. A few send one
        // named value instead, like {"Direction":"Up"}: the name is the key.
        const obj = data as Record<string, unknown>;
        let name = "";
        let state = "";
        if (typeof obj.ButtonName === "string" && obj.ButtonName !== "") {
          name = obj.ButtonName;
          state = typeof obj.ButtonState === "string" ? obj.ButtonState : String(obj.ButtonState ?? "");
        } else {
          const keys = Object.keys(obj);
          if (keys.length === 1 && keys[0] !== "ButtonName") {
            name = keys[0];
            state = String(obj[name] ?? "");
          }
        }
        if (name !== "") {
          setInputs((old) => ({
            ...old,
            [name]: { state, events: (old[name]?.events ?? 0) + 1 },
          }));
          onEventRef.current({ name, state });
        }
      }
    } catch {
      // Not JSON: it stays in the log only.
    }
  }

  // Reads text from the port, one line at a time, until it stops.
  async function readLoop(port: SerialPortLike) {
    const decoder = new TextDecoder();
    let buffer = "";
    try {
      if (port.readable) {
        const reader = port.readable.getReader();
        readerRef.current = reader;
        try {
          while (!stopRef.current) {
            const { value, done } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });
            const parts = buffer.split(/\r?\n/);
            buffer = parts.pop() ?? "";
            for (const p of parts) {
              const line = p.trim();
              if (line) handleLine(line);
            }
          }
        } finally {
          reader.releaseLock();
          readerRef.current = null;
        }
      }
    } catch {
      // The product was unplugged, or the read failed.
    }
    try {
      writerRef.current?.releaseLock();
    } catch {
      // Already released.
    }
    writerRef.current = null;
    try {
      await port.close();
    } catch {
      // Already closed.
    }
    if (portRef.current === port) {
      portRef.current = null;
      setStatus("idle");
      if (!stopRef.current) setError("The device was disconnected.");
    }
  }

  // "click": reuse the product already allowed, or show the browser's list.
  // "choose": always show the browser's list.
  async function connect(mode: "click" | "choose") {
    if (!serial || portRef.current) return;
    setError("");
    setStatus("connecting");
    try {
      let port: SerialPortLike;
      const allowed = (await serial.getPorts()).filter((p) => p.getInfo().usbVendorId === VENDOR);
      if (mode === "click" && allowed.length === 1) {
        port = allowed[0];
      } else {
        port = await serial.requestPort({ filters: [{ usbVendorId: VENDOR }] });
      }
      await port.open({ baudRate: BAUD });
      writerRef.current = port.writable ? port.writable.getWriter() : null;

      const pi = port.getInfo();
      stopRef.current = false;
      portRef.current = port;
      setProductKey(`${hex4(pi.usbVendorId)}:${hex4(pi.usbProductId)}`);
      setInfo(`Vendor ${hex4(pi.usbVendorId)}, product ${hex4(pi.usbProductId)}`);
      setInputs({});
      setLog([]);
      setStatus("connected");
      void readLoop(port);
    } catch (err) {
      setStatus("idle");
      // Closing the browser's list without choosing is not an error.
      if ((err as { name?: string }).name === "NotFoundError") return;
      setError(
        "Could not open the device. Close any other program that is using it (for example Hercules or another browser tab), then try again.",
      );
    }
  }

  function disconnect() {
    stopRef.current = true;
    void readerRef.current?.cancel().catch(() => undefined);
  }
  // Sends one line of text to the product (for example the trim wheel's servo).
  function send(text: string) {
    const w = writerRef.current;
    if (!w) return;
    w.write(new TextEncoder().encode(text)).catch(() => undefined);
    // Show what we sent in the log too ("TX ...").
    const at = new Date().toLocaleTimeString("en-GB");
    lineNo.current += 1;
    const id = lineNo.current;
    setLog((old) => [{ id, at, text: `TX ${text.trim()}` }, ...old].slice(0, MAX_LOG));
  }
    function clearLog() {
    setLog([]);
  }
  return {
    supported: serial !== null,
    status,
    productKey,
    info,
    error,
    inputs,
    log,
    connect,
    disconnect,
    clearLog,
    send,
  };
}