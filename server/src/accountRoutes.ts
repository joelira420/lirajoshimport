import { Router } from "express";
import type { Request, Response } from "express";
import { pool } from "./db";
import { hashPassword, requireRole } from "./auth";
import type { Role } from "./auth";
import { formatUnitCode } from "./labelCode";

// Everything here is for the supervisor only. The server checks it, not just the menu.
export const accountsRouter = Router();
accountsRouter.use(requireRole("supervisor"));

const STARTING_PASSWORD = "default";
// Supervisor accounts are never created or changed from this page.
const CREATABLE: Role[] = ["rmtc", "ftc_repair", "assembler", "clearing", "packaging"];
const USERNAME_RE = /^[a-z][a-z0-9]{2,31}$/;
const MAX_NAMES = 5;

function serverError(res: Response, err: unknown) {
  console.error(err);
  res.status(500).json({ error: "Something went wrong on the server. Try again." });
}

function oneLine(s: string): string {
  return s.replace(/\s+/g, " ").trim();
}

// Tidies a list of assembler names: no blanks, no repeats (ignoring capitals).
function cleanNames(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const n of raw) {
    if (typeof n !== "string") continue;
    const name = oneLine(n);
    if (!name || name.length > 80) continue;
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(name);
  }
  return out.slice(0, MAX_NAMES);
}

async function logAccountEvent(
  type: string,
  actor: { id: number; username: string },
  details: object,
) {
  await pool.query(
    "INSERT INTO events (type, user_id, username, details) VALUES ($1, $2, $3, $4)",
    [type, actor.id, actor.username, JSON.stringify(details)],
  );
}

async function hasOpenUnit(userId: number): Promise<boolean> {
  const r = await pool.query("SELECT 1 FROM visits WHERE user_id = $1 AND closed_at IS NULL", [userId]);
  return (r.rowCount ?? 0) > 0;
}

type Target = {
  id: number;
  username: string;
  display_name: string;
  role: Role;
  active: boolean;
  assembler_names: string[];
  can_test_any_assembler: boolean;
};

// Finds the account named in the address. Supervisor accounts are off limits.
async function loadTarget(req: Request, res: Response): Promise<Target | null> {
  const id = Number(String(req.params.id));
  if (!Number.isInteger(id)) {
    res.status(400).json({ error: "Invalid account." });
    return null;
  }
  const r = await pool.query<Target>(
    `SELECT id, username, display_name, role, active, assembler_names, can_test_any_assembler
      FROM users WHERE id = $1 AND removed_at IS NULL`,
    [id],
  );
  const t = r.rows[0];
  if (!t) {
    res.status(404).json({ error: "This account does not exist." });
    return null;
  }
  if (t.role === "supervisor") {
    res.status(403).json({ error: "Supervisor accounts cannot be changed here." });
    return null;
  }
  return t;
}

// All accounts, with who has a unit open right now.
accountsRouter.get("/", async (_req, res) => {
  try {
    const r = await pool.query<{
      id: number;
      username: string;
      display_name: string;
      role: Role;
      active: boolean;
      must_change_password: boolean;
      assembler_names: string[];
      can_test_any_assembler: boolean;
      po: string | null;
      wip_code: string | null;
      number: number | null;
    }>(
      `SELECT u.id, u.username, u.display_name, u.role, u.active, u.must_change_password,
              u.assembler_names, u.can_test_any_assembler,
              un.po, un.wip_code, un.number
         FROM users u
         LEFT JOIN visits v ON v.user_id = u.id AND v.closed_at IS NULL
         LEFT JOIN units un ON un.id = v.unit_id
         WHERE u.removed_at IS NULL
         ORDER BY CASE u.role WHEN 'supervisor' THEN 0 ELSE 1 END, u.role, u.username`,
    );
    res.json({
      accounts: r.rows.map((row) => ({
        id: row.id,
        username: row.username,
        displayName: row.display_name,
        role: row.role,
        active: row.active,
        mustChangePassword: row.must_change_password,
        assemblerNames: row.assembler_names,
        canTestAny: row.can_test_any_assembler,
        openUnit: row.po ? formatUnitCode(row.po, row.wip_code ?? "", row.number ?? 0) : null,
      })),
    });
  } catch (err) {
    serverError(res, err);
  }
});

// The assembler names already seen on generated labels, to pick from.
accountsRouter.get("/assembler-names", async (_req, res) => {
  try {
    const r = await pool.query<{ assembler: string }>(
      "SELECT DISTINCT assembler FROM label_batches WHERE assembler <> '' ORDER BY assembler",
    );
    res.json({ names: r.rows.map((x) => x.assembler) });
  } catch (err) {
    serverError(res, err);
  }
});

