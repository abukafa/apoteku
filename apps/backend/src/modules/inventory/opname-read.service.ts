import { db, schema } from "@apoteku/db";
import { and, desc, eq, gt, ilike, inArray, or, sql } from "drizzle-orm";

/**
 * Konversi branch identifier (UUID, kode, nama parsial) ke UUID cabang dalam cakupan tenant aktif.
 */
export async function resolveOpnameBranchId(
  branchParam: string | undefined,
  tenantId: string,
  assignedBranchId?: string | null
): Promise<string | undefined> {
  const lockedAssigned =
    assignedBranchId && assignedBranchId.trim().toUpperCase() !== "ALL"
      ? assignedBranchId.trim()
      : undefined;
  if ((!branchParam || branchParam === "ALL") && !lockedAssigned) return undefined;
  const targetParam = lockedAssigned || branchParam;
  if (!targetParam || targetParam === "ALL") return undefined;

  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(targetParam)) {
    const [b] = await db
      .select({ id: schema.branches.id })
      .from(schema.branches)
      .where(and(eq(schema.branches.id, targetParam), eq(schema.branches.tenantId, tenantId)))
      .limit(1);
    if (!b) throw new Error("Cabang tidak ditemukan atau bukan milik tenant aktif");
    return b.id;
  }

  const [b] = await db
    .select({ id: schema.branches.id })
    .from(schema.branches)
    .where(
      and(
        eq(schema.branches.tenantId, tenantId),
        or(
          eq(schema.branches.code, targetParam),
          eq(schema.branches.code, `HF${targetParam}`),
          ilike(schema.branches.name, `%${targetParam}%`)
        )
      )
    )
    .limit(1);
  if (b) return b.id;

  const [firstB] = await db
    .select({ id: schema.branches.id })
    .from(schema.branches)
    .where(eq(schema.branches.tenantId, tenantId))
    .orderBy(schema.branches.createdAt)
    .limit(1);
  return firstB?.id;
}

/**
 * Mengambil riwayat dokumen stok opname beserta kalkulasi Delta & mutasi pasca-hitung untuk item PENDING.
 */
export async function listOpnameHistory(params: {
  tenantId: string;
  branchId?: string;
  assignedBranchId?: string | null;
  status?: string;
  limit?: number;
}) {
  const targetBranch = await resolveOpnameBranchId(params.branchId, params.tenantId, params.assignedBranchId);
  const statusFilter = params.status || "ALL";
  const limit = params.limit || 100;

  const conditions = [eq(schema.stockAdjustments.tenantId, params.tenantId)];
  if (targetBranch) {
    conditions.push(eq(schema.stockAdjustments.branchId, targetBranch));
  }
  if (statusFilter && statusFilter !== "ALL") {
    conditions.push(eq(schema.stockAdjustments.status, statusFilter));
  }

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
    .where(and(...conditions))
    .orderBy(desc(schema.stockAdjustments.createdAt))
    .limit(limit);

  if (adjustments.length === 0) return [];

  const adjIds = adjustments.map((a) => a.id);
  const approverIds = adjustments.map((a) => a.approvedBy).filter((id): id is string => Boolean(id));
  const approversMap = new Map<string, string>();
  if (approverIds.length > 0) {
    const approvers = await db
      .select({ id: schema.users.id, fullName: schema.users.fullName })
      .from(schema.users)
      .where(inArray(schema.users.id, approverIds));
    for (const u of approvers) approversMap.set(u.id, u.fullName);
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

  const pendingAdjSet = new Set(
    adjustments.filter((a) => a.status === "PENDING" || a.status === "RECOUNT_REQUESTED").map((a) => a.id)
  );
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
        if (!lr.batchId) unbatchedPostMovements += q;
        if (q < 0) postCountSales += Math.abs(q);
      }

      const [pStock] = await db
        .select({ qty: schema.branchStocks.totalQtyBase, unbatched: schema.branchStocks.unbatchedQtyBase })
        .from(schema.branchStocks)
        .where(and(eq(schema.branchStocks.branchId, adj.branchId), eq(schema.branchStocks.productId, it.productId)))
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
          .where(and(eq(schema.branchBatchStocks.branchId, adj.branchId), eq(schema.branchBatchStocks.productId, it.productId)));

        const rawBatchQty = bStock ? Number(bStock.qty || 0) : Number(it.systemQty || 0);
        const branchTotalQty = pStock ? Number(pStock.qty || 0) : rawBatchQty;
        const sumAllBatches = Number(batchAgg?.sumBatches || 0);
        const totalUnbatchedGap = Math.max(0, sumAllBatches - branchTotalQty);
        const shouldAbsorbGap =
          totalUnbatchedGap > 0 && (Number(batchAgg?.activeCount || 0) <= 1 || unbatchedPostMovements < 0);
        const absorbedGap = shouldAbsorbGap ? Math.min(rawBatchQty, totalUnbatchedGap) : 0;
        currentStock = Math.max(0, rawBatchQty - absorbedGap);
      } else if (pStock) {
        currentStock = Number(pStock.qty || 0);
      }
    }

    const diffQty = Number(it.differenceQty);
    const costPerUnit = Number(it.costPerUnit || 0);
    const recommendedFinalStock = isPending ? Math.max(0, currentStock + diffQty) : Number(it.actualQty);
    const hoursSinceCount = adj ? Math.round((nowMs - new Date(adj.createdAt).getTime()) / (1000 * 3600)) : 0;
    const dupKey = adj ? `${adj.branchId}::${it.productId}::${it.batchId || "NULL"}` : "";
    const duplicateDocNumbers =
      isPending && adj ? Array.from(pendingKeyToDocs.get(dupKey) || []).filter((n) => n !== adj.adjustmentNumber) : [];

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

  return adjustments.map((a) => {
    const docItems = itemsByAdjId.get(a.id) || [];
    const hoursAgo = Math.round((nowMs - new Date(a.createdAt).getTime()) / (1000 * 3600));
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
      hasDuplicateItems: docItems.some((item) => item.hasDuplicatePending),
      items: docItems
    };
  });
}

/**
 * Pencarian produk cepat untuk lembar pencacahan SO Kilat (barcode / SKU / nama obat).
 */
export async function searchQuickCountProducts(params: {
  tenantId: string;
  q: string;
  branchId?: string;
  assignedBranchId?: string | null;
}) {
  const q = params.q.trim();
  const branchId = await resolveOpnameBranchId(params.branchId, params.tenantId, params.assignedBranchId);
  if (!q) return [];

  const cleanQ = q.replace(/^0+/, "");
  const searchConditions = [
    eq(schema.products.barcode, q),
    eq(schema.products.sku, q),
    ilike(schema.products.name, `%${q}%`)
  ];
  if (q.length >= 4) searchConditions.push(ilike(schema.products.barcode, `%${q}%`));
  if (cleanQ && cleanQ !== q) {
    searchConditions.push(eq(schema.products.barcode, cleanQ), eq(schema.products.sku, cleanQ));
    if (cleanQ.length >= 4) searchConditions.push(ilike(schema.products.barcode, `%${cleanQ}%`));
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
    .where(and(eq(schema.products.tenantId, params.tenantId), eq(schema.products.isActive, true), or(...searchConditions)))
    .limit(15);

  if (matchedProducts.length === 0) return [];

  const productIds = matchedProducts.map((p) => p.id);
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

  const pendingByBatchKey = new Map<string, any>();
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

  return matchedProducts.map((p) => {
    const prodUnits = units.filter((u) => u.productId === p.id);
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

    const prodBatches = batches
      .filter((b) => b.productId === p.id)
      .map((b) => ({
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
}
