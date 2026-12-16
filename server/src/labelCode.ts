// Reads the text inside a label's QR code. This is the server's copy of the
// rules in client/src/unitCode.ts: if the QR text ever changes, change both.
//
// QR text: PO/TRF/WIP code/product number/assembler name/check character

const ALPHABET = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";

// The product number as printed on the label, for example 029
export function formatProductNumber(unitNumber: number): string {
  return String(unitNumber).padStart(3, "0");
}

// The unit's identity (PO + WIP code + number), for example 31/FLP-IND/029
export function formatUnitCode(
  po: string,
  wipCode: string,
  unitNumber: number,
): string {
  return `${po}/${wipCode}/${formatProductNumber(unitNumber)}`;
}

// One character computed from all the others. Each character counts by its
// position, so swapped or misread characters change the result.
export function checkCharacter(text: string): string {
  let sum = 0;
  for (let i = 0; i < text.length; i++) {
    sum += (i + 1) * text.charCodeAt(i);
  }
  return ALPHABET[sum % ALPHABET.length];
}

export type ScannedUnit = {
  po: string;
  trf: string;
  wipCode: string;
  unitNumber: number;
  assembler: string;
};

// Returns null if the text is not a valid label or the check character fails.
export function parseQrPayload(text: string): ScannedUnit | null {
  const parts = text.trim().split("/");
  if (parts.length !== 6) return null;

  const [po, trf, wipCode, number, assembler, check] = parts;
  if (!po || !/^\d{4}$/.test(trf) || !wipCode || !/^\d+$/.test(number) || !assembler) {
    return null;
  }

  const base = parts.slice(0, 5).join("/");
  if (checkCharacter(base) !== check) return null;

  return { po, trf, wipCode, unitNumber: Number(number), assembler };
}