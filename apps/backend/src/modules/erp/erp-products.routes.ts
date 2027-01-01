import { db, schema } from "@apoteku/db";
import { and, desc, eq, ilike, inArray, or, sql } from "drizzle-orm";
import { emitPosCatalogStockChange } from "../pos/pos-realtime.js";
import { requireTenantId, resolveBranchInTenant } from "../auth/tenant-scope.js";
import { createErpRouter } from "./erp-context.js";
import { ProductUnitValidationError, normalizeProductUnitsInput } from "./erp-product-units.js";

export const erpProductsRoutes = createErpRouter()
  // 1C. LIST PRODUK DENGAN SATUAN & HARGA (Mendukung server-side search ?q=...&limit=...)
  .get("/products", async ({ tenantId, query }: any) => {
    try {
      const activeTenantId = requireTenantId(tenantId, "list produk");
      const rawQ = String(query?.q || "").trim();
      const words = rawQ ? rawQ.split(/\s+/).filter(Boolean).slice(0, 6) : [];
      const defaultLimit = words.length > 0 ? 60 : 5000;
      const parsedLimit = Number(query?.limit);
      const effectiveLimit =
        Number.isFinite(parsedLimit) && parsedLimit > 0
          ? Math.min(Math.floor(parsedLimit), words.length > 0 ? 200 : 15000)
          : defaultLimit;

      const conditions = [
        eq(schema.products.tenantId, activeTenantId),
        eq(schema.products.isActive, true)
      ];

      for (const word of words) {
        const pattern = `%${word}%`;
        conditions.push(
          or(
            ilike(schema.products.name, pattern),
            ilike(schema.products.sku, pattern),
            ilike(schema.products.barcode, pattern),
            ilike(schema.products.activeSubstance, pattern)
          )!
        );
      }

      const prods = await db
        .select()
        .from(schema.products)
        .where(and(...conditions))
        .orderBy(schema.products.name)
        .limit(effectiveLimit);

      const prodIds = prods.map((p) => p.id);
      const unitsMap = new Map<string, any[]>();
      const priceMap = new Map<string, number>();

      if (prodIds.length > 0) {
        const [units, latestPrices] = await Promise.all([
          db
            .select()
            .from(schema.productUnits)
            .where(and(eq(schema.productUnits.tenantId, activeTenantId), inArray(schema.productUnits.productId, prodIds))),
          db
            .select({ productId: schema.branchBatchStocks.productId, buyPrice: schema.branchBatchStocks.buyPrice })
            .from(schema.branchBatchStocks)
            .where(and(eq(schema.branchBatchStocks.tenantId, activeTenantId), inArray(schema.branchBatchStocks.productId, prodIds)))
            .orderBy(desc(schema.branchBatchStocks.updatedAt))
        ]);

        for (const u of units) {
          const list = unitsMap.get(u.productId) || [];
          list.push({
            id: u.id,
            unitName: u.unitName,
            conversionFactor: Number(u.conversionFactor),
            buyPrice: Number(u.buyPrice || 0),
            salePriceGeneral: Number(u.salePriceGeneral || 0),
            salePriceResep: Number(u.salePriceResep || 0),
            salePriceGrosir: Number(u.salePriceGrosir || 0),
            salePriceDelivery: Number(u.salePriceDelivery || 0),
            salePriceMember: Number(u.salePriceMember || 0),
            isBaseUnit: u.isBaseUnit,
            isSellable: Boolean(u.isSellable),
            isPurchaseUnit: Boolean(u.isPurchaseUnit)
          });
          unitsMap.set(u.productId, list);
        }

        for (const lp of latestPrices) {
          const bp = Number(lp.buyPrice || 0);
          if (!priceMap.has(lp.productId) && bp > 0) priceMap.set(lp.productId, bp);
        }
      }

      return {
        success: true,
        data: prods.map((p) => {
          const uList = [...(unitsMap.get(p.id) || [])].sort((a, b) => a.conversionFactor - b.conversionFactor);
          const unitWithBuy = uList.find((u) => Number(u.buyPrice) > 0);
          const refBase = Number(p.referenceBuyPriceBase || 0);
          const batchBase = priceMap.get(p.id) || 0;
          const baseBuyPrice =
            batchBase > 0
              ? batchBase
              : refBase > 0
                ? refBase
                : unitWithBuy
                  ? Number(unitWithBuy.buyPrice) / Math.max(1, Number(unitWithBuy.conversionFactor))
                  : 0;

          const baseUnitsSource =
            uList.length > 0
              ? uList
              : [
                  {
                    id: undefined,
                    unitName: p.baseUnit,
                    conversionFactor: 1,
                    buyPrice: Math.round(baseBuyPrice),
                    salePriceGeneral: 0,
                    salePriceResep: 0,
                    salePriceGrosir: 0,
                    salePriceDelivery: 0,
                    salePriceMember: 0,
                    isBaseUnit: true,
                    isSellable: true,
                    isPurchaseUnit: true
                  }
                ];

          const formattedUnits = baseUnitsSource.map((u) => {
            const factor = Number(u.conversionFactor || 1);
            const masterUnitBuy = Number(u.buyPrice || 0);
            const estimatedBuyPrice =
              batchBase > 0
                ? Math.round(batchBase * factor)
                : masterUnitBuy > 0
                  ? Math.round(masterUnitBuy)
                  : baseBuyPrice > 0
                    ? Math.round(baseBuyPrice * factor)
                    : 0;
            return {
              id: u.id,
              unitName: u.unitName,
              conversionFactor: factor,
              isBaseUnit: Boolean(u.isBaseUnit),
              isSellable: u.isSellable !== false,
              isPurchaseUnit: Boolean(u.isPurchaseUnit),
              buyPrice: masterUnitBuy > 0 ? Math.round(masterUnitBuy) : estimatedBuyPrice,
              estimatedBuyPrice,
              salePriceGeneral: Number(u.salePriceGeneral || 0),
              salePriceResep: Number(u.salePriceResep || 0),
              salePriceGrosir: Number(u.salePriceGrosir || 0),
              salePriceDelivery: Number(u.salePriceDelivery || 0),
              salePriceMember: Number(u.salePriceMember || 0)
            };
          });

          const taggedPurchaseUnits = formattedUnits.filter((u) => u.isPurchaseUnit);
          const purchaseUnits =
            taggedPurchaseUnits.length > 0
              ? taggedPurchaseUnits
              : formattedUnits.filter((u) => u.conversionFactor > 1).length > 0
                ? formattedUnits.filter((u) => u.conversionFactor > 1)
                : formattedUnits;

          return {
            id: p.id,
            sku: p.sku,
            barcode: p.barcode || "",
            name: p.name,
            imageUrl: p.imageUrl || null,
            description: p.description || "",
            composition: p.composition || "",
            activeSubstance: p.activeSubstance || "",
            dosageForm: p.dosageForm || "",
            defaultDosage: p.defaultDosage || "",
            indications: p.indications || "",
            sideEffects: p.sideEffects || "",
            rackLocation: p.rackLocation || "",
            drugClass: p.drugClass,
            baseUnit: p.baseUnit,
            defaultPurchaseUnit: p.defaultPurchaseUnit || purchaseUnits[0]?.unitName || p.baseUnit,
            referenceBuyPriceBase: refBase,
            isConsignment: Boolean(p.isConsignment),
            buyPrice: Math.round(baseBuyPrice),
            units: formattedUnits,
            purchaseUnits
          };
        })
      };
    } catch (err: any) {
      return { success: false, error: err.message, data: [] };
    }
  })

  // 1D. TAMBAH MASTER PRODUK BARU
  .post("/products", async ({ tenantId, body, set }: { tenantId?: string; body: any; set: any }) => {
    try {
      if (!body.name || !String(body.name).trim()) {
        set.status = 400;
        return { success: false, error: "Nama obat wajib diisi" };
      }
      const activeTenantId = requireTenantId(tenantId, "tambah produk");
      const tenant = { id: activeTenantId };

      let sku = (body.sku || "").trim() || `SKU-${Date.now().toString().slice(-6)}`;
      const [dupSku] = await db
        .select({ id: schema.products.id })
        .from(schema.products)
        .where(and(eq(schema.products.tenantId, tenant.id), eq(schema.products.sku, sku)))
        .limit(1);
      if (dupSku) sku = `${sku}-${Date.now().toString().slice(-3)}`;

      const baseUnit = String(body.baseUnit || body.units?.[0]?.unitName || "PCS").trim().toUpperCase();
      const rawRefBuy = Number(body.referenceBuyPriceBase ?? body.buyPrice ?? 0);
      const { normalizedUnits, defaultPurchaseUnit, derivedRefBuyPriceBase } = normalizeProductUnitsInput(
        body.units,
        baseUnit,
        body.unitPrices,
        rawRefBuy
      );

      const prodId = crypto.randomUUID();
      const now = new Date();

      const created = await db.transaction(async (tx) => {
        const [p] = await tx
          .insert(schema.products)
          .values({
            id: prodId,
            tenantId: tenant.id,
            sku,
            barcode: body.barcode ? String(body.barcode).trim() : null,
            name: String(body.name).trim(),
            imageUrl: body.imageUrl ? String(body.imageUrl).trim() : null,
            description: body.description ? String(body.description).trim() : null,
            composition: body.composition ? String(body.composition).trim() : null,
            activeSubstance: body.genericName || body.activeSubstance || null,
            dosageForm: body.dosageForm ? String(body.dosageForm).trim() : null,
            defaultDosage: (body.defaultDosage ?? body.dosage) ? String(body.defaultDosage ?? body.dosage).trim() : null,
            indications: (body.indications ?? body.indication) ? String(body.indications ?? body.indication).trim() : null,
            sideEffects: body.sideEffects ? String(body.sideEffects).trim() : null,
            drugClass: body.drugClass || "BEBAS",
            baseUnit,
            defaultPurchaseUnit: String(body.defaultPurchaseUnit || defaultPurchaseUnit).trim().toUpperCase(),
            referenceBuyPriceBase: String(derivedRefBuyPriceBase),
            isConsignment: Boolean(body.isConsignment),
            isActive: body.isActive ?? true,
            updatedAt: now
          })
          .returning();

        for (const u of normalizedUnits) {
          await tx.insert(schema.productUnits).values({
            id: crypto.randomUUID(),
            tenantId: tenant.id,
            productId: prodId,
            unitName: u.unitName,
            conversionFactor: String(u.conversionFactor),
            buyPrice: String(u.buyPrice),
            salePriceGeneral: String(u.salePriceGeneral),
            salePriceResep: String(u.salePriceResep),
            salePriceGrosir: String(u.salePriceGrosir),
            salePriceDelivery: String(u.salePriceDelivery),
            salePriceMember: String(u.salePriceMember),
            isBaseUnit: u.isBaseUnit,
            isSellable: u.isSellable,
            isPurchaseUnit: u.isPurchaseUnit
          });
        }

        const initStock = Number(body.initialStock || 0);
        if (initStock > 0) {
          const resolvedInitBranch = await resolveBranchInTenant(tx, tenant.id, body.branchId);
          const branchId = resolvedInitBranch.id;
          if (branchId) {
            let [loc] = await tx
              .select({ id: schema.inventoryLocations.id })
              .from(schema.inventoryLocations)
              .where(and(eq(schema.inventoryLocations.tenantId, tenant.id), eq(schema.inventoryLocations.branchId, branchId)))
              .limit(1);
            if (!loc) {
              const newLocId = crypto.randomUUID();
              await tx.insert(schema.inventoryLocations).values({
                id: newLocId,
                tenantId: tenant.id,
                branchId,
                code: "DEPO-UTAMA",
                name: "Etalase Depo Utama",
                isDefault: true,
                isActive: true
              });
              loc = { id: newLocId };
            }

            const batchId = crypto.randomUUID();
            const cleanInitBatch = String(body.initialBatch || "").trim().toUpperCase() || "NON-BATCH";
            const rawInitExp = String(body.initialExpiry || "").trim();
            const cleanInitExp = /^\d{4}-\d{2}-\d{2}$/.test(rawInitExp) ? rawInitExp : null;
            await tx.insert(schema.productBatches).values({
              id: batchId,
              tenantId: tenant.id,
              productId: prodId,
              batchNo: cleanInitBatch,
              expiredDate: cleanInitExp
            });

            await tx.insert(schema.branchBatchStocks).values({
              id: crypto.randomUUID(),
              tenantId: tenant.id,
              branchId,
              locationId: loc.id,
              productId: prodId,
              batchId,
              qtyBase: String(initStock),
              buyPrice: String(derivedRefBuyPriceBase || Number(body.buyPrice || 0)),
              updatedAt: now
            });

            await tx.insert(schema.branchStocks).values({
              id: crypto.randomUUID(),
              tenantId: tenant.id,
              branchId,
              locationId: loc.id,
              productId: prodId,
              totalQtyBase: String(initStock),
              unbatchedQtyBase: "0",
              updatedAt: now
            });
          }
        }

        return p;
      });

      emitPosCatalogStockChange({ tenantId: created.tenantId, branchId: null, productIds: [created.id], reason: "PRODUCT_CREATE" });
      return {
        success: true,
        message: `Produk "${created.name}" berhasil ditambahkan ke database.`,
        data: { ...created, isConsignment: Boolean(created.isConsignment) }
      };
    } catch (err: any) {
      if (err instanceof ProductUnitValidationError) set.status = 400;
      return { success: false, error: err.message };
    }
  })

  // 1E. UPDATE MASTER PRODUK
  .put("/products/:id", async ({ tenantId, params, body, set }: { tenantId?: string; params: { id: string }; body: any; set: any }) => {
    try {
      const activeTenantId = requireTenantId(tenantId, "update produk");
      const [existing] = await db
        .select()
        .from(schema.products)
        .where(and(eq(schema.products.id, params.id), eq(schema.products.tenantId, activeTenantId)))
        .limit(1);

      if (!existing) {
        set.status = 404;
        return { success: false, error: "Produk tidak ditemukan di database" };
      }

      const targetBaseUnit = String(body.baseUnit || body.units?.[0]?.unitName || existing.baseUnit).trim().toUpperCase();
      const rawRefBuy = Number(body.referenceBuyPriceBase ?? body.buyPrice ?? existing.referenceBuyPriceBase ?? 0);
      const unitMeta =
        Array.isArray(body.units) && body.units.length > 0
          ? normalizeProductUnitsInput(body.units, targetBaseUnit, body.unitPrices, rawRefBuy)
          : null;

      const now = new Date();
      const updated = await db.transaction(async (tx) => {
        const updateFields: any = { updatedAt: now };
        if (body.name !== undefined) updateFields.name = String(body.name).trim();
        if (body.sku !== undefined) updateFields.sku = String(body.sku).trim();
        if (body.barcode !== undefined) updateFields.barcode = body.barcode ? String(body.barcode).trim() : null;
        if (body.genericName !== undefined || body.activeSubstance !== undefined) {
          updateFields.activeSubstance = body.genericName ?? body.activeSubstance ?? null;
        }
        if (body.imageUrl !== undefined) updateFields.imageUrl = body.imageUrl ? String(body.imageUrl).trim() : null;
        if (body.description !== undefined) updateFields.description = body.description ? String(body.description).trim() : null;
        if (body.composition !== undefined) updateFields.composition = body.composition ? String(body.composition).trim() : null;
        if (body.dosageForm !== undefined) updateFields.dosageForm = body.dosageForm ? String(body.dosageForm).trim() : null;
        if (body.defaultDosage !== undefined || body.dosage !== undefined) {
          const val = body.defaultDosage ?? body.dosage;
          updateFields.defaultDosage = val ? String(val).trim() : null;
        }
        if (body.indications !== undefined || body.indication !== undefined) {
          const val = body.indications ?? body.indication;
          updateFields.indications = val ? String(val).trim() : null;
        }
        if (body.sideEffects !== undefined) updateFields.sideEffects = body.sideEffects ? String(body.sideEffects).trim() : null;
        if (body.drugClass !== undefined) updateFields.drugClass = body.drugClass;
        if (body.baseUnit !== undefined) updateFields.baseUnit = targetBaseUnit;
        if (body.isConsignment !== undefined) updateFields.isConsignment = Boolean(body.isConsignment);
        if (body.isActive !== undefined) updateFields.isActive = Boolean(body.isActive);
        if (unitMeta) {
          updateFields.defaultPurchaseUnit = String(body.defaultPurchaseUnit || unitMeta.defaultPurchaseUnit).trim().toUpperCase();
          updateFields.referenceBuyPriceBase = String(unitMeta.derivedRefBuyPriceBase);
        } else if (body.referenceBuyPriceBase !== undefined || body.buyPrice !== undefined) {
          updateFields.referenceBuyPriceBase = String(Math.max(0, rawRefBuy));
        }

        const [p] = await tx
          .update(schema.products)
          .set(updateFields)
          .where(and(eq(schema.products.id, params.id), eq(schema.products.tenantId, activeTenantId)))
          .returning();

        if (unitMeta) {
          await tx.delete(schema.productUnits).where(and(eq(schema.productUnits.productId, params.id), eq(schema.productUnits.tenantId, activeTenantId)));
          for (const u of unitMeta.normalizedUnits) {
            await tx.insert(schema.productUnits).values({
              id: crypto.randomUUID(),
              tenantId: existing.tenantId,
              productId: params.id,
              unitName: u.unitName,
              conversionFactor: String(u.conversionFactor),
              buyPrice: String(u.buyPrice),
              salePriceGeneral: String(u.salePriceGeneral),
              salePriceResep: String(u.salePriceResep),
              salePriceGrosir: String(u.salePriceGrosir),
              salePriceDelivery: String(u.salePriceDelivery),
              salePriceMember: String(u.salePriceMember),
              isBaseUnit: u.isBaseUnit,
              isSellable: u.isSellable,
              isPurchaseUnit: u.isPurchaseUnit
            });
          }
        }
        return p;
      });

      emitPosCatalogStockChange({ tenantId: existing.tenantId, branchId: null, productIds: [updated.id], reason: "PRODUCT_UPDATE" });
      return {
        success: true,
        message: `Produk "${updated.name}" berhasil diperbarui.`,
        data: { ...updated, isConsignment: Boolean(updated.isConsignment) }
      };
    } catch (err: any) {
      if (err instanceof ProductUnitValidationError) set.status = 400;
      return { success: false, error: err.message };
    }
  })

  // 1F. HAPUS / NONAKTIFKAN PRODUK
  .delete("/products/:id", async ({ tenantId, params, set }: { tenantId?: string; params: { id: string }; set: any }) => {
    try {
      const activeTenantId = requireTenantId(tenantId, "hapus produk");
      const [existing] = await db
        .select()
        .from(schema.products)
        .where(and(eq(schema.products.id, params.id), eq(schema.products.tenantId, activeTenantId)))
        .limit(1);

      if (!existing) {
        set.status = 404;
        return { success: false, error: "Produk tidak ditemukan" };
      }

      const [saleRef, purRef, ksnRef, poRef, transferRef, adjRef, ledgerRef] = await Promise.all([
        db.select({ count: sql<number>`COUNT(*)::int` }).from(schema.salesTransactionItems).where(eq(schema.salesTransactionItems.productId, params.id)),
        db.select({ count: sql<number>`COUNT(*)::int` }).from(schema.purchaseInvoiceItems).where(eq(schema.purchaseInvoiceItems.productId, params.id)),
        db.select({ count: sql<number>`COUNT(*)::int` }).from(schema.consignmentReceiptItems).where(eq(schema.consignmentReceiptItems.productId, params.id)),
        db.select({ count: sql<number>`COUNT(*)::int` }).from(schema.purchaseOrderItems).where(eq(schema.purchaseOrderItems.productId, params.id)),
        db.select({ count: sql<number>`COUNT(*)::int` }).from(schema.stockTransferItems).where(eq(schema.stockTransferItems.productId, params.id)),
        db.select({ count: sql<number>`COUNT(*)::int` }).from(schema.stockAdjustmentItems).where(eq(schema.stockAdjustmentItems.productId, params.id)),
        db.select({ count: sql<number>`COUNT(*)::int` }).from(schema.stockLedger).where(eq(schema.stockLedger.productId, params.id))
      ]);

      const hasHistory =
        Number(saleRef[0]?.count || 0) +
          Number(purRef[0]?.count || 0) +
          Number(ksnRef[0]?.count || 0) +
          Number(poRef[0]?.count || 0) +
          Number(transferRef[0]?.count || 0) +
          Number(adjRef[0]?.count || 0) +
          Number(ledgerRef[0]?.count || 0) >
        0;

      if (hasHistory) {
        await db
          .update(schema.products)
          .set({ isActive: false, updatedAt: new Date() })
          .where(and(eq(schema.products.id, params.id), eq(schema.products.tenantId, activeTenantId)));

        emitPosCatalogStockChange({ tenantId: existing.tenantId, branchId: null, productIds: [params.id], reason: "PRODUCT_DELETE" });
        return {
          success: true,
          action: "soft_deleted",
          message: `Produk "${existing.name}" dinonaktifkan karena sudah memiliki riwayat transaksi.`
        };
      }

      await db.delete(schema.products).where(and(eq(schema.products.id, params.id), eq(schema.products.tenantId, activeTenantId)));
      emitPosCatalogStockChange({ tenantId: existing.tenantId, branchId: null, productIds: [params.id], reason: "PRODUCT_DELETE" });
      return { success: true, action: "hard_deleted", message: `Produk "${existing.name}" berhasil dihapus.` };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  });
