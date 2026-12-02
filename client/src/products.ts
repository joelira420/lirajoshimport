// What each product looks like in the device tester, and which button number
// drives each part. A product is found by its USB vendor and product ID.

export type Tone = "green" | "red" | "amber";

export type Lamp = { label: string; button: number; tone: Tone };
export type SelectorPosition = { label: string; button: number; angle: number };

// A two-position switch: one button is held while it is ON, another while it is OFF.
export type SwitchDef = { label: string; on: number; off: number };
export type SwitchGroup = { title: string; switches: SwitchDef[] };
// A knob or lever that reports a level on an axis.
export type KnobDef = { label: string; axis: number };
// Serial products send named signals ("COM1_SW") instead of button numbers.
// A key is a push button that lights up while its signal is on.
export type KeyDef = { label: string; signal: string; tone?: "red" };
// A group of keys in two columns (null = an empty place). The caption goes under the group.
export type KeyGroup = { keys: (KeyDef | null)[]; caption?: string; columns?: 1 | 2 };
// A knob with an outer ring and an inner knob that turn (Left or Right) and a push button.
export type CapDef = { label: string; text: string; button: number; tone: "red" | "green" };
export type RingDef = { label: string; signal: string };
// A lever on an axis (throttle, mixture, ...). The handle color follows the usual
// cockpit colors. invert: true if the lever reads backwards on the real product.
export type LeverTone = "red" | "blue" | "grey" | "amber";
export type LeverDef = {
  label: string;
  axis: number;
  tone: LeverTone;
  invert?: boolean;
  ends?: [string, string]; // names for the top and the bottom of the lever
};
// One position of a stepped lever: the button that is held while the lever is there.
export type StepDef = { label: string; button: number };
// The G1000 layout: knobs and keys down both sides, a screen in the middle.
// "outer" and "inner" are the two rings of a dual knob; the push button is the knob pushed in.
export type AvPart =
  | { part: "volume"; knob: string; push: string; swap: string }
  | { part: "knob"; label: string; outer: string; inner?: string; push: { label: string; signal: string } }
  | { part: "keys"; keys: (KeyDef | null)[] }
  | { part: "range"; knob: string; push: string; up: string; right: string; down: string; left: string };

export type Section =
  | { kind: "lamps"; title: string; lamps: Lamp[] }
  | { kind: "selector"; title: string; positions: SelectorPosition[]; arc?: boolean }
  | { kind: "knobs"; title: string; knobs: KnobDef[] }
  | { kind: "levers"; title: string; levers: LeverDef[] }
  | { kind: "keys"; title: string; groups: KeyGroup[] }
  | { kind: "encoder"; title: string; outer: RingDef; inner: RingDef; push: RingDef }
  | { kind: "switches"; title: string; groups: SwitchGroup[] }
  | { kind: "avionics"; title: string; left: AvPart[]; right: AvPart[]; softkeys: KeyDef[] }
  | { kind: "caps"; title: string; caps: CapDef[] }
  | { kind: "stepped"; title: string; stepsLabel: string; steps: StepDef[]; levers: LeverDef[] }
  | { kind: "pulses"; title: string; lamps: Lamp[] }
  | { kind: "trim"; title: string; takeoff: [number, number] };

// wide: true gives the panel more room (for products with many parts).
export type ProductDef = { name: string; sections: Section[]; wide?: boolean | "xl" };

// Both fuel tank selectors (the panel one, FTS-PNL, and the pedestal one,
// FTS-STD) report the same USB ID and the same button numbers, so they share
// this one entry.
const FUEL_TANK_SELECT: ProductDef = {
  name: "Fuel Tank Sel",
  sections: [
    {
      kind: "lamps",
      title: "Fuel valve status",
      lamps: [
        { label: "PULSE", button: 0, tone: "amber" },
        { label: "ON", button: 1, tone: "green" },
        { label: "OFF", button: 2, tone: "red" },
      ],
    },
    {
      kind: "selector",
      title: "Tank selector",
      positions: [
        { label: "LEFT", button: 3, angle: -45 },
        { label: "BOTH", button: 4, angle: 0 },
        { label: "RIGHT", button: 5, angle: 45 },
      ],
    },
  ],
};

