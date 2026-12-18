// Flaps panel servo indicator (copied from the Aeroworks software, FLP_STD.cs).
// The servo is told where to go with {"Value": N}. N = raw value + calibration offset.
export const FLAP_RAW = { retract: 925, ten: 870, twenty: 800, full: 715 };

// The Aeroworks software saves a calibration offset (-200..+200) for each position on its PC.
// If the needle does not land on the printed marks, put those offsets here.
export const FLAP_OFFSETS = { retract: 0, ten: 0, twenty: 0, full: 0 };

export const FLAP_GLIDE_MS = 400; // how long the needle takes to travel between positions
export const FLAP_STEP_MS = 30; // one servo message every 30 ms while it travels

type FlapKey = keyof typeof FLAP_RAW;

function keyFor(pos: string): FlapKey | null {
  const k = pos.trim().toLowerCase();
  return k in FLAP_RAW ? (k as FlapKey) : null;
}

// The servo number for a position name ("Retract", "Ten", "Twenty", "Full").
export function flapServoValue(pos: string): number | undefined {
  const k = keyFor(pos);
  return k ? FLAP_RAW[k] + FLAP_OFFSETS[k] : undefined;
}

// -1 (Full) .. +1 (Up) for the on-screen indicator bar.
export function flapServoNorm(pos: string): number | undefined {
  const v = flapServoValue(pos);
  if (v === undefined) return undefined;
  const lo = FLAP_RAW.full + FLAP_OFFSETS.full;
  const hi = FLAP_RAW.retract + FLAP_OFFSETS.retract;
  return ((v - lo) / (hi - lo)) * 2 - 1;
}