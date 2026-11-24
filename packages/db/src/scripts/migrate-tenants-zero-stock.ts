import { queryClient } from "../client.js";

async function run() {
  console.log("Running migration: adding allow_zero_stock columns to tenants...");
  await queryClient.unsafe(`
    ALTER TABLE tenants ADD COLUMN IF NOT EXISTS allow_zero_stock_non_sipnap boolean DEFAULT false NOT NULL;
    ALTER TABLE tenants ADD COLUMN IF NOT EXISTS allow_zero_stock_sipnap boolean DEFAULT false NOT NULL;
  `);
  console.log("Migration SUCCESS: allow_zero_stock columns added to tenants.");
  process.exit(0);
}

run().catch((err) => {
  console.error("Migration failed:", err);
  process.exit(1);
});
