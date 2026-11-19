import { db } from "../index.js";
import { sql } from "drizzle-orm";

async function main() {
  console.log("Running bank accounts schema migration on tenants table...");

  // 1. Ensure bank_accounts has valid JSON data (BRI & Mandiri as default)
  const defaultBankAccounts = JSON.stringify([
    { bank: "BRI", accountNumber: "0123-01-000456-50-8", accountHolder: "Apotek Hafidz Farma", isDefault: true },
    { bank: "Mandiri", accountNumber: "1310098765432", accountHolder: "Apotek Hafidz Farma", isDefault: false }
  ]);

  await db.execute(sql`
    UPDATE tenants 
    SET bank_accounts = ${defaultBankAccounts} 
    WHERE bank_accounts IS NULL OR bank_accounts = '' OR bank_accounts = '[]' OR bank_accounts LIKE '%BCA%'
  `);

  // 2. Convert bank_accounts column from text to jsonb
  await db.execute(sql`
    ALTER TABLE tenants 
    ALTER COLUMN bank_accounts TYPE jsonb 
    USING bank_accounts::jsonb
  `);

  // 3. Drop redundant single-account columns
  await db.execute(sql`
    ALTER TABLE tenants 
    DROP COLUMN IF EXISTS bank_name,
    DROP COLUMN IF EXISTS bank_account_number,
    DROP COLUMN IF EXISTS bank_account_holder
  `);

  // 4. Verify result
  const res = await db.execute(sql`
    SELECT id, code, name, bank_accounts 
    FROM tenants
  `);

  console.log("Migration successful! Current tenants data:");
  console.log(JSON.stringify(res, null, 2));

  process.exit(0);
}

main().catch((err) => {
  console.error("Migration failed:", err);
  process.exit(1);
});
