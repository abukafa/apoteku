import { db, schema } from "@apoteku/db";
import { and, count, desc, eq, sql } from "drizzle-orm";
import { resolveRequestTenantContext } from "../auth/tenant-host.js";
import { requireTenantId } from "../auth/tenant-scope.js";
import { createErpRouter } from "./erp-context.js";

export const erpDashboardRoutes = createErpRouter()
  // 1. STATISTIK SISTEM & DASHBOARD
  .get("/stats", async ({ tenantId }: any) => {
    try {
      const activeTenantId = requireTenantId(tenantId, "stats");
      const [prodCount] = await db.select({ val: count() }).from(schema.products).where(eq(schema.products.tenantId, activeTenantId));
      const [unitCount] = await db.select({ val: count() }).from(schema.productUnits).where(eq(schema.productUnits.tenantId, activeTenantId));
      const [custCount] = await db.select({ val: count() }).from(schema.customers).where(eq(schema.customers.tenantId, activeTenantId));
      const [suppCount] = await db.select({ val: count() }).from(schema.suppliers).where(eq(schema.suppliers.tenantId, activeTenantId));
      const [saleCount] = await db.select({ val: count() }).from(schema.salesTransactions).where(eq(schema.salesTransactions.tenantId, activeTenantId));
      const [pbCount] = await db.select({ val: count() }).from(schema.purchaseInvoices).where(eq(schema.purchaseInvoices.tenantId, activeTenantId));

      return {
        success: true,
        data: {
          totalProducts: Number(prodCount?.val || 0),
          totalUnits: Number(unitCount?.val || 0),
          totalCustomers: Number(custCount?.val || 0),
          totalSuppliers: Number(suppCount?.val || 0),
          totalSalesTransactions: Number(saleCount?.val || 0),
          totalPurchaseInvoices: Number(pbCount?.val || 0)
        }
      };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  })

  // 1A. DATA LENGKAP DASHBOARD (KPI, GRAFIK 7 HARI, STOK MENIPIS, NOTIFIKASI REAL-TIME)
  .get("/dashboard", async ({ tenantId }: any) => {
    try {
      const activeTenantId = requireTenantId(tenantId, "dashboard");
      const nowWib = new Date(Date.now() + 7 * 3600 * 1000);
      const todayStr = nowWib.toISOString().slice(0, 10);
      const yesterdayWib = new Date(Date.now() + 7 * 3600 * 1000 - 24 * 3600 * 1000);
      const yesterdayStr = yesterdayWib.toISOString().slice(0, 10);

      const [prodCount] = await db.select({ val: count() }).from(schema.products).where(eq(schema.products.tenantId, activeTenantId));
      const [custCount] = await db.select({ val: count() }).from(schema.customers).where(eq(schema.customers.tenantId, activeTenantId));
      const [totalSalesTrx] = await db.select({ val: count() }).from(schema.salesTransactions).where(eq(schema.salesTransactions.tenantId, activeTenantId));

      const [todaySales] = await db
        .select({
          totalAmount: sql<string>`COALESCE(SUM(CAST(${schema.salesTransactions.grandTotal} AS numeric)), 0)`,
          trxCount: count()
        })
        .from(schema.salesTransactions)
        .where(
          and(
            eq(schema.salesTransactions.tenantId, activeTenantId),
            sql`TO_CHAR(${schema.salesTransactions.createdAt} AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM-DD') = ${todayStr}`
          )
        );

      const [yesterdaySales] = await db
        .select({
          totalAmount: sql<string>`COALESCE(SUM(CAST(${schema.salesTransactions.grandTotal} AS numeric)), 0)`,
          trxCount: count()
        })
        .from(schema.salesTransactions)
        .where(
          and(
            eq(schema.salesTransactions.tenantId, activeTenantId),
            sql`TO_CHAR(${schema.salesTransactions.createdAt} AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM-DD') = ${yesterdayStr}`
          )
        );

      const sevenDays: Array<{ dateStr: string; label: string }> = [];
      for (let i = 6; i >= 0; i--) {
        const d = new Date(Date.now() + 7 * 3600 * 1000 - i * 24 * 3600 * 1000);
        const ds = d.toISOString().slice(0, 10);
        const dayNum = d.getUTCDate();
        const monthNames = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agt", "Sep", "Okt", "Nov", "Des"];
        sevenDays.push({ dateStr: ds, label: `${dayNum} ${monthNames[d.getUTCMonth()]}` });
      }

      const sevenDaysStats = await db
        .select({
          dateStr: sql<string>`TO_CHAR(${schema.salesTransactions.createdAt} AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM-DD')`,
          totalSales: sql<string>`COALESCE(SUM(CAST(${schema.salesTransactions.grandTotal} AS numeric)), 0)`,
          trxCount: count()
        })
        .from(schema.salesTransactions)
        .where(
          and(
            eq(schema.salesTransactions.tenantId, activeTenantId),
            sql`TO_CHAR(${schema.salesTransactions.createdAt} AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM-DD') >= ${sevenDays[0].dateStr}`
          )
        )
        .groupBy(sql`TO_CHAR(${schema.salesTransactions.createdAt} AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM-DD')`);

      const sevenDaysMap = new Map<string, { totalSales: number; trxCount: number }>();
      for (const s of sevenDaysStats) {
        if (s.dateStr) {
          sevenDaysMap.set(s.dateStr, {
            totalSales: Number(s.totalSales || 0),
            trxCount: Number(s.trxCount || 0)
          });
        }
      }

      const chartData = sevenDays.map((d) => {
        const val = sevenDaysMap.get(d.dateStr) || { totalSales: 0, trxCount: 0 };
        return {
          date: d.dateStr,
          label: d.label,
          sales: val.totalSales,
          salesStr: Math.round(val.totalSales).toLocaleString("id-ID"),
          trxs: val.trxCount
        };
      });

      const lowStockItems = await db
        .select({
          id: schema.products.id,
          name: schema.products.name,
          baseUnit: schema.products.baseUnit,
          minStock: schema.products.minStock,
          currentStock: schema.branchStocks.totalQtyBase
        })
        .from(schema.branchStocks)
        .innerJoin(schema.products, eq(schema.branchStocks.productId, schema.products.id))
        .where(
          and(
            eq(schema.branchStocks.tenantId, activeTenantId),
            sql`CAST(${schema.branchStocks.totalQtyBase} AS numeric) <= GREATEST(CAST(${schema.products.minStock} AS numeric), 15)`
          )
        )
        .orderBy(sql`CAST(${schema.branchStocks.totalQtyBase} AS numeric) ASC`)
        .limit(10);

      const formattedLowStock = lowStockItems.map((item) => ({
        id: item.id,
        name: item.name,
        stock: Math.round(Number(item.currentStock || 0)),
        minStock: Math.max(Math.round(Number(item.minStock || 0)), 10),
        unit: item.baseUnit
      }));

      const [lowStockCountRes] = await db
        .select({ val: count() })
        .from(schema.branchStocks)
        .innerJoin(schema.products, eq(schema.branchStocks.productId, schema.products.id))
        .where(
          and(
            eq(schema.branchStocks.tenantId, activeTenantId),
            sql`CAST(${schema.branchStocks.totalQtyBase} AS numeric) <= GREATEST(CAST(${schema.products.minStock} AS numeric), 15)`
          )
        );

      const notifications: Array<{
        id: string;
        title: string;
        desc: string;
        time: string;
        type: "ALERT" | "PURCHASE" | "EXPIRY" | "RECEIVABLE";
      }> = [];

      const expiringBatches = await db
        .select({
          productName: schema.products.name,
          batchNo: schema.productBatches.batchNo,
          expiredDate: schema.productBatches.expiredDate,
          qty: schema.branchBatchStocks.qtyBase
        })
        .from(schema.branchBatchStocks)
        .innerJoin(schema.products, eq(schema.branchBatchStocks.productId, schema.products.id))
        .innerJoin(schema.productBatches, eq(schema.branchBatchStocks.batchId, schema.productBatches.id))
        .where(
          and(
            eq(schema.branchBatchStocks.tenantId, activeTenantId),
            sql`${schema.productBatches.expiredDate} IS NOT NULL AND CAST(${schema.branchBatchStocks.qtyBase} AS numeric) > 0 AND ${schema.productBatches.expiredDate} <= (CURRENT_DATE + INTERVAL '90 days')`
          )
        )
        .orderBy(schema.productBatches.expiredDate)
        .limit(2);

      for (const b of expiringBatches) {
        const expDate = b.expiredDate ? new Date(b.expiredDate).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" }) : "-";
        notifications.push({
          id: `exp-${b.batchNo || crypto.randomUUID()}`,
          title: `Mendekati ED: ${b.productName}`,
          desc: `Batch ${b.batchNo || "-"} &bull; ED: ${expDate} (Sisa ${Math.round(Number(b.qty || 0))})`,
          time: "ED Alert",
          type: "EXPIRY"
        });
      }

      for (const ls of formattedLowStock.slice(0, 2)) {
        notifications.push({
          id: `stock-${ls.id}`,
          title: `Stok ${ls.name} menipis`,
          desc: `Sisa ${ls.stock} ${ls.unit} (min. ${ls.minStock} ${ls.unit})`,
          time: "Stok Menipis",
          type: "ALERT"
        });
      }

      const duePurchases = await db
        .select({
          invoiceNumber: schema.purchaseInvoices.invoiceNumber,
          supplierName: schema.suppliers.name,
          dueDate: schema.purchaseInvoices.dueDate,
          grandTotal: schema.purchaseInvoices.grandTotal,
          paidAmount: schema.purchaseInvoices.paidAmount
        })
        .from(schema.purchaseInvoices)
        .leftJoin(schema.suppliers, eq(schema.purchaseInvoices.supplierId, schema.suppliers.id))
        .where(and(eq(schema.purchaseInvoices.tenantId, activeTenantId), eq(schema.purchaseInvoices.isPaidOff, false)))
        .orderBy(schema.purchaseInvoices.dueDate)
        .limit(2);

      for (const dp of duePurchases) {
        const sisa = Number(dp.grandTotal || 0) - Number(dp.paidAmount || 0);
        const dueStr = dp.dueDate ? new Date(dp.dueDate).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" }) : "-";
        notifications.push({
          id: `due-${dp.invoiceNumber}`,
          title: `Jatuh tempo faktur ${dp.supplierName || "PBF"}`,
          desc: `No. ${dp.invoiceNumber} &bull; Sisa Rp ${Math.round(sisa).toLocaleString("id-ID")} (Jatuh tempo: ${dueStr})`,
          time: "Hutang PBF",
          type: "PURCHASE"
        });
      }

      const unpaidReceivables = await db
        .select({
          invoiceNo: schema.salesTransactions.invoiceNo,
          patientName: schema.salesTransactions.patientName,
          grandTotal: schema.salesTransactions.grandTotal,
          paidAmount: schema.salesTransactions.paidAmount
        })
        .from(schema.salesTransactions)
        .where(
          and(
            eq(schema.salesTransactions.tenantId, activeTenantId),
            eq(schema.salesTransactions.status, "COMPLETED"),
            sql`CAST(${schema.salesTransactions.grandTotal} AS numeric) > CAST(${schema.salesTransactions.paidAmount} AS numeric)`
          )
        )
        .orderBy(desc(schema.salesTransactions.createdAt))
        .limit(1);

      for (const ur of unpaidReceivables) {
        const sisa = Number(ur.grandTotal || 0) - Number(ur.paidAmount || 0);
        notifications.push({
          id: `rec-${ur.invoiceNo}`,
          title: `Piutang Pelanggan: ${ur.patientName || "Pelanggan"}`,
          desc: `No. ${ur.invoiceNo} &bull; Sisa Rp ${Math.round(sisa).toLocaleString("id-ID")}`,
          time: "Piutang",
          type: "RECEIVABLE"
        });
      }

      return {
        success: true,
        data: {
          kpi: {
            todaySales: Number(todaySales?.totalAmount || 0),
            todayTrxCount: Number(todaySales?.trxCount || 0),
            yesterdaySales: Number(yesterdaySales?.totalAmount || 0),
            yesterdayTrxCount: Number(yesterdaySales?.trxCount || 0),
            totalProducts: Number(prodCount?.val || 0),
            totalCustomers: Number(custCount?.val || 0),
            totalSalesTransactions: Number(totalSalesTrx?.val || 0),
            lowStockCount: Number(lowStockCountRes?.val || 0)
          },
          chartData,
          lowStockItems: formattedLowStock,
          notifications
        }
      };
    } catch (err: any) {
      console.error("[ERP] /dashboard error:", err);
      return { success: false, error: err.message };
    }
  })

  // 1B. LIST CABANG APOTEK
  .get("/branches", async ({ headers, query, set }) => {
    try {
      const queryHost = typeof query?.host === "string" ? query.host : undefined;
      const tenantCtx = await resolveRequestTenantContext(headers as Record<string, string | undefined>, queryHost);

      if (tenantCtx.status === "blocked_unknown_subdomain") {
        set.status = 403;
        return { success: false, error: `Subdomain "${tenantCtx.subdomain}" tidak terdaftar`, data: [] };
      }

      const headerTenantId = headers["x-tenant-id"];
      const filterTenantId =
        tenantCtx.tenant?.id ||
        (headerTenantId && /^[0-9a-fA-F-]{36}$/.test(headerTenantId) ? headerTenantId : null);

      const branches = filterTenantId
        ? await db.select().from(schema.branches).where(eq(schema.branches.tenantId, filterTenantId)).orderBy(schema.branches.name)
        : await db.select().from(schema.branches).orderBy(schema.branches.name);

      return {
        success: true,
        data: branches.map((b) => {
          const pharmacists = Array.isArray(b.pharmacistName) ? b.pharmacistName.filter(Boolean) : [];
          const sipas = Array.isArray(b.sipaNumber) ? b.sipaNumber.filter(Boolean) : [];
          return {
            id: b.id,
            code: b.code,
            name: b.name,
            address: b.address || "",
            phone: b.phone || "",
            pharmacistName: pharmacists,
            sipaNumber: sipas,
            sipaExpiry: b.sipaExpiry || "",
            siaNumber: b.siaNumber || "",
            sia: b.siaNumber || "",
            sipa: sipas[0] || "",
            nib: b.nib || "",
            npwp: b.npwp || "",
            signatureUrl: b.signatureUrl || "",
            stampUrl: b.stampUrl || ""
          };
        })
      };
    } catch (err: any) {
      return { success: false, error: err.message, data: [] };
    }
  })

  // 10. MASTER BIAYA JASA / TARIF TINDAKAN KLINIS & APOTEK
  .get("/services", async ({ tenantId }) => {
    try {
      const activeTenant = requireTenantId(tenantId, "list jasa");
      const list = await db
        .select()
        .from(schema.clinicServices)
        .where(eq(schema.clinicServices.tenantId, activeTenant))
        .orderBy(schema.clinicServices.category, schema.clinicServices.name);

      return {
        success: true,
        data: list.map((s) => ({
          id: s.id,
          code: s.code,
          name: s.name,
          category: s.category,
          tariff: Number(s.tariff || 0),
          description: s.description || "",
          isActive: s.isActive,
          createdAt: s.createdAt
        }))
      };
    } catch (err: any) {
      return { success: false, error: err.message, data: [] };
    }
  })

  .post("/services", async ({ tenantId, body }: { tenantId?: string; body: any }) => {
    try {
      const activeTenant = requireTenantId(tenantId, "simpan layanan jasa");
      const { id, code, name, category, tariff, description, isActive } = body;
      if (!code || !name) throw new Error("Kode dan Nama Layanan wajib diisi.");

      if (id) {
        const [updated] = await db
          .update(schema.clinicServices)
          .set({
            code: code.trim().toUpperCase(),
            name: name.trim(),
            category: category?.trim().toUpperCase() || "TINDAKAN",
            tariff: String(Math.max(0, Number(tariff || 0))),
            description: description?.trim() || null,
            isActive: isActive !== false
          })
          .where(and(eq(schema.clinicServices.id, id), eq(schema.clinicServices.tenantId, activeTenant)))
          .returning({ id: schema.clinicServices.id });
        if (!updated) throw new Error("Layanan jasa tidak ditemukan pada tenant ini.");
      } else {
        await db.insert(schema.clinicServices).values({
          tenantId: activeTenant,
          code: code.trim().toUpperCase(),
          name: name.trim(),
          category: category?.trim().toUpperCase() || "TINDAKAN",
          tariff: String(Math.max(0, Number(tariff || 0))),
          description: description?.trim() || null,
          isActive: isActive !== false
        });
      }

      return { success: true, message: `Layanan/Jasa "${name}" berhasil disimpan.` };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  })

  .delete("/services/:id", async ({ tenantId, params }: { tenantId?: string; params: { id: string } }) => {
    try {
      const activeTenant = requireTenantId(tenantId, "hapus layanan jasa");
      const [deleted] = await db
        .delete(schema.clinicServices)
        .where(and(eq(schema.clinicServices.id, params.id), eq(schema.clinicServices.tenantId, activeTenant)))
        .returning({ id: schema.clinicServices.id });
      if (!deleted) return { success: false, error: "Layanan jasa tidak ditemukan." };
      return { success: true, message: "Layanan jasa berhasil dihapus." };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  })

  // 11. MASTER KURIR / EKSPEDISI ONGKIR
  .get("/couriers", async ({ tenantId }) => {
    try {
      const activeTenant = requireTenantId(tenantId, "list kurir");
      const list = await db
        .select()
        .from(schema.deliveryCouriers)
        .where(eq(schema.deliveryCouriers.tenantId, activeTenant))
        .orderBy(schema.deliveryCouriers.name);

      return {
        success: true,
        data: list.map((c) => ({
          id: c.id,
          code: c.code,
          name: c.name,
          defaultFee: Number(c.defaultFee || 0),
          isActive: c.isActive,
          createdAt: c.createdAt
        }))
      };
    } catch (err: any) {
      return { success: false, error: err.message, data: [] };
    }
  })

  .post("/couriers", async ({ tenantId, body }: { tenantId?: string; body: any }) => {
    try {
      const activeTenant = requireTenantId(tenantId, "simpan kurir");
      const { id, code, name, defaultFee, isActive } = body;
      if (!code || !name) throw new Error("Kode dan Nama Kurir/Ekspedisi wajib diisi.");

      if (id) {
        const [updated] = await db
          .update(schema.deliveryCouriers)
          .set({
            code: code.trim().toUpperCase(),
            name: name.trim(),
            defaultFee: String(Math.max(0, Number(defaultFee || 0))),
            isActive: isActive !== false
          })
          .where(and(eq(schema.deliveryCouriers.id, id), eq(schema.deliveryCouriers.tenantId, activeTenant)))
          .returning({ id: schema.deliveryCouriers.id });
        if (!updated) throw new Error("Kurir tidak ditemukan pada tenant ini.");
      } else {
        await db.insert(schema.deliveryCouriers).values({
          tenantId: activeTenant,
          code: code.trim().toUpperCase(),
          name: name.trim(),
          defaultFee: String(Math.max(0, Number(defaultFee || 0))),
          isActive: isActive !== false
        });
      }

      return { success: true, message: `Kurir/Ekspedisi "${name}" berhasil disimpan.` };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  })

  .delete("/couriers/:id", async ({ tenantId, params }: { tenantId?: string; params: { id: string } }) => {
    try {
      const activeTenant = requireTenantId(tenantId, "hapus kurir");
      const [deleted] = await db
        .delete(schema.deliveryCouriers)
        .where(and(eq(schema.deliveryCouriers.id, params.id), eq(schema.deliveryCouriers.tenantId, activeTenant)))
        .returning({ id: schema.deliveryCouriers.id });
      if (!deleted) return { success: false, error: "Kurir tidak ditemukan." };
      return { success: true, message: "Kurir berhasil dihapus." };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  });
