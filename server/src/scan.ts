import type { PoolClient } from "pg";
import { pool } from "./db";
import type { AuthUser } from "./auth";
import { getChecklist } from "./checklists";
import { getPackagingChecklist } from "./packagingChecklists";
import type { Checklist } from "./checklists";
import { formatUnitCode, parseQrPayload } from "./labelCode";
import type { ScannedUnit } from "./labelCode";
import { nameMatches } from "./assembler";
import { queueSheetWrite, kickSheetWorker } from "./pufSheet";
import { DashboardError, getFfsPoQty } from "./dashboard";
import { assignClearedUnitToSim, isFfsComponent } from "./ffs";
import type { FfsAssignmentResult } from "./ffs";


export type StationKey = "FTC" | "CLEARING" | "REPAIR" | "PACKAGING";
export type Mark = "pass" | "fail";

type StationRule = {
  label: string;
  accepts: string; // the status this station takes units from
  whileOpen: string; // the status while a unit is open here
  onPass: string; // where a unit goes when it is sent on
  onFail: string; // where a unit goes when any item is Fail
  requireAllPass: boolean; // true: a unit cannot be sent on with a Fail
};

// What each station accepts, and where a unit goes after it.
// Packaging is added to this list later.
const STATIONS: Record<StationKey, StationRule> = {
  FTC: {
    label: "FTC",
    accepts: "Not started",
    whileOpen: "In test",
    onPass: "Awaiting Clearing",
    onFail: "In repair",
    requireAllPass: false,
  },
  CLEARING: {
    label: "Clearing",
    accepts: "Awaiting Clearing",
    whileOpen: "In Clearing",
    onPass: "Awaiting Packaging",
    onFail: "In repair",
    requireAllPass: false,
  },
  // A repaired unit goes to Clearing only when every item is Pass.
  REPAIR: {
    label: "Repair",
    accepts: "In repair",
    whileOpen: "In repair",
    onPass: "Awaiting Clearing",
    onFail: "In repair",
    requireAllPass: true,
  },
    // The last check. Pass: finished goods. Fail: back to repair.
  PACKAGING: {
    label: "Packaging",
    accepts: "Awaiting Packaging",
    whileOpen: "In Packaging",
    onPass: "Finished Goods",
    onFail: "In repair",
    requireAllPass: false,
  },
};

// Packaging has its own checklists. FTC, Clearing and Repair share the FTC ones.
function checklistFor(station: StationKey, wipCode: string): Checklist | undefined {
  return station === "PACKAGING" ? getPackagingChecklist(wipCode) : getChecklist(wipCode);
}

// A second read of the same label this soon after opening is a double read, not scan 2.
const DEBOUNCE_SECONDS = 2;

// The reasons a tester can give when putting a unit back.
const PUT_BACK_REASONS = new Map([
  ["wrong_unit", "Scanned the wrong unit"],
  ["other", "Other"],
]);

// What to tell the tester when a unit is not at a status this station accepts.
const STATUS_HINT: Record<string, string> = {
  "Not started": "has not been tested at FTC yet.",
  "In repair": "failed a test and is in repair. It can only be scanned in the Repair panel.",
  "Awaiting Clearing": "already passed FTC and is waiting for Clearing.",
  "In Clearing": "is being tested at Clearing.",
  "Awaiting Packaging": "already passed Clearing and is waiting for Packaging.",
  "In Packaging": "is being checked at Packaging.",
  "Awaiting FFS installation": "already passed Clearing and is awaiting FFS installation.",
  "FFS Installed": "is installed in a Full Flight Sim.",
  "FFS Passed": "already passed FFS Testing.",
  "Finished Goods": "is already finished goods.",
  "On full-set shelf": "is already on the full-set shelf.",
  Void: "was voided.",
};

export class ScanError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export type VisitState = {
  visitId: number;
  station: StationKey;
  unit: {
    po: string;
    productCode: string;
    wipCode: string;
    number: number;
    trf: string;
    assembler: string;
    status: string;
    isFfsComponent: boolean;
  };
  checklist: Checklist;
  results: Record<string, Mark>;
  next: { pass: string; fail: string };
  requireAllPass: boolean;
  lastFailure: LastFailure | null;
};

// What went wrong the last time this unit failed (shown to whoever repairs it).
export type LastFailure = {
  station: StationKey;
  username: string | null;
  at: string;
  comment: string | null;
  items: { group: string | null; text: string }[];
};

export type ScanResult = {
  action: "opened" | "ignored" | "review";
  state: VisitState;
};

