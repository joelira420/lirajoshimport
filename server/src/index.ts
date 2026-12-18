import "dotenv/config";
import express from "express";
import type { Response } from "express";
import { lookupTrf, LookupError } from "./trayWip";
import type { Trf } from "./trayWip";
import { findBatch, generateBatch, peekNextNumber } from "./generate";
import type { Batch } from "./generate";
import { pool } from "./db";
import { loadUser, requireRole } from "./auth";
import { authRouter, enforcePasswordChange } from "./authRoutes";
import { getChecklist } from "./checklists";
import { clearingRouter, ftcRouter, packagingRouter, repairRouter } from "./scanRoutes";
import { ffsInstallRouter, ffsRouter } from "./ffsRoutes";
import { reportsRouter } from "./reports";
import { accountsRouter } from "./accountRoutes";
import { startSheetWorker } from "./pufSheet";
import { startTrayWipCache } from "./trayWip";
import { startDashboardCache } from "./dashboard";
import { announceWrites, liveHandler } from "./live";

const app = express();
const port = Number(process.env.PORT ?? 3000);

app.use(express.json());
app.use(loadUser);
app.use(enforcePasswordChange);
app.use("/api", announceWrites);
app.get("/api/live", liveHandler);
app.use("/api/auth", authRouter);
app.use("/api/ftc", ftcRouter);
app.use("/api/clearing", clearingRouter);
app.use("/api/repair", repairRouter);
app.use("/api/packaging", packagingRouter);
app.use("/api/ffs", ffsRouter);
app.use("/api/ffs-install", ffsInstallRouter);
app.use("/api/reports", reportsRouter);
app.use("/api/accounts", accountsRouter);

function sendError(res: Response, err: unknown) {
  if (err instanceof LookupError) {
    res.status(err.status).json({ error: err.message });
  } else {
    console.error(err);
    res
      .status(502)
      .json({ error: "Something went wrong on the server. Try again." });
  }
}

// The shape the screen receives for a TRF, generated or not.
function fromSheet(t: Trf, nextFirstNumber: number) {
  return { 
    ...t, 
    labelsGenerated: false, 
    firstNumber: null, 
    lastNumber: null,
    nextFirstNumber,
  };

}
function fromBatch(b: Batch) {
  return { ...b, labelsGenerated: true, nextFirstNumber: null };
}

app.get("/api/health", (_req, res) => {
  res.json({ status: "ok" });
});

app.get("/api/health/db", async (_req, res) => {
  try {
    const result = await pool.query("SELECT now() AS time");
    res.json({ status: "ok", time: result.rows[0].time });
  } catch (err) {
    console.error(err);
    res
      .status(500)
      .json({ status: "error", error: "Cannot reach the database." });
  }
});

// Look up a TRF. If its labels were already generated, return the saved batch.
app.get("/api/trf/:trf", requireRole("rmtc", "supervisor"), async (req, res) => {
   const trf = String(req.params.trf);

  if (!/^\d{4}$/.test(trf)) {
    res.status(400).json({ error: "TRF number must be 4 digits." });
    return;
  }

  try {
    const data = await lookupTrf(trf);
    const batch = await findBatch(trf);
    if (batch) {
      res.json(fromBatch(batch));
    } else {
      const next = await peekNextNumber(data.po, data.wipCode);
      res.json(fromSheet(data, next));
    }
  } catch (err) {
    sendError(res, err);
  }
});

// Generate the unit numbers for a TRF (once only).
app.post("/api/trf/:trf/generate", requireRole("rmtc", "supervisor"), async (req, res) => {
   const trf = String(req.params.trf);

  if (!/^\d{4}$/.test(trf)) {
    res.status(400).json({ error: "TRF number must be 4 digits." });
    return;
  }

  try {
    const data = await lookupTrf(trf);
    const batch = await generateBatch(data, req.user!);
    res.json(fromBatch(batch));
  } catch (err) {
    sendError(res, err);
  }
});

app.get(
  "/api/checklist/:wipCode",
  requireRole("ftc_repair", "clearing", "supervisor"),
  (req, res) => {
    const found = getChecklist(String(req.params.wipCode));
    if (!found) {
      res.status(404).json({ error: "No checklist for this WIP code." });
      return;
    }
    res.json(found);
  },
);

app.listen(port, () => {
  startTrayWipCache();
  startDashboardCache();
  startSheetWorker();
  console.log(`Server listening on http://localhost:${port}`);
});

