import { useEffect, useRef } from "react";
import { FLAP_GLIDE_MS, FLAP_STEP_MS, flapServoValue } from "./flapsServo";

// Moves the flaps servo indicator to the position the lever reports ("Retract", "Ten", "Twenty", "Full").
// send writes one line of text to the product (the same send the trim wheel uses).
export function useFlapsServo(
  position: string | undefined,
  connected: boolean,
  send: (text: string) => void,
) {
  const sendRef = useRef(send);
  useEffect(() => {
    sendRef.current = send;
  });
  const cur = useRef<number | undefined>(undefined);

  // When the product connects, say hello the way the Aeroworks software does.
  useEffect(() => {
    cur.current = undefined;
    if (connected) sendRef.current('{"Action":"Acquire"}\n');
  }, [connected]);

  // Whenever the lever reports a position, move the needle there (a short glide).
  useEffect(() => {
    if (!connected || !position) return;
    const target = flapServoValue(position);
    if (target === undefined) return;
    const start = cur.current;
    if (start === undefined || start === target) {
      cur.current = target;
      sendRef.current(`{"Value":${target}}\n`);
      return;
    }
    const steps = Math.max(1, Math.round(FLAP_GLIDE_MS / FLAP_STEP_MS));
    let i = 0;
    const timer = window.setInterval(() => {
      i += 1;
      const v = Math.round(start + ((target - start) * i) / steps);
      cur.current = v;
      sendRef.current(`{"Value":${v}}\n`);
      if (i >= steps) window.clearInterval(timer);
    }, FLAP_STEP_MS);
    return () => window.clearInterval(timer);
  }, [position, connected]);
}