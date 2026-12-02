import { Pool } from "pg";

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error("DATABASE_URL is missing in server/.env");
}

// A pool keeps a few database connections open and shares them between requests.
export const pool = new Pool({ connectionString });