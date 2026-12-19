import { db, schema } from "@apoteku/db";
import { and, eq, gt, inArray, or } from "drizzle-orm";
import { requireTenantId, resolveBranchInTenant } from "../auth/tenant-scope.js";
import { computeBundleAvailableQty, formatProductUnits, isValidUuid } from "./pos-catalog.service.js";

/**
 * Down-Sync Perubahan Data Delta: Mengambil data produk, stok, & batch terbaru untuk produk yang berubah.
 */
export async function getPosDeltaSync(
  tenantId: string,
  branchId: string,
  since?: string,
  productIdsCsv?: string
) {
  const serverTimestamp = new Date().toISOString();

  try {
    const resolvedTenantId = requireTenantId(tenantId, "getDeltaSync");
    const resolvedBranch = await resolveBranchInTenant(db, resolvedTenantId, branchId);
    const targetBranchId = resolvedBranch.id;

    const explicitIds = Array.from(
      new Set(
        String(productIdsCsv || "")
          .split(",")
          .map((s) => s.trim())
          .filter((s) => isValidUuid(s))
      )
    );

    const affectedIdSet = new Set<string>(explicitIds);

    if (since) {
      const parsedSince = new Date(since);
      const sinceDate = Number.isNaN(parsedSince.getTime()) ? new Date(0) : parsedSince;

      const [changedProdIds, changedStockIds, changedBatchIds] = await Promise.all([
        db
          .select({ id: schema.products.id })
          .from(schema.products)
          .where(
            and(
              eq(schema.products.tenantId, resolvedTenantId),
              gt(schema.products.updatedAt, sinceDate)
            )
          ),
        db
          .select({ productId: schema.branchStocks.productId })
          .from(schema.branchStocks)
          .where(
            and(
              eq(schema.branchStocks.tenantId, resolvedTenantId),
              eq(schema.branchStocks.branchId, targetBranchId),
              gt(schema.branchStocks.updatedAt, sinceDate)
            )
          ),
        db
          .select({ productId: schema.branchBatchStocks.productId })
          .from(schema.branchBatchStocks)
          .where(
            and(
              eq(schema.branchBatchStocks.tenantId, resolvedTenantId),
              eq(schema.branchBatchStocks.branchId, targetBranchId),
              gt(schema.branchBatchStocks.updatedAt, sinceDate)
            )
          )
      ]);

      for (const p of changedProdIds) affectedIdSet.add(p.id);
      for (const s of changedStockIds) affectedIdSet.add(s.productId);
      for (const b of changedBatchIds) affectedIdSet.add(b.productId);
    }

    if (affectedIdSet.size === 0) {
      return {
        success: true,
        serverTimestamp,
        affectedProductIds: [],
        deletedProductIds: [],
        updatedProducts: [],
        updatedStocks: [],
        updatedBatches: []
      };
    }

    // Ikutkan paket bundling jika salah satu komponennya mengalami perubahan stok/produk
    const initialIds = Array.from(affectedIdSet);
    const relatedBundleLinks = await db
      .select({
        bundleProductId: schema.productBundleItems.bundleProductId,
        componentProductId: schema.productBundleItems.componentProductId
      })
      .from(schema.productBundleItems)
      .where(
        and(
          eq(schema.productBundleItems.tenantId, resolvedTenantId),
          or(
            inArray(schema.productBundleItems.componentProductId, initialIds),
            inArray(schema.productBundleItems.bundleProductId, initialIds)
          )
        )
      );

    for (const link of relatedBundleLinks) {
      affectedIdSet.add(link.bundleProductId);
      if (initialIds.includes(link.bundleProductId)) {
        affectedIdSet.add(link.componentProductId);
      }
    }

    const affectedProductIds = Array.from(affectedIdSet);

    const [rawProducts, rawUnits, rawStocks, rawBatches] = await Promise.all([
      db
        .select()
        .from(schema.products)
        .where(
          and(
            eq(schema.products.tenantId, resolvedTenantId),
            inArray(schema.products.id, affectedProductIds)
          )
        ),
      db
        .select()
        .from(schema.productUnits)
        .where(
          and(
            eq(schema.productUnits.tenantId, resolvedTenantId),
            inArray(schema.productUnits.productId, affectedProductIds)
          )
        ),
      db
        .select()
        .from(schema.branchStocks)
        .where(
          and(
            eq(schema.branchStocks.tenantId, resolvedTenantId),
            eq(schema.branchStocks.branchId, targetBranchId),
            inArray(schema.branchStocks.productId, affectedProductIds)
          )
        ),
      db
        .select({
          productId: schema.branchBatchStocks.productId,
          locationId: schema.branchBatchStocks.locationId,
          batchId: schema.branchBatchStocks.batchId,
          qtyBase: schema.branchBatchStocks.qtyBase,
          buyPrice: schema.branchBatchStocks.buyPrice,
          updatedAt: schema.branchBatchStocks.updatedAt,
          batchNo: schema.productBatches.batchNo,
          expiredDate: schema.productBatches.expiredDate
        })
        .from(schema.branchBatchStocks)
        .innerJoin(
          schema.productBatches,
          eq(schema.branchBatchStocks.batchId, schema.productBatches.id)
        )
        .where(
          and(
            eq(schema.branchBatchStocks.tenantId, resolvedTenantId),
            eq(schema.branchBatchStocks.branchId, targetBranchId),
            inArray(schema.branchBatchStocks.productId, affectedProductIds)
          )
        )
    ]);

    const foundById = new Map(rawProducts.map((p) => [p.id, p]));
    const deletedProductIds = affectedProductIds.filter((id) => {
      const rec = foundById.get(id);
      return !rec || !rec.isActive;
    });
    const activeProducts = rawProducts.filter((p) => p.isActive);

    const unitsByProdId = new Map<string, Array<typeof schema.productUnits.$inferSelect>>();
    for (const u of rawUnits) {
      const arr = unitsByProdId.get(u.productId) || [];
      arr.push(u);
      unitsByProdId.set(u.productId, arr);
    }

    const productsWithUnits = activeProducts.map((p) => ({
      id: p.id,
      sku: p.sku,
      barcode: p.barcode,
      name: p.name,
      imageUrl: p.imageUrl,
      description: p.description,
      composition: p.composition,
      activeSubstance: p.activeSubstance,
      dosageForm: p.dosageForm,
      defaultDosage: p.defaultDosage,
      indications: p.indications,
      sideEffects: p.sideEffects,
      rackLocation: p.rackLocation,
      drugClass: p.drugClass,
      baseUnit: p.baseUnit,
      defaultPurchaseUnit: p.defaultPurchaseUnit,
      referenceBuyPriceBase: Number(p.referenceBuyPriceBase || 0),
      productType: p.productType,
      isConsignment: Boolean(p.isConsignment),
      isActive: p.isActive,
      updatedAt: p.updatedAt.toISOString(),
      units: formatProductUnits(unitsByProdId.get(p.id) || [], false)
    }));

    const outStocks = rawStocks.map((s) => ({
      productId: s.productId,
      locationId: s.locationId,
      totalQtyBase: Number(s.totalQtyBase),
      unbatchedQtyBase: Number(s.unbatchedQtyBase),
      updatedAt: s.updatedAt.toISOString()
    }));

    const outBatches = rawBatches.map((b) => ({
      productId: b.productId,
      locationId: b.locationId,
      batchId: b.batchId,
      batchNo: b.batchNo,
      expiredDate: b.expiredDate,
      qtyBase: Number(b.qtyBase),
      buyPrice: Number(b.buyPrice),
      updatedAt: b.updatedAt.toISOString()
    }));

    // Hitung ulang virtual stok paket untuk BUNDLE aktif yang terdampak
    const activeBundles = activeProducts.filter((p) => p.productType === "BUNDLE");
    if (activeBundles.length > 0) {
      const bundleIds = activeBundles.map((b) => b.id);
      const allBundleItems = await db
        .select()
        .from(schema.productBundleItems)
        .where(
          and(
            eq(schema.productBundleItems.tenantId, resolvedTenantId),
            inArray(schema.productBundleItems.bundleProductId, bundleIds)
          )
        );

      const compIds = Array.from(new Set(allBundleItems.map((bi) => bi.componentProductId)));
      const compStocks =
        compIds.length > 0
          ? await db
              .select({
                productId: schema.branchStocks.productId,
                totalQtyBase: schema.branchStocks.totalQtyBase
              })
              .from(schema.branchStocks)
              .where(
                and(
                  eq(schema.branchStocks.tenantId, resolvedTenantId),
                  eq(schema.branchStocks.branchId, targetBranchId),
                  inArray(schema.branchStocks.productId, compIds)
                )
              )
          : [];
      const [defaultLoc] = await db
        .select({ id: schema.inventoryLocations.id })
        .from(schema.inventoryLocations)
        .where(
          and(
            eq(schema.inventoryLocations.tenantId, resolvedTenantId),
            eq(schema.inventoryLocations.branchId, targetBranchId)
          )
        )
        .limit(1);

      const compQtyMap = new Map<string, number>();
      for (const cs of compStocks) {
        compQtyMap.set(cs.productId, (compQtyMap.get(cs.productId) || 0) + Number(cs.totalQtyBase || 0));
      }

      const locId = defaultLoc?.id || targetBranchId;
      for (const bp of activeBundles) {
        const items = allBundleItems.filter((bi) => bi.bundleProductId === bp.id);
        const avail = computeBundleAvailableQty(items, compQtyMap);

        outStocks.push({
          productId: bp.id,
          locationId: locId,
          totalQtyBase: avail,
          unbatchedQtyBase: avail,
          updatedAt: serverTimestamp
        });
        outBatches.push({
          productId: bp.id,
          locationId: locId,
          batchId: `virt-batch-${bp.id}`,
          batchNo: "PAKET-BUNDLE",
          expiredDate: "2029-12-31",
          qtyBase: avail,
          buyPrice: 0,
          updatedAt: serverTimestamp
        });
      }
    }

    return {
      success: true,
      serverTimestamp,
      affectedProductIds,
      deletedProductIds,
      updatedProducts: productsWithUnits,
      updatedStocks: outStocks,
      updatedBatches: outBatches
    };
  } catch (_) {
    return {
      success: true,
      serverTimestamp,
      affectedProductIds: [],
      deletedProductIds: [],
      updatedProducts: [],
      updatedStocks: [],
      updatedBatches: []
    };
  }
}
