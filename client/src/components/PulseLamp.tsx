import { useEffect, useRef, useState } from "react";
import type { Tone } from "../products";
import LampButton from "./LampButton";

type Props = {
  label: string;
  tone: Tone;
  active: boolean; // true while the product reports this button pressed
  holdMs?: number; // how long to stay lit after the pulse ends
};

// A lamp for buttons that only pulse. It stays lit a little after the pulse so it can be seen.
export default function PulseLamp({ label, tone, active, holdMs = 700 }: Props) {
  const [held, setHeld] = useState(false);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => {
    if (active) {
      window.clearTimeout(timer.current);
      setHeld(true);
      return;
    }
    timer.current = window.setTimeout(() => setHeld(false), holdMs);
    return () => window.clearTimeout(timer.current);
  }, [active, holdMs]);

  return <LampButton label={label} tone={tone} on={active || held} />;
}