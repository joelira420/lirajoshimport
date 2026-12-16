import { Router } from "express";
import type { Response } from "express";
import { pool } from "./db";
import { requireRole } from "./auth";
import { formatUnitCode, parseQrPayload } from "./labelCode";

// Read-only. Every signed-in role may look, nobody can change anything here.
export const reportsRouter = Router();
reportsRouter.use(requireRole("ftc_repair", "clearing", "packaging", "supervisor", "rmtc", "assembler"));

function fail(res: Response, err: unknown) {
  console.error(err);
  res.status(500).json({ error: "Something went wrong on the server. Try again." });
}

type UnitListRow = {
  id: number;
  po: string;
  wip_code: string;
  number: number;
  status: string;
  trf: string;
  assembler: string;
};

function toUnit(r: UnitListRow) {
  return {
    id: r.id,
    unitCode: formatUnitCode(r.po, r.wip_code, r.number),
    trf: r.trf,
    assembler: r.assembler,
    status: r.status,
  };
}

// Every TRF with how many units are at each status. Newest first.
reportsRouter.get("/trfs", async (_req, res) => {
  try {
    const r = await pool.query<{ trf: string; status: string; n: number; last_id: number }>(
      `SELECT b.trf, u.status, count(*)::int AS n, max(u.id)::int AS last_id
         FROM units u JOIN label_batches b ON b.id = u.batch_id
        GROUP BY b.trf, u.status`,
    );
    const byTrf = new Map<string, { trf: string; total: number; lastId: number; counts: Record<string, number> }>();
    for (const row of r.rows) {
      const t = byTrf.get(row.trf) ?? { trf: row.trf, total: 0, lastId: 0, counts: {} };
      t.counts[row.status] = row.n;
      t.total += row.n;
      t.lastId = Math.max(t.lastId, row.last_id);
      byTrf.set(row.trf, t);
    }
    const trfs = [...byTrf.values()]
      .sort((a, b) => b.lastId - a.lastId)
      .map(({ trf, total, counts }) => ({ trf, total, counts }));
    res.json({ trfs });
  } catch (err) {
    fail(res, err);
  }
});

// The units of one TRF, with who is holding each one right now (if anyone).
reportsRouter.get("/trf/:trf", async (req, res) => {
  try {
    const r = await pool.query<
      UnitListRow & {
        holder: string | null;
        holder_station: string | null;
        ffs_sim_number: number | null;
        ffs_slot_key: string | null;
      }
    >(
      `SELECT u.id, u.po, u.wip_code, u.number, u.status, b.trf, b.assembler,
              h.display_name AS holder, v.station AS holder_station,
              a.sim_number AS ffs_sim_number, a.slot_key AS ffs_slot_key
         FROM units u
         JOIN label_batches b ON b.id = u.batch_id
         LEFT JOIN visits v ON v.unit_id = u.id AND v.closed_at IS NULL
         LEFT JOIN users h ON h.id = v.user_id
         LEFT JOIN ffs_assignments a ON a.unit_id = u.id AND a.state <> 'replaced'
        WHERE b.trf = $1
        ORDER BY u.po, u.wip_code, u.number`,
      [String(req.params.trf)],
    );
    res.json({
      units: r.rows.map((row) => ({
        ...toUnit(row),
        holder: row.holder,
        holderStation: row.holder_station,
        ffsSimNumber: row.ffs_sim_number,
        ffsSlotKey: row.ffs_slot_key,
      })),
    });
  } catch (err) {
    fail(res, err);
  }
});

// Find units: a scanned label gives one exact unit, typed text matches PO, WIP code or TRF.
reportsRouter.get("/units", async (req, res) => {
  try {
    const q = String(req.query.q ?? "").trim();
    if (!q) {
      res.json({ units: [] });
      return;
    }
    const scanned = parseQrPayload(q);
    const base = `SELECT u.id, u.po, u.wip_code, u.number, u.status, b.trf, b.assembler
                    FROM units u JOIN label_batches b ON b.id = u.batch_id`;
    const r = scanned
      ? await pool.query<UnitListRow>(
          `${base} WHERE u.po = $1 AND u.wip_code = $2 AND u.number = $3`,
          [scanned.po, scanned.wipCode, scanned.unitNumber],
        )
      : await pool.query<UnitListRow>(
          `${base}
            WHERE u.po ILIKE $1 OR u.wip_code ILIKE $1 OR b.trf ILIKE $1
            ORDER BY u.id DESC
            LIMIT 50`,
          [`%${q}%`],
        );
    res.json({ units: r.rows.map(toUnit) });
  } catch (err) {
    fail(res, err);
  }
});

// One unit and everything that happened to it, oldest first.
reportsRouter.get("/unit/:id", async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      res.status(400).json({ error: "Invalid unit." });
      return;
    }
    const u = await pool.query<
      UnitListRow & {
        holder: string | null;
        holder_station: string | null;
        product_code: string;
        ffs_sim_number: number | null;
        ffs_slot_key: string | null;
        ffs_state: string | null;
      }
    >(
      `SELECT u.id, u.po, u.wip_code, u.number, u.status, b.trf, b.assembler, b.product_code,
              h.display_name AS holder, v.station AS holder_station,
              a.sim_number AS ffs_sim_number, a.slot_key AS ffs_slot_key, a.state AS ffs_state
         FROM units u
         JOIN label_batches b ON b.id = u.batch_id
         LEFT JOIN visits v ON v.unit_id = u.id AND v.closed_at IS NULL
         LEFT JOIN users h ON h.id = v.user_id
         LEFT JOIN ffs_assignments a ON a.unit_id = u.id AND a.state <> 'replaced'
        WHERE u.id = $1`,
      [id],
    );
    const row = u.rows[0];
    if (!row) {
      res.status(404).json({ error: "This unit is not in the system." });
      return;
    }
    const ev = await pool.query(
      `SELECT id, at, type, station, username, details
         FROM events WHERE unit_id = $1 ORDER BY id`,
      [id],
    );
    res.json({
      unit: {
        ...toUnit(row),
        productCode: row.product_code,
        holder: row.holder,
        holderStation: row.holder_station,
        ffsSimNumber: row.ffs_sim_number,
        ffsSlotKey: row.ffs_slot_key,
        ffsState: row.ffs_state,
      },
      events: ev.rows,
    });
  } catch (err) {
    fail(res, err);
  }
});
