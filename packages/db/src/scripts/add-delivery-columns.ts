import { queryClient } from "../client.js";

async function main() {
  console.log("Applying columns to sales_transactions table...");
  await queryClient`ALTER TABLE sales_transactions ADD COLUMN IF NOT EXISTS delivery_address TEXT`;
  await queryClient`ALTER TABLE sales_transactions ADD COLUMN IF NOT EXISTS delivery_phone VARCHAR(50)`;
  await queryClient`ALTER TABLE sales_transactions ADD COLUMN IF NOT EXISTS notes TEXT`;
  console.log("Successfully added delivery_address, delivery_phone, and notes to sales_transactions!");
  process.exit(0);
}

main().catch((err) => {
  console.error("Migration failed:", err);
  process.exit(1);
});
