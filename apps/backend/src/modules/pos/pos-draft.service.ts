import { db, schema } from "@apoteku/db";
import { and, desc, eq, inArray } from "drizzle-orm";
import { assertBranchBelongsToTenant, requireTenantId } from "../auth/tenant-scope.js";

/**
 * Mengambil daftar transaksi kasir yang sedang diparkir / pending di cabang ini.
 */
export async function getParkedPosTransactions(tenantId: string, branchId: string) {
  try {
    const validTenantId = requireTenantId(tenantId, "getParkedTransactions");
    await assertBranchBelongsToTenant(db, branchId, validTenantId);
    const parked = await db
      .select({
        id: schema.salesTransactions.id,
        invoiceNo: schema.salesTransactions.invoiceNo,
        customerType: schema.salesTransactions.customerType,
        customerId: schema.salesTransactions.customerId,
        customerName: schema.customers.name,
        patientName: schema.salesTransactions.patientName,
        notes: schema.salesTransactions.notes,
        subtotal: schema.salesTransactions.subtotal,
        grandTotal: schema.salesTransactions.grandTotal,
        status: schema.salesTransactions.status,
        createdAt: schema.salesTransactions.createdAt
      })
      .from(schema.salesTransactions)
      .leftJoin(schema.customers, eq(schema.salesTransactions.customerId, schema.customers.id))
      .where(
        and(
          eq(schema.salesTransactions.tenantId, validTenantId),
          eq(schema.salesTransactions.branchId, branchId),
          inArray(schema.salesTransactions.status, ["DRAFT", "PARKED", "HOLD"])
        )
      )
      .orderBy(desc(schema.salesTransactions.createdAt));

    if (parked.length === 0) return { success: true, data: [] };

    const parkedIds = parked.map((p) => p.id);
    const items = await db
      .select({
        id: schema.salesTransactionItems.id,
        transactionId: schema.salesTransactionItems.transactionId,
        productId: schema.salesTransactionItems.productId,
        productName: schema.products.name,
        unitName: schema.salesTransactionItems.unitName,
        conversionFactor: schema.salesTransactionItems.conversionFactor,
        qty: schema.salesTransactionItems.qty,
        unitPrice: schema.salesTransactionItems.unitPrice,
        discountAmount: schema.salesTransactionItems.discountAmount,
        subtotal: schema.salesTransactionItems.subtotal,
        isVoided: schema.salesTransactionItems.isVoided,
        originalQty: schema.salesTransactionItems.originalQty,
        voidReason: schema.salesTransactionItems.voidReason,
        batchId: schema.salesTransactionItems.batchId,
        batchNo: schema.productBatches.batchNo,
        dosageRules: schema.salesTransactionItems.dosageRules
      })
      .from(schema.salesTransactionItems)
      .leftJoin(schema.products, eq(schema.salesTransactionItems.productId, schema.products.id))
      .leftJoin(schema.productBatches, eq(schema.salesTransactionItems.batchId, schema.productBatches.id))
      .where(inArray(schema.salesTransactionItems.transactionId, parkedIds));

    const itemsMap = new Map<string, any[]>();
    for (const item of items) {
      let finalProductName = item.productName || "Obat";
      if (item.dosageRules && item.dosageRules.includes("[RACIKAN:")) {
        const match = item.dosageRules.match(/\[RACIKAN:\s*([^\]]+)\]/);
        if (match && match[1]) {
          finalProductName = match[1].trim();
        }
      }
      const mappedItem = {
        ...item,
        productName: finalProductName
      };
      const arr = itemsMap.get(item.transactionId) || [];
      arr.push(mappedItem);
      itemsMap.set(item.transactionId, arr);
    }

    return {
      success: true,
      data: parked
        .map((p) => ({
          ...p,
          items: itemsMap.get(p.id) || []
        }))
        .filter((p) => p.items.length > 0)
    };
  } catch (err: any) {
    console.error("[PosService] Failed to get parked transactions:", err);
    return { success: false, data: [] };
  }
}

/**
 * Hapus Draft Transaksi Kasir (Clean Discard).
 */
export async function deletePosDraft(tenantId: string, draftId: string) {
  try {
    const validTenantId = requireTenantId(tenantId, "deleteDraft");
    return await db.transaction(async (tx) => {
      const [deleted] = await tx
        .delete(schema.salesTransactions)
        .where(
          and(
            eq(schema.salesTransactions.id, draftId),
            eq(schema.salesTransactions.tenantId, validTenantId),
            inArray(schema.salesTransactions.status, ["DRAFT", "PARKED", "HOLD"])
          )
        )
        .returning({ id: schema.salesTransactions.id });

      if (!deleted) {
        return { success: false, error: "Draft transaksi tidak ditemukan atau bukan milik tenant ini." };
      }

      await tx
        .delete(schema.salesTransactionItems)
        .where(eq(schema.salesTransactionItems.transactionId, deleted.id));

      return { success: true, message: "Draft berhasil dihapus" };
    });
  } catch (err: any) {
    console.error("[PosService] Failed to delete draft:", err);
    return { success: false, error: err.message };
  }
}
