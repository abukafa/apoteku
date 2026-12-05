import { queryClient } from "../packages/db/src/client.ts";

async function main() {
  try {
    const res = await queryClient`SELECT current_database(), current_user`;
    console.log("DB connection successful:", res);
    
    // Check tables
    const tables = await queryClient`
      SELECT table_name 
      FROM information_schema.tables 
      WHERE table_schema = 'public' 
      ORDER BY table_name;
    `;
    console.log("Existing tables:", tables.map((t: any) => t.table_name));
  } catch (err) {
    console.error("DB connection error:", err);
  } finally {
    process.exit(0);
  }
}

main();
