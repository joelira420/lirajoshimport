import { Router } from "express";
import type { Response } from "express";
import { requireRole } from "./auth";
import {
  FfsError,
  completeFfsSet,
  getFfsSetDetail,
  listFfsInstallPos,
  listFfsInstallUnits,
  listFfsPoGroups,
  recordFfsInstallation,
  saveComponentProgress,
  sendFfsUnitToRepair,
} from "./ffs";
import { DashboardError } from "./dashboard";

function fail(res: Response, err: unknown) {
  if (err instanceof FfsError || err instanceof DashboardError) {
    res.status(err.status).json({ error: err.message });
    return;
  }
  console.error(err);
  res.status(500).json({ error: "Something went wrong on the server. Try again." });
}

// Supervisor-only FFS Testing endpoints
export const ffsRouter = Router();
ffsRouter.use(requireRole("supervisor"));

ffsRouter.get("/sets", async (_req, res) => {
  try {
    res.json({ groups: await listFfsPoGroups() });
  } catch (err) {
    fail(res, err);
  }
});

ffsRouter.get("/set/:setId", async (req, res) => {
  const setId = Number(req.params.setId);
  if (!Number.isInteger(setId)) {
    res.status(400).json({ error: "Invalid Flight Sim ID." });
    return;
  }
  try {
    res.json({ set: await getFfsSetDetail(setId) });
  } catch (err) {
    fail(res, err);
  }
});

ffsRouter.post("/set/:setId/component/:slotKey", async (req, res) => {
  const setId = Number(req.params.setId);
  const slotKey = String(req.params.slotKey);
  if (!Number.isInteger(setId)) {
    res.status(400).json({ error: "Invalid Flight Sim ID." });
    return;
  }
  try {
    const body = req.body ?? {};
    const set = await saveComponentProgress(req.user!, setId, slotKey, {
      verdict: body.verdict,
      remarks: body.remarks,
      checklist: body.checklist,
      rxVerdict: body.rxVerdict,
    });
    res.json({ set });
  } catch (err) {
    fail(res, err);
  }
});

ffsRouter.post("/set/:setId/component/:slotKey/send-repair", async (req, res) => {
  const setId = Number(req.params.setId);
  const slotKey = String(req.params.slotKey);
  if (!Number.isInteger(setId)) {
    res.status(400).json({ error: "Invalid Flight Sim ID." });
    return;
  }
  try {
    const set = await sendFfsUnitToRepair(req.user!, setId, slotKey);
    res.json({ set });
  } catch (err) {
    fail(res, err);
  }
});

ffsRouter.post("/set/:setId/complete", async (req, res) => {
  const setId = Number(req.params.setId);
  if (!Number.isInteger(setId)) {
    res.status(400).json({ error: "Invalid Flight Sim ID." });
    return;
  }
  try {
    const set = await completeFfsSet(req.user!, setId);
    res.json({ set });
  } catch (err) {
    fail(res, err);
  }
});

// Assembler / FTC / Supervisor FFS Installation endpoints
export const ffsInstallRouter = Router();
ffsInstallRouter.use(requireRole("ftc_repair", "assembler", "supervisor"));

ffsInstallRouter.get("/pos", async (_req, res) => {
  try {
    res.json({ pos: await listFfsInstallPos() });
  } catch (err) {
    fail(res, err);
  }
});

ffsInstallRouter.get("/po/:po/units", async (req, res) => {
  const po = String(req.params.po);
  const productCode = String(req.query.productCode ?? "").trim();
  if (!po || !productCode) {
    res.status(400).json({ error: "PO and productCode are required." });
    return;
  }
  try {
    res.json(await listFfsInstallUnits(po, productCode));
  } catch (err) {
    fail(res, err);
  }
});

ffsInstallRouter.post("/submit", async (req, res) => {
  const body = req.body ?? {};
  const unitId = Number(body.unitId);
  if (!Number.isInteger(unitId)) {
    res.status(400).json({ error: "Choose a unit." });
    return;
  }
  try {
    res.json(
      await recordFfsInstallation(req.user!, {
        unitId,
        mode: body.mode,
        simNumber: body.simNumber !== undefined && body.simNumber !== null ? Number(body.simNumber) : undefined,
        slotKey: typeof body.slotKey === "string" ? body.slotKey : undefined,
      }),
    );
  } catch (err) {
    fail(res, err);
  }
});
