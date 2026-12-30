import { db, schema } from "@apoteku/db";
import { eq, ne, and, inArray, isNull, sql } from "drizzle-orm";
import { generateAdjustmentNumber, calculateStockDifference } from "@apoteku/core";
import { resolveUnbatchedAfterPhysicalAdjust } from "./reconciliation.service.js";
import { emitPosCatalogStockChange } from "../pos/pos-realtime.js";
import {
  requireTenantId,
  resolveBranchInTenant,
  resolveActorUserIdForTenant
} from "../auth/tenant-scope.js";
import { resolveOpnameBranchId } from "./opname-read.service.js";

const isUuid = (val?: string) =>
  Boolean(val && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val));

function normalizeBatchSpec(item: any) {
  const rawBatchNo = String(item.batchNo || item.batchNumber || "").trim().toUpperCase();
  const isBlankBatch =
    !rawBatchNo ||
    rawBatchNo === "-" ||
    rawBatchNo === "PENDING-RECON" ||
    rawBatchNo === "NO-BATCH" ||
    rawBatchNo === "BATCH-BARU";
  const cleanBatchNo = isBlankBatch ? "NON-BATCH" : rawBatchNo;
  const rawExp = String(item.expiredDate || item.expiryDate || "").trim();
  const cleanExpiredDate = /^\d{4}-\d{2}-\d{2}$/.test(rawExp) ? rawExp : null;
  return { cleanBatchNo, cleanExpiredDate };
}

async function resolveDefaultLocationForBranch(tenantId: string, branchId: string, candidateLocationId?: string) {
  if (isUuid(candidateLocationId)) return candidateLocationId!;
  const [loc] = await db
    .select({ id: schema.inventoryLocations.id })
    .from(schema.inventoryLocations)
    .where(and(eq(schema.inventoryLocations.branchId, branchId), eq(schema.inventoryLocations.isDefault, true)))
    .limit(1);
  if (loc) return loc.id;

  const [anyLoc] = await db
    .select({ id: schema.inventoryLocations.id })
    .from(schema.inventoryLocations)
    .where(eq(schema.inventoryLocations.branchId, branchId))
    .limit(1);
  if (anyLoc) return anyLoc.id;

  const newLocId = crypto.randomUUID();
  await db.insert(schema.inventoryLocations).values({
    id: newLocId,
    tenantId,
    branchId,
    code: "DEPO-UTAMA",
    name: "Etalase Depo Utama",
    isDefault: true,
    isActive: true
  });
  return newLocId;
}

/**
 * Menyimpan lembar kerja opname (PENDING) atau penyesuaian fisik langsung (COMMITTED).
 */
