import { db, schema } from "@apoteku/db";
import { and, desc, eq, gt, inArray, ne, or, sql } from "drizzle-orm";
import { emitPosCatalogStockChange } from "../pos/pos-realtime.js";
import { resolveUnbatchedAfterPhysicalAdjust } from "./reconciliation.service.js";
import {
  requireTenantId,
  resolveActorUserIdForTenant
} from "../auth/tenant-scope.js";

export function computeApprovedOpnameBalance(params: {
  currentTotal: number;
  currentUnbatched: number;
  diffQty: number;
  actualQty: number;
  hasExistingBranchStock: boolean;
  sumBatchesPrev: number;
  currentBatchQty: number | null;
}) {
  const {
    currentTotal,
    currentUnbatched,
    diffQty,
    actualQty,
    hasExistingBranchStock,
    sumBatchesPrev,
    currentBatchQty
  } = params;

  const newTotal = hasExistingBranchStock
    ? Math.max(0, currentTotal + diffQty)
    : Math.max(0, actualQty);

  const { newUnbatched, reconciledOffset } = hasExistingBranchStock
    ? resolveUnbatchedAfterPhysicalAdjust(currentUnbatched, currentTotal, newTotal)
    : { newUnbatched: 0, reconciledOffset: 0 };

  const silentUnbatchedDrift = hasExistingBranchStock
    ? Math.max(0, sumBatchesPrev - currentUnbatched - currentTotal)
    : 0;

  let newBatchQty: number | null = null;
  if (currentBatchQty !== null) {
    const absorbedDrift = Math.min(currentBatchQty, silentUnbatchedDrift);
    newBatchQty = Math.max(0, currentBatchQty - absorbedDrift + diffQty - reconciledOffset);
  }

  const insertedBatchQty = Math.max(0, actualQty - reconciledOffset);

  return {
    newTotal,
    newUnbatched,
    reconciledOffset,
    silentUnbatchedDrift,
    newBatchQty,
    insertedBatchQty
  };
}

/**
 * Menyetujui dokumen SO Kilat menggunakan Delta Reconciliation agar stok mutasi pasca-hitung tetap akurat.
 */
