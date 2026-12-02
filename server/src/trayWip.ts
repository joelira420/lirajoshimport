import { google, sheets_v4 } from "googleapis";

export type Trf = {
  trf: string;
  po: string;
  productCode: string;
  wipCode: string;
  productName: string; // from the WIP NAME column
  quantity: number;
  assembler: string; // from the PREPARED BY column
};

// Sheet header text for each field. Columns are found by name, never by position,
// so the sheet can gain or move columns without breaking the app.
const HEADERS = {
  trf: "TRF #",
  po: "PO #",
  productCode: "Product Code",
  wipCode: "WIP CODE",
  productName: "WIP NAME",
  quantity: "Qty",
  assembler: "PREPARED BY",
} as const;

type Field = keyof typeof HEADERS;

export class LookupError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

const normalize = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");

// Created once and reused, so we don't log in to Google on every lookup.
let sheetsClient: sheets_v4.Sheets | undefined;

function getSheetsClient(keyFile: string): sheets_v4.Sheets {
  if (!sheetsClient) {
    const auth = new google.auth.GoogleAuth({
      keyFile,
      scopes: ["https://www.googleapis.com/auth/spreadsheets.readonly"],
    });
    sheetsClient = google.sheets({ version: "v4", auth });
  }
  return sheetsClient;
}

// Reads the whole sheet from Google. This is the slow call, so it is only made
// in the background, not on every lookup.
async function fetchRows(): Promise<string[][]> {
  const keyFile = process.env.GOOGLE_SERVICE_ACCOUNT_FILE;
  const sheetId = process.env.TRAY_WIP_SHEET_ID;
  const tab = process.env.TRAY_WIP_TAB;
  if (!keyFile || !sheetId || !tab) {
    throw new LookupError(500, "Server is missing Google Sheets settings in .env.");
  }

  const started = Date.now();
  const sheets = getSheetsClient(keyFile);
  const res = await sheets.spreadsheets.values.get({
    spreadsheetId: sheetId,
    range: `'${tab}'!A:Z`,
  });
  const rows = (res.data.values ?? []) as string[][];
  console.log(
    `Read ${rows.length} rows from Google Sheets in ${Date.now() - started} ms`,
  );
  return rows;
}

// A copy of the sheet kept in memory.
let cache: { rows: string[][]; loadedAt: number } | undefined;
let inflight: Promise<string[][]> | undefined;

const REFRESH_EVERY_MS = 60_000; // the copy is refreshed every minute
const RECHECK_MIN_MS = 15_000; // a TRF that is not found re-reads the sheet, at most this often

// Loads a fresh copy. If a load is already running, everyone waits for that one.
function refresh(): Promise<string[][]> {
  if (!inflight) {
    inflight = fetchRows()
      .then((rows) => {
        cache = { rows, loadedAt: Date.now() };
        return rows;
      })
      .finally(() => {
        inflight = undefined;
      });
  }
  return inflight;
}

// Call once when the server starts: loads the sheet now and keeps it fresh.
export function startTrayWipCache() {
  const quietRefresh = () =>
    void refresh().catch((err) =>
      console.error("TRAY WIP refresh failed, using the last copy:", err instanceof Error ? err.message : err),
    );
  quietRefresh();
  setInterval(quietRefresh, REFRESH_EVERY_MS);
}

async function readRows(): Promise<string[][]> {
  return cache ? cache.rows : refresh();
}

export async function lookupTrf(trf: string): Promise<Trf> {
  const rows = await readRows();
  try {
    return findTrf(rows, trf);
  } catch (err) {
    // Not in our copy: it may have just been added to the sheet. Read the sheet
    // once more and try again, but not more than once every 15 seconds.
    if (
      err instanceof LookupError &&
      err.status === 404 &&
      cache &&
      Date.now() - cache.loadedAt > RECHECK_MIN_MS
    ) {
      return findTrf(await refresh(), trf);
    }
    throw err;
  }
}

function findTrf(rows: string[][], trf: string): Trf {
  if (rows.length === 0) {
    throw new LookupError(502, "The TRAY WIP sheet is empty.");
  }

  // The header row may not be row 1 (titles or blank rows can sit above it).
  // Find it by looking for the row that contains the "TRF #" column.
  const headerRowIndex = rows.findIndex((r) =>
    r.some((cell) => normalize(String(cell)) === normalize(HEADERS.trf)),
  );
  if (headerRowIndex === -1) {
    const preview = rows
      .slice(0, 3)
      .map((r) => r.slice(0, 8).join(" | "));
    throw new LookupError(
      500,
      `Could not find a header row containing "TRF #" in the TRAY WIP tab. First rows read: ${preview.join(" // ")}`,
    );
  }

  // Find each needed column by its header name.
  const header = rows[headerRowIndex].map((h) => normalize(String(h)));
  const col = {} as Record<Field, number>;
  const missingColumns: string[] = [];
  for (const field of Object.keys(HEADERS) as Field[]) {
    const index = header.indexOf(normalize(HEADERS[field]));
    if (index === -1) missingColumns.push(HEADERS[field]);
    else col[field] = index;
  }
  if (missingColumns.length > 0) {
    throw new LookupError(
      500,
      `TRAY WIP sheet is missing columns: ${missingColumns.join(", ")}.`,
    );
  }

  // Find the row. Zero rows or more than one row is an error.
  const matches = rows
    .slice(headerRowIndex + 1)
    .filter((r) => (r[col.trf] ?? "").trim() === trf);
  if (matches.length === 0) {
    throw new LookupError(404, `TRF ${trf} was not found.`);
  }
  if (matches.length > 1) {
    throw new LookupError(
      409,
      `TRF ${trf} appears more than once in the sheet. Ask a supervisor to fix it.`,
    );
  }

  const row = matches[0];
  const get = (field: Field) => (row[col[field]] ?? "").trim();

  const emptyFields = (Object.keys(HEADERS) as Field[])
    .filter((field) => get(field) === "")
    .map((field) => HEADERS[field]);
  if (emptyFields.length > 0) {
    throw new LookupError(
      422,
      `TRF ${trf} is missing: ${emptyFields.join(", ")}.`,
    );
  }

  const quantity = Number(get("quantity"));
  if (!Number.isInteger(quantity) || quantity <= 0) {
    throw new LookupError(422, `TRF ${trf} has an invalid quantity.`);
  }

  return {
    trf,
    po: get("po"),
    productCode: get("productCode"),
    wipCode: get("wipCode"),
    productName: get("productName"),
    quantity,
    assembler: get("assembler"),
  };
}