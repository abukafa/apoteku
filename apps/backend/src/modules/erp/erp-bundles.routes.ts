import { db, schema } from "@apoteku/db";
import { and, desc, eq, inArray } from "drizzle-orm";
import { emitPosCatalogStockChange } from "../pos/pos-realtime.js";
import {
  assertBranchBelongsToTenant,
  assertEntityBelongsToTenant,
  requireTenantId,
  resolveBranchInTenant
} from "../auth/tenant-scope.js";
import { createErpRouter } from "./erp-context.js";

export const erpBundlesRoutes = createErpRouter()
  // 9. MANAJEMEN PAKET & BUNDLING PRODUK
  .get("/bundles", async ({ tenantId, branchId, assignedBranchId, query }: any) => {
    try {
      const activeTenant = requireTenantId(tenantId, "list bundles");
      const rawBranch = (query as any)?.branch_id || branchId;
      const targetBranch =
        rawBranch && rawBranch !== "ALL"
          ? (await assertBranchBelongsToTenant(db, rawBranch, activeTenant, assignedBranchId)).id
          : (await resolveBranchInTenant(db, activeTenant, undefined, assignedBranchId)).id;

      const bundleProducts = await db
        .select()
        .from(schema.products)
        .where(and(eq(schema.products.tenantId, activeTenant), eq(schema.products.productType, "BUNDLE")))
        .orderBy(desc(schema.products.createdAt));

      if (bundleProducts.length === 0) return { success: true, data: [] };

      const bundleIds = bundleProducts.map((b) => b.id);
      const bundleItems = await db
        .select()
        .from(schema.productBundleItems)
        .where(and(eq(schema.productBundleItems.tenantId, activeTenant), inArray(schema.productBundleItems.bundleProductId, bundleIds)));

      const bundleUnits = await db
        .select()
        .from(schema.productUnits)
        .where(and(eq(schema.productUnits.tenantId, activeTenant), inArray(schema.productUnits.productId, bundleIds)));

      const bundleUnitMap = new Map<string, any>();
      for (const u of bundleUnits) {
        if (!bundleUnitMap.has(u.productId) || u.isBaseUnit) bundleUnitMap.set(u.productId, u);
      }

      const componentProductIds = Array.from(new Set(bundleItems.map((bi) => bi.componentProductId)));
      const componentProducts =
        componentProductIds.length > 0
          ? await db
              .select()
              .from(schema.products)
              .where(and(eq(schema.products.tenantId, activeTenant), inArray(schema.products.id, componentProductIds)))
          : [];
      const componentProductMap = new Map(componentProducts.map((p) => [p.id, p]));

      const componentUnits =
        componentProductIds.length > 0
          ? await db
              .select()
              .from(schema.productUnits)
              .where(and(eq(schema.productUnits.tenantId, activeTenant), inArray(schema.productUnits.productId, componentProductIds)))
          : [];
      const componentUnitMap = new Map<string, any>();
      for (const cu of componentUnits) {
        if (cu.isBaseUnit || !componentUnitMap.has(cu.productId)) componentUnitMap.set(cu.productId, cu);
      }

      const componentStocks =
        componentProductIds.length > 0
          ? await db
              .select()
              .from(schema.branchStocks)
              .where(
                and(
                  eq(schema.branchStocks.tenantId, activeTenant),
                  eq(schema.branchStocks.branchId, targetBranch),
                  inArray(schema.branchStocks.productId, componentProductIds)
                )
              )
          : [];
      const componentStockMap = new Map<string, number>();
      for (const cs of componentStocks) {
        componentStockMap.set(cs.productId, (componentStockMap.get(cs.productId) || 0) + Number(cs.totalQtyBase || 0));
      }

      const itemsByBundleId = new Map<string, any[]>();
      for (const bi of bundleItems) {
        const list = itemsByBundleId.get(bi.bundleProductId) || [];
        const compProd = componentProductMap.get(bi.componentProductId);
        const compUnit = componentUnitMap.get(bi.componentProductId);
        const compStock = componentStockMap.get(bi.componentProductId) || 0;
        const compSalePrice = Number(compUnit?.salePriceGeneral || 0);
        const compBuyPrice = Number(compUnit?.buyPrice || compProd?.referenceBuyPriceBase || 0);
        const qty = Number(bi.quantity || 1);

        list.push({
          id: bi.id,
          bundleProductId: bi.bundleProductId,
          componentProductId: bi.componentProductId,
          sku: compProd?.sku || "-",
          name: compProd?.name || "Obat Komponen",
          baseUnit: compProd?.baseUnit || compUnit?.unitName || "SATUAN",
          quantity: qty,
          regularPrice: compSalePrice,
          buyPrice: compBuyPrice,
          subtotalRegular: compSalePrice * qty,
          currentStock: compStock,
          sortOrder: bi.sortOrder
        });
        itemsByBundleId.set(bi.bundleProductId, list);
      }

      const formattedBundles = bundleProducts.map((b) => {
        const items = itemsByBundleId.get(b.id) || [];
        const unit = bundleUnitMap.get(b.id);
        const bundleSalePrice = Number(unit?.salePriceGeneral || 0);
        const totalRegularPrice = items.reduce((sum, item) => sum + item.subtotalRegular, 0);
        const totalBuyPrice = items.reduce((sum, item) => sum + item.buyPrice * item.quantity, 0);

        let availableStock = items.length > 0 ? Infinity : 0;
        for (const item of items) {
          if (item.quantity > 0) {
            const possibleBundles = Math.floor(item.currentStock / item.quantity);
            if (possibleBundles < availableStock) availableStock = possibleBundles;
          }
        }
        if (availableStock === Infinity) availableStock = 0;

        const savingsAmount = Math.max(0, totalRegularPrice - bundleSalePrice);
        const savingsPercent = totalRegularPrice > 0 ? Math.round((savingsAmount / totalRegularPrice) * 100) : 0;

        return {
          id: b.id,
          sku: b.sku,
          barcode: b.barcode || "",
          name: b.name,
          baseUnit: b.baseUnit,
          salePrice: bundleSalePrice,
          totalRegularPrice,
          totalBuyPrice,
          savingsAmount,
          savingsPercent,
          availableStock,
          rackLocation: b.rackLocation || "",
          indications: b.indications || "",
          isActive: b.isActive,
          itemsCount: items.length,
          items,
          createdAt: b.createdAt
        };
      });

      return { success: true, data: formattedBundles };
    } catch (err: any) {
      return { success: false, error: err.message, data: [] };
    }
  })

  // 9B. BUAT ATAU PERBARUI PAKET BUNDLING
  .post("/bundles", async ({ tenantId, body }: { tenantId?: string; body: any }) => {
    try {
      const activeTenant = requireTenantId(tenantId, "simpan paket bundling");
      const { id, sku, barcode, name, salePrice, rackLocation, indications, items } = body;
      if (!sku || !name) throw new Error("SKU dan Nama Paket wajib diisi.");
      if (!Array.isArray(items) || items.length === 0) throw new Error("Paket harus memiliki minimal 1 obat/produk komponen.");

      const parsedSalePrice = Math.max(0, Number(salePrice || 0));

      const result = await db.transaction(async (tx) => {
        let bundleProductId = id;

        if (bundleProductId) {
          await assertEntityBelongsToTenant(tx, schema.products, bundleProductId, activeTenant, "Paket bundling");
          await tx
            .update(schema.products)
            .set({
              sku: sku.trim().toUpperCase(),
              barcode: barcode?.trim() || null,
              name: name.trim(),
              productType: "BUNDLE",
              rackLocation: rackLocation?.trim() || null,
              indications: indications?.trim() || null,
              updatedAt: new Date()
            })
            .where(and(eq(schema.products.id, bundleProductId), eq(schema.products.tenantId, activeTenant)));

          const existingUnit = await tx
            .select()
            .from(schema.productUnits)
            .where(eq(schema.productUnits.productId, bundleProductId))
            .limit(1);

          if (existingUnit.length > 0) {
            await tx
              .update(schema.productUnits)
              .set({
                salePriceGeneral: String(parsedSalePrice),
                salePriceResep: String(parsedSalePrice),
                salePriceGrosir: String(parsedSalePrice),
                salePriceDelivery: String(parsedSalePrice),
                salePriceMember: String(parsedSalePrice)
              })
              .where(eq(schema.productUnits.id, existingUnit[0].id));
          } else {
            await tx.insert(schema.productUnits).values({
              tenantId: activeTenant,
              productId: bundleProductId,
              unitName: "PAKET",
              conversionFactor: "1",
              salePriceGeneral: String(parsedSalePrice),
              salePriceResep: String(parsedSalePrice),
              salePriceGrosir: String(parsedSalePrice),
              salePriceDelivery: String(parsedSalePrice),
              salePriceMember: String(parsedSalePrice),
              isBaseUnit: true,
              isSellable: true,
              isPurchaseUnit: false
            });
          }

          await tx.delete(schema.productBundleItems).where(eq(schema.productBundleItems.bundleProductId, bundleProductId));
        } else {
          const [newProd] = await tx
            .insert(schema.products)
            .values({
              tenantId: activeTenant,
              sku: sku.trim().toUpperCase(),
              barcode: barcode?.trim() || null,
              name: name.trim(),
              drugClass: "BEBAS",
              productType: "BUNDLE",
              baseUnit: "PAKET",
              defaultPurchaseUnit: "PAKET",
              rackLocation: rackLocation?.trim() || null,
              indications: indications?.trim() || null,
              isActive: true
            })
            .returning();

          bundleProductId = newProd.id;
          await tx.insert(schema.productUnits).values({
            tenantId: activeTenant,
            productId: bundleProductId,
            unitName: "PAKET",
            conversionFactor: "1",
            salePriceGeneral: String(parsedSalePrice),
            salePriceResep: String(parsedSalePrice),
            salePriceGrosir: String(parsedSalePrice),
            salePriceDelivery: String(parsedSalePrice),
            salePriceMember: String(parsedSalePrice),
            isBaseUnit: true,
            isSellable: true,
            isPurchaseUnit: false
          });
        }

        let sortOrder = 1;
        for (const item of items) {
          if (!item.componentProductId || Number(item.quantity) <= 0) continue;
          const validComponentId = await assertEntityBelongsToTenant(
            tx,
            schema.products,
            item.componentProductId,
            activeTenant,
            "Komponen produk bundling"
          );
          await tx.insert(schema.productBundleItems).values({
            tenantId: activeTenant,
            bundleProductId,
            componentProductId: validComponentId,
            quantity: String(Number(item.quantity || 1)),
            sortOrder: sortOrder++
          });
        }

        return { id: bundleProductId, name, sku };
      });

      emitPosCatalogStockChange({ tenantId: activeTenant, branchId: null, productIds: [result.id], reason: "BUNDLE_UPDATE" });
      return { success: true, message: `Paket produk "${result.name}" berhasil disimpan.`, data: result };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  })

  // 9C. HAPUS PAKET BUNDLING
  .delete("/bundles/:id", async ({ tenantId, params }: { tenantId?: string; params: { id: string } }) => {
    try {
      const activeTenant = requireTenantId(tenantId, "hapus paket bundling");
      const [deleted] = await db
        .delete(schema.products)
        .where(and(eq(schema.products.id, params.id), eq(schema.products.tenantId, activeTenant)))
        .returning({ tenantId: schema.products.tenantId });
      if (!deleted) return { success: false, error: "Paket bundling tidak ditemukan." };
      emitPosCatalogStockChange({ tenantId: deleted.tenantId, branchId: null, productIds: [params.id], reason: "BUNDLE_UPDATE" });
      return { success: true, message: "Paket berhasil dihapus." };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  });
