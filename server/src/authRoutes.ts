import { Router } from "express";
import type { NextFunction, Request, Response } from "express";
import { hashPassword, login, logout, verifyPassword } from "./auth";
import { pool } from "./db";

export const authRouter = Router();

const MIN_PASSWORD = 8;
const STARTING_PASSWORD = "default";

async function mustChange(userId: number): Promise<boolean> {
  const r = await pool.query<{ must_change_password: boolean }>(
    "SELECT must_change_password FROM users WHERE id = $1",
    [userId],
  );
  return r.rows[0]?.must_change_password ?? false;
}

// While an account still has to choose a new password, the server refuses every
// request except the login and password routes. Hiding the screen is not enough,
// so this is checked on the server.
export async function enforcePasswordChange(req: Request, res: Response, next: NextFunction) {
  if (!req.user || req.originalUrl.startsWith("/api/auth/")) {
    next();
    return;
  }
  try {
    if (await mustChange(req.user.id)) {
      res.status(403).json({
        error: "You must choose a new password before you can continue.",
        mustChangePassword: true,
      });
      return;
    }
    next();
  } catch (err) {
    next(err);
  }
}

authRouter.post("/login", async (req, res) => {
  const { username, password } = req.body ?? {};
  if (typeof username !== "string" || typeof password !== "string") {
    res.status(400).json({ error: "Enter your username and password." });
    return;
  }
  try {
    const found = await pool.query<{ active: boolean }>(
      "SELECT active FROM users WHERE lower(username) = lower($1)",
      [username.trim()],
    );
    if (found.rows[0] && !found.rows[0].active) {
      res.status(403).json({ error: "This account is disabled. Ask the supervisor." });
      return;
    }
    const user = await login(username, password, res);
    if (!user) {
      res.status(401).json({ error: "Wrong username or password." });
      return;
    }
    res.json({ user: { ...user, mustChangePassword: await mustChange(user.id) } });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Login failed. Try again." });
  }
});

authRouter.post("/logout", async (req, res) => {
  try {
    await logout(req, res);
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Logout failed." });
  }
});

// The screen asks this on load: "who am I?" (user is null when not logged in).
authRouter.get("/me", async (req, res) => {
  try {
    if (!req.user) {
      res.json({ user: null });
      return;
    }
    res.json({ user: { ...req.user, mustChangePassword: await mustChange(req.user.id) } });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Something went wrong on the server. Try again." });
  }
});

// A person changes their own password. Nobody else can see or set it.
authRouter.post("/password", async (req, res) => {
  if (!req.user) {
    res.status(401).json({ error: "Log in first." });
    return;
  }
  const { current, next } = req.body ?? {};
  if (typeof current !== "string" || !current) {
    res.status(400).json({ error: "Enter your current password." });
    return;
  }
  if (typeof next !== "string" || next.length < MIN_PASSWORD) {
    res.status(400).json({ error: `The new password must be at least ${MIN_PASSWORD} characters.` });
    return;
  }
  if (next.trim().toLowerCase() === STARTING_PASSWORD) {
    res.status(400).json({ error: "Choose a password other than the starting password." });
    return;
  }
  if (next === current) {
    res.status(400).json({ error: "The new password must be different from the current one." });
    return;
  }

  try {
    const row = await pool.query<{ password_hash: string }>(
      "SELECT password_hash FROM users WHERE id = $1 AND active",
      [req.user.id],
    );
    const stored = row.rows[0]?.password_hash;
    if (!stored || !(await verifyPassword(current, stored))) {
      res.status(400).json({ error: "Your current password is wrong." });
      return;
    }
    await pool.query(
      "UPDATE users SET password_hash = $2, must_change_password = FALSE WHERE id = $1",
      [req.user.id, await hashPassword(next)],
    );
    // The log records that it happened, never the password itself.
    await pool.query(
      "INSERT INTO events (type, user_id, username, details) VALUES ('PASSWORD_CHANGED', $1, $2, '{}')",
      [req.user.id, req.user.username],
    );
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Could not change the password. Try again." });
  }
});