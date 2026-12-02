export type HotspotPos = {
  cx: number; // percentage from left (0..100)
  cy: number; // percentage from top (0..100)
};

export type FfsComponentMeta = {
  slotKey: string;
  shortCode: string;
  name: string;
  pid: string;
  hasRx: boolean;
  hotspot: HotspotPos;
};

// Coordinates calibrated to client/src/assets/cockpit-ffs.jpg
export const FFS_COMPONENT_META: FfsComponentMeta[] = [
  { slotKey: "CMP-STD", shortCode: "CMP", name: "Compass", pid: "DED8", hasRx: true, hotspot: { cx: 50, cy: 15.5 } },
  { slotKey: "HBM-STD", shortCode: "HBM", name: "Hobbs Meter", pid: "DED4", hasRx: false, hotspot: { cx: 81, cy: 24 } },
  { slotKey: "ELT-STD", shortCode: "ELT", name: "ELT Switch", pid: "DED3", hasRx: true, hotspot: { cx: 76, cy: 29.5 } },
  { slotKey: "G1T-XFD-1", shortCode: "G1K1", name: "G1000 1 (PFD)", pid: "DED5", hasRx: true, hotspot: { cx: 35, cy: 29 } },
  { slotKey: "G1T-ADP", shortCode: "ADP", name: "Audio Panel", pid: "DED6", hasRx: true, hotspot: { cx: 49, cy: 29 } },
  { slotKey: "G1T-XFD-2", shortCode: "G1K2", name: "G1000 2 (MFD)", pid: "DED5", hasRx: true, hotspot: { cx: 63, cy: 29 } },
  { slotKey: "SWP-172", shortCode: "SWP", name: "Switch Panel", pid: "DECD", hasRx: false, hotspot: { cx: 19, cy: 33.5 } },
  { slotKey: "YOK-STD", shortCode: "YOK", name: "Yoke", pid: "DECB", hasRx: false, hotspot: { cx: 35, cy: 40 } },
  { slotKey: "MIP-172", shortCode: "MIP", name: "Multi-Instrument Panel", pid: "DED7", hasRx: false, hotspot: { cx: 56, cy: 39 } },
  { slotKey: "BRK-FUS", shortCode: "BRK", name: "Circuit Breaker Panel", pid: "DECE", hasRx: true, hotspot: { cx: 28, cy: 46 } },
  { slotKey: "THR-172", shortCode: "THR", name: "Throttle Box", pid: "DEC7", hasRx: false, hotspot: { cx: 53, cy: 45.5 } },
  { slotKey: "FLP-IND", shortCode: "FLP", name: "Flaps Panel", pid: "DED0", hasRx: true, hotspot: { cx: 66, cy: 46 } },
  { slotKey: "PBK-PUL", shortCode: "PBK", name: "Parking Brake", pid: "DEC3", hasRx: false, hotspot: { cx: 35, cy: 52.5 } },
  { slotKey: "TRW-IND", shortCode: "TRW", name: "Trim Wheel", pid: "DECF", hasRx: true, hotspot: { cx: 56, cy: 58 } },
  { slotKey: "RUD-STD", shortCode: "RUD", name: "Rudder Pedals", pid: "DECC", hasRx: false, hotspot: { cx: 34, cy: 69 } },
  { slotKey: "FTS-STD", shortCode: "FTS", name: "Fuel Tank Selector", pid: "DEC4", hasRx: false, hotspot: { cx: 56, cy: 69 } },
];

export const PID_TO_SLOTS: Record<string, string[]> = {
  DED3: ["ELT-STD"],
  DED4: ["HBM-STD"],
  DEC3: ["PBK-PUL"],
  DEC4: ["FTS-STD"],
  DEC7: ["THR-172"],
  DECD: ["SWP-172"],
  DECF: ["TRW-IND"],
  DED6: ["G1T-ADP"],
  DED5: ["G1T-XFD-1", "G1T-XFD-2"],
  DECC: ["RUD-STD"],
  DECB: ["YOK-STD"],
  DED0: ["FLP-IND"],
  DED7: ["MIP-172"],
  DED8: ["CMP-STD"],
  DECE: ["BRK-FUS"],
};

export function metaForSlot(slotKey: string): FfsComponentMeta | undefined {
  return FFS_COMPONENT_META.find((m) => m.slotKey === slotKey);
}