// Switch panel. Each switch uses two buttons (ON and OFF). Button 2 is not used.
// The four axes are the dimmers.
const SWITCH_PANEL: ProductDef = {
  name: "Switch Panel",
  wide: true,
  sections: [
    {
      kind: "knobs",
      title: "Dimmers",
      knobs: [
        { label: "SW/CB PANELS", axis: 0 },
        { label: "STBY IND", axis: 1 },
        { label: "PEDESTAL", axis: 2 },
        { label: "AVIONICS", axis: 3 },
      ],
    },
    {
      kind: "switches",
      title: "Switches",
      groups: [
        {
          title: "Power",
          switches: [
            { label: "Standby", off: 0, on: 1 },
            { label: "Master Battery", on: 3, off: 4 },
            { label: "Alternator", on: 5, off: 6 },
            { label: "Cabin Power", on: 25, off: 26 },
          ],
        },
        {
          title: "Lights",
          switches: [
            { label: "Beacon", on: 11, off: 12 },
            { label: "Land", on: 13, off: 14 },
            { label: "Taxi", on: 15, off: 16 },
            { label: "Nav", on: 17, off: 18 },
            { label: "Strobe", on: 19, off: 20 },
          ],
        },
        {
          title: "Avionics",
          switches: [
            { label: "Avionics Bus 1", on: 7, off: 8 },
            { label: "Avionics Bus 2", on: 9, off: 10 },
          ],
        },
        {
          title: "Systems",
          switches: [
            { label: "Fuel Pump", on: 21, off: 22 },
            { label: "Pitot Heat", on: 23, off: 24 },
          ],
        },
      ],
    },
  ],
};

// Quadrant with mixture, throttle and carb heat levers (CBH-VER, CBH-BOX).
const CARB_HEAT_QUADRANT: ProductDef = {
  name: "Carb Heat Quadrant",
  sections: [
    {
      kind: "levers",
      title: "Levers",
      levers: [
        { label: "MIXTURE", axis: 0, tone: "red" },
        { label: "THROTTLE", axis: 1, tone: "grey" },
        { label: "CARB HEAT", axis: 2, tone: "amber" },
      ],
    },
  ],
};

// Quadrant with mixture, prop and throttle levers (THR-VER and THR-BOX).
const PROP_QUADRANT: ProductDef = {
  name: "Throttle Quadrant",
  sections: [
    {
      kind: "levers",
      title: "Levers",
      levers: [
        { label: "MIXTURE", axis: 0, tone: "red" },
        { label: "PROP", axis: 1, tone: "blue" },
        { label: "THROTTLE", axis: 2, tone: "grey" },
      ],
    },
  ],
};
// Ignition (magneto) key switch. The five positions sit on a half circle, OFF on the
// left and START on the right, so the labels are drawn around the knob (arc: true).
const IGNITION_SWITCH: ProductDef = {
  name: "Ignition Switch",
  sections: [
    {
      kind: "selector",
      title: "Ignition switch",
      arc: true,
      positions: [
        { label: "OFF", button: 0, angle: -90 },
        { label: "RIGHT", button: 1, angle: -45 },
        { label: "LEFT", button: 2, angle: 0 },
        { label: "BOTH", button: 3, angle: 45 },
        { label: "START", button: 4, angle: 90 },
      ],
    },
  ],
};