export type SubmitResult = {
  action: "sent";
  outcome: Mark;
  sentTo: string;
  unitCode: string;
  ffsAssignment?: FfsAssignmentResult | null;
};

type UnitRow = {
  id: number;
  po: string;
  product_code: string;
  wip_code: string;
  number: number;
  status: string;
  trf: string;
  assembler: string;
};

type OpenVisitRow = UnitRow & {
  visit_id: number;
  station: StationKey;
  results: Record<string, Mark>;
  age_seconds: number;
};

type OpenVisit = { row: OpenVisitRow; state: VisitState };

function unitName(u: { po: string; wip_code: string; number: number }): string {
  return formatUnitCode(u.po, u.wip_code, u.number);
}

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

function stationLabel(key: string): string {
  return STATIONS[key as StationKey]?.label ?? key;
}

async function inTransaction<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const out = await fn(client);
    await client.query("COMMIT");
    return out;
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

// Every event is written in the same transaction as the change it describes.
async function logEvent(
  client: PoolClient,
  e: {
    type: string;
    station: StationKey;
    user: AuthUser;
    unit: { id: number; po: string; wip_code: string; number: number };
    details: object;
  },
) {
  await client.query(
    `INSERT INTO events
       (type, station, user_id, username, unit_id, po, wip_code, unit_number, details)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
    [
      e.type,
      e.station,
      e.user.id,
      e.user.username,
      e.unit.id,
      e.unit.po,
      e.unit.wip_code,
      e.unit.number,
      JSON.stringify(e.details),
    ],
  );
}

// The most recent time this unit was sent on with a Fail, read from the event log.
async function loadLastFailure(unitId: number): Promise<LastFailure | null> {
  const res = await pool.query<{
    station: StationKey;
    username: string | null;
    at: Date;
    details: {
      comment?: string | null;
      items?: { group?: string; text: string; result: string | null }[];
    };
  }>(
    `SELECT station, username, at, details
       FROM events
      WHERE unit_id = $1 AND type = 'SENT' AND details->>'outcome' = 'fail'
      ORDER BY id DESC
      LIMIT 1`,
    [unitId],
  );
  const r = res.rows[0];
  if (!r) return null;
  return {
    station: r.station,
    username: r.username,
    at: new Date(r.at).toISOString(),
    comment: r.details.comment ?? null,
    items: (r.details.items ?? [])
      .filter((i) => i.result === "fail")
      .map((i) => ({ group: i.group ?? null, text: i.text })),
  };
}

// The unit this account has open right now, if any.
async function loadOpenVisit(userId: number): Promise<OpenVisit | null> {
  const res = await pool.query<OpenVisitRow>(
    `SELECT v.id AS visit_id, v.station, v.results,
            EXTRACT(EPOCH FROM (now() - v.opened_at))::float8 AS age_seconds,
            u.id, u.po, b.product_code, u.wip_code, u.number, u.status,
            b.trf, b.assembler
       FROM visits v
       JOIN units u ON u.id = v.unit_id
       JOIN label_batches b ON b.id = u.batch_id
      WHERE v.user_id = $1 AND v.closed_at IS NULL`,
    [userId],
  );
  const row = res.rows[0];
  if (!row) return null;

  const checklist = checklistFor(row.station, row.wip_code);
  if (!checklist) {
    throw new ScanError(422, `No checklist for WIP code ${row.wip_code}. Tell the supervisor.`);
  }
  const rule = STATIONS[row.station];
  const ffsComp = isFfsComponent(row.product_code, row.wip_code);
  const passDest = row.station === "CLEARING" && ffsComp ? "Awaiting FFS installation" : rule.onPass;
  const lastFailure = row.station === "REPAIR" ? await loadLastFailure(row.id) : null;
  return {
    row,
    state: {
      visitId: row.visit_id,
      station: row.station,
      unit: {
        po: row.po,
        productCode: row.product_code,
        wipCode: row.wip_code,
        number: row.number,
        trf: row.trf,
        assembler: row.assembler,
        status: row.status,
        isFfsComponent: ffsComp,
      },
      checklist,
      results: row.results,
      next: { pass: passDest, fail: rule.onFail },
      requireAllPass: rule.requireAllPass, lastFailure,
    },
  };
}

// If someone has this unit open right now, says who and where. Otherwise null.
async function heldMessage(unit: UnitRow): Promise<string | null> {
  const holder = await pool.query<{ display_name: string; station: string; opened_at: Date }>(
    `SELECT us.display_name, v.station, v.opened_at
       FROM visits v JOIN users us ON us.id = v.user_id
      WHERE v.unit_id = $1 AND v.closed_at IS NULL`,
    [unit.id],
  );
  const h = holder.rows[0];
  if (!h) return null;
  const since = new Date(h.opened_at).toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
  });
  return `${unitName(unit)} is open at ${stationLabel(h.station)} (${h.display_name}) since ${since}. It cannot be scanned anywhere else until it is sent on.`;
}

// Explains why a unit with this status cannot be opened at this station.
function statusMessage(unit: UnitRow, station: StationKey): string {
  const hint = STATUS_HINT[unit.status];
  if (hint) return `${unitName(unit)} ${hint}`;
  return `${unitName(unit)} has status "${unit.status}", so it cannot be opened at ${STATIONS[station].label}.`;
}

// Scan 1: open the unit at this station.
async function openUnit(
  user: AuthUser,
  station: StationKey,
  scanned: ScannedUnit,
): Promise<ScanResult> {
  const rule = STATIONS[station];

  const found = await pool.query<UnitRow>(
    `SELECT u.id, u.po, b.product_code, u.wip_code, u.number, u.status, b.trf, b.assembler
       FROM units u JOIN label_batches b ON b.id = u.batch_id
      WHERE u.po = $1 AND u.wip_code = $2 AND u.number = $3`,
    [scanned.po, scanned.wipCode, scanned.unitNumber],
  );
  const unit = found.rows[0];
  if (!unit) {
    throw new ScanError(404, "This unit is not in the system. Was the label printed from this app?");
  }
  if (unit.trf !== scanned.trf) {
    throw new ScanError(
      409,
      `${unitName(unit)}: the TRF on this label does not match our records. Do not use it, and tell the supervisor.`,
    );
  }
  // At FTC and Repair, only the account linked to the unit's assembler may open it.
  // The test accounts (ftc1 to ftc4) are exempt.
  if (station === "FTC" || station === "REPAIR") {
    const acct = await pool.query<{ assembler_names: string[]; can_test_any_assembler: boolean }>(
      "SELECT assembler_names, can_test_any_assembler FROM users WHERE id = $1",
      [user.id],
    );
    const a = acct.rows[0];
    if (!a?.can_test_any_assembler) {
      if (!unit.assembler.trim()) {
        throw new ScanError(409, "No assembler is recorded for this unit. Tell the supervisor.");
      }
      if (!a || a.assembler_names.length === 0) {
        throw new ScanError(
          409,
          "Your account is not linked to an assembler name. Ask the supervisor.",
        );
      }
      if (!nameMatches(unit.assembler, a.assembler_names)) {
        throw new ScanError(
          409,
          `This unit is from TRF ${unit.trf}, assembled by ${unit.assembler}. Only that assembler's account can scan it at ${STATIONS[station].label}.`,
        );
      }
    }
  }

  const checklist = checklistFor(station, unit.wip_code);
  if (!checklist) {
    throw new ScanError(422, `No checklist for WIP code ${unit.wip_code}. Tell the supervisor.`);
  }

  const held = await heldMessage(unit);
  if (held) throw new ScanError(409, held);
  if (unit.status !== rule.accepts) {
    throw new ScanError(409, statusMessage(unit, station));
  }

  try {
    await inTransaction(async (client) => {
      // The guard: this only succeeds if the unit is still at the status this
      // station accepts. If two PCs scan at the same moment, only one gets the row.
      const claimed = await client.query(
        "UPDATE units SET status = $2 WHERE id = $1 AND status = $3",
        [unit.id, rule.whileOpen, rule.accepts],
      );
      if (claimed.rowCount === 0) {
        throw new ScanError(409, `${unitName(unit)} was just opened by someone else.`);
      }
      await client.query(
        `INSERT INTO visits (unit_id, station, user_id, wip_code, checklist_version)
         VALUES ($1, $2, $3, $4, $5)`,
        [unit.id, station, user.id, unit.wip_code, checklist.version],
      );
      await logEvent(client, {
        type: "OPENED",
        station,
        user,
        unit,
        details: {
          from: rule.accepts,
          to: rule.whileOpen,
          checklistVersion: checklist.version,
        },
      });
    });
  } catch (err) {
    // 23505 = the database's own lock (a unique index) refused the second visit.
    const e = err as { code?: string; constraint?: string };
    if (e.code === "23505") {
      if (e.constraint === "one_open_visit_per_user") {
        throw new ScanError(409, "You already have a unit open. Finish it first.");
      }
      throw new ScanError(409, `${unitName(unit)} was just opened by someone else.`);
    }
    throw err;
  }

  const open = await loadOpenVisit(user.id);
  if (!open) throw new Error("The visit was not found right after opening it.");
  return { action: "opened", state: open.state };
}

