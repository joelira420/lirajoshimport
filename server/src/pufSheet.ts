import { google, sheets_v4 } from "googleapis";
import type { PoolClient } from "pg";
import { pool } from "./db";

// The TYPE column text for each station.
const TYPE_LABEL: Record<string, string> = {
  FTC: "FTC",
  CLEARING: "CLR",
  PACKAGING: "PKG",
  REPAIR: "RPR",
};

// Header names in the sheet. Columns are found by name, so the sheet can gain
// columns without breaking this. Names are compared with spaces, "#", "." and
// "_" removed and in lower case, so "PUF#" and "puf #" both match "puf".
const HEADERS = {
  trf: ["puf", "trf"], // the old PUF# column now holds the TRF
  date: ["date"],
  type: ["type"],
  po: ["po"],
  productCode: ["productcode"],
  wipCode: ["wipcode"],
  qtyTested: ["qtytested"],
  qtyInStation: ["qtyinstation"],
  preparedBy: ["preparedby"],
  qtyTestClr: ["qtytestclr"],
  qtyPassedClr: ["qtypassedclr"],
  numbersClr: ["p/sclr"], // "P/#s CLR"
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

// A separate Google client that is allowed to WRITE. Only this file uses it.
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

// ---------- what to write ----------

type StationSummary = {
  tested: number; // units tried here (passed + failed), each counted once
  passed: number[]; // numbers of units that passed here
  lastAt: Date | null;
  lastBy: string | null;
};

async function stationSummary(trf: string, station: string): Promise<StationSummary> {
  const res = await pool.query<{
    number: number;
    outcome: string;
    closed_at: Date;
    display_name: string;
  }>(
    `SELECT u.number, v.outcome, v.closed_at, us.display_name
       FROM visits v
       JOIN units u ON u.id = v.unit_id
       JOIN label_batches b ON b.id = u.batch_id
       JOIN users us ON us.id = v.user_id
      WHERE b.trf = $1 AND v.station = $2
        AND v.outcome IN ('pass', 'fail') AND v.closed_at IS NOT NULL
      ORDER BY v.closed_at, v.id`,
    [trf, station],
  );
  const tested = new Set<number>();
  const passed = new Set<number>();
  for (const r of res.rows) {
    tested.add(Number(r.number));
    if (r.outcome === "pass") passed.add(Number(r.number));
  }
  const last = res.rows[res.rows.length - 1];
  return {
    tested: tested.size,
    passed: [...passed].sort((a, b) => a - b),
    lastAt: last ? new Date(last.closed_at) : null,
    lastBy: last ? last.display_name : null,
  };
}

const pad3 = (n: number) => String(n).padStart(3, "0");
const numberList = (nums: number[]) => nums.map(pad3).join(", ");

// "Mr. Lorven O. Lim" -> "Lorven O. Lim"
const stripTitle = (name: string) => name.replace(/^\s*(mr|ms|mrs|miss)\.?\s+/i, "").trim();

type SheetRow = {
  type: string;
  date: string;
  po: string;
  productCode: string;
  wipCode: string;
  tested: number;
  passed: number[];
  preparedBy: string;
  clr: { tested: number; passed: number[] } | null; // only for PKG rows
};

async function buildRow(trf: string, station: string, timeZone: string): Promise<SheetRow | null> {
  const type = TYPE_LABEL[station];
  if (!type) return null;

  const batch = await pool.query<{
    po: string;
    product_code: string;
    assembler: string;
  }>("SELECT po, product_code, assembler FROM label_batches WHERE trf = $1", [trf]);
  const b = batch.rows[0];
  if (!b) return null;

  const here = await stationSummary(trf, station);
  if (!here.lastAt) return null; // nothing submitted yet, nothing to write

  // FTC and Repair: the assembler. Clearing and Packaging: the account that submitted last.
  const preparedBy =
    station === "FTC" || station === "REPAIR"
      ? stripTitle(b.assembler)
      : stripTitle(here.lastBy ?? "");

  let clr: SheetRow["clr"] = null;
  if (station === "PACKAGING") {
    const c = await stationSummary(trf, "CLEARING");
    clr = { tested: c.tested, passed: c.passed };
  }

  return {
    type,
    // M/D/YYYY in the factory's local time, e.g. 11/23/2026
    date: here.lastAt.toLocaleDateString("en-US", {
      timeZone,
      year: "numeric",
      month: "numeric",
      day: "numeric",
    }),
    po: b.po,
    productCode: b.product_code,
    wipCode: type === "CLR" ? "CLR-WIP" : "",
    tested: here.tested,
    passed: here.passed,
    preparedBy,
    clr,
  };
}

// ---------- writing it into the sheet ----------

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
const asText = (v: string) => (/^0\d/.test(v) ? `'${v}` : v);

async function writeToSheet(
  s: NonNullable<ReturnType<typeof settings>>,
  trf: string,
  row: SheetRow,
) {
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

  // The row for this TRF + TYPE, or the first empty row after the data.
  let rowIndex = rows.findIndex(
    (r, i) =>
      i > headerIndex &&
      (r[col.trf] ?? "").trim() === trf &&
      (r[col.type] ?? "").trim().toUpperCase() === row.type,
  );
  if (rowIndex === -1) rowIndex = rows.length;
  const rowNumber = rowIndex + 1;

  const cells: [Field, string | number][] = [
    ["trf", asText(trf)],
    ["date", row.date],
    ["type", row.type],
    ["po", asText(row.po)],
    ["productCode", asText(row.productCode)],
    ["wipCode", row.wipCode],
    ["qtyTested", row.tested],
    ["qtyInStation", row.passed.length],
    ["preparedBy", row.preparedBy],
    ["numbers", row.passed.length > 0 ? `'${numberList(row.passed)}` : ""],
  ];
  if (row.clr) {
    cells.push(
      ["qtyTestClr", row.clr.tested],
      ["qtyPassedClr", row.clr.passed.length],
      ["numbersClr", row.clr.passed.length > 0 ? `'${numberList(row.clr.passed)}` : ""],
    );
  }

  await sheets.spreadsheets.values.batchUpdate({
    spreadsheetId: s.sheetId,
    requestBody: {
      valueInputOption: "USER_ENTERED",
      data: cells.map(([f, v]) => ({
        range: `${tabRef}!${colLetter(col[f])}${rowNumber}`,
        values: [[v]],
      })),
    },
  });
}

// ---------- the outbox ----------

// Called inside the submit transaction, so the note is saved together with the submit.
export async function queueSheetWrite(client: PoolClient, trf: string, station: string) {
  await client.query("INSERT INTO sheet_outbox (trf, station) VALUES ($1, $2)", [trf, station]);
}

let running = false;
let warnedNotConfigured = false;

// Sends every waiting note to the sheet. Never throws.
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

    const pending = await pool.query<{ id: string; trf: string; station: string }>(
      "SELECT id, trf, station FROM sheet_outbox WHERE done_at IS NULL ORDER BY id",
    );

    // Notes for the same TRF + station share one rewrite of the row.
    const groups = new Map<string, { trf: string; station: string; ids: string[] }>();
    for (const p of pending.rows) {
      const key = `${p.trf}|${p.station}`;
      const g = groups.get(key) ?? { trf: p.trf, station: p.station, ids: [] };
      g.ids.push(p.id);
      groups.set(key, g);
    }

    for (const g of groups.values()) {
      try {
        const row = await buildRow(g.trf, g.station, s.timeZone);
        if (row) await writeToSheet(s, g.trf, row);
        await pool.query("UPDATE sheet_outbox SET done_at = now(), last_error = NULL WHERE id = ANY($1::bigint[])", [g.ids]);
        console.log(`Sheet log: TRF ${g.trf} ${TYPE_LABEL[g.station] ?? g.station} written.`);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        console.error(`Sheet log: TRF ${g.trf} ${g.station} failed, will retry. ${msg}`);
        await pool.query(
          "UPDATE sheet_outbox SET attempts = attempts + 1, last_error = $2 WHERE id = ANY($1::bigint[])",
          [g.ids, msg.slice(0, 500)],
        );
      }
    }
  } catch (err) {
    console.error("Sheet log worker error:", err);
  } finally {
    running = false;
  }
}

// Run right after a submit. Not awaited, so the operator never waits for Google.
export function kickSheetWorker() {
  void runSheetWorker();
}

// Run once at server start, then every minute to retry anything that failed.
export function startSheetWorker() {
  kickSheetWorker();
  setInterval(kickSheetWorker, 60_000);
}