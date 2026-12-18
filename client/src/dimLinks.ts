// Switch panel knob -> brightness command sent back to the SWITCH PANEL itself.
// This copies what the Aeroworks software does (SWP_172.cs):
//   X knob -> {"Maxlight1": 0..100}
//   Y knob -> {"Maxlight2": 0..100}
//   Z knob -> {"Maxlight4": 0..100}
//   W knob -> nothing is sent to the panel
// The raw knob range is 0..4095 (the software maps 0..4095 to 0..100).
export type DimLink = {
  from: "X" | "Y" | "Z" | "W";
  to: string;
  key: string;
  rawMin: number;
  rawMax: number;
  invert: boolean;
  outMin: number;
  outMax: number;
};

export const DIM_SEND_EVERY_MS = 60; // do not flood the port

export const DIM_LINKS: DimLink[] = [
  { from: "X", to: "SWP-172", key: "Maxlight1", rawMin: 0, rawMax: 4095, invert: false, outMin: 0, outMax: 100 },
  { from: "Y", to: "SWP-172", key: "Maxlight2", rawMin: 0, rawMax: 4095, invert: false, outMin: 0, outMax: 100 },
  { from: "Z", to: "SWP-172", key: "Maxlight4", rawMin: 0, rawMax: 4095, invert: false, outMin: 0, outMax: 100 },
];

export function dimLevel(link: DimLink, raw: number): number {
  const span = link.rawMax - link.rawMin || 1;
  const t = Math.max(0, Math.min(1, (raw - link.rawMin) / span));
  const u = link.invert ? 1 - t : t;
  return Math.round(link.outMin + u * (link.outMax - link.outMin));
}