// Checks that the open unit may be sent on right now (used by the second scan
// and by Submit). Throws a ScanError saying what is wrong if it may not.
function checkReady(station: StationKey, state: VisitState) {
  const rule = STATIONS[station];

  const items = state.checklist.groups.flatMap((g) => g.items);
  const unmarked = items.filter((i) => !state.results[String(i.no)]);
  if (unmarked.length > 0) {
    throw new ScanError(
      409,
      `${plural(unmarked.length, "item")} not marked yet (${unmarked.map((i) => i.no).join(", ")}). Mark every item, then scan the label again.`,
    );
  }

  const failed = items.filter((i) => state.results[String(i.no)] === "fail");
  if (rule.requireAllPass && failed.length > 0) {
    throw new ScanError(
      409,
      `${plural(failed.length, "item")} still marked Fail (${failed.map((i) => i.no).join(", ")}). Every item must be Pass before this unit can be sent on. Fix it and mark Pass, or use Put back to leave it in repair.`,
    );
  }
  return { rule, items, failed };
}

const MAX_COMMENT = 500;

// Submit: send the open unit on. Called after the operator confirms in the popup.
export async function submit(
  user: AuthUser,
  station: StationKey,
  rawComment: unknown,
): Promise<SubmitResult> {
  const open = await loadOpenVisit(user.id);
  if (!open || open.row.station !== station) {
    throw new ScanError(409, "You have no unit open.");
  }
  const comment = typeof rawComment === "string" ? rawComment.trim() : "";
  if (comment.length > MAX_COMMENT) {
    throw new ScanError(400, `The comment is too long. Keep it to ${MAX_COMMENT} characters or fewer.`);
  }

  const { row, state } = open;
  const { rule, items, failed } = checkReady(station, state);
  const outcome: Mark = failed.length > 0 ? "fail" : "pass";
  const assignsToFfs =
    station === "CLEARING" && outcome === "pass" && isFfsComponent(row.product_code, row.wip_code);
  const sentTo = assignsToFfs
    ? "Awaiting FFS installation"
    : outcome === "pass"
      ? rule.onPass
      : rule.onFail;

  // Read PO QTY from Dashboard before starting the DB transaction so we never hold locks during Google API I/O.
  let poQty = 0;
  if (assignsToFfs) {
    try {
      poQty = await getFfsPoQty(row.po, row.product_code);
    } catch (err) {
      if (err instanceof DashboardError) {
        throw new ScanError(err.status, err.message);
      }
      throw err;
    }
  }

  let ffsAssignment: FfsAssignmentResult | null = null;

  await inTransaction(async (client) => {
    // Only the first submit closes the visit. A repeat finds it already closed
    // and changes nothing.
    const closed = await client.query(
      "UPDATE visits SET closed_at = now(), outcome = $2 WHERE id = $1 AND closed_at IS NULL",
      [row.visit_id, outcome],
    );
    if (closed.rowCount === 0) return;

    await client.query("UPDATE units SET status = $2 WHERE id = $1", [row.id, sentTo]);

    if (assignsToFfs) {
      ffsAssignment = await assignClearedUnitToSim(client, {
        unit: row,
        productCode: row.product_code,
        poQty,
        user,
      });
    }

    await logEvent(client, {
      type: "SENT",
      station,
      user,
      unit: row,
      details: {
        outcome,
        from: rule.whileOpen,
        to: sentTo,
        checklistVersion: state.checklist.version,
        comment: comment || null,
        ffsAssignment,
        // A full copy of what was tested and the result of each item.
        items: state.checklist.groups.flatMap((g) =>
          g.items.map((i) => ({
            group: g.title,
            no: i.no,
            text: i.text,
            result: state.results[String(i.no)],
          })),
        ),
      },
    });
    // Leave a note for the Google Sheet log (sent after this commits).
    await queueSheetWrite(client, row.trf, station);
  });
  
  kickSheetWorker();
  return { action: "sent", outcome, sentTo, unitCode: unitName(row), ffsAssignment };
}

