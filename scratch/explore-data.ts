import { queryClient } from "../packages/db/src/client.ts";

async function main() {
  const tenants = await queryClient`SELECT id, code, name FROM tenants`;
  const branches = await queryClient`SELECT id, code, name, tenant_id FROM branches`;
  const users = await queryClient`SELECT id, username, email, role, tenant_id, branch_id FROM users`;
  const products = await queryClient`SELECT id, name, sku, barcode, min_stock, base_unit FROM products LIMIT 5`;
  const suppliers = await queryClient`SELECT id, name, code, is_active FROM suppliers LIMIT 5`;
  const customers = await queryClient`SELECT id, name, code, phone FROM customers LIMIT 5`;

  console.log("TENANTS:", tenants);
  console.log("BRANCHES:", branches);
  console.log("USERS:", users);
  console.log("PRODUCTS (sample):", products);
  console.log("SUPPLIERS (sample):", suppliers);
  console.log("CUSTOMERS (sample):", customers);
  
  process.exit(0);
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
