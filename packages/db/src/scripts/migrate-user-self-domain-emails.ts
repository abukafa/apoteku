import { db, schema } from "../index.js";
import { eq } from "drizzle-orm";
import { extractDomainFromUrl, synthesizeUserEmail } from "../../../core/src/index.js";

async function main() {
  console.log("=== MEMULAI MIGRASI EMAIL PENGGUNA KE SELF-DOMAIN APOTEK ===");

  const [tenant] = await db
    .select({
      id: schema.tenants.id,
      name: schema.tenants.name,
      website: schema.tenants.website
    })
    .from(schema.tenants)
    .limit(1);

  if (!tenant) {
    throw new Error("Tenant utama belum ditemukan di database!");
  }

  const domain = extractDomainFromUrl(tenant.website, "hafidzfarma.com");
  console.log(`Tenant: ${tenant.name} | Website: ${tenant.website} | Domain Target: @${domain}`);

  const userList = await db.select().from(schema.users);
  console.log(`Ditemukan ${userList.length} akun pengguna di database.\n`);

  for (const user of userList) {
    const oldEmail = user.email || "(kosong)";
    const newEmail = synthesizeUserEmail(user.username, tenant.website, domain);

    // Hash password eksisting dengan Argon2id jika belum di-hash
    let newPasswordHash = user.passwordHash;
    const isAlreadyArgon = newPasswordHash && (newPasswordHash.startsWith("$argon2") || newPasswordHash.startsWith("$2"));

    if (!isAlreadyArgon) {
      const fallbackPlain = user.passwordHash || user.pin || "123456";
      newPasswordHash = await Bun.password.hash(fallbackPlain, { algorithm: "argon2id" });
    }

    await db
      .update(schema.users)
      .set({
        email: newEmail,
        passwordHash: newPasswordHash
      })
      .where(eq(schema.users.id, user.id));

    console.log(`✅ [${user.username}] Role: ${user.role} | Email: ${oldEmail} -> ${newEmail} | Hash: Argon2id`);
  }

  console.log("\n=== MIGRASI SELESAI: SELURUH AKUN BERHASIL DIPERBARUI ===");
  process.exit(0);
}

main().catch((err) => {
  console.error("Migrasi gagal:", err);
  process.exit(1);
});