export async function approveOpnameDocument(params: {
  adjustmentId: string;
  tenantId?: string;
  userId?: string;
}) {
  try {
    const tenantId = requireTenantId(params.tenantId, "persetujuan opname");
    const { adjustmentId } = params;

    const [adjustment] = await db
      .select()
      .from(schema.stockAdjustments)
      .where(
        and(
          eq(schema.stockAdjustments.id, adjustmentId),
          eq(schema.stockAdjustments.tenantId, tenantId)
        )
      )
      .limit(1);

    if (!adjustment) {
      return { success: false, error: "Dokumen opname tidak ditemukan" };
    }

    if (adjustment.status !== "PENDING" && adjustment.status !== "RECOUNT_REQUESTED") {
      return {
        success: false,
        error: `Dokumen sudah dalam status ${adjustment.status}, tidak dapat disetujui ulang.`
      };
    }

    const approverId = await resolveActorUserIdForTenant(db, params.userId, tenantId);
    if (!approverId) {
      return { success: false, error: "Identitas petugas persetujuan tidak valid" };
    }

    const items = await db
      .select()
      .from(schema.stockAdjustmentItems)
      .where(eq(schema.stockAdjustmentItems.adjustmentId, adjustmentId));

    if (items.length === 0) {
      return { success: false, error: "Dokumen opname tidak memiliki rincian item." };
    }

    const now = new Date();
    const supersededDocs: string[] = [];

    await db.transaction(async (tx) => {
      await tx
        .update(schema.stockAdjustments)
        .set({
          status: "COMMITTED",
          approvedBy: approverId
        })
        .where(eq(schema.stockAdjustments.id, adjustmentId));

      for (const item of items) {
        const diffQty = Number(item.differenceQtyBase || 0);
        const costPerUnit = Number(item.costPerUnit || 0);

        const [existingBranchStock] = await tx
          .select({
            id: schema.branchStocks.id,
            totalQty: schema.branchStocks.totalQtyBase,
            unbatchedQty: schema.branchStocks.unbatchedQtyBase
          })
          .from(schema.branchStocks)
          .where(
            and(
              eq(schema.branchStocks.branchId, adjustment.branchId),
              eq(schema.branchStocks.productId, item.productId)
            )
          )
          .limit(1);

        const currentTotal = Number(existingBranchStock?.totalQty || 0);
        const currentUnbatched = Math.max(0, Number(existingBranchStock?.unbatchedQty || 0));

        const [batchSumBefore] = await tx
          .select({
            sumBatches: sql<number>`COALESCE(SUM(CAST(${schema.branchBatchStocks.qtyBase} AS numeric)), 0)`
          })
          .from(schema.branchBatchStocks)
          .where(
            and(
              eq(schema.branchBatchStocks.branchId, adjustment.branchId),
              eq(schema.branchBatchStocks.productId, item.productId)
            )
          );
        const sumBatchesPrev = Number(batchSumBefore?.sumBatches || 0);

        const existingBatchStock = item.batchId
          ? (
              await tx
                .select({ id: schema.branchBatchStocks.id, qty: schema.branchBatchStocks.qtyBase })
                .from(schema.branchBatchStocks)
                .where(
                  and(
                    eq(schema.branchBatchStocks.branchId, adjustment.branchId),
                    eq(schema.branchBatchStocks.locationId, adjustment.locationId),
                    eq(schema.branchBatchStocks.productId, item.productId),
                    eq(schema.branchBatchStocks.batchId, item.batchId)
                  )
                )
                .limit(1)
            )[0]
          : undefined;

        const computed = computeApprovedOpnameBalance({
          currentTotal,
          currentUnbatched,
          diffQty,
          actualQty: Number(item.actualQtyBase || 0),
          hasExistingBranchStock: Boolean(existingBranchStock),
          sumBatchesPrev,
          currentBatchQty: existingBatchStock ? Number(existingBatchStock.qty || 0) : null
        });

        if (item.batchId) {
          if (existingBatchStock && computed.newBatchQty !== null) {
            await tx
              .update(schema.branchBatchStocks)
              .set({
                qtyBase: String(computed.newBatchQty),
                updatedAt: now
              })
              .where(eq(schema.branchBatchStocks.id, existingBatchStock.id));
          } else {
            await tx.insert(schema.branchBatchStocks).values({
              id: crypto.randomUUID(),
              tenantId: adjustment.tenantId,
              branchId: adjustment.branchId,
              locationId: adjustment.locationId,
              productId: item.productId,
              batchId: item.batchId,
              qtyBase: String(computed.insertedBatchQty),
              buyPrice: String(costPerUnit),
              updatedAt: now
            });
          }
        }

        if (existingBranchStock) {
          let newTotal = computed.newTotal;
          if (item.batchId && computed.silentUnbatchedDrift > 0) {
            const [batchSumAfter] = await tx
              .select({
                sumBatches: sql<number>`COALESCE(SUM(CAST(${schema.branchBatchStocks.qtyBase} AS numeric)), 0)`
              })
              .from(schema.branchBatchStocks)
              .where(
                and(
                  eq(schema.branchBatchStocks.branchId, adjustment.branchId),
                  eq(schema.branchBatchStocks.productId, item.productId)
                )
              );
            newTotal = Math.max(0, Number(batchSumAfter?.sumBatches || 0));
          }

          await tx
            .update(schema.branchStocks)
            .set({
              totalQtyBase: String(newTotal),
              unbatchedQtyBase: String(computed.newUnbatched),
              updatedAt: now
            })
            .where(eq(schema.branchStocks.id, existingBranchStock.id));
        } else {
          await tx.insert(schema.branchStocks).values({
            id: crypto.randomUUID(),
            tenantId: adjustment.tenantId,
            branchId: adjustment.branchId,
            locationId: adjustment.locationId,
            productId: item.productId,
            totalQtyBase: String(computed.newTotal),
            unbatchedQtyBase: "0",
            updatedAt: now
          });
        }

        if (diffQty !== 0) {
          const sign = diffQty > 0 ? "+" : "";
          await tx.insert(schema.stockLedger).values({
            id: crypto.randomUUID(),
            tenantId: adjustment.tenantId,
            branchId: adjustment.branchId,
            locationId: adjustment.locationId,
            productId: item.productId,
            batchId: item.batchId,
            mutationType: "ADJUSTMENT",
            quantityBase: String(diffQty),
            costPerUnit: String(costPerUnit),
            referenceId: adjustment.id,
            notes: `Rekonsiliasi SO Kilat ${adjustment.adjustmentNumber}: Selisih (${sign}${diffQty}) disetujui supervisor (Delta Adjustment).`,
            createdBy: approverId,
            createdAt: now
          });
        }
      }

      // Lapis 3 (Anti Double-Delta): Batalkan / bersihkan item duplikat di dokumen PENDING lain
      const approvedProductIds = Array.from(new Set(items.map((i) => i.productId)));
      const approvedKeySet = new Set(items.map((i) => `${i.productId}::${i.batchId || "NULL"}`));

      const overlappingPending = await tx
        .select({
          itemId: schema.stockAdjustmentItems.id,
          adjustmentId: schema.stockAdjustments.id,
          adjustmentNumber: schema.stockAdjustments.adjustmentNumber,
          reason: schema.stockAdjustments.reason,
          productId: schema.stockAdjustmentItems.productId,
          batchId: schema.stockAdjustmentItems.batchId
        })
        .from(schema.stockAdjustmentItems)
        .innerJoin(schema.stockAdjustments, eq(schema.stockAdjustmentItems.adjustmentId, schema.stockAdjustments.id))
        .where(
          and(
            ne(schema.stockAdjustments.id, adjustmentId),
            eq(schema.stockAdjustments.branchId, adjustment.branchId),
            inArray(schema.stockAdjustments.status, ["PENDING", "RECOUNT_REQUESTED"]),
            inArray(schema.stockAdjustmentItems.productId, approvedProductIds)
          )
        );

      const matchingOverlap = overlappingPending.filter((r) =>
        approvedKeySet.has(`${r.productId}::${r.batchId || "NULL"}`)
      );

      if (matchingOverlap.length > 0) {
        await tx
          .delete(schema.stockAdjustmentItems)
          .where(inArray(schema.stockAdjustmentItems.id, matchingOverlap.map((r) => r.itemId)));

        const affectedDocs = new Map<string, { adjustmentNumber: string; reason: string }>();
        for (const m of matchingOverlap) {
          if (!affectedDocs.has(m.adjustmentId)) {
            affectedDocs.set(m.adjustmentId, { adjustmentNumber: m.adjustmentNumber, reason: m.reason });
          }
        }

        for (const [dupAdjId, meta] of affectedDocs.entries()) {
          const remaining = await tx
            .select({ id: schema.stockAdjustmentItems.id })
            .from(schema.stockAdjustmentItems)
            .where(eq(schema.stockAdjustmentItems.adjustmentId, dupAdjId))
            .limit(1);

          if (remaining.length === 0) {
            await tx
              .update(schema.stockAdjustments)
              .set({
                status: "SUPERSEDED",
                approvedBy: approverId,
                reason: `${meta.reason} [Otomatis dibatalkan — duplikat telah disetujui di ${adjustment.adjustmentNumber}]`
              })
              .where(eq(schema.stockAdjustments.id, dupAdjId));
            supersededDocs.push(meta.adjustmentNumber);
          } else {
            await tx
              .update(schema.stockAdjustments)
              .set({
                reason: `${meta.reason} [Item duplikat dibersihkan setelah approval ${adjustment.adjustmentNumber}]`
              })
              .where(eq(schema.stockAdjustments.id, dupAdjId));
          }
        }
      }
    });

    const supNote =
      supersededDocs.length > 0
        ? ` ${supersededDocs.length} dokumen pending duplikat (${supersededDocs.join(", ")}) otomatis dibatalkan agar tidak terjadi pemotongan stok ganda.`
        : "";

    emitPosCatalogStockChange({
      tenantId: adjustment.tenantId,
      branchId: adjustment.branchId,
      productIds: items.map((i) => i.productId),
      reason: "OPNAME_APPROVE"
    });

    return {
      success: true,
      supersededDocs,
      message: `Rekonsiliasi SO Kilat ${adjustment.adjustmentNumber} berhasil disetujui. Selisih telah diterapkan ke saldo fisik dan kartu stok.${supNote}`
    };
  } catch (err: any) {
    console.error("[Inventory POST /opname/:id/approve error]:", err);
    return { success: false, error: err.message };
  }
}

