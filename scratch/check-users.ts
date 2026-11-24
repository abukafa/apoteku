import { queryClient } from "../packages/db/src/client.ts";

async function main() {
  const users = await queryClient`SELECT id, username, pin, password_hash, is_active FROM users`;
  console.log("USERS IN DB:", users);
  process.exit(0);
}

main();
