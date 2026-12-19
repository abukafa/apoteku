import { db, schema } from "@apoteku/db";
import { and, eq, sql } from "drizzle-orm";
import { requireTenantId } from "../auth/tenant-scope.js";
import { createErpRouter } from "./erp-context.js";

export const erpSuppliersRoutes = createErpRouter()
  // 2. SUPPLIERS (PBF)
  .get("/suppliers", async ({ tenantId }: any) => {
    try {
      const activeTenantId = requireTenantId(tenantId, "list suppliers");
      const suppliers = await db
        .select()
        .from(schema.suppliers)
        .where(eq(schema.suppliers.tenantId, activeTenantId))
        .orderBy(schema.suppliers.name)
        .limit(500);

      return {
        success: true,
        data: suppliers.map((s) => ({
          id: s.id,
          code: s.code,
          name: s.name,
          phone: s.phone || "",
          email: s.email || "",
          address: s.address || "",
          topDays: s.paymentTermDays,
          paymentTermDays: s.paymentTermDays,
          contactPerson: s.contactPerson || "",
          pbfLicense: s.code,
          isConsignment: Boolean(s.isConsignment),
          isActive: s.isActive
        }))
      };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  })

  // 2B. TAMBAH SUPPLIER (PBF) BARU
  .post("/suppliers", async ({ tenantId, body }: { tenantId?: string; body: any }) => {
    try {
      if (!body.name || !body.name.trim()) {
        return { success: false, error: "Nama distributor / PBF wajib diisi" };
      }

      const activeTenantId = requireTenantId(tenantId, "tambah supplier");
      let code = (body.code || "").trim();
      if (!code) {
        const [countRow] = await db
          .select({ count: sql<number>`COUNT(*)::int` })
          .from(schema.suppliers)
          .where(eq(schema.suppliers.tenantId, activeTenantId));
        code = `PBF-${String(Number(countRow?.count || 0) + 1).padStart(3, "0")}`;
      }

      const [existing] = await db
        .select({ id: schema.suppliers.id })
        .from(schema.suppliers)
        .where(and(eq(schema.suppliers.tenantId, activeTenantId), eq(schema.suppliers.code, code)))
        .limit(1);

      if (existing) code = `${code}-${Date.now().toString().slice(-4)}`;

      const [created] = await db
        .insert(schema.suppliers)
        .values({
          id: crypto.randomUUID(),
          tenantId: activeTenantId,
          code,
          name: body.name.trim(),
          phone: body.phone ? body.phone.trim() : null,
          email: body.email ? body.email.trim() : null,
          address: body.address ? body.address.trim() : null,
          contactPerson: body.contactPerson ? body.contactPerson.trim() : null,
          paymentTermDays: Number(body.paymentTermDays ?? body.topDays ?? 30),
          leadTimeDays: Number(body.leadTimeDays ?? 3),
          isConsignment: Boolean(body.isConsignment),
          isActive: body.isActive ?? true
        })
        .returning();

      return {
        success: true,
        message: `Distributor "${created.name}" berhasil ditambahkan`,
        data: {
          id: created.id,
          code: created.code,
          name: created.name,
          phone: created.phone || "",
          email: created.email || "",
          address: created.address || "",
          topDays: created.paymentTermDays,
          paymentTermDays: created.paymentTermDays,
          contactPerson: created.contactPerson || "",
          pbfLicense: created.code,
          isConsignment: Boolean(created.isConsignment),
          isActive: created.isActive
        }
      };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  })

  // 2C. UPDATE SUPPLIER (PBF)
  .put("/suppliers/:id", async ({ tenantId, params, body }: { tenantId?: string; params: { id: string }; body: any }) => {
    try {
      const activeTenantId = requireTenantId(tenantId, "update supplier");
      const [supplier] = await db
        .select()
        .from(schema.suppliers)
        .where(and(eq(schema.suppliers.id, params.id), eq(schema.suppliers.tenantId, activeTenantId)))
        .limit(1);

      if (!supplier) return { success: false, error: "Distributor tidak ditemukan" };

      const updateData: any = {};
      if (body.name !== undefined) updateData.name = body.name.trim();
      if (body.code !== undefined) updateData.code = body.code.trim();
      if (body.phone !== undefined) updateData.phone = body.phone ? body.phone.trim() : null;
      if (body.email !== undefined) updateData.email = body.email ? body.email.trim() : null;
      if (body.address !== undefined) updateData.address = body.address ? body.address.trim() : null;
      if (body.contactPerson !== undefined) updateData.contactPerson = body.contactPerson ? body.contactPerson.trim() : null;
      if (body.paymentTermDays !== undefined || body.topDays !== undefined) {
        updateData.paymentTermDays = Number(body.paymentTermDays ?? body.topDays);
      }
      if (body.leadTimeDays !== undefined) updateData.leadTimeDays = Number(body.leadTimeDays);
      if (body.isConsignment !== undefined) updateData.isConsignment = Boolean(body.isConsignment);
      if (body.isActive !== undefined) updateData.isActive = Boolean(body.isActive);

      const [updated] = await db
        .update(schema.suppliers)
        .set(updateData)
        .where(and(eq(schema.suppliers.id, params.id), eq(schema.suppliers.tenantId, activeTenantId)))
        .returning();

      return {
        success: true,
        message: `Distributor "${updated.name}" berhasil diperbarui`,
        data: {
          id: updated.id,
          code: updated.code,
          name: updated.name,
          phone: updated.phone || "",
          email: updated.email || "",
          address: updated.address || "",
          topDays: updated.paymentTermDays,
          paymentTermDays: updated.paymentTermDays,
          contactPerson: updated.contactPerson || "",
          pbfLicense: updated.code,
          isConsignment: Boolean(updated.isConsignment),
          isActive: updated.isActive
        }
      };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  })

  // 2D. HAPUS / NONAKTIFKAN SUPPLIER (PBF)
  .delete("/suppliers/:id", async ({ tenantId, params }: { tenantId?: string; params: { id: string } }) => {
    try {
      const activeTenantId = requireTenantId(tenantId, "hapus supplier");
      const [supplier] = await db
        .select()
        .from(schema.suppliers)
        .where(and(eq(schema.suppliers.id, params.id), eq(schema.suppliers.tenantId, activeTenantId)))
        .limit(1);

      if (!supplier) return { success: false, error: "Distributor tidak ditemukan" };

      const [invoiceUsage, poUsage, ksnUsage] = await Promise.all([
        db.select({ count: sql<number>`COUNT(*)::int` }).from(schema.purchaseInvoices).where(eq(schema.purchaseInvoices.supplierId, params.id)),
        db.select({ count: sql<number>`COUNT(*)::int` }).from(schema.purchaseOrders).where(eq(schema.purchaseOrders.supplierId, params.id)),
        db.select({ count: sql<number>`COUNT(*)::int` }).from(schema.consignmentReceipts).where(eq(schema.consignmentReceipts.supplierId, params.id))
      ]);

      const hasHistory =
        Number(invoiceUsage[0]?.count || 0) + Number(poUsage[0]?.count || 0) + Number(ksnUsage[0]?.count || 0) > 0;

      if (hasHistory) {
        await db
          .update(schema.suppliers)
          .set({ isActive: false })
          .where(and(eq(schema.suppliers.id, params.id), eq(schema.suppliers.tenantId, activeTenantId)));

        return {
          success: true,
          action: "soft_deleted",
          message: `Distributor "${supplier.name}" dinonaktifkan karena memiliki riwayat transaksi faktur / SP.`
        };
      }

      await db
        .delete(schema.suppliers)
        .where(and(eq(schema.suppliers.id, params.id), eq(schema.suppliers.tenantId, activeTenantId)));

      return {
        success: true,
        action: "hard_deleted",
        message: `Distributor "${supplier.name}" berhasil dihapus permanen.`
      };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  });
