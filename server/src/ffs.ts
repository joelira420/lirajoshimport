import type { PoolClient } from "pg";
import { pool } from "./db";
import type { AuthUser } from "./auth";
import { getFfsPoQty, DashboardError } from "./dashboard";
import { FFS_COMPONENTS, getComponentBySlot, slotsForWipCode } from "./ffsChecklists";
import { formatUnitCode } from "./labelCode";

export class FfsError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export function isFfsComponent(productCode: string, wipCode: string): boolean {
  return productCode.trim().toUpperCase() !== wipCode.trim().toUpperCase();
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

async function logFfsEvent(
  client: PoolClient,
  e: {
    type: string;
    station?: string;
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
      e.station ?? "FFS",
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

// Ensures ffs_sets rows 1..poQty exist for this (po, productCode).
export async function ensureFfsSets(
  client: PoolClient,
  po: string,
  productCode: string,
  poQty: number,
): Promise<void> {
  if (poQty <= 0) return;
  await client.query(
    `INSERT INTO ffs_sets (po, product_code, sim_number)
     SELECT $1, $2, n FROM generate_series(1, $3::int) AS n
     ON CONFLICT (po, product_code, sim_number) DO NOTHING`,
    [po, productCode, poQty],
  );
}

export type FfsAssignmentResult = {
  simNumber: number | null;
  slotKey: string;
  isSpare: boolean;
  poQty: number;
};

// Called inside Clearing's submit transaction when a Full Set component passes Clearing.
export async function assignClearedUnitToSim(
  client: PoolClient,
  params: {
    unit: { id: number; po: string; wip_code: string; number: number };
    productCode: string;
    poQty: number;
    user: AuthUser;
  },
): Promise<FfsAssignmentResult> {
  const { unit, productCode, poQty, user } = params;
  await ensureFfsSets(client, unit.po, productCode, poQty);

  // If this unit already has an active assignment (e.g. re-cleared without being replaced), return it.
  const existing = await client.query<{ sim_number: number | null; slot_key: string }>(
    `SELECT sim_number, slot_key
       FROM ffs_assignments
      WHERE unit_id = $1 AND state <> 'replaced'
      LIMIT 1`,
    [unit.id],
  );
  if (existing.rows[0]) {
    const row = existing.rows[0];
    return {
      simNumber: row.sim_number,
      slotKey: row.slot_key,
      isSpare: row.sim_number === null,
      poQty,
    };
  }

  const candidateSlots = slotsForWipCode(unit.wip_code);
  const fallbackSlot = unit.wip_code.trim().toUpperCase();
  const slots = candidateSlots.length > 0 ? candidateSlots : [fallbackSlot];

  // Lock the sim rows for this PO + productCode so concurrent Clearing submits don't collide.
  const setsRes = await client.query<{ id: number; sim_number: number }>(
    `SELECT id, sim_number
       FROM ffs_sets
      WHERE po = $1 AND product_code = $2 AND sim_number <= $3
      ORDER BY sim_number
      FOR UPDATE`,
    [unit.po, productCode, poQty],
  );

  const activeRes = await client.query<{ ffs_set_id: number; slot_key: string }>(
    `SELECT ffs_set_id, slot_key
       FROM ffs_assignments
      WHERE po = $1 AND product_code = $2
        AND ffs_set_id IS NOT NULL
        AND state <> 'replaced'
        AND slot_key = ANY($3::text[])`,
    [unit.po, productCode, slots],
  );

  const occupied = new Set(activeRes.rows.map((r) => `${r.ffs_set_id}:${r.slot_key}`));

  let chosenSetId: number | null = null;
  let chosenSim: number | null = null;
  let chosenSlot = slots[0];

  outer: for (const s of setsRes.rows) {
    for (const sk of slots) {
      if (!occupied.has(`${s.id}:${sk}`)) {
        chosenSetId = s.id;
        chosenSim = s.sim_number;
        chosenSlot = sk;
        break outer;
      }
    }
  }

  await client.query(
    `INSERT INTO ffs_assignments (ffs_set_id, po, product_code, sim_number, slot_key, unit_id, state)
     VALUES ($1, $2, $3, $4, $5, $6, 'assigned')`,
    [chosenSetId, unit.po, productCode, chosenSim, chosenSlot, unit.id],
  );

  await logFfsEvent(client, {
    type: "FFS_ASSIGNED",
    station: "CLEARING",
    user,
    unit,
    details: {
      productCode,
      simNumber: chosenSim,
      slotKey: chosenSlot,
      isSpare: chosenSim === null,
      poQty,
    },
  });

  return {
    simNumber: chosenSim,
    slotKey: chosenSlot,
    isSpare: chosenSim === null,
    poQty,
  };
}

// Helper: safely read PO QTY from Dashboard without crashing the whole list if one PO is missing.
async function safePoQty(po: string, productCode: string): Promise<{ poQty: number | null; error: string | null }> {
  try {
    const qty = await getFfsPoQty(po, productCode);
    return { poQty: qty, error: null };
  } catch (err) {
    const msg = err instanceof DashboardError ? err.message : "Could not read PO QTY from Dashboard.";
    return { poQty: null, error: msg };
  }
}

// ---------------- Supervisor: FFS Testing ----------------

export type FfsSetSummary = {
  id: number;
  po: string;
  productCode: string;
  simNumber: number;
  status: string;
  updatedAt: string;
  completedAt: string | null;
  installedCount: number;
  assignedCount: number;
  passedCount: number;
  repairCount: number;
  totalComponents: number;
};

export type FfsPoGroup = {
  po: string;
  productCode: string;
  poQty: number | null;
  dashboardError: string | null;
  sets: FfsSetSummary[];
};

export async function listFfsPoGroups(): Promise<FfsPoGroup[]> {
  // Find every distinct (po, product_code) that has FFS component batches.
  const pairsRes = await pool.query<{ po: string; product_code: string }>(
    `SELECT DISTINCT po, product_code
       FROM label_batches
      WHERE upper(trim(product_code)) <> upper(trim(wip_code))
      ORDER BY po DESC, product_code`,
  );

  const groups: FfsPoGroup[] = [];
  for (const p of pairsRes.rows) {
    const { poQty, error } = await safePoQty(p.po, p.product_code);
    if (poQty !== null) {
      const client = await pool.connect();
      try {
        await ensureFfsSets(client, p.po, p.product_code, poQty);
      } finally {
        client.release();
      }
    }

    const setsRes = await pool.query<{
      id: number;
      po: string;
      product_code: string;
      sim_number: number;
      status: string;
      updated_at: Date;
      completed_at: Date | null;
      installed_count: number;
      assigned_count: number;
    }>(
      `SELECT s.id, s.po, s.product_code, s.sim_number, s.status, s.updated_at, s.completed_at,
              COUNT(a.id) FILTER (WHERE a.state = 'installed')::int AS installed_count,
              COUNT(a.id)::int AS assigned_count
         FROM ffs_sets s
         LEFT JOIN ffs_assignments a
           ON a.ffs_set_id = s.id AND a.state <> 'replaced'
        WHERE s.po = $1 AND s.product_code = $2
          ${poQty !== null ? "AND s.sim_number <= $3" : ""}
        GROUP BY s.id
        ORDER BY s.sim_number`,
      poQty !== null ? [p.po, p.product_code, poQty] : [p.po, p.product_code],
    );

    // Count Pass / Repair marks for each sim.
    const verdictCountsRes = await pool.query<{
      ffs_set_id: number;
      passed_count: number;
      repair_count: number;
    }>(
      `SELECT r.ffs_set_id,
              COUNT(*) FILTER (WHERE r.verdict = 'pass')::int AS passed_count,
              COUNT(*) FILTER (WHERE r.verdict = 'repair')::int AS repair_count
         FROM ffs_component_results r
         JOIN ffs_sets s ON s.id = r.ffs_set_id
        WHERE s.po = $1 AND s.product_code = $2
        GROUP BY r.ffs_set_id`,
      [p.po, p.product_code],
    );
    const vMap = new Map(verdictCountsRes.rows.map((v) => [v.ffs_set_id, v]));

    groups.push({
      po: p.po,
      productCode: p.product_code,
      poQty,
      dashboardError: error,
      sets: setsRes.rows.map((r) => {
        const vc = vMap.get(r.id);
        return {
          id: r.id,
          po: r.po,
          productCode: r.product_code,
          simNumber: r.sim_number,
          status: r.status,
          updatedAt: new Date(r.updated_at).toISOString(),
          completedAt: r.completed_at ? new Date(r.completed_at).toISOString() : null,
          installedCount: r.installed_count,
          assignedCount: r.assigned_count,
          passedCount: vc?.passed_count ?? 0,
          repairCount: vc?.repair_count ?? 0,
          totalComponents: FFS_COMPONENTS.length,
        };
      }),
    });
  }

  return groups;
}

export type FfsSetComponentState = {
  slotKey: string;
  shortCode: string;
  name: string;
  pid: string;
  hasRx: boolean;
  checklistSummary: string;
  items: { no: number; text: string }[];
  assignment: {
    id: number;
    unitId: number;
    unitCode: string;
    trf: string;
    wipCode: string;
    unitNumber: number;
    assembler: string;
    unitStatus: string;
    state: string;
    assignedAt: string;
    installedAt: string | null;
  } | null;
  verdict: "pass" | "repair" | null;
  remarks: string;
  checklist: Record<string, boolean>;
  rxVerdict: "pass" | "fail" | null;
  testedByName: string | null;
  updatedAt: string | null;
};

export type FfsSetDetail = {
  id: number;
  po: string;
  productCode: string;
  simNumber: number;
  status: string;
  updatedAt: string;
  completedAt: string | null;
  components: FfsSetComponentState[];
};

export async function getFfsSetDetail(setId: number): Promise<FfsSetDetail> {
  const setRes = await pool.query<{
    id: number;
    po: string;
    product_code: string;
    sim_number: number;
    status: string;
    updated_at: Date;
    completed_at: Date | null;
  }>("SELECT * FROM ffs_sets WHERE id = $1", [setId]);
  const s = setRes.rows[0];
  if (!s) throw new FfsError(404, "Flight Sim set not found.");

  const assignRes = await pool.query<{
    id: number;
    slot_key: string;
    unit_id: number;
    state: string;
    assigned_at: Date;
    installed_at: Date | null;
    po: string;
    wip_code: string;
    number: number;
    unit_status: string;
    trf: string;
    assembler: string;
  }>(
    `SELECT a.id, a.slot_key, a.unit_id, a.state, a.assigned_at, a.installed_at,
            u.po, u.wip_code, u.number, u.status AS unit_status,
            b.trf, b.assembler
       FROM ffs_assignments a
       JOIN units u ON u.id = a.unit_id
       JOIN label_batches b ON b.id = u.batch_id
      WHERE a.ffs_set_id = $1 AND a.state <> 'replaced'`,
    [setId],
  );
  const assignBySlot = new Map(assignRes.rows.map((a) => [a.slot_key, a]));

  const resultsRes = await pool.query<{
    slot_key: string;
    verdict: "pass" | "repair" | null;
    remarks: string;
    checklist: Record<string, boolean>;
    rx_verdict: "pass" | "fail" | null;
    tested_by_name: string | null;
    updated_at: Date;
  }>("SELECT * FROM ffs_component_results WHERE ffs_set_id = $1", [setId]);
  const resBySlot = new Map(resultsRes.rows.map((r) => [r.slot_key, r]));

  const components: FfsSetComponentState[] = FFS_COMPONENTS.map((def) => {
    const a = assignBySlot.get(def.slotKey);
    const r = resBySlot.get(def.slotKey);
    return {
      slotKey: def.slotKey,
      shortCode: def.shortCode,
      name: def.name,
      pid: def.pid,
      hasRx: def.hasRx,
      checklistSummary: def.checklistSummary,
      items: def.items,
      assignment: a
        ? {
            id: a.id,
            unitId: a.unit_id,
            unitCode: formatUnitCode(a.po, a.wip_code, a.number),
            trf: a.trf,
            wipCode: a.wip_code,
            unitNumber: a.number,
            assembler: a.assembler,
            unitStatus: a.unit_status,
            state: a.state,
            assignedAt: new Date(a.assigned_at).toISOString(),
            installedAt: a.installed_at ? new Date(a.installed_at).toISOString() : null,
          }
        : null,
      verdict: r?.verdict ?? null,
      remarks: r?.remarks ?? "",
      checklist: r?.checklist ?? {},
      rxVerdict: r?.rx_verdict ?? null,
      testedByName: r?.tested_by_name ?? null,
      updatedAt: r ? new Date(r.updated_at).toISOString() : null,
    };
  });

  return {
    id: s.id,
    po: s.po,
    productCode: s.product_code,
    simNumber: s.sim_number,
    status: s.status,
    updatedAt: new Date(s.updated_at).toISOString(),
    completedAt: s.completed_at ? new Date(s.completed_at).toISOString() : null,
    components,
  };
}

// Saves the supervisor's Pass / Repair mark and remarks for one component.
// This is only a quick view of which components have issues: it does not touch
// the unit's status and does not write to Unit history.
export async function saveComponentProgress(
  user: AuthUser,
  setId: number,
  slotKey: string,
  patch: {
    verdict?: "pass" | "repair" | null;
    remarks?: string;
    checklist?: Record<string, boolean>;
    rxVerdict?: "pass" | "fail" | null;
  },
): Promise<FfsSetDetail> {
  const def = getComponentBySlot(slotKey);
  if (!def) throw new FfsError(404, `Unknown component slot ${slotKey}.`);

  await inTransaction(async (client) => {
    const setRes = await client.query<{ id: number; status: string }>(
      "SELECT id, status FROM ffs_sets WHERE id = $1 FOR UPDATE",
      [setId],
    );
    const s = setRes.rows[0];
    if (!s) throw new FfsError(404, "Flight Sim set not found.");
    if (s.status === "Passed") {
      throw new FfsError(409, "This Flight Sim already passed testing and is closed.");
    }

    const activeAssign = await client.query<{ unit_id: number }>(
      `SELECT unit_id
         FROM ffs_assignments
        WHERE ffs_set_id = $1 AND slot_key = $2 AND state <> 'replaced'`,
      [setId, slotKey],
    );
    const unitId = activeAssign.rows[0]?.unit_id ?? null;

    const existing = await client.query<{
      verdict: "pass" | "repair" | null;
      remarks: string;
      checklist: Record<string, boolean>;
      rx_verdict: "pass" | "fail" | null;
    }>(
      "SELECT verdict, remarks, checklist, rx_verdict FROM ffs_component_results WHERE ffs_set_id = $1 AND slot_key = $2",
      [setId, slotKey],
    );
    const cur = existing.rows[0];

    const nextVerdict = patch.verdict !== undefined ? patch.verdict : (cur?.verdict ?? null);
    if (nextVerdict !== null && nextVerdict !== "pass" && nextVerdict !== "repair") {
      throw new FfsError(400, "Verdict must be Pass or Repair.");
    }
    const nextRemarks =
      patch.remarks !== undefined ? String(patch.remarks).slice(0, 1000) : (cur?.remarks ?? "");
    const nextChecklist = patch.checklist !== undefined ? patch.checklist : (cur?.checklist ?? {});
    const nextRx = patch.rxVerdict !== undefined ? patch.rxVerdict : (cur?.rx_verdict ?? null);

    await client.query(
      `INSERT INTO ffs_component_results
         (ffs_set_id, slot_key, unit_id, verdict, remarks, checklist, rx_verdict, tested_by, tested_by_name, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7, $8, $9, now())
       ON CONFLICT (ffs_set_id, slot_key)
       DO UPDATE SET
         unit_id = COALESCE(EXCLUDED.unit_id, ffs_component_results.unit_id),
         verdict = EXCLUDED.verdict,
         remarks = EXCLUDED.remarks,
         checklist = EXCLUDED.checklist,
         rx_verdict = EXCLUDED.rx_verdict,
         tested_by = EXCLUDED.tested_by,
         tested_by_name = EXCLUDED.tested_by_name,
         updated_at = now()`,
      [
        setId,
        slotKey,
        unitId,
        nextVerdict,
        nextRemarks,
        JSON.stringify(nextChecklist),
        nextRx,
        user.id,
        user.displayName,
      ],
    );

    // Update the sim's overall status from its saved marks.
    const counts = await client.query<{ repair_n: number; tested_n: number }>(
      `SELECT COUNT(*) FILTER (WHERE verdict = 'repair')::int AS repair_n,
              COUNT(*) FILTER (WHERE verdict IS NOT NULL)::int AS tested_n
         FROM ffs_component_results
        WHERE ffs_set_id = $1`,
      [setId],
    );
    const { repair_n, tested_n } = counts.rows[0];
    const nextStatus = repair_n > 0 ? "Needs Repair" : tested_n > 0 ? "In Testing" : "Building";

    await client.query("UPDATE ffs_sets SET status = $2, updated_at = now() WHERE id = $1", [
      setId,
      nextStatus,
    ]);
  });

  return getFfsSetDetail(setId);
}

// Marks the entire Flight Sim as Passed once all 16 components have verdict === 'pass'.
export async function completeFfsSet(user: AuthUser, setId: number): Promise<FfsSetDetail> {
  await inTransaction(async (client) => {
    const setRes = await client.query<{ id: number; sim_number: number }>(
      "SELECT id, sim_number FROM ffs_sets WHERE id = $1 FOR UPDATE",
      [setId],
    );
    const s = setRes.rows[0];
    if (!s) throw new FfsError(404, "Flight Sim set not found.");

    const resultsRes = await client.query<{ slot_key: string; verdict: string | null }>(
      "SELECT slot_key, verdict FROM ffs_component_results WHERE ffs_set_id = $1",
      [setId],
    );
    const bySlot = new Map(resultsRes.rows.map((r) => [r.slot_key, r.verdict]));
    const notPassed = FFS_COMPONENTS.filter((c) => bySlot.get(c.slotKey) !== "pass");
    if (notPassed.length > 0) {
      throw new FfsError(
        409,
        `${notPassed.length} component(s) not marked Pass yet (${notPassed.map((c) => c.shortCode).join(", ")}).`,
      );
    }

    await client.query(
      "UPDATE ffs_sets SET status = 'Passed', completed_at = now(), updated_at = now() WHERE id = $1",
      [setId],
    );

    const unitsRes = await client.query<{
      unit_id: number;
      slot_key: string;
      po: string;
      wip_code: string;
      number: number;
    }>(
      `SELECT a.unit_id, a.slot_key, u.po, u.wip_code, u.number
         FROM ffs_assignments a
         JOIN units u ON u.id = a.unit_id
        WHERE a.ffs_set_id = $1 AND a.state = 'installed'`,
      [setId],
    );

    for (const u of unitsRes.rows) {
      await client.query("UPDATE units SET status = 'FFS Passed' WHERE id = $1", [u.unit_id]);
      await logFfsEvent(client, {
        type: "FFS_PASSED",
        station: "FFS",
        user,
        unit: { id: u.unit_id, po: u.po, wip_code: u.wip_code, number: u.number },
        details: { simNumber: s.sim_number, slotKey: u.slot_key },
      });
    }
  });

  return getFfsSetDetail(setId);
}

// ---------------- Assembler: FFS Installation ----------------

export type FfsInstallPo = {
  po: string;
  productCode: string;
  poQty: number | null;
  awaitingCount: number;
  installedCount: number;
};

export async function listFfsInstallPos(): Promise<FfsInstallPo[]> {
  const res = await pool.query<{
    po: string;
    product_code: string;
    awaiting_count: number;
    installed_count: number;
  }>(
    `SELECT b.po, b.product_code,
            COUNT(*) FILTER (WHERE u.status = 'Awaiting FFS installation')::int AS awaiting_count,
            COUNT(*) FILTER (WHERE u.status = 'FFS Installed')::int AS installed_count
       FROM units u
       JOIN label_batches b ON b.id = u.batch_id
      WHERE upper(trim(b.product_code)) <> upper(trim(b.wip_code))
      GROUP BY b.po, b.product_code
      ORDER BY b.po DESC, b.product_code`,
  );

  const out: FfsInstallPo[] = [];
  for (const r of res.rows) {
    const { poQty } = await safePoQty(r.po, r.product_code);
    out.push({
      po: r.po,
      productCode: r.product_code,
      poQty,
      awaitingCount: r.awaiting_count,
      installedCount: r.installed_count,
    });
  }
  return out;
}

export type FfsInstallUnit = {
  unitId: number;
  unitCode: string;
  trf: string;
  po: string;
  productCode: string;
  wipCode: string;
  unitNumber: number;
  assembler: string;
  status: string;
  assignedSimNumber: number | null;
  slotKey: string | null;
  isSpare: boolean;
  assignmentState: string | null;
};

export type FfsSimSlotStatus = {
  simNumber: number;
  slotKey: string;
  slotName: string;
  occupiedUnitCode: string | null;
  occupiedState: string | null;
};

export async function listFfsInstallUnits(po: string, productCode: string) {
  const { poQty, error } = await safePoQty(po, productCode);
  if (poQty !== null) {
    const client = await pool.connect();
    try {
      await ensureFfsSets(client, po, productCode, poQty);
    } finally {
      client.release();
    }
  }

  const unitsRes = await pool.query<{
    unit_id: number;
    po: string;
    wip_code: string;
    number: number;
    status: string;
    trf: string;
    product_code: string;
    assembler: string;
    sim_number: number | null;
    slot_key: string | null;
    assignment_state: string | null;
  }>(
    `SELECT u.id AS unit_id, u.po, u.wip_code, u.number, u.status,
            b.trf, b.product_code, b.assembler,
            a.sim_number, a.slot_key, a.state AS assignment_state
       FROM units u
       JOIN label_batches b ON b.id = u.batch_id
       LEFT JOIN ffs_assignments a ON a.unit_id = u.id AND a.state <> 'replaced'
      WHERE b.po = $1 AND b.product_code = $2
        AND u.status IN ('Awaiting FFS installation', 'FFS Installed')
      ORDER BY CASE u.status WHEN 'Awaiting FFS installation' THEN 0 ELSE 1 END,
               a.sim_number NULLS LAST, u.wip_code, u.number`,
    [po, productCode],
  );

  const simsRes = await pool.query<{
    sim_number: number;
    slot_key: string;
    state: string;
    po: string;
    wip_code: string;
    number: number;
  }>(
    `SELECT s.sim_number, a.slot_key, a.state, u.po, u.wip_code, u.number
       FROM ffs_sets s
       JOIN ffs_assignments a ON a.ffs_set_id = s.id AND a.state <> 'replaced'
       JOIN units u ON u.id = a.unit_id
      WHERE s.po = $1 AND s.product_code = $2
      ORDER BY s.sim_number, a.slot_key`,
    [po, productCode],
  );

  return {
    po,
    productCode,
    poQty,
    dashboardError: error,
    units: unitsRes.rows.map((r): FfsInstallUnit => ({
      unitId: r.unit_id,
      unitCode: formatUnitCode(r.po, r.wip_code, r.number),
      trf: r.trf,
      po: r.po,
      productCode: r.product_code,
      wipCode: r.wip_code,
      unitNumber: r.number,
      assembler: r.assembler,
      status: r.status,
      assignedSimNumber: r.sim_number,
      slotKey: r.slot_key,
      isSpare: r.assignment_state !== null && r.sim_number === null,
      assignmentState: r.assignment_state,
    })),
    occupiedSlots: simsRes.rows.map((r): FfsSimSlotStatus => ({
      simNumber: r.sim_number,
      slotKey: r.slot_key,
      slotName: getComponentBySlot(r.slot_key)?.name ?? r.slot_key,
      occupiedUnitCode: formatUnitCode(r.po, r.wip_code, r.number),
      occupiedState: r.state,
    })),
  };
}

export async function recordFfsInstallation(
  user: AuthUser,
  params: {
    unitId: number;
    simNumber?: number;
    slotKey?: string;
  },
) {
  return inTransaction(async (client) => {
    const unitRes = await client.query<{
      id: number;
      po: string;
      wip_code: string;
      number: number;
      status: string;
      product_code: string;
    }>(
      `SELECT u.id, u.po, u.wip_code, u.number, u.status, b.product_code
         FROM units u
         JOIN label_batches b ON b.id = u.batch_id
        WHERE u.id = $1
        FOR UPDATE OF u`,
      [params.unitId],
    );
    const unit = unitRes.rows[0];
    if (!unit) throw new FfsError(404, "Unit not found.");
    if (unit.status !== "Awaiting FFS installation") {
      throw new FfsError(
        409,
        `${formatUnitCode(unit.po, unit.wip_code, unit.number)} has status "${unit.status}", not Awaiting FFS installation.`,
      );
    }

    const curAssignRes = await client.query<{
      id: number;
      ffs_set_id: number | null;
      sim_number: number | null;
      slot_key: string;
    }>(
      "SELECT id, ffs_set_id, sim_number, slot_key FROM ffs_assignments WHERE unit_id = $1 AND state <> 'replaced' FOR UPDATE",
      [unit.id],
    );
    const curAssign = curAssignRes.rows[0];

    const candidateSlots = slotsForWipCode(unit.wip_code);
    const fallbackSlot = unit.wip_code.trim().toUpperCase();
    const validSlots = candidateSlots.length > 0 ? candidateSlots : [fallbackSlot];

    const targetSim = params.simNumber ?? curAssign?.sim_number ?? null;
    if (!targetSim || !Number.isInteger(targetSim) || targetSim <= 0) {
      throw new FfsError(400, "Choose which Flight Sim number this unit was installed in.");
    }

    const setRes = await client.query<{ id: number; sim_number: number }>(
      "SELECT id, sim_number FROM ffs_sets WHERE po = $1 AND product_code = $2 AND sim_number = $3 FOR UPDATE",
      [unit.po, unit.product_code, targetSim],
    );
    const targetSet = setRes.rows[0];
    if (!targetSet) {
      throw new FfsError(404, `Flight Sim #${targetSim} for PO ${unit.po} was not found.`);
    }

    // Which positions of this WIP code are already filled in this sim?
    const takenRes = await client.query<{
      slot_key: string;
      po: string;
      wip_code: string;
      number: number;
    }>(
      `SELECT a.slot_key, u.po, u.wip_code, u.number
         FROM ffs_assignments a
         JOIN units u ON u.id = a.unit_id
        WHERE a.ffs_set_id = $1
          AND a.slot_key = ANY($2::text[])
          AND a.state <> 'replaced'
          AND a.unit_id <> $3
        FOR UPDATE OF a`,
      [targetSet.id, validSlots, unit.id],
    );
    const taken = new Map(takenRes.rows.map((r) => [r.slot_key, r]));

    // Use the position the assembler chose. Otherwise keep the one this unit
    // was assigned. Otherwise take the first empty position (this matters for
    // G1T-XFD, which has two positions per sim).
    let targetSlot: string;
    if (params.slotKey && validSlots.includes(params.slotKey)) {
      targetSlot = params.slotKey;
    } else if (
      curAssign &&
      curAssign.ffs_set_id === targetSet.id &&
      validSlots.includes(curAssign.slot_key)
    ) {
      targetSlot = curAssign.slot_key;
    } else {
      targetSlot = validSlots.find((s) => !taken.has(s)) ?? validSlots[0];
    }

    const occupant = taken.get(targetSlot);
    if (occupant) {
      throw new FfsError(
        409,
        `Flight Sim #${targetSim} (${targetSlot}) already has ${formatUnitCode(occupant.po, occupant.wip_code, occupant.number)} installed. Pick another Flight Sim or position.`,
      );
    }

    if (curAssign) {
      await client.query(
        `UPDATE ffs_assignments
            SET ffs_set_id = $2, sim_number = $3, slot_key = $4, state = 'installed',
                installed_at = now(), installed_by = $5
          WHERE id = $1`,
        [curAssign.id, targetSet.id, targetSim, targetSlot, user.id],
      );
    } else {
      await client.query(
        `INSERT INTO ffs_assignments
           (ffs_set_id, po, product_code, sim_number, slot_key, unit_id, state, installed_at, installed_by)
         VALUES ($1, $2, $3, $4, $5, $6, 'installed', now(), $7)`,
        [targetSet.id, unit.po, unit.product_code, targetSim, targetSlot, unit.id, user.id],
      );
    }

    await client.query("UPDATE units SET status = 'FFS Installed' WHERE id = $1", [unit.id]);

    // Link the unit to its slot's test row (the supervisor's marks stay as they are).
    await client.query(
      `INSERT INTO ffs_component_results (ffs_set_id, slot_key, unit_id, updated_at)
       VALUES ($1, $2, $3, now())
       ON CONFLICT (ffs_set_id, slot_key)
       DO UPDATE SET unit_id = EXCLUDED.unit_id, updated_at = now()`,
      [targetSet.id, targetSlot, unit.id],
    );

    await logFfsEvent(client, {
      type: "FFS_INSTALLED",
      station: "FFS_INSTALL",
      user,
      unit: { id: unit.id, po: unit.po, wip_code: unit.wip_code, number: unit.number },
      details: { simNumber: targetSim, slotKey: targetSlot },
    });

    return {
      ok: true,
      unitCode: formatUnitCode(unit.po, unit.wip_code, unit.number),
      simNumber: targetSim,
      slotKey: targetSlot,
      status: "FFS Installed",
    };
  });
}

// Undo a mistaken "Installed" click. The unit goes back to the unassigned pool
// (no sim number, no position), and that position's test result is cleared.
// Nothing is logged, by request.
export async function undoFfsInstallation(params: { unitId: number }) {
  return inTransaction(async (client) => {
    const unitRes = await client.query<{
      id: number;
      po: string;
      wip_code: string;
      number: number;
      status: string;
    }>(
      `SELECT id, po, wip_code, number, status
         FROM units
        WHERE id = $1
        FOR UPDATE`,
      [params.unitId],
    );
    const unit = unitRes.rows[0];
    if (!unit) throw new FfsError(404, "Unit not found.");
    if (unit.status !== "FFS Installed") {
      throw new FfsError(
        409,
        `${formatUnitCode(unit.po, unit.wip_code, unit.number)} is "${unit.status}". Only units marked FFS Installed can be undone.`,
      );
    }

    const assignRes = await client.query<{
      id: number;
      ffs_set_id: number | null;
      slot_key: string;
      state: string;
    }>(
      "SELECT id, ffs_set_id, slot_key, state FROM ffs_assignments WHERE unit_id = $1 AND state <> 'replaced' FOR UPDATE",
      [unit.id],
    );
    const assign = assignRes.rows[0];
    if (assign && assign.state !== "installed") {
      throw new FfsError(409, "This unit is not in the installed state, so there is nothing to undo.");
    }

    if (assign) {
      // Clear this position's test result, but only if it belongs to this unit.
      if (assign.ffs_set_id !== null) {
        await client.query(
          "DELETE FROM ffs_component_results WHERE ffs_set_id = $1 AND slot_key = $2 AND unit_id = $3",
          [assign.ffs_set_id, assign.slot_key, unit.id],
        );
      }
      // Back to the unassigned pool: the assignment row is removed.
      await client.query("DELETE FROM ffs_assignments WHERE id = $1", [assign.id]);
    }

    await client.query("UPDATE units SET status = 'Awaiting FFS installation' WHERE id = $1", [unit.id]);

    return {
      ok: true,
      unitCode: formatUnitCode(unit.po, unit.wip_code, unit.number),
      status: "Awaiting FFS installation",
    };
  });
}