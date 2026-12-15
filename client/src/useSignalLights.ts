import { useCallback, useEffect, useRef, useState } from "react";
import type { DeviceEvent } from "./useSerialDevice";

// How a signal is lit right now: "on" for a button, "left" or "right" for a knob.
export type Lit = "on" | "left" | "right";

// Turns the messages of a serial product into lights.
//  - "On" lights a signal and "Off" puts it out.
//  - A signal that has never sent "Off" would stay lit forever, so it only flashes.
//  - "Left" and "Right" (knobs) flash briefly.
export function useSignalLights() {
  const [lit, setLit] = useState<Record<string, Lit | undefined>>({});
  const timers = useRef(new Map<string, number>());
  const sawOff = useRef(new Set<string>());

  useEffect(() => {
    const t = timers.current;
    return () => {
      t.forEach((id) => window.clearTimeout(id));
      t.clear();
    };
  }, []);

  const handle = useCallback((e: DeviceEvent) => {
    const set = (value: Lit | undefined, autoOffMs?: number) => {
      const old = timers.current.get(e.name);
      if (old !== undefined) window.clearTimeout(old);
      timers.current.delete(e.name);
      setLit((l) => ({ ...l, [e.name]: value }));
      if (value && autoOffMs) {
        timers.current.set(
          e.name,
          window.setTimeout(() => setLit((l) => ({ ...l, [e.name]: undefined })), autoOffMs),
        );
      }
    };

    if (e.state === "Off") {
      sawOff.current.add(e.name);
      set(undefined);
    } else if (e.state === "On") {
      set("on", sawOff.current.has(e.name) ? undefined : 700);
    } else if (e.state === "Left") {
      set("left", 350);
    } else if (e.state === "Right") {
      set("right", 350);
    } else {
      set("on", 350);
    }
  }, []);

  return { lit, handle };
}
