// Packaging checklists, one per WIP code (the code in brackets on each page of
// the Packaging Checklist PDF). Packaging is only a final look: condition,
// alignment and how the parts feel. The functional tests (tester input, axis
// readings) are done earlier at FTC and Clearing, so they are not repeated here.
//
// HOW TO EDIT
// - Fix wording: change the text between the quotes.
// - Change what is checked (add, remove or reorder an item): also raise that
//   product's version number (the 1 after its name).
// - Item numbers are automatic: they count 1, 2, 3 ... through the groups.
// - Each product is written out in full on purpose, so editing one never
//   changes another.

import { checklist } from "./checklists";
import type { Checklist } from "./checklists";

// Lines that repeat on many pages. Using one name here only saves typing; each
// product still has its own list of groups below.
const P = "Pristine condition (no scratches, dents, blemish, discoloration)";
const ALIGN = "Panel and box are properly aligned";
const HEAT = "Heat inserts are flushed correctly and complete";
const DECAL1 = "Text and logos (decals) are clear";
const DECAL2 = "Text and logo decals are clear";
const FAST1 = "Fasteners complete; no scratches, dents, blemish, discoloration";
const FAST2 = "Fasteners complete and free from scratches, dents, blemishes, discoloration";
const KEY = "Key inserts and removes smoothly, provides tactile feedback at each position, and spring-returns from START to BOTH properly.";
const ROCKER = "Rocker housing: no scratches, dents, blemishes, discoloration; aligned properly";
const QT = "Actuates within quality tolerance (smooth movement; no bumps; knob secured, no detachments)";
const QT_CBH = "Actuates within quality tolerance (smooth, no bumps; knob secured, no detachment)";
const QT_CBH_MIX = "Actuates within quality tolerance (smooth movement; no bumps; knob secured, no detachment)";
const FRIC = "Secure friction guide";
const THR_RES = "Adjustable resistance via friction cap; throttle bushing intact";
const SMOOTH = "Actuates smoothly without play, wobble, or stiffness.";
const SMOOTH_NP = "Actuates smoothly without play, wobble, or stiffness";
const SILICONE = "Silicone buttons: no scratches, dents, blemishes, discoloration";
const MOLDED = "Molded knobs: no scratches, dents, blemishes, discoloration";

