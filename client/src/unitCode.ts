import type { Trf } from "./types";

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

type QrSource = Pick<Trf, "po" | "trf" | "wipCode" | "assembler">;

// The text stored inside the QR code:
// PO/TRF/WIP code/product number/assembler name/check character
export function qrPayload(source: QrSource, unitNumber: number): string {
  const assembler = source.assembler.replace(/\//g, "-");
  const base = [
    source.po,
    source.trf,
    source.wipCode,
    formatProductNumber(unitNumber),
    assembler,
  ].join("/");
  return `${base}/${checkCharacter(base)}`;
}

export type ScannedUnit = {
  po: string;
  trf: string;
  wipCode: string;
  unitNumber: number;
  assembler: string;
};

// Reads scanned text back. Returns null if it isn't a valid code or the check fails.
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

// [first, first+1, ... last]
export function numberRange(first: number, last: number): number[] {
  return Array.from({ length: last - first + 1 }, (_, i) => first + i);
}