// Audio panel (G1T-ADP), a serial product. Each key names the signal it sends.
const AUDIO_PANEL: ProductDef = {
  name: "Audio Panel",
  sections: [
    {
      kind: "keys",
      title: "Keys",
      groups: [
        {
          keys: [
            { label: "COM1 MIC", signal: "COM1_MIC_SW" },
            { label: "COM1", signal: "COM1_SW" },
            { label: "COM2 MIC", signal: "COM2_MIC_SW" },
            { label: "COM2", signal: "COM2_SW" },
            { label: "COM3 MIC", signal: "COM3_MIC_SW" },
            { label: "COM3", signal: "COM3_SW" },
            { label: "COM1/2", signal: "COM12_SW" },
            { label: "TEL", signal: "TEL_SW" },
            { label: "PA", signal: "PA_SW" },
            { label: "SPKR", signal: "SPKR_SW" },
            { label: "MKR MUTE", signal: "MKR_MUTE_SW" },
            { label: "HI SENS", signal: "HI_SENSE_SW" },
            { label: "DME", signal: "DME_SW" },
            { label: "NAV1", signal: "NAV1_SW" },
            { label: "ADF", signal: "ADF_SW" },
            { label: "NAV2", signal: "NAV2_SW" },
            { label: "AUX", signal: "AUX_SW" },
            null,
          ],
        },
        {
          keys: [
            { label: "MAN SQ", signal: "MAN_SQ_SWL" },
            { label: "PLAY", signal: "PLAY_SW" },
          ],
        },
        {
          keys: [
            { label: "PILOT", signal: "PILOT_SW" },
            { label: "COPLT", signal: "COPILOT_SW" },
          ],
          caption: "ICS ISOLATION",
        },
      ],
    },
    {
      kind: "encoder",
      title: "Volume / squelch",
      outer: { label: "OUTER", signal: "VOL_SQ" },
      inner: { label: "INNER", signal: "VOL_SQ1" },
      push: { label: "PUSH", signal: "VOL_SQ_EN" },
    },
    {
      kind: "keys",
      title: "Display",
      groups: [{ keys: [{ label: "DISPLAY BACKUP", signal: "DISPLAY_SW", tone: "red" }], columns: 1 }],
    },
  ],
};

// Primary/Multi Flight Display G-1000 (G1T-XFD), a serial product.
// Which ring of a dual knob is "outer" is a guess (the first-named one); swap them here if needed.
// PAN_DIR_A to D are the four directions of the range joystick (clockwise from the top is a guess).
const G1000_DISPLAY: ProductDef = {
  name: "Primary/Multi Flight Display G-1000",
  wide: "xl",
  sections: [
    {
      kind: "avionics",
      title: "G1000",
      left: [
        { part: "volume", knob: "NAV_VOL", push: "NAV_VOL_EN", swap: "NAV" },
        { part: "knob", label: "NAV", outer: "NAV1", inner: "NAV2", push: { label: "PUSH 1-2", signal: "NAV_EN" } },
        { part: "knob", label: "HDG", outer: "HDG", push: { label: "PUSH HDG SYNC", signal: "HDG_EN" } },
        {
          part: "keys",
          keys: [
            { label: "AP", signal: "AP" },
            { label: "FD", signal: "FD" },
            { label: "HDG", signal: "AP_HDG" },
            { label: "ALT", signal: "AP_ALT" },
            { label: "NAV", signal: "AP_NAV" },
            { label: "VNV", signal: "VNV" },
            { label: "APR", signal: "APR" },
            { label: "BC", signal: "BC" },
            { label: "VS", signal: "VS" },
            { label: "NOSE UP", signal: "NOSE_UP" },
            { label: "FLC", signal: "FLC" },
            { label: "NOSE DN", signal: "NOSE_DN" },
          ],
        },
        { part: "knob", label: "ALT", outer: "ALT", inner: "ALT2", push: { label: "SEL", signal: "ALT_EN" } },
      ],
      right: [
        { part: "volume", knob: "COM_VOL", push: "COM_VOL_EN", swap: "COM" },
        { part: "knob", label: "COM", outer: "COM1", inner: "COM2", push: { label: "PUSH 1-2", signal: "COM_EN" } },
        {
          part: "knob",
          label: "CRS • BARO",
          outer: "CRS_BARO",
          inner: "CRS_BARO2",
          push: { label: "PUSH CRS CTR", signal: "CRS_BARO_EN" },
        },
        {
          part: "range",
          knob: "PAN_ENC",
          push: "PAN_SW",
          up: "PAN_DIR_D",
          right: "PAN_DIR_C",
          down: "PAN_DIR_B",
          left: "PAN_DIR_A",
        },
        {
          part: "keys",
          keys: [
            { label: "D→", signal: "DIRECTTO" },
            { label: "MENU", signal: "MENU" },
            { label: "FPL", signal: "FPL" },
            { label: "PROC", signal: "PROC" },
            { label: "CLR", signal: "CLR" },
            { label: "ENT", signal: "ENT" },
          ],
        },
        { part: "knob", label: "FMS", outer: "FMS", inner: "FMS2", push: { label: "PUSH CRSR", signal: "FMS_EN" } },
      ],
      softkeys: [
        { label: "1", signal: "KEY1" },
        { label: "2", signal: "KEY2" },
        { label: "3", signal: "KEY3" },
        { label: "4", signal: "KEY4" },
        { label: "5", signal: "KEY5" },
        { label: "6", signal: "KEY6" },
        { label: "7", signal: "KEY7" },
        { label: "8", signal: "KEY8" },
        { label: "9", signal: "KEY9" },
        { label: "10", signal: "KEY10" },
        { label: "11", signal: "KEY11" },
        { label: "12", signal: "KEY12" },
      ],
    },
  ],
};

