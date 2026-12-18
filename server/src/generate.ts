import { pool } from "./db";
import type { Trf } from "./trayWip";
import type { AuthUser } from "./auth";
import { kickSheetWorker, labelRow, queueSheetRows } from "./pufSheet";

export type Batch = {
  trf: string;
  po: string;
  productCode: string;
  wipCode: string;
  productName: string;
  assembler: string;
  quantity: number;
  firstNumber: number;
  lastNumber: number;
};

type BatchRow = {
  trf: string;
  po: string;
  product_code: string;
  wip_code: string;
  product_name: string;
  assembler: string;
  quantity: number;
  first_number: number;
  last_number: number;
};

function toBatch(r: BatchRow): Batch {
  return {
    trf: r.trf,
    po: r.po,
    productCode: r.product_code,
    wipCode: r.wip_code,
    productName: r.product_name,
    assembler: r.assembler,
    quantity: r.quantity,
    firstNumber: r.first_number,
    lastNumber: r.last_number,
  };
}

export async function findBatch(trf: string): Promise<Batch | null> {
  const res = await pool.query<BatchRow>(
    "SELECT * FROM label_batches WHERE trf = $1",
    [trf],
  );
  return res.rows[0] ? toBatch(res.rows[0]) : null;
}

// Generates the unit numbers for a TRF. Safe to call twice: the second call
// returns what the first one created and never makes new units.
export async function generateBatch(t: Trf, user: AuthUser): Promise<Batch> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const existing = await client.query<BatchRow>(
      "SELECT * FROM label_batches WHERE trf = $1",
      [t.trf],
    );
    if (existing.rows[0]) {
      await client.query("ROLLBACK");
      return toBatch(existing.rows[0]);
    }

    // Take the next block of numbers for this PO + WIP code. The row is locked
    // while we change it, so two people generating at once can't get the same numbers.
    const counter = await client.query<{ last_number: number }>(
      `INSERT INTO numbering_counters (po, wip_code, last_number)
       VALUES ($1, $2, $3)
       ON CONFLICT (po, wip_code)
       DO UPDATE SET last_number = numbering_counters.last_number + $3
       RETURNING last_number`,
      [t.po, t.wipCode, t.quantity],
    );
    const lastNumber = counter.rows[0].last_number;
    const firstNumber = lastNumber - t.quantity + 1;

    const batch = await client.query<BatchRow>(
      `INSERT INTO label_batches
         (trf, po, product_code, wip_code, product_name, assembler,
          quantity, first_number, last_number)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       RETURNING *`,
      [
        t.trf,
        t.po,
        t.productCode,
        t.wipCode,
        t.productName,
        t.assembler,
        t.quantity,
        firstNumber,
        lastNumber,
      ],
    );

    await client.query(
      `INSERT INTO units (batch_id, po, wip_code, number)
       SELECT $1, $2, $3, n FROM generate_series($4::int, $5::int) AS n`,
      [
        (batch.rows[0] as BatchRow & { id: number }).id,
        t.po,
        t.wipCode,
        firstNumber,
        lastNumber,
      ],
    );

    // One row in the PUF sheet for the whole TRF (saved together with the labels).
    await queueSheetRows(client, [
      labelRow({
        trf: t.trf,
        po: t.po,
        wipCode: t.wipCode,
        quantity: t.quantity,
        firstNumber,
        lastNumber,
        preparedBy: user.displayName,
      }),
    ]);

    await client.query("COMMIT");
    kickSheetWorker();
    return toBatch(batch.rows[0]);
  } catch (err) {
    await client.query("ROLLBACK");
    // 23505 = unique violation: someone else generated this TRF at the same moment.
    if ((err as { code?: string }).code === "23505") {
      const again = await findBatch(t.trf);
      if (again) return again;
    }
    throw err;
  } finally {
    client.release();
  }
}

// The next product number that would be handed out for this PO + WIP code.
// Only a preview: the real numbers are decided when the labels are generated.
export async function peekNextNumber(
  po: string,
  wipCode: string,
): Promise<number> {
  const res = await pool.query<{ last_number: number }>(
    "SELECT last_number FROM numbering_counters WHERE po = $1 AND wip_code = $2",
    [po, wipCode],
  );
  return (res.rows[0]?.last_number ?? 0) + 1;
}