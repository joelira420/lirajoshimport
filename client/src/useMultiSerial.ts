import { useCallback, useEffect, useRef, useState } from "react";
import { PID_TO_SLOTS, metaForSlot } from "./ffsComponents";
import {
  LEVEL_MAX,
  LEVEL_MIN,
  LEVEL_START,
  SERVO_SEND_EVERY_MS,
  levelToSensitivity,
  servoNumber,
  stepForLevel,
  TRIM_MAX,
} from "./useTrimWheel";
import type { Lit } from "./useSignalLights";
import { DIM_LINKS, DIM_SEND_EVERY_MS, dimLevel } from "./dimLinks";
import type { TrimState, WheelFlash } from "./useTrimWheel";
import { FLAP_GLIDE_MS, FLAP_STEP_MS, flapServoValue } from "./flapsServo";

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
  addEventListener?: (type: string, listener: EventListener) => void;
  removeEventListener?: (type: string, listener: EventListener) => void;
};

function getSerial(): SerialLike | null {
  return (navigator as unknown as { serial?: SerialLike }).serial ?? null;
}

const VENDOR = 0x371d;
const BAUD = 9600;
const MAX_STREAM = 250;

function hex4(n: number | undefined): string {
  return n === undefined ? "????" : n.toString(16).toUpperCase().padStart(4, "0");
}

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
const round3 = (n: number) => Math.round(n * 1000) / 1000;

export type StreamLine = {
  id: number;
  at: string;
  slotKey: string;
  shortCode: string;
  dir: "RX" | "TX";
  text: string;
};

export type AxisState = {
  X?: number;
  Y?: number;
  Z?: number;
  W?: number;
};

export type SlotTelemetry = {
  connected: boolean;
  pid: string;
  inputs: Record<string, { state: string; events: number }>;
  lit: Record<string, Lit | undefined>;
  axes: AxisState;
  kv: Record<string, string>; // e.g. Position: "Ten", Selected: "Both", Valve: "On"
  lastLineAt: number;
  eventCount: number;
};

type PortConn = {
  port: SerialPortLike;
  pid: string;
  slotKey: string;
  reader: ReadableStreamDefaultReader<Uint8Array> | null;
  writer: WritableStreamDefaultWriter<Uint8Array> | null;
  stop: boolean;
};

function emptySlot(pid: string): SlotTelemetry {
  return {
    connected: false,
    pid,
    inputs: {},
    lit: {},
    axes: {},
    kv: {},
    lastLineAt: 0,
    eventCount: 0,
  };
}

