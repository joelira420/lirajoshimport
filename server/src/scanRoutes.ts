import { Router } from "express";
import type { Response } from "express";
import { requireRole } from "./auth";
import type { Role } from "./auth";
import { ScanError, currentVisit, markItems, putBack, scan, submit } from "./scan";
import type { StationKey } from "./scan";


function fail(res: Response, err: unknown) {
  if (err instanceof ScanError) {
    res.status(err.status).json({ error: err.message });
    return;
  }
  console.error(err);
  res.status(500).json({ error: "Something went wrong on the server. Try again." });
}

// One set of routes per station. Only accounts with the given role may use them.
function stationRouter(station: StationKey, role: Role) {
  const router = Router();
  router.use(requireRole(role));

  // The unit this account already has open (so a refresh does not lose it).
  router.get("/current", async (req, res) => {
    try {
      res.json({ open: await currentVisit(req.user!, station) });
    } catch (err) {
      fail(res, err);
    }
  });

  // A scan from the scanner: scan 1 opens the unit, scan 2 sends it on.
  router.post("/scan", async (req, res) => {
    const code = req.body?.code;
    if (typeof code !== "string" || !code.trim()) {
      res.status(400).json({ error: "Nothing was scanned." });
      return;
    }
    try {
      res.json(await scan(req.user!, station, code));
    } catch (err) {
      fail(res, err);
    }
  });

  // Pass/Fail clicks, saved as they happen.
  router.post("/mark", async (req, res) => {
    try {
      res.json({ state: await markItems(req.user!, station, req.body?.marks) });
    } catch (err) {
      fail(res, err);
    }
  });

    // Submit: send the open unit on, with an optional comment.
  router.post("/submit", async (req, res) => {
    try {
      res.json(await submit(req.user!, station, req.body?.comment));
    } catch (err) {
      fail(res, err);
    }
  });
  
  // Put back: close the open unit without sending it on.
  router.post("/putback", async (req, res) => {
    try {
      res.json(await putBack(req.user!, station, req.body?.reason));
    } catch (err) {
      fail(res, err);
    }
  });

  return router;
}

export const ftcRouter = stationRouter("FTC", "ftc_repair");
export const clearingRouter = stationRouter("CLEARING", "clearing");
export const repairRouter = stationRouter("REPAIR", "ftc_repair");
export const packagingRouter = stationRouter("PACKAGING", "packaging");