// Every status a unit can have, in the order it moves through the process.
export const STATUSES = [
  "Not started",
  "In test",
  "In repair",
  "Awaiting Clearing",
  "In Clearing",
  "Awaiting Packaging",
  "In Packaging",
  "Awaiting FFS installation",
  "FFS Installed",
  "FFS Passed",
  "Finished Goods",
  "On full-set shelf",
  "Void",
];

// These mean the unit is done.
export const DONE_STATUSES = ["Finished Goods", "On full-set shelf", "FFS Passed"];

export function stationName(key: string | null): string {
  if (key === "FTC") return "FTC";
  if (key === "CLEARING") return "Clearing";
  if (key === "REPAIR") return "Repair";
  if (key === "PACKAGING") return "Packaging";
  if (key === "FFS") return "FFS Testing";
  if (key === "FFS_INSTALL") return "FFS Installation";
  return key ?? "";
}