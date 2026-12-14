import { Elysia, t } from "elysia";
import { db, schema } from "@apoteku/db";
import { eq, ne, and, desc, asc, gt, sql, inArray, or, ilike, isNull } from "drizzle-orm";
import { generateAdjustmentNumber, calculateStockDifference } from "@apoteku/core";
import { resolveUnbatchedAfterPhysicalAdjust } from "./reconciliation.service.js";
import { emitPosCatalogStockChange } from "../pos/pos-realtime.js";

// Helper konversi branch identifier (UUID, "1", "HF1", dll) ke Branch UUID valid
async function resolveBranchId(branchParam?: string): Promise<string | undefined> {
  if (!branchParam || branchParam === "ALL") return undefined;
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(branchParam)) {
    return branchParam;
  }
  // Coba cari dari nama atau kode cabang
  const [b] = await db
    .select({ id: schema.branches.id })
    .from(schema.branches)
    .where(
      or(
        eq(schema.branches.code, branchParam),
        eq(schema.branches.code, `HF${branchParam}`),
        ilike(schema.branches.name, `%${branchParam}%`)
      )
    )
    .limit(1);

  if (b) return b.id;

  // Fallback ke cabang pertama di sistem
  const [firstB] = await db.select({ id: schema.branches.id }).from(schema.branches).orderBy(schema.branches.createdAt).limit(1);
  return firstB?.id;
}

