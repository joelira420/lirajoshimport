// Canonical FFS cockpit component definitions, USB PIDs, WIP code mappings,
// and FFS Testing checklists.

export type FfsComponentDef = {
  slotKey: string;
  shortCode: string;
  name: string;
  wipCodes: string[]; // WIP codes from TRAY WIP that map to this slot
  pid: string; // 4-hex USB Product ID (VID is always 371D)
  hasRx: boolean;
  checklistSummary: string;
  items: { no: number; text: string }[];
};

function makeItems(texts: string[]): { no: number; text: string }[] {
  return texts.map((text, idx) => ({ no: idx + 1, text }));
}

export const FFS_COMPONENTS: FfsComponentDef[] = [
  {
    slotKey: "ELT-STD",
    shortCode: "ELT",
    name: "ELT Switch",
    wipCodes: ["ELT-STD"],
    pid: "DED3",
    hasRx: true,
    checklistSummary:
      "Turn on the unit to check sound tone and light emission. Verify sound and light indicators trigger during crash simulation mode, confirm all switches and plastic fittings are secure, inspect static and moving components, and perform a final visual check.",
    items: makeItems([
      "Turn on the unit to check sound tone and light emission",
      "Verify sound and light indicators trigger during crash simulation mode",
      "Confirm all switches and plastic fittings are secure",
      "Inspect static and moving components and perform a final visual check",
    ]),
  },
  {
    slotKey: "HBM-STD",
    shortCode: "HBM",
    name: "Hobbs Meter",
    wipCodes: ["HBM-STD"],
    pid: "DED4",
    hasRx: false,
    checklistSummary:
      "Inspect Hobbs meter glass and casing, verify ticking and status ON/OFF response, confirm fasteners and plastic components are secure, and perform a visual check.",
    items: makeItems([
      "Inspect Hobbs meter clear glass and casing for scratches or damage",
      "Verify Hobbs meter ticks when ON and stops when OFF (status reflects in stream)",
      "Confirm fasteners and plastic components are secure and perform visual check",
    ]),
  },
  {
    slotKey: "PBK-PUL",
    shortCode: "PBK",
    name: "Parking Brake",
    wipCodes: ["PBK-PUL"],
    pid: "DEC3",
    hasRx: false,
    checklistSummary:
      "Pull lever to engage and push to disengage, confirming smooth and free mechanical actuation. Verify all switches, plastic fittings, and mounting hardware are firmly secured, and complete a visual inspection.",
    items: makeItems([
      "Pull lever to engage and push to disengage, confirming smooth and free mechanical actuation",
      "Verify Parking Brake On / Off serial signals reflect accurately",
      "Verify all switches, plastic fittings, and mounting hardware are firmly secured",
      "Complete a visual inspection",
    ]),
  },
  {
    slotKey: "FTS-STD",
    shortCode: "FTS",
    name: "Fuel Tank Selector",
    wipCodes: ["FTS-STD", "FTS-PNL"],
    pid: "DEC4",
    hasRx: false,
    checklistSummary:
      "Select LEFT, BOTH, and RIGHT fuel tanks and verify signal response. Test Fuel Shut Off valve operation. Check switch mechanical actuation, ensure all plastic parts and switches are secure, and complete a visual check.",
    items: makeItems([
      "Select LEFT, BOTH, and RIGHT fuel tanks and verify signal response",
      "Test Fuel Shut Off valve operation (On / Off)",
      "Check switch mechanical actuation and ensure all plastic parts and switches are secure",
      "Complete a visual check",
    ]),
  },
  {
    slotKey: "THR-172",
    shortCode: "THR",
    name: "Throttle Box",
    wipCodes: ["THR-172", "THR-FFS", "THR-BOX", "THR-VER"],
    pid: "DEC7",
    hasRx: false,
    checklistSummary:
      "Test Throttle linear response from MIN to MAX while checking friction lock tension. Verify Mixture control linear sweep from MIN to MAX via push/pull and rotation mechanisms. Perform mechanical actuation, inspect static and moving parts, ensure switches and plastic components are secure, and complete a final visual check.",
    items: makeItems([
      "Test Throttle (X) linear response from MIN to MAX while checking friction lock tension",
      "Verify Mixture (Y) linear sweep from MIN to MAX via push/pull and rotation mechanisms",
      "Perform mechanical actuation and inspect static and moving parts",
      "Ensure switches and plastic components are secure and complete a final visual check",
    ]),
  },
  {
    slotKey: "SWP-172",
    shortCode: "SWP",
    name: "Switch Panel",
    wipCodes: ["SWP-172"],
    pid: "DECD",
    hasRx: false,
    checklistSummary:
      "Verify power systems by checking STBY BATTERY (Switch to ARM—PFD lights up; Switch to TEST—LED lights up) and testing the MASTER SWITCH combinations (ON both thru Alternator, OFF both thru Battery, Alternator only, Battery only). Check linear dimming response from MIN to MAX across SW/CB, STBY, PEDESTAL, AVN, MIP, and G1T-XFD/ADP channels. Verify operational response for Beacon (switch to outside view), Landing, Taxi, Navigation, and Strobe lights, as well as Fuel Pump, Pitot Heat, and Cabin Heat controls. Confirm all switches and plastic parts are secure and complete a visual check.",
    items: makeItems([
      "Verify STBY BATTERY (ARM — PFD lights up; TEST — LED lights up)",
      "Test MASTER SWITCH combinations (both ON, both OFF, Alternator only, Battery only)",
      "Check linear dimming response MIN to MAX across SW/CB, STBY, PEDESTAL, AVN, MIP, and G1T-XFD/ADP",
      "Verify Beacon, Landing, Taxi, Navigation, and Strobe lights plus Fuel Pump, Pitot Heat, and Cabin Heat",
      "Confirm all switches and plastic parts are secure and complete a visual check",
    ]),
  },
  {
    slotKey: "TRW-IND",
    shortCode: "TRW",
    name: "Trim Wheel",
    wipCodes: ["TRW-IND"],
    pid: "DECF",
    hasRx: true,
    checklistSummary:
      "Verify trim indicator motion (NOSE UP moves indicator down; NOSE DOWN moves indicator up) and confirm indicator resets correctly to Take-off setting. Check trim sensitivity adjustments in software. Inspect wheel mechanical stability for excessive shakiness, check that all switches and plastic parts are securely installed, and perform a visual check.",
    items: makeItems([
      "Verify trim indicator motion (NOSE UP moves down; NOSE DOWN moves up) and resets to Take-off setting",
      "Check trim sensitivity adjustments (High / Low) in software",
      "Inspect wheel mechanical stability for excessive shakiness",
      "Check that all switches and plastic parts are securely installed and perform visual check",
    ]),
  },
  {
    slotKey: "G1T-ADP",
    shortCode: "ADP",
    name: "Audio Panel",
    wipCodes: ["G1T-ADP"],
    pid: "DED6",
    hasRx: true,
    checklistSummary:
      "Verify that all buttons click freely, and check that all switches and plastic parts are firmly mounted and not loose. Check text print legibility, test illuminated LED buttons and indicators, and complete an overall visual inspection.",
    items: makeItems([
      "Verify that all pushbuttons and rotary encoders click and turn freely",
      "Check that all switches and plastic parts are firmly mounted and not loose",
      "Check text print legibility and test illuminated LED buttons / AudioLights",
      "Complete an overall visual inspection",
    ]),
  },
  {
    slotKey: "G1T-XFD-1",
    shortCode: "G1K1",
    name: "G1000 1 (PFD)",
    wipCodes: ["G1T-XFD"],
    pid: "DED5",
    hasRx: true,
    checklistSummary:
      "Check the PFD and MFD displays for screen damage or scratches. Ensure all pushbuttons move freely without sticking and feel secure. Confirm switches and plastic components are fully installed, verify panel prints and labeling clarity, perform a complete visual inspection, and test LED buttons and backlighting.",
    items: makeItems([
      "Check PFD display for screen damage, scratches, bleed, or burn",
      "Ensure all pushbuttons, softkeys, encoders, and range joystick move freely without sticking",
      "Confirm switches and plastic components are fully installed and panel prints/labels are clear",
      "Test backlighting (Lights) and complete visual inspection",
    ]),
  },
  {
    slotKey: "G1T-XFD-2",
    shortCode: "G1K2",
    name: "G1000 2 (MFD)",
    wipCodes: ["G1T-XFD"],
    pid: "DED5",
    hasRx: true,
    checklistSummary:
      "Check the PFD and MFD displays for screen damage or scratches. Ensure all pushbuttons move freely without sticking and feel secure. Confirm switches and plastic components are fully installed, verify panel prints and labeling clarity, perform a complete visual inspection, and test LED buttons and backlighting.",
    items: makeItems([
      "Check MFD display for screen damage, scratches, bleed, or burn",
      "Ensure all pushbuttons, softkeys, encoders, and range joystick move freely without sticking",
      "Confirm switches and plastic components are fully installed and panel prints/labels are clear",
      "Test backlighting (Lights) and complete visual inspection",
    ]),
  },
  {
    slotKey: "RUD-STD",
    shortCode: "RUD",
    name: "Rudder Pedals",
    wipCodes: ["RUD-STD"],
    pid: "DECC",
    hasRx: false,
    checklistSummary:
      "Check Left and Right Toe Brake travel (MIN/MAX/linear) and perform software calibration. Test Rudder travel (MIN/MAX/linear), confirm free and secure movement without operational noise, and check Yaw Potentiometer readings. Inspect Left and Right Toe Brake HES glue connections, verify mechanical actuation and bracket upgrades, check static/moving parts, ensure switches and plastic components are secure, and complete a visual check.",
    items: makeItems([
      "Check Left (X) and Right (Z) Toe Brake travel MIN/MAX/linear and perform calibration",
      "Test Rudder (Y) travel MIN/MAX/linear, free movement without noise, and Yaw Potentiometer readings",
      "Inspect Left & Right Toe Brake HES glue connections, mechanical actuation, and bracket upgrades",
      "Check static/moving parts, ensure switches and plastic components are secure, and complete visual check",
    ]),
  },
  {
    slotKey: "YOK-STD",
    shortCode: "YOK",
    name: "Yoke",
    wipCodes: ["YOK-STD"],
    pid: "DECB",
    hasRx: false,
    checklistSummary:
      "Test Elevator and Aileron controls from MIN to MAX with linear response, perform software calibration, check yoke center position, and verify external control surface movements. Test pitch spring return (pull FULL UP and release; push FULL DOWN and release) and roll spring return (turn FULL RIGHT and release; turn FULL LEFT and release) to verify even centering oscillation. Check mechanical actuation, verify smooth/quiet motion without noise, test PTT, Trim, and Autopilot switches, confirm all plastic parts and static/moving components are secure, and finish with a visual check.",
    items: makeItems([
      "Test Elevator (Y) and Aileron (X) MIN to MAX linear response, calibration, and center position",
      "Test pitch spring return (FULL UP/DOWN release) and roll spring return (FULL LEFT/RIGHT release) for even centering",
      "Verify smooth/quiet mechanical motion and test PTT, TrimUP1/2, TrimDOWN1/2, and AutoPilot switches",
      "Confirm all plastic parts and static/moving components are secure and finish with visual check",
    ]),
  },
  {
    slotKey: "FLP-IND",
    shortCode: "FLP",
    name: "Flaps Panel",
    wipCodes: ["FLP-IND"],
    pid: "DED0",
    hasRx: true,
    checklistSummary:
      "Lower flaps one step at a time, verifying detent feel, indicator alignment, and visual flap movement outside the aircraft. Raise flaps one step at a time to check detents, indicator, and external visual response. Verify switch mechanical actuation, ensure plastic components are secure, and complete a visual inspection.",
    items: makeItems([
      "Lower flaps one step at a time (Retract -> Ten -> Twenty -> Full), checking detents & indicator",
      "Raise flaps one step at a time, checking detents, indicator alignment, and external visual response",
      "Verify switch mechanical actuation and ensure plastic components are secure",
      "Complete a visual inspection",
    ]),
  },
  {
    slotKey: "MIP-172",
    shortCode: "MIP",
    name: "Multi-Instrument Panel",
    wipCodes: ["MIP-172"],
    pid: "DED7",
    hasRx: false,
    checklistSummary:
      "Inspect the main display screen for structural damage. Press each button to ensure proper actuation, check that switches and plastic panel fixtures are secure, inspect all panel prints, and complete a thorough visual inspection.",
    items: makeItems([
      "Inspect the main display screen for structural damage",
      "Test ASEN, ATTEN, and ALTEN rotary encoders and press actuation",
      "Check that switches and plastic panel fixtures are secure and inspect panel prints",
      "Complete a thorough visual inspection",
    ]),
  },
  {
    slotKey: "CMP-STD",
    shortCode: "CMP",
    name: "Compass",
    wipCodes: ["CMP-STD"],
    pid: "DED8",
    hasRx: true,
    checklistSummary:
      "Test wheel rotation to ensure smooth travel across its full range. Check static and moving parts for mechanical alignment, verify LED button backlighting, check sticker placement, and finish with a general visual inspection.",
    items: makeItems([
      "Test wheel rotation / card angle (0–520) and Move Left/Right response across full range",
      "Check static and moving parts for mechanical alignment",
      "Verify LED button backlighting and sticker placement",
      "Finish with a general visual inspection",
    ]),
  },
  {
    slotKey: "BRK-FUS",
    shortCode: "BRK",
    name: "Circuit Breaker Panel",
    wipCodes: ["BRK-FUS"],
    pid: "DECE",
    hasRx: true,
    checklistSummary:
      "Cycle Magnetos through OFF, RIGHT, LEFT, and BOTH positions. Inspect fuses and verify all light up except WARN, AVN1, AVN2, PANEL LIGHTS, XPNDR, NAV 1 ENG, AUDIO, and AUTOPILOT. Test ALT STATIC AIR valve response. Verify Audio Bypass functionality across 3.5mm jack and Type-C interfaces. Confirm all switches and plastic components are secure, then finish with a visual check.",
    items: makeItems([
      "Cycle Magnetos through OFF (KEY2), RIGHT (KEY3), LEFT (KEY4), BOTH (KEY1), START (KEY5)",
      "Inspect fuses (SW1–SW31) and verify LED lights (all light up except WARN, AVN1, AVN2, PANEL LIGHTS, XPNDR, NAV 1 ENG, AUDIO, AUTOPILOT)",
      "Test ALT STATIC AIR (ALT_STAT) valve response and Audio Bypass (3.5mm & Type-C)",
      "Confirm all switches and plastic components are secure and finish with a visual check",
    ]),
  },
];

// Which slot keys accept a given WIP code (ordered: G1T-XFD maps to 1 then 2).
export function slotsForWipCode(wipCode: string): string[] {
  const code = wipCode.trim().toUpperCase();
  return FFS_COMPONENTS.filter((c) => c.wipCodes.includes(code)).map((c) => c.slotKey);
}

export function getComponentBySlot(slotKey: string): FfsComponentDef | undefined {
  return FFS_COMPONENTS.find((c) => c.slotKey === slotKey);
}