// Create an account. The starting password is "default" and must be changed at first login.
accountsRouter.post("/", async (req, res) => {
  const body = req.body ?? {};
  const username = typeof body.username === "string" ? body.username.trim().toLowerCase() : "";
  const displayName = typeof body.displayName === "string" ? oneLine(body.displayName) : "";
  const role = body.role as Role;

  if (!USERNAME_RE.test(username)) {
    res.status(400).json({
      error:
        "The username must use lowercase letters and numbers only, start with a letter, and be 3 to 32 characters (for example jdelacruz).",
    });
    return;
  }
  if (displayName.length < 2 || displayName.length > 60) {
    res.status(400).json({ error: "Enter the person's name (2 to 60 characters)." });
    return;
  }
  if (!CREATABLE.includes(role)) {
    res.status(400).json({ error: "Choose a role." });
    return;
  }
  const names = role === "ftc_repair" ? cleanNames(body.assemblerNames) : [];
  if (role === "ftc_repair" && names.length === 0) {
    res.status(400).json({
      error:
        "Add at least one assembler name for an FTC / Repair account. Without it, the account cannot test any unit.",
    });
    return;
  }

  try {
    const taken = await pool.query("SELECT 1 FROM users WHERE lower(username) = $1", [username]);
    if (taken.rowCount) {
      res.status(409).json({ error: "That username is already taken." });
      return;
    }
    await pool.query(
      `INSERT INTO users (username, display_name, role, password_hash, must_change_password, assembler_names)
       VALUES ($1, $2, $3, $4, TRUE, $5)`,
      [username, displayName, role, await hashPassword(STARTING_PASSWORD), names],
    );
    await logAccountEvent("ACCOUNT_CREATED", req.user!, {
      target: username,
      displayName,
      role,
      assemblerNames: names,
    });
    res.json({ ok: true, username });
  } catch (err) {
    serverError(res, err);
  }
});

// Edit name, role or assembler names.
accountsRouter.patch("/:id", async (req, res) => {
  try {
    const t = await loadTarget(req, res);
    if (!t) return;
    const body = req.body ?? {};

    const displayName =
      typeof body.displayName === "string" ? oneLine(body.displayName) : t.display_name;
    if (displayName.length < 2 || displayName.length > 60) {
      res.status(400).json({ error: "Enter the person's name (2 to 60 characters)." });
      return;
    }

    const role = (body.role === undefined ? t.role : body.role) as Role;
    if (!CREATABLE.includes(role)) {
      res.status(400).json({ error: "Choose a role." });
      return;
    }
    if (role !== t.role && (await hasOpenUnit(t.id))) {
      res.status(409).json({
        error: "This account has a unit open. Finish or release that unit before changing the role.",
      });
      return;
    }

    const names =
      role === "ftc_repair"
        ? body.assemblerNames === undefined
          ? t.assembler_names
          : cleanNames(body.assemblerNames)
        : [];
    if (role === "ftc_repair" && names.length === 0 && !t.can_test_any_assembler) {
      res.status(400).json({
        error:
          "Add at least one assembler name for an FTC / Repair account. Without it, the account cannot test any unit.",
      });
      return;
    }

    await pool.query(
      "UPDATE users SET display_name = $2, role = $3, assembler_names = $4 WHERE id = $1",
      [t.id, displayName, role, names],
    );
    await logAccountEvent("ACCOUNT_UPDATED", req.user!, {
      target: t.username,
      displayName,
      role,
      assemblerNames: names,
    });
    res.json({ ok: true });
  } catch (err) {
    serverError(res, err);
  }
});

// Disable: the person is signed out and cannot log in. Nothing is deleted.
accountsRouter.post("/:id/disable", async (req, res) => {
  try {
    const t = await loadTarget(req, res);
    if (!t) return;
    await pool.query("UPDATE users SET active = FALSE WHERE id = $1", [t.id]);
    await pool.query("DELETE FROM sessions WHERE user_id = $1", [t.id]);
    await logAccountEvent("ACCOUNT_DISABLED", req.user!, { target: t.username });
    res.json({ ok: true });
  } catch (err) {
    serverError(res, err);
  }
});

accountsRouter.post("/:id/enable", async (req, res) => {
  try {
    const t = await loadTarget(req, res);
    if (!t) return;
    await pool.query("UPDATE users SET active = TRUE WHERE id = $1", [t.id]);
    await logAccountEvent("ACCOUNT_ENABLED", req.user!, { target: t.username });
    res.json({ ok: true });
  } catch (err) {
    serverError(res, err);
  }
});

// Remove: for someone who has left. The account leaves the list and can never log in again.
// The row stays, because the history refers to it and must keep the name.
accountsRouter.post("/:id/remove", async (req, res) => {
  try {
    const t = await loadTarget(req, res);
    if (!t) return;
    if (await hasOpenUnit(t.id)) {
      res.status(409).json({
        error: "This account has a unit open. Release that unit before removing the account.",
      });
      return;
    }
    // "!" can never match a password, so the account cannot log in even if re-enabled by mistake.
    await pool.query(
      `UPDATE users
          SET active = FALSE, removed_at = now(), password_hash = '!',
              assembler_names = '{}', can_test_any_assembler = FALSE
        WHERE id = $1`,
      [t.id],
    );
    await pool.query("DELETE FROM sessions WHERE user_id = $1", [t.id]);
    await logAccountEvent("ACCOUNT_REMOVED", req.user!, {
      target: t.username,
      displayName: t.display_name,
      role: t.role,
    });
    res.json({ ok: true });
  } catch (err) {
    serverError(res, err);
  }
});

// Reset: back to the starting password, signed out, must choose a new one.
accountsRouter.post("/:id/reset-password", async (req, res) => {
  try {
    const t = await loadTarget(req, res);
    if (!t) return;
    await pool.query(
      "UPDATE users SET password_hash = $2, must_change_password = TRUE WHERE id = $1",
      [t.id, await hashPassword(STARTING_PASSWORD)],
    );
    await pool.query("DELETE FROM sessions WHERE user_id = $1", [t.id]);
    await logAccountEvent("ACCOUNT_PASSWORD_RESET", req.user!, { target: t.username });
    res.json({ ok: true });
  } catch (err) {
    serverError(res, err);
  }
});