const ALL: Checklist[] = [
  checklist("IGP-152", "Lighted Fuse Ignition Panel", 1, [
    ["3D PRINTED BOX (3DP)", P, ALIGN, HEAT],
    ["BLACK PANEL BOARD (BPB)", P, DECAL1, FAST1],
    ["KEYSWITCH", P, KEY],
    ["ROCKER AND TOGGLE SWITCHES", P, ROCKER],
    ["LIGHTED FUSE BUTTONS", P],
  ]),

  checklist("THR-BOX", "Throttle Box", 1, [
    ["3D PRINTED BOX (3DP)", P, ALIGN, HEAT],
    ["BLACK PANEL BOARD (BPB)", P, DECAL1, FAST1],
    ["3D MOLDED KNOBS, SILVER KNOBS, FRICTION CAP", P, "Aligned silver knobs"],
    ["THROTTLE", THR_RES, QT, FRIC],
    ["PROP", QT, FRIC],
    ["MIXTURE", QT, FRIC],
  ]),

  checklist("CBH-BOX", "Carb Heat Throttle Quadrant", 1, [
    ["3D PRINTED BOX (3DP)", P, ALIGN, HEAT],
    ["BLACK PANEL BOARD (BPB)", P, DECAL1, FAST1],
    ["3D MOLDED KNOBS, SILVER KNOBS, FRICTION CAP", P, "Aligned silver knobs"],
    ["CARB HEAT", "Knob does not rotate and is aligned properly", QT_CBH, FRIC],
    ["THROTTLE", THR_RES, QT, FRIC],
    ["MIXTURE", QT_CBH_MIX, FRIC],
  ]),

  checklist("CBH-VER", "Carb Heat Vernier Throttle Quadrant", 1, [
    ["3D PRINTED BOX (3DP)", P, ALIGN, HEAT],
    ["BLACK PANEL BOARD (BPB)", P, DECAL1, FAST1],
    ["3D MOLDED KNOBS, SILVER KNOBS, FRICTION CAP", P, "Aligned silver knobs"],
    ["CARB HEAT", "Knob does not rotate and is aligned properly", QT_CBH, FRIC],
    ["THROTTLE", THR_RES, QT, FRIC],
    ["MIXTURE", QT_CBH_MIX, FRIC],
  ]),

  checklist("THR-VER", "TPM Vernier Throttle Box", 1, [
    ["3D PRINTED BOX (3DP)", P, ALIGN, HEAT],
    ["BLACK PANEL BOARD (BPB)", P, DECAL1, FAST1],
    ["3D MOLDED KNOBS, SILVER KNOBS, FRICTION CAP", P, "Aligned silver knobs"],
    ["THROTTLE", THR_RES, QT, FRIC],
    ["PROP", QT, FRIC],
    ["MIXTURE", QT, FRIC],
  ]),

  checklist("FTS-PNL", "Fuel Tank Select", 1, [
    ["3D PRINTED BOX (3DP)", P, ALIGN, HEAT],
    ["BLACK PANEL BOARD (BPB)", P, DECAL1, FAST1],
    ["3D MOLDED KNOBS", P],
    ["FUEL SELECTOR", SMOOTH, "Holds onto position properly when nudged to each direction"],
    ["FUEL SHUT OFF", SMOOTH],
  ]),

  checklist("FTS-STD", "Pedestal Type Fuel Tank Select", 1, [
    ["3D PRINTED BOX (3DP)", P, ALIGN, HEAT],
    ["BLACK PANEL BOARD (BPB)", P, DECAL1, FAST1,
      "Pedestal light intact to top panel; no scratches, dents, blemish, discoloration"],
    ["3D MOLDED KNOBS", P],
    ["FUEL SELECTOR", SMOOTH_NP, "Holds onto position properly when nudged to each direction"],
    ["FUEL SHUT OFF", SMOOTH_NP],
  ]),

  checklist("PBK-PUL", "Parking Brake", 1, [
    ["3D PRINTED BOX (3DP)", P, ALIGN, HEAT],
    ["BLACK PANEL BOARD (BPB)", P, DECAL1, FAST1],
    ["3D MOLDED KNOBS", P],
    ["PARKING BRAKE",
      "Engage and disengage works properly (knob secured; no detachment)",
      "Holds onto position properly when nudged to a different direction"],
  ]),

  checklist("SWP-172", "Switch Panel", 1, [
    ["3D PRINTED BOX (3DP)", P, ALIGN, HEAT,
      "Fasteners complete and free from scratches, dents, blemishes, discoloration",
      "Magnets complete and free from scratches, dents, blemishes, discoloration"],
    ["METAL PANEL BOARD (MPB)", P, DECAL2],
    ["RETRACTABLE TOGGLE SWITCH AND GREEN LED", P],
    ["ROCKER AND TOGGLE SWITCHES", P, ROCKER, "Actuates properly with a tactile feedback"],
    ["POTENTIOMETER KNOBS", P, "Knob rotation is smooth and matches decal direction for dimming"],
  ]),

  checklist("BRK-FUS", "Lighted Fuse Breaker Panel", 1, [
    ["3D PRINTED BOX (3DP)", P, ALIGN, HEAT],
    ["BLACK PANEL BOARD (BPB)", P, DECAL2, FAST2],
    ["KEYSWITCH", P, KEY,
      "Key orientation is correct, aligned to decals, and shows correct inputs on the tester"],
    ["ALTERNATE STATIC AIR", P, "Actuates properly with tactile feedback with push/pull of the knob."],
    ["LIGHTED FUSE BUTTONS", P],
    ["AUDIO BOARD", "Attached under the magneto"],
  ]),

  checklist("TRW-IND", "Trim Wheel with Indicator", 1, [
    ["3D PRINTED BOX (3DP)", P, ALIGN, HEAT],
    ["BLACK PANEL BOARD (BPB)", P, DECAL2, FAST2],
    ["TRIM WHEEL, INDICATOR, AND SENSITIVITY KNOB", P,
      "Trim wheel actuates smoothly without play, wobble, or stiffness.",
      "Sensitivity knob gives tactile feedback when rotated and pressed"],
  ]),

  checklist("FLP-IND", "Flaps Panel with Indicator", 1, [
    ["3D PRINTED BOX (3DP)", P, ALIGN, HEAT],
    ["BLACK PANEL BOARD (BPB)", P, DECAL2, FAST2],
    ["MOLDED KNOB AND INDICATOR", P, "Knob and shaft intact; actuation firm and within tolerance."],
  ]),

  checklist("ELT-STD", "ELT Switch", 1, [
    ["3D PRINTED BOX (3DP)", P, ALIGN, HEAT],
    ["BLACK PANEL BOARD (BPB) AND ANNULAR", P, DECAL2, FAST2,
      "Annular: no scratches, dents, blemishes, discoloration; installed correctly"],
    ["LED & ROCKER SWITCH", P, "Actuates with a tactile feedback and light blinks if turned on."],
  ]),

  checklist("HBM-STD", "Hobbs Meter", 1, [
    ["3D PRINTED BOX (3DP)", P, ALIGN, HEAT],
    ["METAL PANEL BOARD (MPB)", P, DECAL2, FAST2],
    ["HOBBS METER",
      "Hobbs meter clear glass and in pristine condition (no scratches, dents, blemish, discoloration)"],
  ]),

  checklist("G1T-XFD", "Primary/Multi Flight Display", 1, [
    ["G1000 CASING", P, DECAL2, FAST2, SILICONE, MOLDED],
    ["LCD",
      "Intact screen protector film, no bleed and no burn, and in pristine condition (no scratches, dents, blemish, discoloration)"],
    ["ENCODERS (SINGLE AND DUAL ENCODERS)",
      "Provides distinct tactile detents with consistent rotational resistance."],
    ["JOYSTICK (RANGE/PAN ENCODER)",
      "Provides tactile feedback and correct deflection in all four directions (up, down, left, right) and center-press."],
    ["SOFTKEYS", "Provides tactile feedback when pressed"],
  ]),

  checklist("G1T-ADP", "Audio Panel", 1, [
    ["AUDIO PANEL CASING", P, DECAL2, FAST2, SILICONE, MOLDED,
      "Red Button: no scratches, dents, blemishes, discoloration"],
    ["ENCODER (DUAL ENCODER)", "Provides tactile feedback when rotated and pressed"],
    ["SOFTKEYS AND RED BUTTON", "Provides tactile feedback when pressed"],
  ]),

  checklist("MIP-172", "Multi-Instrument Panel", 1, [
    ["3D PRINTED BOX (3DP)", P, ALIGN, HEAT,
      "I/O shield and ports are aligned with the box; secured with no detachment or movement"],
    ["METAL PANEL BOARD (MPB)", P, DECAL2, FAST2],
    ["LCD",
      "No bleed and no burn, and in pristine condition (no scratches, dents, blemish, discoloration)"],
    ["MOLDED BEZELS AND KNOBS", P, "Encoder rotation smooth; tactile feedback on press only."],
  ]),

  checklist("CMP-STD", "Compass", 1, [
    ["COMPASS CASING", P, HEAT],
    ["METAL PANEL BOARD (MPB)", P, DECAL2,
      "Acrylic glass: no scratches, dents, blemishes, discoloration; indicator in the middle"],
    ["COMPASS BODY & STICKER", P],
  ]),

  checklist("SRS-STD", "Spring Return Key Switch", 1, [
    ["3D PRINTED BOX (3DP)", P, ALIGN, HEAT],
    ["BLACK PANEL BOARD (BPB)", P, DECAL2, FAST2],
    ["KEYSWITCH", P, KEY],
  ]),
];

const byWipCode = new Map(ALL.map((c) => [c.wipCode, c]));

// Returns undefined when this WIP code has no Packaging checklist.
export function getPackagingChecklist(wipCode: string): Checklist | undefined {
  return byWipCode.get(wipCode.trim().toUpperCase());
}

export function listPackagingChecklists(): { wipCode: string; name: string; items: number }[] {
  return ALL.map((c) => ({
    wipCode: c.wipCode,
    name: c.name,
    items: c.groups.reduce((sum, g) => sum + g.items.length, 0),
  }));
}