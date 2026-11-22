import { db, schema } from "../index.js";
import { eq, and } from "drizzle-orm";

async function main() {
  console.log("Seeding system service products (SYS-JASA & SYS-ONGKIR)...");
  const tenants = await db.select().from(schema.tenants);

  for (const t of tenants) {
    const services = [
      {
        sku: "SYS-JASA",
        name: "Biaya Jasa / Tindakan Medis",
        baseUnit: "LAYANAN"
      },
      {
        sku: "SYS-ONGKIR",
        name: "Biaya Pengiriman & Kurir",
        baseUnit: "PENGIRIMAN"
      }
    ];

    for (const s of services) {
      const existing = await db
        .select()
        .from(schema.products)
        .where(
          and(
            eq(schema.products.tenantId, t.id),
            eq(schema.products.sku, s.sku)
          )
        )
        .limit(1);

      if (existing.length === 0) {
        const [prod] = await db
          .insert(schema.products)
          .values({
            tenantId: t.id,
            sku: s.sku,
            name: s.name,
            productType: "SERVICE",
            baseUnit: s.baseUnit,
            drugClass: "BEBAS",
            isActive: true
          })
          .returning();

        await db.insert(schema.productUnits).values({
          tenantId: t.id,
          productId: prod.id,
          unitName: s.baseUnit,
          conversionFactor: "1",
          isBaseUnit: true,
          isSellable: true,
          salePriceGeneral: "0"
        });

        console.log(`Created service product: ${s.sku} (${s.name}) with id ${prod.id}`);
      } else {
        console.log(`Service product ${s.sku} already exists with id ${existing[0].id}`);
      }
    }
  }

  console.log("Done seeding system service products.");
  process.exit(0);
}

main().catch((err) => {
  console.error("Failed to seed system service products:", err);
  process.exit(1);
});