// Helper bersama untuk menyimpan lembar opname atau penyesuaian stok
// Jika forcePending = true (dipanggil dari /quick-count/submit), dokumen dipaksa berstatus PENDING
// dan dijamin tidak memutasi saldo stok sebelum disetujui supervisor/owner.
async function executeRecordOpname({
  body,
  headerTenantId,
  headerBranchId,
  userId,
  forcePending = false
}: {
  body: any;
  headerTenantId?: string;
  headerBranchId?: string;
  userId?: string;
  forcePending?: boolean;
}) {
  try {
    const isUuid = (val?: string) =>
      Boolean(val && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val));

    // 1. Resolve Tenant
    let tenantId = isUuid(headerTenantId) ? headerTenantId : undefined;
    if (!tenantId) {
      const [t] = await db.select({ id: schema.tenants.id }).from(schema.tenants).limit(1);
      if (!t) throw new Error("Tenant aktif tidak ditemukan");
      tenantId = t.id;
    }

    // 2. Resolve Branch
    let branchId = await resolveBranchId(body.branchId || headerBranchId);
    if (!branchId) {
      const [b] = await db.select({ id: schema.branches.id }).from(schema.branches).where(eq(schema.branches.tenantId, tenantId)).limit(1);
      branchId = b ? b.id : crypto.randomUUID();
    }

    // 3. Resolve Location
    let locationId = isUuid(body.locationId) ? body.locationId : undefined;
    if (!locationId) {
      const [loc] = await db
        .select({ id: schema.inventoryLocations.id })
        .from(schema.inventoryLocations)
        .where(and(eq(schema.inventoryLocations.branchId, branchId), eq(schema.inventoryLocations.isDefault, true)))
        .limit(1);
      if (loc) {
        locationId = loc.id;
      } else {
        const [anyLoc] = await db
          .select({ id: schema.inventoryLocations.id })
          .from(schema.inventoryLocations)
          .where(eq(schema.inventoryLocations.branchId, branchId))
          .limit(1);
        if (anyLoc) {
          locationId = anyLoc.id;
        } else {
          locationId = crypto.randomUUID();
          await db.insert(schema.inventoryLocations).values({
            id: locationId,
            tenantId,
            branchId,
            code: "DEPO-UTAMA",
            name: "Etalase Depo Utama",
            isDefault: true,
            isActive: true
          });
        }
      }
    }

    // 4. Resolve User
    let performedByCandidate = isUuid(userId) ? userId : undefined;
    if (!performedByCandidate && (userId === "usr-superadmin" || body.performedBy === "usr-superadmin")) {
      performedByCandidate = "3432e172-c93c-4bbf-b920-83235c2cad79";
    }
    if (!performedByCandidate && isUuid(body.performedBy)) {
      performedByCandidate = body.performedBy;
    }
    if (!performedByCandidate) {
      const [u] = await db.select({ id: schema.users.id }).from(schema.users).limit(1);
      performedByCandidate = u ? u.id : crypto.randomUUID();
    }
    const performedBy = performedByCandidate;

    const adjustmentId = crypto.randomUUID();
    const now = new Date();
    const isPending = forcePending || body.status === "PENDING";
    const targetStatus = isPending ? "PENDING" : "COMMITTED";

    const seq = Math.floor(1000 + Math.random() * 9000);
    const yyyymm = now.toISOString().slice(0, 7).replace("-", "");
    const adjustmentNumber = body.adjustmentNumber || (isPending ? `OPN-${yyyymm}-${seq}` : generateAdjustmentNumber(seq, now));
    const adjustmentDate = body.adjustmentDate || now.toISOString().slice(0, 10);
    const reason = body.reason || (isPending ? "Pencacahan Fisik Opname (Pending Review)" : "Penyesuaian Fisik Stok");

    const rawItems = Array.isArray(body.items) ? body.items : [];
    if (rawItems.length === 0) {
      throw new Error("Daftar item penyesuaian/SO tidak boleh kosong");
    }

    const replacePending = Boolean(body.replacePending);

    // Helper normalisasi batchNo & expiredDate
    const normalizeBatchSpec = (item: any) => {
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
    };

    // Deduplikasi internal dalam 1 pengiriman (jika client mengirim item produk+batch yang sama berulang)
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

    // Lapis 2 (Pre-check sebelum menulis DB): Deteksi item yang masih punya SO PENDING / RECOUNT_REQUESTED di cabang yang sama
    if (isPending && !replacePending) {
      const candidateProductIds = new Set<string>();
      const candidateKeys = new Set<string>();

      for (const item of dedupedRawItems) {
        let productId = isUuid(item.productId) ? item.productId : undefined;
        if (!productId && item.productName) {
          const [p] = await db
            .select({ id: schema.products.id })
            .from(schema.products)
            .where(sql`${schema.products.name} ILIKE ${item.productName}`)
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
          )
          .orderBy(desc(schema.stockAdjustments.createdAt));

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

    // Jalankan transaksi database atomik
    const result = await db.transaction(async (tx) => {
      // A. Insert ke stock_adjustments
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
        // Resolve Product
        let productId = isUuid(item.productId) ? item.productId : undefined;
        if (!productId && item.productName) {
          const [p] = await tx
            .select({ id: schema.products.id })
            .from(schema.products)
            .where(sql`${schema.products.name} ILIKE ${item.productName}`)
            .limit(1);
          if (p) productId = p.id;
        }
        if (!productId) {
          const [firstP] = await tx.select({ id: schema.products.id }).from(schema.products).limit(1);
          if (!firstP) continue;
          productId = firstP.id;
        }

        // Resolve Batch (hindari membuat batch fisik bernama placeholder PENDING-RECON atau ED fiktif)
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

        // B. Insert ke stock_adjustment_items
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

        // JIKA STATUS "PENDING", JANGAN SENTUH SALDO FISIK MAUPUN KARTU STOK!
        if (!isPending) {
          // C. Update Saldo Batch Fisik (branch_batch_stocks)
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
                .set({
                  qtyBase: String(actualQty),
                  updatedAt: now
                })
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

          // D. Recalculate dan Update Stok Total Cabang (branch_stocks)
          const allBatchStocks = await tx
            .select({ qty: schema.branchBatchStocks.qtyBase })
            .from(schema.branchBatchStocks)
            .where(
              and(
                eq(schema.branchBatchStocks.branchId, branchId),
                eq(schema.branchBatchStocks.productId, productId)
              )
            );

          let newTotalQty = 0;
          if (allBatchStocks.length > 0) {
            newTotalQty = allBatchStocks.reduce((sum, b) => sum + Number(b.qty || 0), 0);
          } else {
            newTotalQty = actualQty;
          }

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

          // E. Tulis ke stock_ledger jika ada selisih (diffQty !== 0)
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

        insertedItems.push({
          productId,
          batchId,
          actualQty,
          diffQty
        });
      }

      // Jika mode Timpa Pending (replacePending), hapus item tumpang-tindih dari dokumen PENDING/RECOUNT_REQUESTED lama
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
          const itemIdsToDelete = matchingOldItems.map((r) => r.itemId);
          await tx
            .delete(schema.stockAdjustmentItems)
            .where(inArray(schema.stockAdjustmentItems.id, itemIdsToDelete));

          const affectedAdjMap = new Map<string, { adjustmentNumber: string; reason: string }>();
          for (const m of matchingOldItems) {
            if (!affectedAdjMap.has(m.adjustmentId)) {
              affectedAdjMap.set(m.adjustmentId, { adjustmentNumber: m.adjustmentNumber, reason: m.reason });
            }
          }

          for (const [oldAdjId, meta] of affectedAdjMap.entries()) {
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
                  reason: `${meta.reason} [Digantikan oleh ${adjustmentNumber}]`
                })
                .where(eq(schema.stockAdjustments.id, oldAdjId));
              supersededDocs.push(meta.adjustmentNumber);
            } else {
              await tx
                .update(schema.stockAdjustments)
                .set({
                  reason: `${meta.reason} [Sebagian item diperbarui di ${adjustmentNumber}]`
                })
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

export const opnameRoutes = new Elysia({ prefix: "/api/inventory" })
  .derive(({ headers }) => {
    const tenantId = (headers["x-tenant-id"] as string) || undefined;
    const branchId = (headers["x-branch-id"] as string) || undefined;
    const userId = (headers["x-user-id"] as string) || undefined;
    return { tenantId, branchId, userId };
  })

  // 1. GET OPNAME HISTORY & PENDING QUICK COUNTS
  .get(
    "/opname",
    async ({ query, branchId }) => {
      try {
        const targetBranchRaw = query.branch_id || branchId;
        const targetBranch = await resolveBranchId(targetBranchRaw);
        const statusFilter = query.status || "ALL";
        const limit = query.limit ? Number(query.limit) : 100;

        const conditions = [];
        if (targetBranch) {
          conditions.push(eq(schema.stockAdjustments.branchId, targetBranch));
        }
        if (statusFilter && statusFilter !== "ALL") {
          conditions.push(eq(schema.stockAdjustments.status, statusFilter));
        }
        const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

        const adjustments = await db
          .select({
            id: schema.stockAdjustments.id,
            adjustmentNumber: schema.stockAdjustments.adjustmentNumber,
            adjustmentDate: schema.stockAdjustments.adjustmentDate,
            reason: schema.stockAdjustments.reason,
            status: schema.stockAdjustments.status,
            branchId: schema.stockAdjustments.branchId,
            branchName: schema.branches.name,
            branchCode: schema.branches.code,
            locationId: schema.stockAdjustments.locationId,
            createdAt: schema.stockAdjustments.createdAt,
            performedBy: schema.stockAdjustments.performedBy,
            performedByName: schema.users.fullName,
            approvedBy: schema.stockAdjustments.approvedBy
          })
          .from(schema.stockAdjustments)
          .leftJoin(schema.branches, eq(schema.stockAdjustments.branchId, schema.branches.id))
          .leftJoin(schema.users, eq(schema.stockAdjustments.performedBy, schema.users.id))
          .where(whereClause)
          .orderBy(desc(schema.stockAdjustments.createdAt))
          .limit(limit);

        if (adjustments.length === 0) return { success: true, data: [] };

        const adjIds = adjustments.map((a) => a.id);

        // Ambil nama approver jika ada
        const approverIds = adjustments
          .map((a) => a.approvedBy)
          .filter((id): id is string => Boolean(id));

        const approversMap = new Map<string, string>();
        if (approverIds.length > 0) {
          const approvers = await db
            .select({ id: schema.users.id, fullName: schema.users.fullName })
            .from(schema.users)
            .where(inArray(schema.users.id, approverIds));
          for (const u of approvers) {
            approversMap.set(u.id, u.fullName);
          }
        }

        const items = await db
          .select({
            id: schema.stockAdjustmentItems.id,
            adjustmentId: schema.stockAdjustmentItems.adjustmentId,
            lineNo: schema.stockAdjustmentItems.lineNo,
            productId: schema.stockAdjustmentItems.productId,
            productName: schema.products.name,
            sku: schema.products.sku,
            unit: schema.products.baseUnit,
            batchId: schema.stockAdjustmentItems.batchId,
            batchNumber: schema.productBatches.batchNo,
            expiredDate: schema.productBatches.expiredDate,
            systemQty: schema.stockAdjustmentItems.systemQtyBase,
            actualQty: schema.stockAdjustmentItems.actualQtyBase,
            differenceQty: schema.stockAdjustmentItems.differenceQtyBase,
            costPerUnit: schema.stockAdjustmentItems.costPerUnit,
            notes: schema.stockAdjustmentItems.notes
          })
          .from(schema.stockAdjustmentItems)
          .leftJoin(schema.products, eq(schema.stockAdjustmentItems.productId, schema.products.id))
          .leftJoin(schema.productBatches, eq(schema.stockAdjustmentItems.batchId, schema.productBatches.id))
          .where(inArray(schema.stockAdjustmentItems.adjustmentId, adjIds))
          .orderBy(schema.stockAdjustmentItems.lineNo);

        // Untuk item-item pada dokumen PENDING / RECOUNT_REQUESTED, hitung stok saat ini dan mutasi pasca hitung
        const pendingAdjSet = new Set(
          adjustments
            .filter((a) => a.status === "PENDING" || a.status === "RECOUNT_REQUESTED")
            .map((a) => a.id)
        );

        // Deteksi duplikat (branchId + productId + batchId) antar dokumen PENDING / RECOUNT_REQUESTED
        const pendingKeyToDocs = new Map<string, Set<string>>();
        for (const it of items) {
          if (!pendingAdjSet.has(it.adjustmentId)) continue;
          const adj = adjustments.find((a) => a.id === it.adjustmentId);
          if (!adj) continue;
          const key = `${adj.branchId}::${it.productId}::${it.batchId || "NULL"}`;
          const set = pendingKeyToDocs.get(key) || new Set<string>();
          set.add(adj.adjustmentNumber);
          pendingKeyToDocs.set(key, set);
        }

        const itemsByAdjId = new Map<string, any[]>();
        const nowMs = Date.now();

        for (const it of items) {
          const adj = adjustments.find((a) => a.id === it.adjustmentId);
          const isPending = pendingAdjSet.has(it.adjustmentId);

          let currentStock = Number(it.systemQty);
          let postCountMovements = 0;
          let postCountSales = 0;

          if (isPending && adj) {
            // Hitung mutasi sejak kasir selesai hitung (createdAt) terlebih dahulu
            const ledgerRows = await db
              .select({
                qty: schema.stockLedger.quantityBase,
                type: schema.stockLedger.mutationType,
                batchId: schema.stockLedger.batchId
              })
              .from(schema.stockLedger)
              .where(
                and(
                  eq(schema.stockLedger.branchId, adj.branchId),
                  eq(schema.stockLedger.productId, it.productId),
                  gt(schema.stockLedger.createdAt, adj.createdAt)
                )
              );

            let unbatchedPostMovements = 0;
            for (const lr of ledgerRows) {
              const q = Number(lr.qty || 0);
              postCountMovements += q;
              if (!lr.batchId) {
                unbatchedPostMovements += q;
              }
              if (q < 0) {
                postCountSales += Math.abs(q);
              }
            }

            const [pStock] = await db
              .select({
                qty: schema.branchStocks.totalQtyBase,
                unbatched: schema.branchStocks.unbatchedQtyBase
              })
              .from(schema.branchStocks)
              .where(
                and(
                  eq(schema.branchStocks.branchId, adj.branchId),
                  eq(schema.branchStocks.productId, it.productId)
                )
              )
              .limit(1);

            if (it.batchId) {
              const [bStock] = await db
                .select({ qty: schema.branchBatchStocks.qtyBase })
                .from(schema.branchBatchStocks)
                .where(
                  and(
                    eq(schema.branchBatchStocks.branchId, adj.branchId),
                    eq(schema.branchBatchStocks.productId, it.productId),
                    eq(schema.branchBatchStocks.batchId, it.batchId)
                  )
                )
                .limit(1);

              const [batchAgg] = await db
                .select({
                  sumBatches: sql<number>`COALESCE(SUM(CAST(${schema.branchBatchStocks.qtyBase} AS numeric)), 0)`,
                  activeCount: sql<number>`COUNT(*) FILTER (WHERE CAST(${schema.branchBatchStocks.qtyBase} AS numeric) > 0)::int`
                })
                .from(schema.branchBatchStocks)
                .where(
                  and(
                    eq(schema.branchBatchStocks.branchId, adj.branchId),
                    eq(schema.branchBatchStocks.productId, it.productId)
                  )
                );

              const rawBatchQty = bStock ? Number(bStock.qty || 0) : Number(it.systemQty || 0);
              const branchTotalQty = pStock ? Number(pStock.qty || 0) : rawBatchQty;
              const sumAllBatches = Number(batchAgg?.sumBatches || 0);
              const totalUnbatchedGap = Math.max(0, sumAllBatches - branchTotalQty);

              // Bila terdapat selisih unbatched antara branch_stocks dan sum(branch_batch_stocks),
              // perhitungkan gap tersebut agar Stok Sistem Sekarang & Rekomendasi Saldo (Delta) sinkron dengan Mutasi Pasca Hitung.
              const shouldAbsorbGap =
                totalUnbatchedGap > 0 &&
                (Number(batchAgg?.activeCount || 0) <= 1 || unbatchedPostMovements < 0);
              const absorbedGap = shouldAbsorbGap ? Math.min(rawBatchQty, totalUnbatchedGap) : 0;
              currentStock = Math.max(0, rawBatchQty - absorbedGap);
            } else if (pStock) {
              currentStock = Number(pStock.qty || 0);
            }
          }

          const diffQty = Number(it.differenceQty);
          const costPerUnit = Number(it.costPerUnit || 0);
          const recommendedFinalStock = isPending ? Math.max(0, currentStock + diffQty) : Number(it.actualQty);

          const hoursSinceCount = adj
            ? Math.round((nowMs - new Date(adj.createdAt).getTime()) / (1000 * 3600))
            : 0;

          const dupKey = adj ? `${adj.branchId}::${it.productId}::${it.batchId || "NULL"}` : "";
          const duplicateDocNumbers =
            isPending && adj
              ? Array.from(pendingKeyToDocs.get(dupKey) || []).filter((n) => n !== adj.adjustmentNumber)
              : [];

          const arr = itemsByAdjId.get(it.adjustmentId) || [];
          arr.push({
            id: it.id,
            productId: it.productId,
            productName: it.productName || "Obat",
            sku: it.sku || "-",
            unit: it.unit || "TABLET",
            batchId: it.batchId,
            batchNumber: it.batchNumber || "NON-BATCH",
            expiredDate: it.expiredDate || "",
            systemQty: Number(it.systemQty),
            actualQty: Number(it.actualQty),
            differenceQty: diffQty,
            costPerUnit,
            valueDifference: diffQty * costPerUnit,
            notes: it.notes || "",
            // Field khusus Rekonsiliasi Delta Pasca-Hitung
            currentStock,
            postCountMovements,
            postCountSales,
            recommendedFinalStock,
            hoursSinceCount,
            isStale: hoursSinceCount >= 24,
            hasDuplicatePending: duplicateDocNumbers.length > 0,
            duplicateDocNumbers
          });
          itemsByAdjId.set(it.adjustmentId, arr);
        }

        return {
          success: true,
          data: adjustments.map((a) => {
            const docItems = itemsByAdjId.get(a.id) || [];
            const hoursAgo = Math.round((nowMs - new Date(a.createdAt).getTime()) / (1000 * 3600));
            const hasDuplicateItems = docItems.some((item) => item.hasDuplicatePending);

            return {
              id: a.id,
              docNumber: a.adjustmentNumber,
              date: a.adjustmentDate,
              createdAt: a.createdAt,
              branchId: a.branchId,
              branchCode: a.branchCode || "-",
              branchName: a.branchName || "Cabang",
              locationId: a.locationId,
              reason: a.reason,
              status: a.status,
              performedBy: a.performedBy,
              performedByName: a.performedByName || "Petugas Apotek",
              operator: a.performedByName || "Petugas Apotek",
              approvedBy: a.approvedBy,
              approvedByName: a.approvedBy ? approversMap.get(a.approvedBy) || "Supervisor" : null,
              hoursAgo,
              isStale: a.status === "PENDING" && hoursAgo >= 24,
              hasDuplicateItems,
              items: docItems
            };
          })
        };
      } catch (err: any) {
        console.error("[Inventory GET /opname error]:", err);
        return { success: false, error: err.message, data: [] };
      }
    },
    {
      query: t.Object({
        branch_id: t.Optional(t.String()),
        status: t.Optional(t.String()),
        limit: t.Optional(t.Numeric())
      })
    }
  )

  // 2. SEARCH PRODUK UNTUK SO KILAT (MOBILE SCANNER)
  .get(
    "/quick-count/search",
    async ({ query, branchId: headerBranchId }) => {
      try {
        const q = (query.q || "").trim();
        const rawBranch = query.branch_id || headerBranchId;
        const branchId = await resolveBranchId(rawBranch);

        if (!q) {
          return { success: true, data: [] };
        }

        // Cari obat berdasarkan barcode persis, substring barcode, variasi tanpa leading zero, SKU, atau nama
        const cleanQ = q.replace(/^0+/, "");
        const searchConditions = [
          eq(schema.products.barcode, q),
          eq(schema.products.sku, q),
          ilike(schema.products.name, `%${q}%`)
        ];
        if (q.length >= 4) {
          searchConditions.push(ilike(schema.products.barcode, `%${q}%`));
        }
        if (cleanQ && cleanQ !== q) {
          searchConditions.push(eq(schema.products.barcode, cleanQ));
          searchConditions.push(eq(schema.products.sku, cleanQ));
          if (cleanQ.length >= 4) {
            searchConditions.push(ilike(schema.products.barcode, `%${cleanQ}%`));
          }
        }

        const matchedProducts = await db
          .select({
            id: schema.products.id,
            sku: schema.products.sku,
            barcode: schema.products.barcode,
            name: schema.products.name,
            activeSubstance: schema.products.activeSubstance,
            dosageForm: schema.products.dosageForm,
            rackLocation: schema.products.rackLocation,
            drugClass: schema.products.drugClass,
            baseUnit: schema.products.baseUnit,
            referenceBuyPriceBase: schema.products.referenceBuyPriceBase
          })
          .from(schema.products)
          .where(
            and(
              eq(schema.products.isActive, true),
              or(...searchConditions)
            )
          )
          .limit(15);

        if (matchedProducts.length === 0) {
          return { success: true, data: [] };
        }

        const productIds = matchedProducts.map((p) => p.id);

        // Ambil Multi-Satuan Produk
        const units = await db
          .select({
            id: schema.productUnits.id,
            productId: schema.productUnits.productId,
            unitName: schema.productUnits.unitName,
            conversionFactor: schema.productUnits.conversionFactor,
            isBaseUnit: schema.productUnits.isBaseUnit
          })
          .from(schema.productUnits)
          .where(inArray(schema.productUnits.productId, productIds));

        // Ambil Batch aktif dan stok saat ini di cabang
        const batches = await db
          .select({
            batchId: schema.productBatches.id,
            productId: schema.productBatches.productId,
            batchNo: schema.productBatches.batchNo,
            expiredDate: schema.productBatches.expiredDate,
            stockQty: schema.branchBatchStocks.qtyBase,
            buyPrice: schema.branchBatchStocks.buyPrice
          })
          .from(schema.productBatches)
          .leftJoin(
            schema.branchBatchStocks,
            and(
              eq(schema.branchBatchStocks.batchId, schema.productBatches.id),
              branchId ? eq(schema.branchBatchStocks.branchId, branchId) : sql`TRUE`
            )
          )
          .where(inArray(schema.productBatches.productId, productIds))
          .orderBy(sql`${schema.productBatches.expiredDate} ASC NULLS LAST`);

        // Ambil info SO Pending aktif untuk produk-produk ini di cabang aktif (indikator anti double-input)
        const pendingByBatchKey = new Map<string, {
          adjustmentId: string;
          docNumber: string;
          status: string;
          actualQty: number;
          performedByName: string;
          createdAt: Date;
        }>();
        const pendingProductIds = new Set<string>();

        if (branchId) {
          const pendingRows = await db
            .select({
              adjustmentId: schema.stockAdjustments.id,
              docNumber: schema.stockAdjustments.adjustmentNumber,
              status: schema.stockAdjustments.status,
              createdAt: schema.stockAdjustments.createdAt,
              performedByName: schema.users.fullName,
              productId: schema.stockAdjustmentItems.productId,
              batchId: schema.stockAdjustmentItems.batchId,
              actualQty: schema.stockAdjustmentItems.actualQtyBase
            })
            .from(schema.stockAdjustmentItems)
            .innerJoin(schema.stockAdjustments, eq(schema.stockAdjustmentItems.adjustmentId, schema.stockAdjustments.id))
            .leftJoin(schema.users, eq(schema.stockAdjustments.performedBy, schema.users.id))
            .where(
              and(
                eq(schema.stockAdjustments.branchId, branchId),
                inArray(schema.stockAdjustments.status, ["PENDING", "RECOUNT_REQUESTED"]),
                inArray(schema.stockAdjustmentItems.productId, productIds)
              )
            )
            .orderBy(desc(schema.stockAdjustments.createdAt));

          for (const pr of pendingRows) {
            pendingProductIds.add(pr.productId);
            const k = `${pr.productId}::${pr.batchId || "NULL"}`;
            if (!pendingByBatchKey.has(k)) {
              pendingByBatchKey.set(k, {
                adjustmentId: pr.adjustmentId,
                docNumber: pr.docNumber,
                status: pr.status,
                actualQty: Number(pr.actualQty || 0),
                performedByName: pr.performedByName || "Petugas",
                createdAt: pr.createdAt
              });
            }
          }
        }

        // Kelompokkan data per produk
        const result = matchedProducts.map((p) => {
          const prodUnits = units.filter((u) => u.productId === p.id);
          // Selalu pastikan baseUnit ada di pilihan satuan
          const hasBaseInUnits = prodUnits.some((u) => u.unitName.toUpperCase() === p.baseUnit.toUpperCase());
          const allUnits = [...prodUnits];
          if (!hasBaseInUnits) {
            allUnits.unshift({
              id: `base-${p.id}`,
              productId: p.id,
              unitName: p.baseUnit,
              conversionFactor: "1",
              isBaseUnit: true
            });
          }

          const prodBatches = batches.filter((b) => b.productId === p.id).map((b) => ({
            id: b.batchId,
            batchNo: b.batchNo || "NON-BATCH",
            expiredDate: b.expiredDate || "",
            currentStock: Number(b.stockQty || 0),
            buyPrice: Number(b.buyPrice || p.referenceBuyPriceBase || 0),
            pendingOpname: pendingByBatchKey.get(`${p.id}::${b.batchId}`) || null
          }));

          return {
            id: p.id,
            sku: p.sku,
            barcode: p.barcode || "",
            name: p.name,
            activeSubstance: p.activeSubstance || "",
            dosageForm: p.dosageForm || "Tablet",
            rackLocation: p.rackLocation || "-",
            drugClass: p.drugClass,
            baseUnit: p.baseUnit,
            referenceBuyPriceBase: Number(p.referenceBuyPriceBase || 0),
            hasPendingOpname: pendingProductIds.has(p.id),
            units: allUnits.map((u) => ({
              id: u.id,
              unitName: u.unitName,
              conversionFactor: Number(u.conversionFactor || 1),
              isBaseUnit: Boolean(u.isBaseUnit)
            })),
            batches: prodBatches
          };
        });

        return { success: true, data: result };
      } catch (err: any) {
        console.error("[Quick Count Search error]:", err);
        return { success: false, error: err.message, data: [] };
      }
    },
    {
      query: t.Object({
        q: t.String(),
        branch_id: t.Optional(t.String())
      })
    }
  )

  // 2b. GET SERVER LAN NETWORK INFO (UNTUK QR CODE SCANNER HP)
  .get("/quick-count/network-info", async () => {
    try {
      const os = await import("node:os");
      const ifaces = os.networkInterfaces();
      const candidates: { name: string; address: string }[] = [];

      for (const name of Object.keys(ifaces)) {
        const lower = name.toLowerCase();
        if (
          lower.includes("vmware") ||
          lower.includes("virtualbox") ||
          lower.includes("vethernet") ||
          lower.includes("loopback") ||
          lower.includes("wsl") ||
          lower.includes("docker")
        ) {
          continue;
        }
        for (const iface of ifaces[name] || []) {
          if (iface.family === "IPv4" && !iface.internal) {
            candidates.push({ name, address: iface.address });
          }
        }
      }

      candidates.sort((a, b) => {
        const aScore = a.name.toLowerCase().includes("wi-fi") || a.name.toLowerCase().includes("ethernet") ? 1 : 2;
        const bScore = b.name.toLowerCase().includes("wi-fi") || b.name.toLowerCase().includes("ethernet") ? 1 : 2;
        return aScore - bScore;
      });

      const primaryIp = candidates[0]?.address || "127.0.0.1";
      const configuredUrl = (process.env.APP_URL || process.env.PUBLIC_APP_URL || "").trim().replace(/\/+$/, "");
      return {
        success: true,
        data: {
          configuredUrl: configuredUrl || null,
          primaryIp,
          interfaces: candidates
        }
      };
    } catch (err: any) {
      return { success: false, error: err.message, data: { primaryIp: "127.0.0.1", interfaces: [] } };
    }
  })

  // Helper bersama untuk menyimpan lembar opname atau penyesuaian stok
  // Jika forcePending = true (dipanggil dari /quick-count/submit), dokumen dipaksa berstatus PENDING
  // dan dijamin tidak memutasi saldo stok sebelum disetujui supervisor/owner.

  // 3a. RECORD STOCK OPNAME (SUPERVISOR / OWNER DENGAN IZIN OPNAME / ADJUST)
  .post("/opname", async ({ body, tenantId: headerTenantId, branchId: headerBranchId, userId }: { body: any; tenantId?: string; branchId?: string; userId?: string }) => {
    return executeRecordOpname({ body, headerTenantId, headerBranchId, userId, forcePending: false });
  })

  // 3b. SUBMIT LEMBAR PENCACAHAN FISIK OPNAME (BISA DIAKSES OLEH SEMUA USER / KASIR LAPANGAN TANPA HAK APPROVAL)
  .post("/quick-count/submit", async ({ body, tenantId: headerTenantId, branchId: headerBranchId, userId }: { body: any; tenantId?: string; branchId?: string; userId?: string }) => {
    return executeRecordOpname({ body, headerTenantId, headerBranchId, userId, forcePending: true });
  })

  // 4. APPROVE SO KILAT DENGAN RUMUS DELTA RECONCILIATION
  .post("/opname/:id/approve", async ({ params, userId }: { params: { id: string }; userId?: string }) => {
    try {
      const adjustmentId = params.id;

      // 1. Ambil header dokumen
      const [adjustment] = await db
        .select()
        .from(schema.stockAdjustments)
        .where(eq(schema.stockAdjustments.id, adjustmentId))
        .limit(1);

      if (!adjustment) {
        return { success: false, error: "Dokumen opname tidak ditemukan" };
      }

      if (adjustment.status !== "PENDING" && adjustment.status !== "RECOUNT_REQUESTED") {
        return { success: false, error: `Dokumen sudah dalam status ${adjustment.status}, tidak dapat disetujui ulang.` };
      }

      const approverId = userId || "3432e172-c93c-4bbf-b920-83235c2cad79";

      // 2. Ambil seluruh item opname
      const items = await db
        .select()
        .from(schema.stockAdjustmentItems)
        .where(eq(schema.stockAdjustmentItems.adjustmentId, adjustmentId));

      if (items.length === 0) {
        return { success: false, error: "Dokumen opname tidak memiliki rincian item." };
      }

      const now = new Date();

      // Jalankan transaksi update stok berbasis Delta + pengaman anti double-delta untuk pending duplikat
      const supersededDocs: string[] = [];
      await db.transaction(async (tx) => {
        // A. Update status dokumen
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
          const silentUnbatchedDrift = existingBranchStock
            ? Math.max(0, sumBatchesPrev - currentUnbatched - currentTotal)
            : 0;

          // Terapkan Delta ke branch_batch_stocks (serap selisih unbatched bila ada agar invarian batch == total terjaga)
          if (item.batchId) {
            const [existingBatchStock] = await tx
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
              .limit(1);

            if (existingBatchStock) {
              const currentBatchQty = Number(existingBatchStock.qty || 0);
              const absorbedDrift = Math.min(currentBatchQty, silentUnbatchedDrift);
              const newBatchQty = Math.max(0, currentBatchQty - absorbedDrift + diffQty);

              await tx
                .update(schema.branchBatchStocks)
                .set({
                  qtyBase: String(newBatchQty),
                  updatedAt: now
                })
                .where(eq(schema.branchBatchStocks.id, existingBatchStock.id));
            } else {
              const actualQty = Math.max(0, Number(item.actualQtyBase || 0));
              await tx.insert(schema.branchBatchStocks).values({
                id: crypto.randomUUID(),
                tenantId: adjustment.tenantId,
                branchId: adjustment.branchId,
                locationId: adjustment.locationId,
                productId: item.productId,
                batchId: item.batchId,
                qtyBase: String(actualQty),
                buyPrice: String(costPerUnit),
                updatedAt: now
              });
            }
          }

          // Terapkan Delta ke branch_stocks & lunasi defisit unbatched agar totalQtyBase === sum(batches) - unbatched
          if (existingBranchStock) {
            let newTotal = Math.max(0, currentTotal + diffQty);
            if (item.batchId && silentUnbatchedDrift > 0) {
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
            const { newUnbatched } = resolveUnbatchedAfterPhysicalAdjust(currentUnbatched, currentTotal, newTotal);

            await tx
              .update(schema.branchStocks)
              .set({
                totalQtyBase: String(newTotal),
                unbatchedQtyBase: String(newUnbatched),
                updatedAt: now
              })
              .where(eq(schema.branchStocks.id, existingBranchStock.id));
          } else {
            const actualQty = Math.max(0, Number(item.actualQtyBase || 0));
            await tx.insert(schema.branchStocks).values({
              id: crypto.randomUUID(),
              tenantId: adjustment.tenantId,
              branchId: adjustment.branchId,
              locationId: adjustment.locationId,
              productId: item.productId,
              totalQtyBase: String(actualQty),
              unbatchedQtyBase: "0",
              updatedAt: now
            });
          }

          // Catat ke Kartu Stok (stock_ledger) jika ada selisih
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

        // Lapis 3 (Anti Double-Delta): Batalkan / bersihkan item duplikat di dokumen PENDING lain pada cabang & produk+batch yang sama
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
  })

  // 5. REJECT / BATALKAN SO KILAT
  .post("/opname/:id/reject", async ({ params, body, userId }: { params: { id: string }; body: any; userId?: string }) => {
    try {
      const adjustmentId = params.id;
      const approverId = userId || "3432e172-c93c-4bbf-b920-83235c2cad79";

      const [adj] = await db
        .select()
        .from(schema.stockAdjustments)
        .where(eq(schema.stockAdjustments.id, adjustmentId))
        .limit(1);

      if (!adj) return { success: false, error: "Dokumen opname tidak ditemukan" };

      await db
        .update(schema.stockAdjustments)
        .set({
          status: "REJECTED",
          approvedBy: approverId,
          reason: body?.notes ? `${adj.reason} (Ditolak: ${body.notes})` : `${adj.reason} (Ditolak Back-Office)`
        })
        .where(eq(schema.stockAdjustments.id, adjustmentId));

      return {
        success: true,
        message: `Pemeriksaan SO Kilat ${adj.adjustmentNumber} berhasil ditolak. Saldo stok fisik tidak berubah.`
      };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  })

  // 6. MINTA HITUNG ULANG (RECOUNT REQUESTED)
  .post("/opname/:id/recount", async ({ params, body, userId }: { params: { id: string }; body: any; userId?: string }) => {
    try {
      const adjustmentId = params.id;
      const approverId = userId || "3432e172-c93c-4bbf-b920-83235c2cad79";

      const [adj] = await db
        .select()
        .from(schema.stockAdjustments)
        .where(eq(schema.stockAdjustments.id, adjustmentId))
        .limit(1);

      if (!adj) return { success: false, error: "Dokumen opname tidak ditemukan" };

      await db
        .update(schema.stockAdjustments)
        .set({
          status: "RECOUNT_REQUESTED",
          approvedBy: approverId,
          reason: body?.notes ? `${adj.reason} [Minta Hitung Ulang: ${body.notes}]` : `${adj.reason} [Minta Hitung Ulang]`
        })
        .where(eq(schema.stockAdjustments.id, adjustmentId));

      return {
        success: true,
        message: `Permintaan hitung ulang untuk ${adj.adjustmentNumber} berhasil diajukan.`
      };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  })

  // 7. GET STOCK LEDGER / KARTU STOK AUDIT
  .get(
    "/ledger",
    async ({ query, branchId }) => {
      try {
        const targetBranch = query.branch_id || branchId;
        const targetProduct = query.product_id;
        const limit = query.limit ? Number(query.limit) : 500;

        const conditions = [];
        if (targetBranch && targetBranch !== "ALL") {
          let resolvedBranch = targetBranch;
          if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(targetBranch)) {
            const [b] = await db.select({ id: schema.branches.id }).from(schema.branches).limit(1);
            if (b) resolvedBranch = b.id;
          }
          conditions.push(eq(schema.stockLedger.branchId, resolvedBranch));
        }
        if (targetProduct) {
          conditions.push(eq(schema.stockLedger.productId, targetProduct));
        }

        const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

        const rowsDesc = await db
          .select({
            id: schema.stockLedger.id,
            createdAt: schema.stockLedger.createdAt,
            branchId: schema.stockLedger.branchId,
            branchName: schema.branches.name,
            productId: schema.stockLedger.productId,
            productName: schema.products.name,
            sku: schema.products.sku,
            baseUnit: schema.products.baseUnit,
            batchId: schema.stockLedger.batchId,
            batchNumber: schema.productBatches.batchNo,
            expiryDate: schema.productBatches.expiredDate,
            mutationType: schema.stockLedger.mutationType,
            quantityBase: schema.stockLedger.quantityBase,
            referenceId: schema.stockLedger.referenceId,
            notes: schema.stockLedger.notes,
            createdBy: schema.stockLedger.createdBy,
            operatorName: schema.users.fullName
          })
          .from(schema.stockLedger)
          .leftJoin(schema.products, eq(schema.stockLedger.productId, schema.products.id))
          .leftJoin(schema.branches, eq(schema.stockLedger.branchId, schema.branches.id))
          .leftJoin(schema.productBatches, eq(schema.stockLedger.batchId, schema.productBatches.id))
          .leftJoin(schema.users, eq(schema.stockLedger.createdBy, schema.users.id))
          .where(whereClause)
          .orderBy(desc(schema.stockLedger.createdAt))
          .limit(limit);

        const rows = [...rowsDesc].reverse();

        const mapped = rows.map((r) => {
          const qty = Number(r.quantityBase || 0);
          const isPositive = qty > 0;
          const qtyIn = isPositive ? qty : 0;
          const qtyOut = !isPositive ? Math.abs(qty) : 0;

          // Ekstrak nomor faktur / nota / surat jalan dari teks catatan jika ada
          let refNo = "REF-MUTASI";
          const notes = r.notes || "";
          const refMatch = notes.match(/\b(FP-[0-9A-Za-z-]+|INV\/[0-9A-Za-z\/-]+|RSP-[0-9A-Za-z-]+|RKB-[0-9A-Za-z-]+|KSN-[0-9A-Za-z-]+|OPN-[0-9A-Za-z-]+|SOK-[0-9A-Za-z-]+|ADJ-[0-9A-Za-z-]+|RET-[0-9A-Za-z-]+)\b/);
          if (refMatch) {
            refNo = refMatch[1];
          } else if (r.referenceId) {
            refNo = r.referenceId.slice(0, 13);
          }

          // Klasifikasi tipe transaksi yang ramah pengguna
          let type = "MUTASI";
          if (r.mutationType === "PURCHASE_RECEIPT") type = "PEMBELIAN";
          else if (r.mutationType === "PURCHASE_VOID") type = "VOID_BELI";
          else if (r.mutationType === "CONSIGNMENT_IN") type = "KONSINYASI";
          else if (r.mutationType === "POS_SALE") {
            type = notes.toLowerCase().includes("resep") ? "RESEP_DOKTER" : "PENJUALAN";
          } else if (r.mutationType === "TRANSFER_OUT") type = "PENGIRIMAN_CABANG";
          else if (r.mutationType === "TRANSFER_IN") type = "PENERIMAAN_CABANG";
          else if (r.mutationType === "ADJUSTMENT") {
            if (notes.toLowerCase().includes("retur pembelian") || notes.toLowerCase().includes("ret-bl")) type = "RETUR_BELI";
            else if (notes.toLowerCase().includes("retur penjualan") || notes.toLowerCase().includes("ret-jl")) type = "RETUR_JUAL";
            else type = "OPNAME";
          } else if (r.mutationType === "DEFICIT_OVERSELL") type = "DEFICIT_OVERSELL";
          else if (r.mutationType === "STOCK_SWAP_IN") type = "TUKAR_STOK_MASUK";
          else if (r.mutationType === "STOCK_SWAP_OUT") type = "TUKAR_STOK_KELUAR";
          else if (r.mutationType === "RECONCILIATION_OFFSET") type = "REKONSILIASI";

          const d = new Date(r.createdAt);
          const dateFormatted =
            d.toLocaleDateString("id-ID", {
              day: "numeric",
              month: "short",
              year: "numeric"
            }) +
            ", " +
            d.toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });

          return {
            id: r.id,
            productId: r.productId,
            productName: r.productName,
            sku: r.sku,
            branchId: r.branchId,
            branchName: r.branchName,
            date: dateFormatted,
            rawDate: r.createdAt,
            refNumber: refNo,
            type,
            rawMutationType: r.mutationType,
            batch: r.batchNumber || "-",
            expiryDate: r.expiryDate || "-",
            qtyIn,
            qtyOut,
            qtyChange: qty,
            unit: r.baseUnit || "PCS",
            notes,
            operator: r.operatorName || "Petugas Apotek"
          };
        });

        return { success: true, data: mapped };
      } catch (err: any) {
        console.error("[Inventory GET /ledger error]:", err);
        return { success: false, error: err.message };
      }
    },
    {
      query: t.Object({
        branch_id: t.Optional(t.String()),
        product_id: t.Optional(t.String()),
        limit: t.Optional(t.Numeric())
      })
    }
  );