/**
 * Mengubah status dokumen SO Kilat menjadi REJECTED atau RECOUNT_REQUESTED tanpa mengubah saldo stok.
 */
export async function updateOpnameReviewStatus(params: {
  adjustmentId: string;
  tenantId?: string;
  userId?: string;
  targetStatus: "REJECTED" | "RECOUNT_REQUESTED";
  notes?: string;
}) {
  try {
    const actionLabel = params.targetStatus === "REJECTED" ? "penolakan opname" : "permintaan hitung ulang opname";
    const tenantId = requireTenantId(params.tenantId, actionLabel);
    const approverId = await resolveActorUserIdForTenant(db, params.userId, tenantId);

    const [adj] = await db
      .select()
      .from(schema.stockAdjustments)
      .where(
        and(
          eq(schema.stockAdjustments.id, params.adjustmentId),
          eq(schema.stockAdjustments.tenantId, tenantId)
        )
      )
      .limit(1);

    if (!adj) return { success: false, error: "Dokumen opname tidak ditemukan" };

    const nextReason =
      params.targetStatus === "REJECTED"
        ? params.notes
          ? `${adj.reason} (Ditolak: ${params.notes})`
          : `${adj.reason} (Ditolak Back-Office)`
        : params.notes
          ? `${adj.reason} [Minta Hitung Ulang: ${params.notes}]`
          : `${adj.reason} [Minta Hitung Ulang]`;

    await db
      .update(schema.stockAdjustments)
      .set({
        status: params.targetStatus,
        approvedBy: approverId,
        reason: nextReason
      })
      .where(
        and(
          eq(schema.stockAdjustments.id, params.adjustmentId),
          eq(schema.stockAdjustments.tenantId, tenantId)
        )
      );

    return {
      success: true,
      message:
        params.targetStatus === "REJECTED"
          ? `Pemeriksaan SO Kilat ${adj.adjustmentNumber} berhasil ditolak. Saldo stok fisik tidak berubah.`
          : `Permintaan hitung ulang untuk ${adj.adjustmentNumber} berhasil diajukan.`
    };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}