// One scan from the scanner. Scan 1 opens a unit, scan 2 (same label) sends it on.
export async function scan(user: AuthUser, station: StationKey, raw: string): Promise<ScanResult> {
  const scanned = parseQrPayload(raw);
  if (!scanned) {
    throw new ScanError(400, "This is not a valid Aeroworks label. Scan it again.");
  }

  const open = await loadOpenVisit(user.id);
  if (open) {
    const sameUnit =
      open.row.po === scanned.po &&
      open.row.wip_code === scanned.wipCode &&
      open.row.number === scanned.unitNumber;

    if (open.row.station !== station) {
      throw new ScanError(
        409,
        `You have ${unitName(open.row)} open at ${stationLabel(open.row.station)}. Finish it there first.`,
      );
    }
    if (!sameUnit) {
      throw new ScanError(
        409,
        `You already have ${unitName(open.row)} open. Scan its label again to send it on before opening another unit.`,
      );
    }
    if (open.row.age_seconds < DEBOUNCE_SECONDS) {
      return { action: "ignored", state: open.state };
    }
    // The second scan asks the page to open the
    // Submit popup, if the unit is ready.
    checkReady(station, open.state);
    return { action: "review", state: open.state };
  }

  return openUnit(user, station, scanned);
}

// Saves Pass/Fail clicks on the open unit. A result can be changed until the unit is sent.
export async function markItems(
  user: AuthUser,
  station: StationKey,
  marks: unknown,
): Promise<VisitState> {
  const open = await loadOpenVisit(user.id);
  if (!open || open.row.station !== station) {
    throw new ScanError(409, "You have no unit open. Scan a label first.");
  }
  if (!Array.isArray(marks) || marks.length === 0) {
    throw new ScanError(400, "Nothing to mark.");
  }

  const valid = new Set(open.state.checklist.groups.flatMap((g) => g.items.map((i) => i.no)));
  const results = { ...open.state.results };
  for (const m of marks) {
    if (typeof m !== "object" || m === null) throw new ScanError(400, "Invalid mark.");
    const { no, result } = m as { no?: unknown; result?: unknown };
    if (typeof no !== "number" || !valid.has(no) || (result !== "pass" && result !== "fail")) {
      throw new ScanError(400, "Invalid mark.");
    }
    results[String(no)] = result;
  }

  await pool.query("UPDATE visits SET results = $2::jsonb WHERE id = $1 AND closed_at IS NULL", [
    open.row.visit_id,
    JSON.stringify(results),
  ]);
  return { ...open.state, results };
}