// Flaps Panel with Indicator (FLP-IND): a 4-position switch (buttons) and a servo indicator that
// follows it a moment later (axis 1). Buttons 4 and 5 pulse each time the switch moves one step.
// Steps run from the top position to the bottom one. At axis -1.00 the indicator is at FULL.
const FLAPS_PANEL: ProductDef = {
  name: "Flaps Panel with Indicator",
  sections: [
    {
      kind: "stepped",
      title: "Flaps",
      stepsLabel: "FLAPS SWITCH",
      steps: [
        { label: "UP", button: 3 },
        { label: "10°", button: 2 },
        { label: "20°", button: 1 },
        { label: "FULL", button: 0 },
      ],
      levers: [{ label: "SERVO INDICATOR", axis: 0, tone: "blue", ends: ["UP", "FULL"] }],
    },
    {
      kind: "pulses",
      title: "Step pulses",
      lamps: [
        { label: "TO FULL", button: 4, tone: "amber" },
        { label: "TO UP", button: 5, tone: "amber" },
      ],
    },
  ],
};

// Trim Wheel with Indicator (TRW-IND), a serial product. The wheel sends {"Direction":"Up"|"Down"}
// and {"Sensitivity":"High"|"Low"}. The value it builds up is worked out in useTrimWheel.ts.
// takeoff is the green T.O. band on the rail (a guess: -2 to +2).
const TRIM_WHEEL: ProductDef = {
  name: "Trim Wheel with Indicator",
  sections: [{ kind: "trim", title: "Trim", takeoff: [-2, 2] }],
};

// Parking Brake (PBK-PUL): a gamepad with two buttons. Button 0 = engage, button 1 = disengage.
const PARKING_BRAKE: ProductDef = {
  name: "Parking Brake",
  sections: [
    {
      kind: "caps",
      title: "Parking brake",
      caps: [
        { label: "ENGAGED", text: "BRAKE", button: 0, tone: "red" },
        { label: "DISENGAGE", text: "BRAKE", button: 1, tone: "green" },
      ],
    },
  ],
};


// Key = "VENDOR:PRODUCT" in capital letters.
export const PRODUCTS: Record<string, ProductDef> = {
  "371D:DEC4": FUEL_TANK_SELECT,
  "371D:DECD": SWITCH_PANEL,
  "371D:DEC7": CARB_HEAT_QUADRANT,
  "371D:DEC8": PROP_QUADRANT, // THR-VER
  "371D:DED1": CARB_HEAT_QUADRANT, // CBH-BOX
  "371D:DED2": PROP_QUADRANT, // THR-BOX
  "371D:DEBC": IGNITION_SWITCH, // SRS-STD
  "371D:DED6": AUDIO_PANEL, // G1T-ADP (serial)
  "371D:DED5": G1000_DISPLAY, // G1T-XFD (serial)
  "371D:DEC3": PARKING_BRAKE, // PBK-PUL
  "371D:DED0": FLAPS_PANEL, // FLP-IND
  "371D:DECF": TRIM_WHEEL, // TRW-IND (serial)
};

export type PadInfo = { name: string; vid: string; pid: string; key: string };

// Chrome describes a game controller like this:
//   "Fuel Tank Sel (Vendor: 371d Product: dec4)"
// This pulls the name and the two IDs out of that text.
export function parsePadId(id: string): PadInfo | null {
  const m = /^(.*?)\s*\(Vendor:\s*([0-9a-f]{4})\s+Product:\s*([0-9a-f]{4})\)\s*$/i.exec(id);
  if (!m) return null;
  const vid = m[2].toUpperCase();
  const pid = m[3].toUpperCase();
  return { name: m[1].trim(), vid, pid, key: `${vid}:${pid}` };
}