import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import { pool } from "./db";

export type Role = "ftc_repair" | "clearing" | "packaging" | "supervisor" | "rmtc" | "assembler";

export type AuthUser = {
  id: number;
  username: string;
  displayName: string;
  role: Role;
};

// Lets us write req.user in any route.
declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

const COOKIE = "sid";

function scryptAsync(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, 64, (err, key) => (err ? reject(err) : resolve(key)));
  });
}

// "salt:hash", both in hex. A new random salt for every password.
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await scryptAsync(password, salt);
  return `${salt.toString("hex")}:${key.toString("hex")}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [saltHex, keyHex] = stored.split(":");
  if (!saltHex || !keyHex) return false;
  const expected = Buffer.from(keyHex, "hex");
  const actual = await scryptAsync(password, Buffer.from(saltHex, "hex"));
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

// Safety net on the server: a login never outlives the day, even if
// someone leaves the browser open overnight.
function endOfToday(): Date {
  const d = new Date();
  d.setHours(24, 0, 0, 0);
  return d;
}

function readCookie(req: Request, name: string): string | null {
  const header = req.headers.cookie;
  if (!header) return null;
  for (const part of header.split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) return decodeURIComponent(rest.join("="));
  }
  return null;
}

// Returns the user and sets the cookie, or null when the username or password is wrong.
export async function login(
  username: string,
  password: string,
  res: Response,
): Promise<AuthUser | null> {
  const found = await pool.query(
    "SELECT id, username, display_name, role, password_hash FROM users WHERE username = $1 AND active",
    [username.trim().toLowerCase()],
  );
  const row = found.rows[0];
  if (!row || !(await verifyPassword(password, row.password_hash))) return null;

  await pool.query("DELETE FROM sessions WHERE expires_at < now()");

  const token = randomBytes(32).toString("hex");
  await pool.query(
    "INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, $3)",
    [hashToken(token), row.id, endOfToday()],
  );
  res.cookie(COOKIE, token, {
    httpOnly: true, // page scripts cannot read it
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production", // on once we serve HTTPS (Phase 8)
    // No expiry on purpose: this is a "session cookie", and the browser
    // deletes it when it closes.
  });
  return {
    id: row.id,
    username: row.username,
    displayName: row.display_name,
    role: row.role as Role,
  };
}

export async function logout(req: Request, res: Response): Promise<void> {
  const token = readCookie(req, COOKIE);
  if (token) {
    await pool.query("DELETE FROM sessions WHERE token_hash = $1", [hashToken(token)]);
  }
  res.clearCookie(COOKIE);
}

// Runs on every request: if the cookie is a valid session, fills in req.user.
export async function loadUser(req: Request, _res: Response, next: NextFunction) {
  try {
    const token = readCookie(req, COOKIE);
    if (token) {
      const result = await pool.query(
        `SELECT u.id, u.username, u.display_name, u.role
           FROM sessions s
           JOIN users u ON u.id = s.user_id
          WHERE s.token_hash = $1 AND s.expires_at > now() AND u.active`,
        [hashToken(token)],
      );
      const row = result.rows[0];
      if (row) {
        req.user = {
          id: row.id,
          username: row.username,
          displayName: row.display_name,
          role: row.role as Role,
        };
      }
    }
    next();
  } catch (err) {
    next(err);
  }
}

// Put this in front of a route to say who may use it.
export function requireRole(...roles: Role[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.user) {
      res.status(401).json({ error: "Please log in." });
      return;
    }
    if (!roles.includes(req.user.role)) {
      res.status(403).json({ error: "Your account cannot do this." });
      return;
    }
    next();
  };
}