export async function executeRecordOpname({
  body,
  headerTenantId,
  assignedBranchId,
  headerBranchId,
  userId,
  forcePending = false
}: {
  body: any;
  headerTenantId?: string;
  assignedBranchId?: string | null;
  headerBranchId?: string;
  userId?: string;
  forcePending?: boolean;
}) {
  try {
    const tenantId = requireTenantId(headerTenantId, "opname stok");

    let branchId = await resolveOpnameBranchId(body.branchId || headerBranchId, tenantId, assignedBranchId);
    if (!branchId) {
      const resolvedBranch = await resolveBranchInTenant(db, tenantId, undefined, assignedBranchId);
      branchId = resolvedBranch.id;
    }

    const locationId = await resolveDefaultLocationForBranch(tenantId, branchId, body.locationId);

    const candidatePerformer = isUuid(userId)
      ? userId
      : isUuid(body.performedBy)
        ? body.performedBy
        : undefined;
    const performedBy = await resolveActorUserIdForTenant(db, candidatePerformer, tenantId);
    if (!performedBy) {
      throw new Error("Identitas petugas tenant tidak ditemukan untuk dokumen opname");
    }

    const adjustmentId = crypto.randomUUID();
    const now = new Date();
    const isPending = forcePending || body.status === "PENDING";
    const targetStatus = isPending ? "PENDING" : "COMMITTED";

    const seq = Math.floor(1000 + Math.random() * 9000);
    const yyyymm = now.toISOString().slice(0, 7).replace("-", "");
    const adjustmentNumber =
      body.adjustmentNumber || (isPending ? `OPN-${yyyymm}-${seq}` : generateAdjustmentNumber(seq, now));
    const adjustmentDate = body.adjustmentDate || now.toISOString().slice(0, 10);
    const reason =
      body.reason || (isPending ? "Pencacahan Fisik Opname (Pending Review)" : "Penyesuaian Fisik Stok");

    const rawItems = Array.isArray(body.items) ? body.items : [];
    if (rawItems.length === 0) {
      throw new Error("Daftar item penyesuaian/SO tidak boleh kosong");
    }
    const replacePending = Boolean(body.replacePending);

    // Deduplikasi internal dalam 1 pengiriman
    const dedupedRawItems: any[] = [];
    const seenInputIndex = new Map<string, number>();
    for (const item of rawItems) {
      const { cleanBatchNo, cleanExpiredDate } = normalizeBatchSpec(item);
      const pKey = isUuid(item.productId)
        ? item.productId
        : String(item.productName || "").trim().toLowerCase();
      const bKey = isUuid(item.batchId)
        ? `id:${item.batchId}`
        : `spec:${cleanBatchNo}::${cleanExpiredDate || ""}`;
      const compositeKey = `${pKey}::${bKey}`;
      const prevIdx = seenInputIndex.get(compositeKey);
      if (prevIdx !== undefined) {
        dedupedRawItems[prevIdx] = item;
      } else {
        seenInputIndex.set(compositeKey, dedupedRawItems.length);
        dedupedRawItems.push(item);
      }
    }

    // Lapis 2 (Pre-check sebelum menulis DB): Deteksi item dengan antrean SO PENDING
    if (isPending && !replacePending) {
      const candidateProductIds = new Set<string>();
      const candidateKeys = new Set<string>();

      for (const item of dedupedRawItems) {
        let productId = isUuid(item.productId) ? item.productId : undefined;
        if (productId) {
          const [ownedProd] = await db
            .select({ id: schema.products.id })
            .from(schema.products)
            .where(and(eq(schema.products.id, productId), eq(schema.products.tenantId, tenantId)))
            .limit(1);
          productId = ownedProd?.id;
        }
        if (!productId && item.productName) {
          const [p] = await db
            .select({ id: schema.products.id })
            .from(schema.products)
            .where(and(eq(schema.products.tenantId, tenantId), sql`${schema.products.name} ILIKE ${item.productName}`))
            .limit(1);
          if (p) productId = p.id;
        }
        if (!productId) continue;
        candidateProductIds.add(productId);

        let batchId: string | null = isUuid(item.batchId) ? item.batchId : null;
        if (!batchId) {
          const { cleanBatchNo, cleanExpiredDate } = normalizeBatchSpec(item);
          const [b] = await db
            .select({ id: schema.productBatches.id })
            .from(schema.productBatches)
            .where(
              and(
                eq(schema.productBatches.productId, productId),
                eq(schema.productBatches.batchNo, cleanBatchNo),
                cleanExpiredDate
                  ? eq(schema.productBatches.expiredDate, cleanExpiredDate)
                  : isNull(schema.productBatches.expiredDate)
              )
            )
            .limit(1);
          if (b) batchId = b.id;
        }
        candidateKeys.add(`${productId}::${batchId || "NULL"}`);
      }

      if (candidateProductIds.size > 0) {
        const existingPendingRows = await db
          .select({
            itemId: schema.stockAdjustmentItems.id,
            adjustmentId: schema.stockAdjustments.id,
            docNumber: schema.stockAdjustments.adjustmentNumber,
            status: schema.stockAdjustments.status,
            createdAt: schema.stockAdjustments.createdAt,
            performedByName: schema.users.fullName,
            productId: schema.stockAdjustmentItems.productId,
            productName: schema.products.name,
            unit: schema.products.baseUnit,
            batchId: schema.stockAdjustmentItems.batchId,
            batchNumber: schema.productBatches.batchNo,
            expiredDate: schema.productBatches.expiredDate,
            actualQty: schema.stockAdjustmentItems.actualQtyBase
          })
          .from(schema.stockAdjustmentItems)
          .innerJoin(schema.stockAdjustments, eq(schema.stockAdjustmentItems.adjustmentId, schema.stockAdjustments.id))
          .leftJoin(schema.products, eq(schema.stockAdjustmentItems.productId, schema.products.id))
          .leftJoin(schema.productBatches, eq(schema.stockAdjustmentItems.batchId, schema.productBatches.id))
          .leftJoin(schema.users, eq(schema.stockAdjustments.performedBy, schema.users.id))
          .where(
            and(
              eq(schema.stockAdjustments.branchId, branchId),
              inArray(schema.stockAdjustments.status, ["PENDING", "RECOUNT_REQUESTED"]),
              inArray(schema.stockAdjustmentItems.productId, Array.from(candidateProductIds))
            )
          );

        const conflicts = existingPendingRows
          .filter((r) => candidateKeys.has(`${r.productId}::${r.batchId || "NULL"}`))
          .map((r) => ({
            adjustmentId: r.adjustmentId,
            docNumber: r.docNumber,
            status: r.status,
            productId: r.productId,
            productName: r.productName || "Obat",
            unit: r.unit || "TABLET",
            batchId: r.batchId,
            batchNumber: r.batchNumber || "NON-BATCH",
            expiredDate: r.expiredDate || "",
            actualQty: Number(r.actualQty || 0),
            performedByName: r.performedByName || "Petugas",
            createdAt: r.createdAt
          }));

        if (conflicts.length > 0) {
          return {
            success: false,
            code: "DUPLICATE_PENDING_OPNAME",
            error: `Terdapat ${conflicts.length} item obat & batch yang masih memiliki antrean SO Pending.`,
            conflicts
          };
        }
      }
    }

    const result = await db.transaction(async (tx) => {
      const [createdAdjustment] = await tx
        .insert(schema.stockAdjustments)
        .values({
          id: adjustmentId,
          tenantId,
          branchId,
          locationId,
          adjustmentNumber,
          adjustmentDate,
          reason,
          status: targetStatus,
          performedBy,
          approvedBy: isPending ? null : performedBy
        })
        .returning();

      let lineNo = 1;
      const insertedItems: Array<{ productId: string; batchId: string | null; actualQty: number; diffQty: number }> = [];

      for (const item of dedupedRawItems) {
        let productId = isUuid(item.productId) ? item.productId : undefined;
        if (productId) {
          const [ownedProd] = await tx
            .select({ id: schema.products.id })
            .from(schema.products)
            .where(and(eq(schema.products.id, productId), eq(schema.products.tenantId, tenantId)))
            .limit(1);
          productId = ownedProd?.id;
        }
        if (!productId && item.productName) {
          const [p] = await tx
            .select({ id: schema.products.id })
            .from(schema.products)
            .where(and(eq(schema.products.tenantId, tenantId), sql`${schema.products.name} ILIKE ${item.productName}`))
            .limit(1);
          if (p) productId = p.id;
        }
        if (!productId) {
          throw new Error("Produk opname tidak ditemukan dalam katalog tenant aktif");
        }

        let batchId: string | null = isUuid(item.batchId) ? item.batchId : null;
        if (!batchId) {
          const { cleanBatchNo, cleanExpiredDate } = normalizeBatchSpec(item);
          const [b] = await tx
            .select({ id: schema.productBatches.id })
            .from(schema.productBatches)
            .where(
              and(
                eq(schema.productBatches.productId, productId),
                eq(schema.productBatches.batchNo, cleanBatchNo),
                cleanExpiredDate
                  ? eq(schema.productBatches.expiredDate, cleanExpiredDate)
                  : isNull(schema.productBatches.expiredDate)
              )
            )
            .limit(1);
          if (b) {
            batchId = b.id;
          } else {
            batchId = crypto.randomUUID();
            await tx.insert(schema.productBatches).values({
              id: batchId,
              tenantId,
              productId,
              batchNo: cleanBatchNo,
              expiredDate: cleanExpiredDate
            });
          }
        }

        const systemQty = Number(item.systemQty || 0);
        const actualQty = Math.max(0, Number(item.actualQty ?? item.physicalQty ?? 0));
        const costPerUnit = Number(item.costPerUnit || 0);
        const discrepancy = calculateStockDifference(systemQty, actualQty, costPerUnit);
        const diffQty = discrepancy.differenceQty;
        const notes = item.notes || `Fisik: ${actualQty}, Sistem: ${systemQty}`;

        await tx.insert(schema.stockAdjustmentItems).values({
          id: crypto.randomUUID(),
          adjustmentId,
          productId,
          batchId,
          lineNo: lineNo++,
          systemQtyBase: String(systemQty),
          actualQtyBase: String(actualQty),
          differenceQtyBase: String(diffQty),
          costPerUnit: String(costPerUnit),
          notes
        });

        if (!isPending) {
          if (batchId) {
            const [existingBatchStock] = await tx
              .select({ id: schema.branchBatchStocks.id })
              .from(schema.branchBatchStocks)
              .where(
                and(
                  eq(schema.branchBatchStocks.branchId, branchId),
                  eq(schema.branchBatchStocks.productId, productId),
                  eq(schema.branchBatchStocks.batchId, batchId)
                )
              )
              .limit(1);

            if (existingBatchStock) {
              await tx
                .update(schema.branchBatchStocks)
                .set({ qtyBase: String(actualQty), updatedAt: now })
                .where(eq(schema.branchBatchStocks.id, existingBatchStock.id));
            } else {
              await tx.insert(schema.branchBatchStocks).values({
                id: crypto.randomUUID(),
                tenantId,
                branchId,
                locationId,
                productId,
                batchId,
                qtyBase: String(actualQty),
                buyPrice: String(costPerUnit),
                updatedAt: now
              });
            }
          }

          const allBatchStocks = await tx
            .select({ qty: schema.branchBatchStocks.qtyBase })
            .from(schema.branchBatchStocks)
            .where(
              and(
                eq(schema.branchBatchStocks.branchId, branchId),
                eq(schema.branchBatchStocks.productId, productId)
              )
            );

          const newTotalQty =
            allBatchStocks.length > 0
              ? allBatchStocks.reduce((sum, b) => sum + Number(b.qty || 0), 0)
              : actualQty;

          const [existingBranchStock] = await tx
            .select({
              id: schema.branchStocks.id,
              totalQtyBase: schema.branchStocks.totalQtyBase,
              unbatchedQtyBase: schema.branchStocks.unbatchedQtyBase
            })
            .from(schema.branchStocks)
            .where(
              and(
                eq(schema.branchStocks.branchId, branchId),
                eq(schema.branchStocks.productId, productId)
              )
            )
            .limit(1);

          if (existingBranchStock) {
            const prevTotal = Number(existingBranchStock.totalQtyBase || 0);
            const prevUnbatched = Number(existingBranchStock.unbatchedQtyBase || 0);
            const { newUnbatched } = resolveUnbatchedAfterPhysicalAdjust(prevUnbatched, prevTotal, newTotalQty);
            await tx
              .update(schema.branchStocks)
              .set({
                totalQtyBase: String(newTotalQty),
                unbatchedQtyBase: String(newUnbatched),
                updatedAt: now
              })
              .where(eq(schema.branchStocks.id, existingBranchStock.id));
          } else {
            await tx.insert(schema.branchStocks).values({
              id: crypto.randomUUID(),
              tenantId,
              branchId,
              locationId,
              productId,
              totalQtyBase: String(newTotalQty),
              unbatchedQtyBase: "0",
              updatedAt: now
            });
          }

          if (diffQty !== 0) {
            await tx.insert(schema.stockLedger).values({
              id: crypto.randomUUID(),
              tenantId,
              branchId,
              locationId,
              productId,
              batchId,
              mutationType: "ADJUSTMENT",
              quantityBase: String(diffQty),
              costPerUnit: String(costPerUnit),
              referenceId: adjustmentId,
              notes: `Penyesuaian Stok ${adjustmentNumber}: ${notes}`,
              createdBy: performedBy,
              createdAt: now
            });
          }
        }

        insertedItems.push({ productId, batchId, actualQty, diffQty });
      }

      // Timpa Pending jika diminta
      const supersededDocs: string[] = [];
      if (isPending && replacePending && insertedItems.length > 0) {
        const insertedProductIds = Array.from(new Set(insertedItems.map((i) => i.productId)));
        const insertedKeySet = new Set(insertedItems.map((i) => `${i.productId}::${i.batchId || "NULL"}`));

        const oldPendingItems = await tx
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
              eq(schema.stockAdjustments.branchId, branchId),
              inArray(schema.stockAdjustments.status, ["PENDING", "RECOUNT_REQUESTED"]),
              inArray(schema.stockAdjustmentItems.productId, insertedProductIds)
            )
          );

        const matchingOldItems = oldPendingItems.filter((r) =>
          insertedKeySet.has(`${r.productId}::${r.batchId || "NULL"}`)
        );

        if (matchingOldItems.length > 0) {
          await tx
            .delete(schema.stockAdjustmentItems)
            .where(inArray(schema.stockAdjustmentItems.id, matchingOldItems.map((r) => r.itemId)));

          const affectedDocs = new Map<string, { adjustmentNumber: string; reason: string }>();
          for (const m of matchingOldItems) {
            if (!affectedDocs.has(m.adjustmentId)) {
              affectedDocs.set(m.adjustmentId, { adjustmentNumber: m.adjustmentNumber, reason: m.reason });
            }
          }

          for (const [oldAdjId, meta] of affectedDocs.entries()) {
            const remaining = await tx
              .select({ id: schema.stockAdjustmentItems.id })
              .from(schema.stockAdjustmentItems)
              .where(eq(schema.stockAdjustmentItems.adjustmentId, oldAdjId))
              .limit(1);

            if (remaining.length === 0) {
              await tx
                .update(schema.stockAdjustments)
                .set({
                  status: "SUPERSEDED",
                  approvedBy: performedBy,
                  reason: `${meta.reason} [Digantikan oleh ${adjustmentNumber}]`
                })
                .where(eq(schema.stockAdjustments.id, oldAdjId));
              supersededDocs.push(meta.adjustmentNumber);
            } else {
              await tx
                .update(schema.stockAdjustments)
                .set({ reason: `${meta.reason} [Sebagian item diperbarui di ${adjustmentNumber}]` })
                .where(eq(schema.stockAdjustments.id, oldAdjId));
            }
          }
        }
      }

      return {
        adjustment: createdAdjustment,
        itemsCount: insertedItems.length,
        supersededDocs,
        productIds: Array.from(new Set(insertedItems.map((i) => i.productId)))
      };
    });

    if (isPending) {
      const supMsg =
        result.supersededDocs && result.supersededDocs.length > 0
          ? ` (${result.supersededDocs.length} antrean SO lama otomatis digantikan: ${result.supersededDocs.join(", ")}).`
          : "";
      return {
        success: true,
        message: `Lembar kerja Opname ${adjustmentNumber} berhasil disimpan.${supMsg} Menunggu verifikasi Supervisor di Back-Office.`,
        data: result
      };
    }

    emitPosCatalogStockChange({
      tenantId: result.adjustment.tenantId,
      branchId: result.adjustment.branchId,
      productIds: result.productIds,
      reason: "OPNAME_ADJUST"
    });

    return {
      success: true,
      message: `Penyesuaian Stok ${adjustmentNumber} berhasil disimpan. Saldo batch, stok total, dan kartu stok telah sinkron.`,
      data: result
    };
  } catch (err: any) {
    console.error("[Inventory executeRecordOpname error]:", err);
    return { success: false, error: err.message };
  }
}
