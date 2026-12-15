import "dotenv/config";
import { randomInt } from "node:crypto";
import { pool } from "./db";
import { hashPassword, type Role } from "./auth";

const ACCOUNTS: { username: string; displayName: string; role: Role }[] = [
  { username: "ftc1", displayName: "FTC / Repair 1", role: "ftc_repair" },
  { username: "ftc2", displayName: "FTC / Repair 2", role: "ftc_repair" },
  { username: "ftc3", displayName: "FTC / Repair 3", role: "ftc_repair" },
  { username: "ftc4", displayName: "FTC / Repair 4", role: "ftc_repair" },
  { username: "clearing1", displayName: "Clearing", role: "clearing" },
  { username: "packaging1", displayName: "Packaging", role: "packaging" },
  { username: "supervisor", displayName: "Supervisor", role: "supervisor" },
  { username: "rmtc1", displayName: "RMTC", role: "rmtc" },
];

// No 0/O/1/l/I, so a password is easy to read off the screen.
const LETTERS = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
function randomPassword(length = 10): string {
  let out = "";
  for (let i = 0; i < length; i++) out += LETTERS[randomInt(LETTERS.length)];
  return out;
}

async function main() {
  const created: { username: string; password: string }[] = [];
  for (const a of ACCOUNTS) {
    const exists = await pool.query("SELECT 1 FROM users WHERE username = $1", [a.username]);
    if (exists.rowCount) continue; // never touch an account that already exists
    const password = randomPassword();
    await pool.query(
      "INSERT INTO users (username, display_name, role, password_hash) VALUES ($1, $2, $3, $4)",
      [a.username, a.displayName, a.role, await hashPassword(password)],
    );
    created.push({ username: a.username, password });
  }
  if (created.length === 0) {
    console.log("All accounts already exist. Nothing to do.");
  } else {
    console.log("Created accounts. The passwords are shown ONCE, so save them now:");
    console.table(created);
  }
  await pool.end();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});