export function useMultiSerial() {
  const serial = getSerial();
  const [slots, setSlots] = useState<Record<string, SlotTelemetry>>({});
  const [stream, setStream] = useState<StreamLine[]>([]);
  const [paused, setPaused] = useState(false);
  const [busy, setBusy] = useState(false);
  const [autoTesting, setAutoTesting] = useState(false);
  const [error, setError] = useState("");

  // Trim wheel state for TRW-IND
  const [trimValue, setTrimValue] = useState(0);
  const [trimLevel, setTrimLevel] = useState(LEVEL_START);
  const [trimFlash, setTrimFlash] = useState<WheelFlash>(null);

  const trimValueRef = useRef(0);
  const trimLevelRef = useRef(LEVEL_START);
  const glideTimer = useRef<number | undefined>(undefined);
  const trimFlashTimer = useRef<number | undefined>(undefined);
  const servoTimer = useRef<number | undefined>(undefined);
  const latestServo = useRef<number | undefined>(undefined);
  const sentServo = useRef<number | undefined>(undefined);
  const flapTimer = useRef<number | undefined>(undefined);
  const flapCur = useRef<number | undefined>(undefined);
  const dimTimer = useRef<number | undefined>(undefined);
  const lastDimSent = useRef<Record<string, number>>({});
  const pendingDim = useRef<Record<string, { to: string; key: string; level: number }>>({});

  const connsRef = useRef<PortConn[]>([]);
  const slotsRef = useRef<Record<string, SlotTelemetry>>({});
  const streamPendingRef = useRef<StreamLine[]>([]);
  const dirtySlotsRef = useRef(false);
  const lineIdRef = useRef(0);
  const pausedRef = useRef(false);
  const sawOffRef = useRef(new Set<string>());
  const litTimersRef = useRef(new Map<string, number>());

  useEffect(() => {
    pausedRef.current = paused;
  }, [paused]);

  // Flush batched telemetry + stream lines at ~25Hz so 16 simultaneous serial streams stay smooth.
  useEffect(() => {
    const id = window.setInterval(() => {
      if (dirtySlotsRef.current) {
        dirtySlotsRef.current = false;
        setSlots({ ...slotsRef.current });
      }
      if (streamPendingRef.current.length > 0) {
        const incoming = streamPendingRef.current;
        streamPendingRef.current = [];
        if (!pausedRef.current) {
          setStream((old) => [...incoming.reverse(), ...old].slice(0, MAX_STREAM));
        }
      }
    }, 40);
    return () => window.clearInterval(id);
  }, []);

  const pushStream = useCallback((slotKey: string, dir: "RX" | "TX", text: string) => {
    const at = new Date().toLocaleTimeString("en-GB");
    lineIdRef.current += 1;
    const shortCode = metaForSlot(slotKey)?.shortCode ?? slotKey;
    streamPendingRef.current.push({
      id: lineIdRef.current,
      at,
      slotKey,
      shortCode,
      dir,
      text,
    });
  }, []);

  const sendToSlot = useCallback(
    (slotKey: string, text: string): boolean => {
      const conn = connsRef.current.find((c) => c.slotKey === slotKey && !c.stop);
      if (!conn?.writer) return false;
      const clean = text.trim();
      if (!clean) return false;
      const payload = clean.endsWith("\n") ? clean : `${clean}\n`;
      conn.writer.write(new TextEncoder().encode(payload)).catch(() => undefined);
      pushStream(slotKey, "TX", clean);
      return true;
    },
    [pushStream],
  );

  // Trim wheel servo sender
  const flushServo = useCallback(() => {
    const n = latestServo.current;
    if (n === undefined || n === sentServo.current) return;
    sentServo.current = n;
    sendToSlot("TRW-IND", `{"Value":${n}}`);
  }, [sendToSlot]);

  const queueServo = useCallback(
    (n: number) => {
      latestServo.current = n;
      if (servoTimer.current !== undefined) return;
      flushServo();
      servoTimer.current = window.setTimeout(() => {
        servoTimer.current = undefined;
        flushServo();
      }, SERVO_SEND_EVERY_MS);
    },
    [flushServo],
  );

  const setTrimTo = useCallback(
    (v: number) => {
      trimValueRef.current = v;
      setTrimValue(v);
      queueServo(servoNumber(v));
    },
    [queueServo],
  );

  const glideTrimToZero = useCallback(() => {
    window.clearInterval(glideTimer.current);
    glideTimer.current = window.setInterval(() => {
      const v = trimValueRef.current;
      const next = Math.abs(v) <= 0.1 ? 0 : round3(v > 0 ? v - 0.1 : v + 0.1);
      setTrimTo(next);
      if (next === 0) window.clearInterval(glideTimer.current);
    }, 10);
  }, [setTrimTo]);

  const setSlotLit = useCallback((slotKey: string, sig: string, value: Lit | undefined, autoOffMs?: number) => {
    const timerKey = `${slotKey}:${sig}`;
    const prevTimer = litTimersRef.current.get(timerKey);
    if (prevTimer !== undefined) window.clearTimeout(prevTimer);
    litTimersRef.current.delete(timerKey);

    const slot = slotsRef.current[slotKey];
    if (slot) {
      slotsRef.current = {
        ...slotsRef.current,
        [slotKey]: {
          ...slot,
          lit: { ...slot.lit, [sig]: value },
        },
      };
      dirtySlotsRef.current = true;
    }

    if (value && autoOffMs) {
      litTimersRef.current.set(
        timerKey,
        window.setTimeout(() => {
          const s = slotsRef.current[slotKey];
          if (s) {
            slotsRef.current = {
              ...slotsRef.current,
              [slotKey]: {
                ...s,
                lit: { ...s.lit, [sig]: undefined },
              },
            };
            dirtySlotsRef.current = true;
          }
        }, autoOffMs),
      );
    }
  }, []);

    // Switch panel knobs -> brightness of the SW/CB panel and pedestal lights.
  const relayDimming = useCallback(
    (axes: AxisState) => {
      for (const link of DIM_LINKS) {
        const raw = axes[link.from];
        if (raw === undefined) continue;
        const level = dimLevel(link, raw);
        const id = `${link.to}:${link.key}`;
        if (lastDimSent.current[id] === level) continue;
        pendingDim.current[id] = { to: link.to, key: link.key, level };
      }
      const flush = () => {
        dimTimer.current = undefined;
        for (const [id, d] of Object.entries(pendingDim.current)) {
          delete pendingDim.current[id];
          // Only remember it if the device is connected, so it is retried otherwise.
          if (sendToSlot(d.to, JSON.stringify({ [d.key]: d.level }))) {
            lastDimSent.current[id] = d.level;
          }
        }
      };
      if (dimTimer.current !== undefined) return; // the timer sends the newest level
      flush();
      dimTimer.current = window.setTimeout(flush, DIM_SEND_EVERY_MS);
    },
    [sendToSlot],
  );
    // Flaps panel: move the servo indicator to the position the lever reports.
  const moveFlapServo = useCallback(
    (pos: string) => {
      const target = flapServoValue(pos);
      if (target === undefined) return;
      window.clearInterval(flapTimer.current);
      const start = flapCur.current;
      if (start === undefined || start === target) {
        flapCur.current = target;
        sendToSlot("FLP-IND", JSON.stringify({ Value: target }));
        return;
      }
      const steps = Math.max(1, Math.round(FLAP_GLIDE_MS / FLAP_STEP_MS));
      let i = 0;
      flapTimer.current = window.setInterval(() => {
        i += 1;
        const v = Math.round(start + ((target - start) * i) / steps);
        flapCur.current = v;
        sendToSlot("FLP-IND", JSON.stringify({ Value: v }));
        if (i >= steps) window.clearInterval(flapTimer.current);
      }, FLAP_STEP_MS);
    },
    [sendToSlot],
  );

  const handleParsedJson = useCallback(
    (slotKey: string, pid: string, line: string) => {
      const prev = slotsRef.current[slotKey] ?? emptySlot(pid);
      let nextSlot: SlotTelemetry = {
        ...prev,
        connected: true,
        lastLineAt: Date.now(),
        eventCount: prev.eventCount + 1,
      };
      slotsRef.current = { ...slotsRef.current, [slotKey]: nextSlot };
      dirtySlotsRef.current = true;

      let parsed: unknown;
      try {
        parsed = JSON.parse(line);
      } catch {
        return;
      }
      if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return;
      const obj = parsed as Record<string, unknown>;

      // 1. ButtonName / ButtonState
      if (typeof obj.ButtonName === "string" && obj.ButtonName !== "") {
        const name = obj.ButtonName;
        const state = typeof obj.ButtonState === "string" ? obj.ButtonState : String(obj.ButtonState ?? "");
        nextSlot = {
          ...nextSlot,
          inputs: {
            ...nextSlot.inputs,
            [name]: { state, events: (nextSlot.inputs[name]?.events ?? 0) + 1 },
          },
        };
        slotsRef.current = { ...slotsRef.current, [slotKey]: nextSlot };

        const seenKey = `${slotKey}:${name}`;
        if (state === "Off") {
          sawOffRef.current.add(seenKey);
          setSlotLit(slotKey, name, undefined);
        } else if (state === "On") {
          setSlotLit(slotKey, name, "on", sawOffRef.current.has(seenKey) ? undefined : 700);
        } else if (state === "Left") {
          setSlotLit(slotKey, name, "left", 350);
        } else if (state === "Right") {
          setSlotLit(slotKey, name, "right", 350);
        } else {
          setSlotLit(slotKey, name, "on", 350);
        }
        return;
      }

      // 2. Analog Axes: X, Y, Z, W
      const axisKeys = ["X", "Y", "Z", "W"] as const;
      let sawAxis = false;
      const nextAxes = { ...nextSlot.axes };
      for (const k of axisKeys) {
        if (typeof obj[k] === "number") {
          nextAxes[k] = obj[k] as number;
          sawAxis = true;
        }
      }
      if (sawAxis) {
        nextSlot = {
          ...nextSlot,
          axes: nextAxes,
          inputs: {
            ...nextSlot.inputs,
            Axes: {
              state: axisKeys
                .filter((k) => nextAxes[k] !== undefined)
                .map((k) => `${k}:${nextAxes[k]}`)
                .join(" "),
              events: (nextSlot.inputs["Axes"]?.events ?? 0) + 1,
            },
          },
        };
      }

      if (sawAxis && slotKey === "SWP-172") relayDimming(nextAxes);
      // 3. Key-value state messages (Direction, Sensitivity, Action, Position, Status/status, Selected, Valve, Parking Brake, Move, angle)
      for (const [k, v] of Object.entries(obj)) {
        if (k === "X" || k === "Y" || k === "Z" || k === "W") continue;
        const valStr = String(v ?? "");
        const normKey = k === "status" ? "Status" : k;
        nextSlot = {
          ...nextSlot,
          kv: { ...nextSlot.kv, [normKey]: valStr },
          inputs: {
            ...nextSlot.inputs,
            [normKey]: { state: valStr, events: (nextSlot.inputs[normKey]?.events ?? 0) + 1 },
          },
        };
        if (slotKey === "FLP-IND" && normKey === "Position") moveFlapServo(valStr);
        // Special trim wheel handling
        if (slotKey === "TRW-IND") {
          if (normKey === "Direction" && (valStr === "Up" || valStr === "Down")) {
            window.clearInterval(glideTimer.current);
            const dir = valStr === "Up" ? 1 : -1;
            setTrimTo(round3(clamp(trimValueRef.current + dir * stepForLevel(trimLevelRef.current), -TRIM_MAX, TRIM_MAX)));
            setTrimFlash(valStr);
            window.clearTimeout(trimFlashTimer.current);
            trimFlashTimer.current = window.setTimeout(() => setTrimFlash(null), 300);
          } else if (normKey === "Sensitivity" && (valStr === "High" || valStr === "Low")) {
            const next = clamp(trimLevelRef.current + (valStr === "High" ? 1 : -1), LEVEL_MIN, LEVEL_MAX);
            trimLevelRef.current = next;
            setTrimLevel(next);
          } else if (normKey === "Action" && valStr === "Reset") {
            glideTrimToZero();
          }
        }
      }
      slotsRef.current = { ...slotsRef.current, [slotKey]: nextSlot };
    },
    [glideTrimToZero, moveFlapServo, relayDimming, setSlotLit, setTrimTo],
  );

  const pickSlotForPid = useCallback((pid: string): string | null => {
    const candidates = PID_TO_SLOTS[pid];
    if (!candidates || candidates.length === 0) return null;
    const used = new Set(connsRef.current.filter((c) => !c.stop).map((c) => c.slotKey));
    return candidates.find((s) => !used.has(s)) ?? candidates[0];
  }, []);

  const readPortLoop = useCallback(
    async (conn: PortConn) => {
      const decoder = new TextDecoder();
      let buffer = "";
      try {
        if (conn.port.readable) {
          const reader = conn.port.readable.getReader();
          conn.reader = reader;
          try {
            while (!conn.stop) {
              const { value, done } = await reader.read();
              if (done) break;
              buffer += decoder.decode(value, { stream: true });
              const parts = buffer.split(/\r?\n/);
              buffer = parts.pop() ?? "";
              for (const p of parts) {
                const line = p.trim();
                if (!line) continue;
                pushStream(conn.slotKey, "RX", line);
                handleParsedJson(conn.slotKey, conn.pid, line);
              }
            }
          } finally {
            reader.releaseLock();
            conn.reader = null;
          }
        }
      } catch {
        // Port unplugged or closed
      }
      try {
        conn.writer?.releaseLock();
      } catch {
        // Ignore
      }
      conn.writer = null;
      try {
        await conn.port.close();
      } catch {
        // Ignore
      }

      connsRef.current = connsRef.current.filter((c) => c !== conn);
      const cur = slotsRef.current[conn.slotKey];
      if (cur && !connsRef.current.some((c) => c.slotKey === conn.slotKey)) {
        slotsRef.current = {
          ...slotsRef.current,
          [conn.slotKey]: { ...cur, connected: false },
        };
        dirtySlotsRef.current = true;
      }
    },
    [handleParsedJson, pushStream],
  );

    const openPort = useCallback(
    async (port: SerialPortLike): Promise<boolean> => {
      if (connsRef.current.some((c) => c.port === port)) return true;
      const pi = port.getInfo();
      if (pi.usbVendorId !== VENDOR) return false;
      const pid = hex4(pi.usbProductId);
      const slotKey = pickSlotForPid(pid);
      if (!slotKey) return false;

      // Claim the slot right now, before the (slow) open, so a second device
      // with the same product ID (the other G1000) cannot pick the same slot.
      const conn: PortConn = { port, pid, slotKey, reader: null, writer: null, stop: false };
      connsRef.current.push(conn);

      try {
        await port.open({ baudRate: BAUD });
        conn.writer = port.writable ? port.writable.getWriter() : null;

        const cur = slotsRef.current[slotKey] ?? emptySlot(pid);
        slotsRef.current = {
          ...slotsRef.current,
          [slotKey]: { ...cur, connected: true, pid },
        };
        dirtySlotsRef.current = true;

        if (DIM_LINKS.some((l) => l.to === slotKey)) {
          // A light device just connected: give it the current knob level straight away.
          lastDimSent.current = {};
          const swp = slotsRef.current["SWP-172"]?.axes;
          if (swp) relayDimming(swp);
        }

        if (slotKey === "FLP-IND") {
          flapCur.current = undefined;
          sendToSlot("FLP-IND", '{"Action":"Acquire"}'); // same as the Aeroworks software on connect
        }

        if (slotKey === "TRW-IND") {
          sentServo.current = undefined;
          queueServo(servoNumber(trimValueRef.current));
        }

        void readPortLoop(conn);
        return true;
      } catch {
        // Could not open: give the slot back.
        connsRef.current = connsRef.current.filter((c) => c !== conn);
        return false;
      }
    },
    [pickSlotForPid, queueServo, readPortLoop, relayDimming, sendToSlot],
  );
  
  const connectAll = useCallback(async () => {
    if (!serial) {
      setError("Web Serial is not supported in this browser. Use Chrome or Edge.");
      return;
    }
    setError("");
    setBusy(true);
    try {
      let ports = (await serial.getPorts()).filter((p) => p.getInfo().usbVendorId === VENDOR);
      if (ports.length === 0) {
        try {
          const picked = await serial.requestPort({ filters: [{ usbVendorId: VENDOR }] });
          ports = [picked];
        } catch (err) {
          if ((err as { name?: string }).name !== "NotFoundError") {
            setError("Could not open serial device picker.");
          }
          setBusy(false);
          return;
        }
      }
      const results = await Promise.allSettled(ports.map((p) => openPort(p)));
      const failedCount = results.filter((r) => r.status === "fulfilled" && !r.value).length;
      if (failedCount > 0) {
        setError(`${failedCount} device(s) could not be opened (possibly in use by another tab or app).`);
      }
    } finally {
      setBusy(false);
    }
  }, [openPort, serial]);

    // Opens every device Chrome already allows, without the picker.
  const autoConnect = useCallback(async () => {
    if (!serial) return;
    try {
      const ports = (await serial.getPorts()).filter((p) => p.getInfo().usbVendorId === VENDOR);
      await Promise.allSettled(ports.map((p) => openPort(p)));
    } catch {
      // Nothing to connect yet.
    }
  }, [openPort, serial]);

  // Connect when the screen opens, and again whenever a device is plugged in.
  useEffect(() => {
    if (!serial) return;
    void autoConnect();
    const onPlug = () => void autoConnect();
    serial.addEventListener?.("connect", onPlug);
    return () => serial.removeEventListener?.("connect", onPlug);
  }, [autoConnect, serial]);

  const pairDevice = useCallback(async () => {
    if (!serial) {
      setError("Web Serial is not supported in this browser. Use Chrome or Edge.");
      return;
    }
    setError("");
    try {
      const port = await serial.requestPort({ filters: [{ usbVendorId: VENDOR }] });
      const ok = await openPort(port);
      if (!ok) {
        setError("Could not open the selected serial device. Close any other program using it.");
      }
    } catch (err) {
      if ((err as { name?: string }).name !== "NotFoundError") {
        setError("Failed to pair USB serial device.");
      }
    }
  }, [openPort, serial]);

  const disconnectAll = useCallback(() => {
    for (const c of connsRef.current) {
      c.stop = true;
      void c.reader?.cancel().catch(() => undefined);
    }
  }, []);

  const swapG1000Ports = useCallback(() => {
    const p1 = connsRef.current.find((c) => c.slotKey === "G1T-XFD-1");
    const p2 = connsRef.current.find((c) => c.slotKey === "G1T-XFD-2");
    if (!p1 && !p2) return;
    if (p1) p1.slotKey = "G1T-XFD-2";
    if (p2) p2.slotKey = "G1T-XFD-1";
    const s1 = slotsRef.current["G1T-XFD-1"] ?? emptySlot("DED5");
    const s2 = slotsRef.current["G1T-XFD-2"] ?? emptySlot("DED5");
    slotsRef.current = {
      ...slotsRef.current,
      "G1T-XFD-1": { ...s1, connected: Boolean(p2) },
      "G1T-XFD-2": { ...s2, connected: Boolean(p1) },
    };
    dirtySlotsRef.current = true;
  }, []);

  const runAutoLightTest = useCallback(async () => {
    if (autoTesting) return;
    setAutoTesting(true);
    const delay = (ms: number) => new Promise((r) => window.setTimeout(r, ms));
    try {
      // Turn lights/indicators ON across connected RX-capable panels
      sendToSlot("G1T-XFD-1", '{"Lights":100}');
      sendToSlot("G1T-XFD-2", '{"Lights":100}');
      sendToSlot("G1T-ADP", '{"AudioLights":100}');
      sendToSlot("G1T-ADP", '{"Value":[1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1]}');
      sendToSlot("BRK-FUS", '{"Value":"1111111111111111111111111111111111"}');
      sendToSlot("ELT-STD", '{"Status":"On"}');
      sendToSlot("ELT-STD", '{"Action":[1,1,150,0]}'); // ELT light pulse ON
      sendToSlot("SWP-172", '{"Lights":1}'); // switch panel TEST light on
      sendToSlot("CMP-STD", '{"angle":260}');
      await delay(1500);
      sendToSlot("ELT-STD", '{"Action":[1,2,500,500]}');
      sendToSlot("CMP-STD", '{"angle":520}');
      await delay(2500);
      // Reset / return to baseline
      sendToSlot("CMP-STD", '{"angle":0}');
      sendToSlot("ELT-STD", '{"Action":[0,1,150,0]}'); // ELT light pulse OFF
      sendToSlot("G1T-ADP", '{"AudioLights":20}');
      sendToSlot("G1T-XFD-1", '{"Lights":50}');
      sendToSlot("G1T-XFD-2", '{"Lights":50}');
      sendToSlot("SWP-172", '{"Lights":0}'); // switch panel TEST light off again
    } finally {
      setAutoTesting(false);
    }
  }, [autoTesting, sendToSlot]);

  // Clean up on unmount
  useEffect(() => {
    const litTimers = litTimersRef.current;
    return () => {
      disconnectAll();
      window.clearInterval(glideTimer.current);
      window.clearTimeout(trimFlashTimer.current);
      window.clearTimeout(servoTimer.current);
      window.clearTimeout(dimTimer.current);
      window.clearInterval(flapTimer.current);
      litTimers.forEach((t) => window.clearTimeout(t));
      litTimers.clear();
    };
  }, [disconnectAll]);

  const trimState: TrimState = {
    value: trimValue,
    sensitivity: levelToSensitivity(trimLevel),
    servo: servoNumber(trimValue),
    flash: trimFlash,
    handle: () => undefined,
    reset: glideTrimToZero,
    syncServo: () => {
      sentServo.current = undefined;
      queueServo(servoNumber(trimValueRef.current));
    },
  };

  const connectedCount = Object.values(slots).filter((s) => s.connected).length;

  return {
    supported: serial !== null,
    slots,
    connectedCount,
    stream,
    paused,
    setPaused,
    clearStream: () => setStream([]),
    busy,
    autoTesting,
    error,
    connectAll,
    pairDevice,
    disconnectAll,
    swapG1000Ports,
    sendToSlot,
    runAutoLightTest,
    trimState,
  };
}
