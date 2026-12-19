import { db, schema } from "@apoteku/db/client";
import { and, eq, inArray, or, sql } from "drizzle-orm";
import { assertBranchBelongsToTenant } from "../auth/tenant-scope.js";
import { toValidNotificationUuid } from "./notification-crud.service.js";

/**
 * Mengecek apakah alert operasional dengan key metadata yang sama sudah dibuat dalam 24 jam terakhir.
 */
async function hasRecentAlert24h(
  tenantId: string,
  type: string,
  metadataKey: string,
  metadataValue: string
): Promise<boolean> {
  const [existing] = await db
    .select({ id: schema.notifications.id })
    .from(schema.notifications)
    .where(
      and(
        eq(schema.notifications.tenantId, tenantId),
        eq(schema.notifications.type, type),
        sql`(${schema.notifications.metadata}->>${sql.raw(`'${metadataKey}'`)}) = ${metadataValue}`,
        sql`${schema.notifications.createdAt} >= (NOW() - INTERVAL '24 hours')`
      )
    )
    .limit(1);

  return Boolean(existing);
}

/**
 * Pemindai Otomatis (Alert Scanner Engine):
 * Menyisir database dan membuat entri notifikasi operasional secara idempotent (dedup 24 jam).
 */
export async function syncSystemAlertsEngine(rawTenantId?: string, rawBranchId?: string) {
  const tenantId = toValidNotificationUuid(rawTenantId);
  if (!tenantId) return { synced: 0 };

  let branchId = toValidNotificationUuid(rawBranchId);
  if (branchId) {
    await assertBranchBelongsToTenant(db, branchId, tenantId);
  } else if (rawBranchId !== "ALL") {
    const [firstBranch] = await db
      .select({ id: schema.branches.id })
      .from(schema.branches)
      .where(eq(schema.branches.tenantId, tenantId))
      .limit(1);
    branchId = firstBranch?.id;
  }

  let createdCount = 0;

  // 0. Auto-Purge & Auto-Heal notifikasi usang atau kondisi sudah terselesaikan
  try {
    await db.delete(schema.notifications).where(
      and(
        eq(schema.notifications.tenantId, tenantId),
        or(
          and(eq(schema.notifications.isRead, true), sql`${schema.notifications.readAt} < (NOW() - INTERVAL '7 days')`),
          sql`${schema.notifications.createdAt} < (NOW() - INTERVAL '30 days')`
        )
      )
    );

    await db.delete(schema.notifications).where(
      and(
        eq(schema.notifications.tenantId, tenantId),
        eq(schema.notifications.type, "LOW_STOCK"),
        sql`EXISTS (
          SELECT 1 FROM branch_stocks bs
          JOIN products p ON bs.product_id = p.id
          WHERE bs.branch_id = notifications.branch_id
            AND (notifications.metadata->>'productId')::uuid = p.id
            AND CAST(bs.total_qty_base AS numeric) > GREATEST(CAST(p.min_stock AS numeric), 15)
        )`
      )
    );

    await db.delete(schema.notifications).where(
      and(
        eq(schema.notifications.tenantId, tenantId),
        eq(schema.notifications.type, "PURCHASE_DUE"),
        sql`EXISTS (
          SELECT 1 FROM purchase_invoices pi
          WHERE (notifications.metadata->>'invoiceId')::uuid = pi.id
            AND pi.is_paid_off = TRUE
        )`
      )
    );

    await db.delete(schema.notifications).where(
      and(
        eq(schema.notifications.tenantId, tenantId),
        eq(schema.notifications.type, "TRANSFER_IN"),
        sql`EXISTS (
          SELECT 1 FROM stock_transfers st
          WHERE (notifications.metadata->>'transferId')::uuid = st.id
            AND st.status = 'COMPLETED'
        )`
      )
    );
  } catch (e) {
    console.warn("[Notifications] Error in auto-purge/heal:", e);
  }

  // 1. Scan stok kritis / menipis
  try {
    const lowStockProducts = await db
      .select({
        id: schema.products.id,
        branchId: schema.branchStocks.branchId,
        name: schema.products.name,
        baseUnit: schema.products.baseUnit,
        minStock: schema.products.minStock,
        totalQty: schema.branchStocks.totalQtyBase
      })
      .from(schema.branchStocks)
      .innerJoin(schema.products, eq(schema.branchStocks.productId, schema.products.id))
      .where(
        and(
          eq(schema.branchStocks.tenantId, tenantId),
          branchId ? eq(schema.branchStocks.branchId, branchId) : sql`TRUE`,
          sql`CAST(${schema.branchStocks.totalQtyBase} AS numeric) <= GREATEST(CAST(${schema.products.minStock} AS numeric), 15)`
        )
      )
      .limit(5);

    for (const p of lowStockProducts) {
      const qtyNum = Math.round(Number(p.totalQty || 0));
      const minNum = Math.round(Number(p.minStock || 15));

      if (!(await hasRecentAlert24h(tenantId, "LOW_STOCK", "productId", p.id))) {
        const isZero = qtyNum <= 0;
        await db.insert(schema.notifications).values({
          tenantId,
          branchId: p.branchId || branchId || null,
          targetRole: "ALL",
          title: isZero ? `Stok Habis: ${p.name}` : `Stok Menipis: ${p.name}`,
          message: isZero
            ? `Stok saat ini 0 ${p.baseUnit}. Segera buat Surat Pesanan (SP) pengadaan ke PBF.`
            : `Sisa ${qtyNum} ${p.baseUnit} (Batas min. ${minNum} ${p.baseUnit}). Segera buat Surat Pesanan (SP).`,
          category: "INVENTORY",
          type: "LOW_STOCK",
          severity: isZero ? "DANGER" : "WARNING",
          actionUrl: "/store/stok",
          metadata: { productId: p.id, stock: qtyNum, minStock: minNum }
        });
        createdCount++;
      }
    }
  } catch (e) {
    console.warn("[Notifications] Error scanning low stock:", e);
  }

  // 2. Scan batch mendekati kadaluwarsa (ED <= 60 hari)
  try {
    const expiringBatches = await db
      .select({
        productId: schema.products.id,
        branchId: schema.branchBatchStocks.branchId,
        productName: schema.products.name,
        baseUnit: schema.products.baseUnit,
        batchNo: schema.productBatches.batchNo,
        expiredDate: schema.productBatches.expiredDate,
        qty: schema.branchBatchStocks.qtyBase
      })
      .from(schema.branchBatchStocks)
      .innerJoin(schema.products, eq(schema.branchBatchStocks.productId, schema.products.id))
      .innerJoin(schema.productBatches, eq(schema.branchBatchStocks.batchId, schema.productBatches.id))
      .where(
        and(
          eq(schema.branchBatchStocks.tenantId, tenantId),
          branchId ? eq(schema.branchBatchStocks.branchId, branchId) : sql`TRUE`,
          sql`${schema.productBatches.expiredDate} IS NOT NULL`,
          sql`CAST(${schema.branchBatchStocks.qtyBase} AS numeric) > 0`,
          sql`${schema.productBatches.expiredDate} <= (CURRENT_DATE + INTERVAL '60 days')`
        )
      )
      .orderBy(schema.productBatches.expiredDate)
      .limit(4);

    for (const b of expiringBatches) {
      const batchIdentifier = b.batchNo || "UNKNOWN";
      if (!(await hasRecentAlert24h(tenantId, "EXPIRY_ALERT", "batchNo", batchIdentifier))) {
        const expDateFormatted = b.expiredDate
          ? new Date(b.expiredDate).toLocaleDateString("id-ID", {
              day: "numeric",
              month: "short",
              year: "numeric"
            })
          : "-";
        const qtyVal = Math.round(Number(b.qty || 0));

        await db.insert(schema.notifications).values({
          tenantId,
          branchId: b.branchId || branchId || null,
          targetRole: "ALL",
          title: `Mendekati ED: ${b.productName}`,
          message: `Batch ${batchIdentifier} jatuh tempo ED pada ${expDateFormatted} (Sisa ${qtyVal} ${b.baseUnit}). Prioritaskan penjualan FEFO!`,
          category: "INVENTORY",
          type: "EXPIRY_ALERT",
          severity: "WARNING",
          actionUrl: "/store/stok",
          metadata: { productId: b.productId, batchNo: batchIdentifier, expiredDate: b.expiredDate }
        });
        createdCount++;
      }
    }
  } catch (e) {
    console.warn("[Notifications] Error scanning expiring batches:", e);
  }

  // 3. Scan faktur pembelian jatuh tempo (H-3 s/d overdue)
  try {
    const dueInvoices = await db
      .select({
        id: schema.purchaseInvoices.id,
        branchId: schema.purchaseInvoices.branchId,
        invoiceNumber: schema.purchaseInvoices.invoiceNumber,
        dueDate: schema.purchaseInvoices.dueDate,
        grandTotal: schema.purchaseInvoices.grandTotal,
        supplierName: schema.suppliers.name
      })
      .from(schema.purchaseInvoices)
      .leftJoin(schema.suppliers, eq(schema.purchaseInvoices.supplierId, schema.suppliers.id))
      .where(
        and(
          eq(schema.purchaseInvoices.tenantId, tenantId),
          eq(schema.purchaseInvoices.isPaidOff, false),
          sql`${schema.purchaseInvoices.dueDate} <= (CURRENT_DATE + INTERVAL '3 days')`
        )
      )
      .orderBy(schema.purchaseInvoices.dueDate)
      .limit(3);

    for (const inv of dueInvoices) {
      if (!(await hasRecentAlert24h(tenantId, "PURCHASE_DUE", "invoiceId", inv.id))) {
        const totalRp = Number(inv.grandTotal || 0).toLocaleString("id-ID");
        const dueDateFormatted = new Date(inv.dueDate).toLocaleDateString("id-ID", {
          day: "numeric",
          month: "short",
          year: "numeric"
        });
        const isOverdue = new Date(inv.dueDate) < new Date();

        await db.insert(schema.notifications).values({
          tenantId,
          branchId: inv.branchId || branchId || null,
          targetRole: "ALL",
          title: isOverdue
            ? `Faktur Lewat Jatuh Tempo: ${inv.invoiceNumber}`
            : `Faktur PBF Jatuh Tempo: ${inv.invoiceNumber}`,
          message: `Tagihan ${inv.supplierName || "PBF"} sebesar Rp ${totalRp} jatuh tempo pada ${dueDateFormatted}.`,
          category: "PROCUREMENT",
          type: "PURCHASE_DUE",
          severity: isOverdue ? "DANGER" : "WARNING",
          actionUrl: "/store/pembelian",
          metadata: { invoiceId: inv.id, invoiceNumber: inv.invoiceNumber, dueDate: inv.dueDate }
        });
        createdCount++;
      }
    }
  } catch (e) {
    console.warn("[Notifications] Error scanning due purchase invoices:", e);
  }

  // 4. Scan mutasi antar-cabang masuk (Transfer In pending)
  try {
    const pendingTransfers = await db
      .select({
        id: schema.stockTransfers.id,
        destBranchId: schema.stockTransfers.destBranchId,
        transferNumber: schema.stockTransfers.transferNumber,
        sourceBranchName: schema.branches.name
      })
      .from(schema.stockTransfers)
      .leftJoin(schema.branches, eq(schema.stockTransfers.sourceBranchId, schema.branches.id))
      .where(
        and(
          eq(schema.stockTransfers.tenantId, tenantId),
          branchId ? eq(schema.stockTransfers.destBranchId, branchId) : sql`TRUE`,
          inArray(schema.stockTransfers.status, ["PENDING", "IN_TRANSIT"])
        )
      )
      .limit(2);

    for (const tr of pendingTransfers) {
      if (!(await hasRecentAlert24h(tenantId, "TRANSFER_IN", "transferId", tr.id))) {
        await db.insert(schema.notifications).values({
          tenantId,
          branchId: tr.destBranchId || branchId || null,
          targetRole: "ALL",
          title: `Mutasi Masuk: ${tr.transferNumber}`,
          message: `Pengiriman stok dari ${tr.sourceBranchName || "Cabang Asal"} sedang menunggu verifikasi penerimaan barang.`,
          category: "INVENTORY",
          type: "TRANSFER_IN",
          severity: "INFO",
          actionUrl: "/store/pengiriman",
          metadata: { transferId: tr.id, transferNumber: tr.transferNumber }
        });
        createdCount++;
      }
    }
  } catch (e) {
    console.warn("[Notifications] Error scanning transfers:", e);
  }

  return { synced: createdCount };
}
