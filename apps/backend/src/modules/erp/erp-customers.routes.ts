import { db, schema } from "@apoteku/db";
import { and, desc, eq, sql } from "drizzle-orm";
import { calculateDebtSettlement } from "@apoteku/core";
import { requireTenantId } from "../auth/tenant-scope.js";
import { createErpRouter } from "./erp-context.js";

export const erpCustomersRoutes = createErpRouter()
  // 3. CUSTOMERS (PELANGGAN & PASIEN)
  .get("/customers", async ({ tenantId }: any) => {
    try {
      const activeTenantId = requireTenantId(tenantId, "list customers");
      const customers = await db
        .select()
        .from(schema.customers)
        .where(eq(schema.customers.tenantId, activeTenantId))
        .orderBy(schema.customers.name)
        .limit(1000);

      return {
        success: true,
        data: customers.map((c) => ({
          id: c.id,
          code: c.code,
          name: c.name,
          phone: c.phone || "",
          address: c.address || "",
          customerType: c.customerType || "UMUM",
          priceTier: c.customerType === "MEMBER" ? "member" : "general",
          pointBalance: c.pointBalance || 0,
          loyaltyPoints: c.pointBalance || 0,
          isActive: c.isActive !== false,
          createdAt: c.createdAt
        }))
      };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  })

  // 3A. BUKU PIUTANG / BON PASIEN (RECEIVABLES)
  .get("/customers/receivables", async ({ tenantId }: any) => {
    try {
      const activeTenantId = requireTenantId(tenantId, "piutang pasien");
      const unpaidSales = await db
        .select({
          id: schema.salesTransactions.id,
          invoiceRef: schema.salesTransactions.invoiceNo,
          customerId: schema.salesTransactions.customerId,
          patientName: schema.salesTransactions.patientName,
          customerName: schema.customers.name,
          customerCode: schema.customers.code,
          customerPhone: schema.customers.phone,
          grandTotal: schema.salesTransactions.grandTotal,
          paidAmount: schema.salesTransactions.paidAmount,
          createdAt: schema.salesTransactions.createdAt
        })
        .from(schema.salesTransactions)
        .leftJoin(schema.customers, eq(schema.salesTransactions.customerId, schema.customers.id))
        .where(
          and(
            eq(schema.salesTransactions.tenantId, activeTenantId),
            eq(schema.salesTransactions.status, "COMPLETED"),
            sql`${schema.salesTransactions.grandTotal} > ${schema.salesTransactions.paidAmount}`
          )
        )
        .orderBy(desc(schema.salesTransactions.createdAt));

      const mapped = unpaidSales.map((s) => {
        const total = Number(s.grandTotal);
        const paid = Number(s.paidAmount || 0);
        const debt = Math.max(0, total - paid);
        const saleDate = new Date(s.createdAt);
        const dueDate = new Date(saleDate.getTime() + 30 * 24 * 60 * 60 * 1000);
        const isDueSoon = Date.now() > dueDate.getTime() - 3 * 24 * 60 * 60 * 1000;

        return {
          id: s.id,
          transactionId: s.id,
          customerId: s.customerId,
          customerName: s.customerName || s.patientName || "Pelanggan Umum",
          code: s.customerCode || "-",
          phone: s.customerPhone || "-",
          invoiceRef: s.invoiceRef,
          totalDebt: debt,
          dueDate: dueDate.toISOString().slice(0, 10),
          status: isDueSoon ? "DUE_SOON" : "ACTIVE"
        };
      });

      return { success: true, data: mapped };
    } catch (err: any) {
      return { success: false, error: err.message, data: [] };
    }
  })

  // 3B. TERIMA BAYAR PIUTANG / BON PASIEN
  .post("/customers/receivables/pay", async ({ tenantId, body }: { tenantId?: string; body: any }) => {
    try {
      const activeTenantId = requireTenantId(tenantId, "bayar piutang pasien");
      const { transactionId, amountPaid, paymentMethod, operator } = body;
      const numAmount = Number(amountPaid);
      if (!transactionId || numAmount <= 0) {
        return { success: false, error: "ID transaksi dan nominal pembayaran wajib diisi" };
      }

      const [sale] = await db
        .select()
        .from(schema.salesTransactions)
        .where(and(eq(schema.salesTransactions.id, transactionId), eq(schema.salesTransactions.tenantId, activeTenantId)))
        .limit(1);

      if (!sale) return { success: false, error: "Transaksi penjualan / bon tidak ditemukan" };

      const currentPaid = Number(sale.paidAmount || 0);
      const settlement = calculateDebtSettlement(Number(sale.grandTotal), currentPaid, numAmount);

      await db
        .update(schema.salesTransactions)
        .set({
          paidAmount: String(settlement.newPaidAmount),
          changeAmount: String(Math.max(0, currentPaid + numAmount - Number(sale.grandTotal)))
        })
        .where(and(eq(schema.salesTransactions.id, transactionId), eq(schema.salesTransactions.tenantId, activeTenantId)));

      const upperMethod = (paymentMethod || "KAS_TUNAI").toUpperCase();
      const acc =
        upperMethod.includes("TRANSFER") ||
        upperMethod.includes("BANK") ||
        upperMethod.includes("BCA") ||
        upperMethod.includes("BRI") ||
        upperMethod.includes("MANDIRI")
          ? "BANK_TRANSFER"
          : "KAS_LACI";

      await db.insert(schema.cashMutations).values({
        id: crypto.randomUUID(),
        tenantId: sale.tenantId,
        branchId: sale.branchId,
        type: "IN",
        category: "Pelunasan Piutang Pasien",
        account: acc,
        refNumber: sale.invoiceNo,
        amount: String(numAmount),
        description: `Pelunasan piutang pasien nota ${sale.invoiceNo} (${sale.patientName || "Umum"})`,
        operator: operator || "Kasir",
        transactionDate: new Date(),
        createdAt: new Date()
      });

      return {
        success: true,
        message: `Pembayaran piutang nota ${sale.invoiceNo} sebesar Rp ${numAmount.toLocaleString("id-ID")} berhasil dicatat.`
      };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  })

  // 3C. TAMBAH CUSTOMER BARU
  .post("/customers", async ({ tenantId, body }: { tenantId?: string; body: any }) => {
    try {
      if (!body.name || !body.name.trim()) {
        return { success: false, error: "Nama pelanggan wajib diisi" };
      }

      const activeTenantId = requireTenantId(tenantId, "tambah customer");
      let code = (body.code || "").trim().toUpperCase();
      if (!code) {
        const [countRow] = await db
          .select({ count: sql<number>`COUNT(*)::int` })
          .from(schema.customers)
          .where(eq(schema.customers.tenantId, activeTenantId));
        code = `CUST-${String(Number(countRow?.count || 0) + 1).padStart(4, "0")}`;
        const [existingCode] = await db
          .select({ id: schema.customers.id })
          .from(schema.customers)
          .where(and(eq(schema.customers.tenantId, activeTenantId), eq(schema.customers.code, code)))
          .limit(1);
        if (existingCode) code = `CUST-${Date.now().toString().slice(-6)}`;
      }

      const rawType = String(body.customerType || (body.priceTier === "member" ? "MEMBER" : "UMUM")).toUpperCase();
      const customerType = ["MEMBER", "RESEP", "GROSIR"].includes(rawType) ? rawType : "UMUM";
      const pointBalance = Number(body.pointBalance ?? body.loyaltyPoints ?? 0);
      const isActive = body.isActive !== false;

      const [created] = await db
        .insert(schema.customers)
        .values({
          id: crypto.randomUUID(),
          tenantId: activeTenantId,
          code,
          name: body.name.trim(),
          phone: body.phone ? body.phone.trim() : null,
          address: body.address ? body.address.trim() : null,
          customerType,
          pointBalance,
          isActive
        })
        .returning();

      return {
        success: true,
        message: `Pelanggan "${created.name}" berhasil ditambahkan`,
        data: {
          id: created.id,
          code: created.code,
          name: created.name,
          phone: created.phone || "",
          address: created.address || "",
          customerType: created.customerType,
          priceTier: created.customerType === "MEMBER" ? "member" : "general",
          pointBalance: created.pointBalance || 0,
          loyaltyPoints: created.pointBalance || 0,
          isActive: created.isActive !== false
        }
      };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  })

  // 3D. UPDATE CUSTOMER
  .put("/customers/:id", async ({ tenantId, params, body }: { tenantId?: string; params: { id: string }; body: any }) => {
    try {
      const activeTenantId = requireTenantId(tenantId, "update customer");
      const updateData: any = {};
      if (body.name !== undefined) updateData.name = body.name.trim();
      if (body.code !== undefined) updateData.code = body.code.trim().toUpperCase();
      if (body.phone !== undefined) updateData.phone = body.phone ? body.phone.trim() : null;
      if (body.address !== undefined) updateData.address = body.address ? body.address.trim() : null;
      if (body.customerType !== undefined) {
        const rawType = String(body.customerType).toUpperCase();
        updateData.customerType = ["MEMBER", "RESEP", "GROSIR"].includes(rawType) ? rawType : "UMUM";
      } else if (body.priceTier !== undefined) {
        updateData.customerType = body.priceTier === "member" ? "MEMBER" : "UMUM";
      }
      if (body.pointBalance !== undefined) updateData.pointBalance = Number(body.pointBalance);
      else if (body.loyaltyPoints !== undefined) updateData.pointBalance = Number(body.loyaltyPoints);
      if (body.isActive !== undefined) updateData.isActive = Boolean(body.isActive);

      const [updated] = await db
        .update(schema.customers)
        .set(updateData)
        .where(and(eq(schema.customers.id, params.id), eq(schema.customers.tenantId, activeTenantId)))
        .returning();

      if (!updated) return { success: false, error: "Pelanggan tidak ditemukan" };

      return {
        success: true,
        message: `Pelanggan "${updated.name}" berhasil diperbarui`,
        data: {
          id: updated.id,
          code: updated.code,
          name: updated.name,
          phone: updated.phone || "",
          address: updated.address || "",
          customerType: updated.customerType,
          priceTier: updated.customerType === "MEMBER" ? "member" : "general",
          pointBalance: updated.pointBalance || 0,
          loyaltyPoints: updated.pointBalance || 0,
          isActive: updated.isActive !== false
        }
      };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  })

  // 3E. HAPUS CUSTOMER
  .delete("/customers/:id", async ({ tenantId, params }: { tenantId?: string; params: { id: string } }) => {
    try {
      const activeTenantId = requireTenantId(tenantId, "hapus customer");
      const [deleted] = await db
        .delete(schema.customers)
        .where(and(eq(schema.customers.id, params.id), eq(schema.customers.tenantId, activeTenantId)))
        .returning({ id: schema.customers.id });
      if (!deleted) return { success: false, error: "Pelanggan tidak ditemukan" };
      return { success: true, message: "Pelanggan berhasil dihapus" };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  });