// Put back: close the open unit without sending it. The unit returns to the
// status it had before scan 1, and the marks are dropped (the log keeps a copy).
export async function putBack(
  user: AuthUser,
  station: StationKey,
  reasonKey: unknown,
): Promise<{ unitCode: string; backTo: string }> {
  const open = await loadOpenVisit(user.id);
  if (!open || open.row.station !== station) {
    throw new ScanError(409, "You have no unit open.");
  }
  const reason = typeof reasonKey === "string" ? PUT_BACK_REASONS.get(reasonKey) : undefined;
  if (!reason) throw new ScanError(400, "Choose a reason.");

  const rule = STATIONS[station];
  const items = open.state.checklist.groups.flatMap((g) => g.items);
  const results = open.state.results;
  const failed = items.filter((i) => results[String(i.no)] === "fail");

  // A found problem must be recorded as a Fail, not hidden by putting the unit back.
  // (Repair is exempt: a unit that is still failing simply stays in repair.)
  if (!rule.requireAllPass && failed.length > 0) {
    throw new ScanError(
      409,
      `Put back is not available while an item is marked Fail. Send the unit on instead (it will go to ${rule.onFail}) so the failure is recorded.`,
    );
  }

  await inTransaction(async (client) => {
    const closed = await client.query(
      "UPDATE visits SET closed_at = now(), outcome = 'put_back' WHERE id = $1 AND closed_at IS NULL",
      [open.row.visit_id],
    );
    if (closed.rowCount === 0) return;

    await client.query("UPDATE units SET status = $2 WHERE id = $1", [open.row.id, rule.accepts]);
    await logEvent(client, {
      type: "PUT_BACK",
      station,
      user,
      unit: open.row,
      details: {
        reason,
        from: rule.whileOpen,
        to: rule.accepts,
        marked: items.filter((i) => results[String(i.no)]).length,
        total: items.length,
        items: items.map((i) => ({ no: i.no, text: i.text, result: results[String(i.no)] ?? null })),
      },
    });
  });

  return { unitCode: unitName(open.row), backTo: rule.accepts };
}

// The unit this account has open at this station, so a refresh or another PC can resume it.
export async function currentVisit(user: AuthUser, station: StationKey): Promise<VisitState | null> {
  const open = await loadOpenVisit(user.id);
  return open && open.row.station === station ? open.state : null;
}