import { google, sheets_v4 } from "googleapis";

export class DashboardError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

// Header names on the Dashboard tab. Columns are found by name, not position.
// Names are compared in lower case with spaces, "#", "." and "_" removed,
// so "PO#" matches "po" and "PO QTY" matches "poqty".
const HEADERS = {
  po: ["po"],
  code: ["code"],
  poQty: ["poqty"],
};
type Field = keyof typeof HEADERS;

const norm = (s: unknown) =>
  String(s ?? "")
    .toLowerCase()
    .replace(/[\s#._]/g, "");

// Read-only Google client, created once.
let client: sheets_v4.Sheets | undefined;
function getClient(keyFile: string): sheets_v4.Sheets {
  if (!client) {
    const auth = new google.auth.GoogleAuth({
      keyFile,
      scopes: ["https://www.googleapis.com/auth/spreadsheets.readonly"],
    });
    client = google.sheets({ version: "v4", auth });
  }
  return client;
}

// Reads the whole tab from Google. Slow, so it only runs in the background.
async function fetchRows(): Promise<string[][]> {
  const keyFile = process.env.GOOGLE_SERVICE_ACCOUNT_FILE;
  const sheetId = process.env.DASHBOARD_SHEET_ID;
  const tab = process.env.DASHBOARD_TAB;
  if (!keyFile || !sheetId || !tab) {
    throw new DashboardError(
      500,
      "Server is missing DASHBOARD_SHEET_ID or DASHBOARD_TAB in .env.",
    );
  }
  const started = Date.now();
  const res = await getClient(keyFile).spreadsheets.values.get({
    spreadsheetId: sheetId,
    range: `'${tab.replace(/'/g, "''")}'!A:Z`,
  });
  const rows = (res.data.values ?? []) as string[][];
  console.log(`Read ${rows.length} rows from the Dashboard sheet in ${Date.now() - started} ms`);
  return rows;
}

// A copy of the sheet kept in memory.
let cache: { rows: string[][]; loadedAt: number } | undefined;
let inflight: Promise<string[][]> | undefined;

const REFRESH_EVERY_MS = 60_000;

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
export function startDashboardCache() {
  const quietRefresh = () =>
    void refresh().catch((err) =>
      console.error(
        "Dashboard refresh failed, using the last copy:",
        err instanceof Error ? err.message : err,
      ),
    );
  quietRefresh();
  setInterval(quietRefresh, REFRESH_EVERY_MS);
}

// The number of full flight sims in a PO (the PO QTY of its row on the Dashboard).
// Example: getFfsPoQty("27", "FSC-172") -> 10
export async function getFfsPoQty(po: string, productCode: string): Promise<number> {
  const rows = cache ? cache.rows : await refresh();
  try {
    return findQty(rows, po, productCode);
  } catch (err) {
    // Not in our copy: it may have just been added to the sheet. Answer right
    // away, and check the sheet again in the background for the next try.
    if (err instanceof DashboardError && err.status === 404) {
      void refresh().catch(() => undefined);
    }
    throw err;
  }
}

function findQty(rows: string[][], po: string, productCode: string): number {
  if (rows.length === 0) {
    throw new DashboardError(502, "The Dashboard tab is empty.");
  }

  // The header row may not be row 1: find the row that has both CODE and PO QTY.
  const headerIndex = rows.findIndex((r) => {
    const h = r.map(norm);
    return h.includes("code") && h.includes("poqty");
  });
  if (headerIndex === -1) {
    throw new DashboardError(
      500,
      'Could not find a header row with "CODE" and "PO QTY" in the Dashboard tab.',
    );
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
    throw new DashboardError(500, `The Dashboard tab is missing columns: ${missing.join(", ")}.`);
  }

  const wantPo = po.trim();
  const wantCode = productCode.trim().toLowerCase();
  const matches = rows
    .slice(headerIndex + 1)
    .filter(
      (r) =>
        (r[col.po] ?? "").trim() === wantPo &&
        (r[col.code] ?? "").trim().toLowerCase() === wantCode,
    );

  if (matches.length === 0) {
    throw new DashboardError(404, `PO ${po} with code ${productCode} was not found on the Dashboard.`);
  }
  if (matches.length > 1) {
    throw new DashboardError(
      409,
      `PO ${po} with code ${productCode} appears more than once on the Dashboard. Ask a supervisor to fix it.`,
    );
  }

  const qty = Number((matches[0][col.poQty] ?? "").trim());
  if (!Number.isInteger(qty) || qty <= 0) {
    throw new DashboardError(422, `PO ${po} with code ${productCode} has an invalid PO QTY.`);
  }
  return qty;
}