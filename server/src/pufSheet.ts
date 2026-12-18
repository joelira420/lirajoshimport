import { google, sheets_v4 } from "googleapis";
import type { PoolClient } from "pg";
import { pool } from "./db";

// Header names in the sheet. Columns are found by name, so the sheet can gain
// columns without breaking this. Names are compared with spaces, "#", "." and
// "_" removed and in lower case, so "PUF#" and "puf #" both match "puf".
const HEADERS = {
  trf: ["puf", "trf"], // the PUF# column holds the TRF
  date: ["date"],
  type: ["type"],
  po: ["po"],
  productCode: ["productcode"],
  wipCode: ["wipcode"],
  qtyTested: ["qtytested"],
  qtyInStation: ["qtyinstation"],
  preparedBy: ["preparedby"],
  numbers: ["p/s"], // "P/#s"
};
type Field = keyof typeof HEADERS;

const norm = (s: unknown) =>
  String(s ?? "")
    .toLowerCase()
    .replace(/[\s#._]/g, "");

function settings() {
  const keyFile = process.env.GOOGLE_SERVICE_ACCOUNT_FILE;
  const sheetId = process.env.PUF_SHEET_ID;
  const tab = process.env.PUF_SHEET_TAB;
  if (!keyFile || !sheetId || !tab) return null;
  return {
    keyFile,
    sheetId,
    tab,
    timeZone: process.env.FACTORY_TIMEZONE || "Asia/Manila",
  };
}

// A Google client that is allowed to WRITE. Only this file uses it.
let client: sheets_v4.Sheets | undefined;
function getClient(keyFile: string): sheets_v4.Sheets {
  if (!client) {
    const auth = new google.auth.GoogleAuth({
      keyFile,
      scopes: ["https://www.googleapis.com/auth/spreadsheets"],
    });
    client = google.sheets({ version: "v4", auth });
  }
  return client;
}

// ---------- what a row is ----------

// One line to add to the sheet. A null quantity stays blank.
export type SheetRowInput = {
  type: string; // FTC, CLR, PKG, FG, RPR, IST
  trf: string;
  po: string;
  productCode: string; // the unit's WIP code
  wipCode: string; // "CLR-WIP" on CLR rows, otherwise blank
  tested: number | null;
  inStation: number | null;
  preparedBy: string; // the account's display name
  numbers: string; // "006", or "001, 002, ..." for the label row
};
type QueuedRow = SheetRowInput & { at: string };

const pad3 = (n: number) => String(n).padStart(3, "0");
export const numberList = (nums: number[]) => nums.map(pad3).join(", ");

// "Mr. Lorven O. Lim" -> "Lorven O. Lim"
export const stripTitle = (name: string) => name.replace(/^\s*(mr|ms|mrs|miss)\.?\s+/i, "").trim();

// The row written when RMTC generates the labels of a TRF.
export function labelRow(i: {
  trf: string;
  po: string;
  wipCode: string;
  quantity: number;
  firstNumber: number;
  lastNumber: number;
  preparedBy: string;
}): SheetRowInput {
  const nums: number[] = [];
  for (let n = i.firstNumber; n <= i.lastNumber; n++) nums.push(n);
  return {
    type: "FTC",
    trf: i.trf,
    po: i.po,
    productCode: i.wipCode,
    wipCode: "",
    tested: 0,
    inStation: i.quantity,
    preparedBy: stripTitle(i.preparedBy),
    numbers: numberList(nums),
  };
}

// The rows to add when a unit is submitted at a station.
export function sheetRowsForSubmit(i: {
  station: string;
  outcome: "pass" | "fail";
  sentTo: string;
  trf: string;
  po: string;
  wipCode: string;
  number: number;
  preparedBy: string;
}): SheetRowInput[] {
  const make = (type: string, wipCode = ""): SheetRowInput => ({
    type,
    trf: i.trf,
    po: i.po,
    productCode: i.wipCode,
    wipCode,
    tested: 1,
    inStation: 1,
    preparedBy: stripTitle(i.preparedBy),
    numbers: pad3(i.number),
  });

  if (i.outcome === "fail") return [make("RPR")];
  if (i.station === "REPAIR") return [make("FTC"), make("CLR", "CLR-WIP")];
  if (i.sentTo === "Awaiting FFS installation") return [make("IST")];
  if (i.station === "FTC") return [make("CLR", "CLR-WIP")];
  if (i.station === "CLEARING") return [make("PKG")];
  if (i.station === "PACKAGING") return [make("FG")];
  return [];
}

// ---------- writing rows into the sheet ----------

function colLetter(index: number): string {
  let n = index + 1;
  let s = "";
  while (n > 0) {
    const r = (n - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

// A leading apostrophe makes Google keep the cell as text ("001" stays "001").
const asText = (v: string) => (/^0\d/.test(v) || v.includes(",") ? `'${v}` : v);

// Adds every row below the last row that has anything in it, in one request.
async function appendRows(s: NonNullable<ReturnType<typeof settings>>, jobs: QueuedRow[]) {
  const sheets = getClient(s.keyFile);
  const tabRef = `'${s.tab.replace(/'/g, "''")}'`;

  const res = await sheets.spreadsheets.values.get({
    spreadsheetId: s.sheetId,
    range: `${tabRef}!A:AZ`,
  });
  const rows = (res.data.values ?? []) as string[][];

  // Find the header row (it may not be row 1).
  const headerIndex = rows.findIndex((r) => r.some((c) => norm(c) === "qtytested"));
  if (headerIndex === -1) {
    throw new Error(`Could not find a header row with "QTY TESTED" in tab ${s.tab}.`);
  }
  const header = rows[headerIndex].map(norm);

  const col = {} as Record<Field, number>;
  const missing: string[] = [];
  for (const f of Object.keys(HEADERS) as Field[]) {
    const i = header.findIndex((h) => HEADERS[f].includes(h));
    if (i === -1) missing.push(f);
    else col[f] = i;
  }
  if (missing.length > 0) {
    throw new Error(
      `The sheet header row is missing columns for: ${missing.join(", ")}. Header read: ${rows[headerIndex].join(" | ")}`,
    );
  }

  // The first row after everything already in the sheet.
  let rowNumber = Math.max(rows.length, headerIndex + 1) + 1;

  const data: { range: string; values: (string | number)[][] }[] = [];
  for (const j of jobs) {
    const date = new Date(j.at).toLocaleDateString("en-US", {
      timeZone: s.timeZone,
      year: "numeric",
      month: "numeric",
      day: "numeric",
    });
    const cells: [Field, string | number | null][] = [
      ["trf", asText(j.trf)],
      ["date", date],
      ["type", j.type],
      ["po", asText(j.po)],
      ["productCode", asText(j.productCode)],
      ["wipCode", j.wipCode],
      ["qtyTested", j.tested],
      ["qtyInStation", j.inStation],
      ["preparedBy", j.preparedBy],
      ["numbers", j.numbers ? asText(j.numbers) : ""],
    ];
    for (const [f, v] of cells) {
      if (v === null || v === "") continue; // blank cells stay blank
      data.push({ range: `${tabRef}!${colLetter(col[f])}${rowNumber}`, values: [[v]] });
    }
    rowNumber += 1;
  }

  if (data.length === 0) return;
  await sheets.spreadsheets.values.batchUpdate({
    spreadsheetId: s.sheetId,
    requestBody: { valueInputOption: "USER_ENTERED", data },
  });
}

// ---------- the outbox ----------

// Called inside the same transaction as the change, so the rows are saved together with it.
export async function queueSheetRows(client: PoolClient, rows: SheetRowInput[]) {
  const at = new Date().toISOString();
  for (const r of rows) {
    await client.query("INSERT INTO sheet_rows (payload) VALUES ($1)", [JSON.stringify({ ...r, at })]);
  }
}

let running = false;
let warnedNotConfigured = false;

// Sends every waiting row to the sheet, oldest first. Never throws.
export async function runSheetWorker() {
  if (running) return;
  running = true;
  try {
    const s = settings();
    if (!s) {
      if (!warnedNotConfigured) {
        console.warn("Sheet log is off: PUF_SHEET_ID / PUF_SHEET_TAB / GOOGLE_SERVICE_ACCOUNT_FILE not all set.");
        warnedNotConfigured = true;
      }
      return;
    }

    for (;;) {
      const pending = await pool.query<{ id: string; payload: QueuedRow }>(
        "SELECT id, payload FROM sheet_rows WHERE done_at IS NULL ORDER BY id LIMIT 200",
      );
      if (pending.rows.length === 0) break;
      const ids = pending.rows.map((r) => r.id);

      try {
        await appendRows(s, pending.rows.map((r) => r.payload));
        await pool.query("UPDATE sheet_rows SET done_at = now(), last_error = NULL WHERE id = ANY($1::bigint[])", [ids]);
        console.log(`Sheet log: ${ids.length} row(s) added.`);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        console.error(`Sheet log: ${ids.length} row(s) failed, will retry. ${msg}`);
        await pool.query(
          "UPDATE sheet_rows SET attempts = attempts + 1, last_error = $2 WHERE id = ANY($1::bigint[])",
          [ids, msg.slice(0, 500)],
        );
        break; // try again at the next run
      }
    }
  } catch (err) {
    console.error("Sheet log worker error:", err);
  } finally {
    running = false;
  }
}

// Run right after a change. Not awaited, so the operator never waits for Google.
export function kickSheetWorker() {
  void runSheetWorker();
}

// Run once at server start, then every minute to retry anything that failed.
export function startSheetWorker() {
  kickSheetWorker();
  setInterval(kickSheetWorker, 60_000);
}