import { getFfsPoQty } from "./dashboard";

const [po, code] = process.argv.slice(2);
if (!po || !code) {
  console.log("Usage: npx tsx --env-file=.env src/checkDashboard.ts <PO> <CODE>");
  process.exit(1);
}

getFfsPoQty(po, code)
  .then((qty) => console.log(`PO ${po} ${code}: ${qty} flight sims`))
  .catch((err) => console.error("Error:", err instanceof Error ? err.message : err))
  .finally(() => process.exit(0));