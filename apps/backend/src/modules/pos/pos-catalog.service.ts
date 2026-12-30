import { db, schema } from "@apoteku/db";
import { and, eq } from "drizzle-orm";
import { resolveShiftName } from "@apoteku/core";
import { branchShiftService } from "../shift/branch-shift.service.js";
import { requireTenantId, resolveBranchInTenant } from "../auth/tenant-scope.js";

/**
 * Validasi format UUID v4 standar untuk filter query aman.
 */
export function isValidUuid(str: string | null | undefined): str is string {
  return Boolean(
    str && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(str.trim())
  );
}

/**
 * Menormalkan daftar satuan produk agar konsisten dipakai oleh bootstrap & delta-sync POS.
 */
export function formatProductUnits(
  units: Array<typeof schema.productUnits.$inferSelect>,
  includeAllUnits = false
) {
  const sorted = [...units].sort(
    (a, b) => Number(a.conversionFactor) - Number(b.conversionFactor)
  );
  const filtered = includeAllUnits
    ? sorted
    : sorted.filter(
        (u) =>
          u.isSellable !== false &&
          (Number(u.salePriceGeneral || 0) > 0 || Boolean(u.isBaseUnit))
      );
  const selected = filtered.length > 0 ? filtered : sorted.filter((u) => u.isBaseUnit);

  return selected.map((u) => ({
    unitName: u.unitName,
    conversionFactor: Number(u.conversionFactor),
    buyPrice: Number(u.buyPrice || 0),
    salePriceGeneral: Math.round(Number(u.salePriceGeneral || 0)),
    salePriceResep: Math.round(Number(u.salePriceResep || 0)),
    salePriceGrosir: Math.round(Number(u.salePriceGrosir || 0)),
    salePriceDelivery: Math.round(Number(u.salePriceDelivery || 0)),
    salePriceMember: Math.round(Number(u.salePriceMember || 0)),
    isBaseUnit: Boolean(u.isBaseUnit),
    isSellable: Boolean(u.isSellable),
    isPurchaseUnit: Boolean(u.isPurchaseUnit)
  }));
}

/**
 * Menghitung stok virtual maksimum paket BUNDLE berdasarkan ketersediaan komponen di cabang.
 */
export function computeBundleAvailableQty(
  items: Array<{ componentProductId: string; quantity: string | number }>,
  compStockMap: Map<string, number>
): number {
  let available = items.length > 0 ? Infinity : 0;
  for (const item of items) {
    const reqQty = Number(item.quantity) || 1;
    const currentStock = compStockMap.get(item.componentProductId) || 0;
    const possible = reqQty > 0 ? Math.floor(currentStock / reqQty) : 0;
    if (possible < available) {
      available = possible;
    }
  }
  return available === Infinity ? 0 : available;
}

/**
 * Initial Bootstrap POS: Mengambil seluruh data awal untuk IndexedDB kasir.
 */
export async function getPosBootstrap(
  tenantId: string,
  branchId: string,
  includeAllUnits = false
) {
  const timestamp = new Date().toISOString();

  try {
    // 1. Wajib gunakan tenantId aktif terverifikasi (tanpa fallback ke tenant pertama DB)
    tenantId = requireTenantId(tenantId, "POS bootstrap");
    const tenantData = await db
      .select()
      .from(schema.tenants)
      .where(eq(schema.tenants.id, tenantId))
      .limit(1);

    if (tenantData.length === 0) {
      throw new Error("Data tenant tidak ditemukan di database");
    }

    // 2. Validasi & resolusi cabang strictly di dalam tenantId aktif
    const resolvedBranch = await resolveBranchInTenant(db, tenantId, branchId);
    const branchData = await db
      .select()
      .from(schema.branches)
      .where(and(eq(schema.branches.id, resolvedBranch.id), eq(schema.branches.tenantId, tenantId)))
      .limit(1);

    branchId = resolvedBranch.id;

    if (tenantData.length > 0 && branchData.length > 0) {
      const t0 = tenantData[0];
      const b0 = branchData[0];
      const b0Pharmacists = Array.isArray(b0.pharmacistName) ? b0.pharmacistName.filter(Boolean) : [];
      const b0Sipas = Array.isArray(b0.sipaNumber) ? b0.sipaNumber.filter(Boolean) : [];
      const rawBankAccounts = Array.isArray(t0.bankAccounts)
        ? t0.bankAccounts
        : typeof t0.bankAccounts === "string"
          ? JSON.parse(t0.bankAccounts || "[]")
          : [];
      const primaryAcc = rawBankAccounts.find((a: any) => a?.isDefault) ||
        rawBankAccounts[0] || {
          bank: "BRI",
          accountNumber: "0123-01-000456-50-8",
          accountHolder: t0.name || "Apotek Hafidz Farma",
          isDefault: true
        };

      const tenant = {
        id: t0.id,
        name: t0.name,
        legalName: t0.legalName || "PT Putra Mufti Sejahtera",
        tagline: t0.tagline || "Ikhtiar Sehat Keluarga",
        logoUrl: t0.logoUrl || "/uploads/branding/1794931507963_ahf.png",
        pharmacistName: b0Pharmacists[0] || "",
        pharmacistNames: b0Pharmacists,
        sipaNumber: b0Sipas[0] || "",
        sipaNumbers: b0Sipas,
        sipaExpiry: b0.sipaExpiry || "",
        siaNumber: b0.siaNumber || "",
        nib: b0.nib || "",
        npwp: b0.npwp || "",
        address: t0.address || "Jl. Letjen Ibrahim Adjie No. 125 Indihiang",
        city: t0.city || "Tasikmalaya",
        province: t0.province || "Jawa Barat",
        postalCode: t0.postalCode || "46151",
        phone: t0.phone || "081221672110",
        whatsapp: t0.whatsapp || "081221672110",
        email: t0.email || "hafidzfarmaapotek@gmail.com",
        website: t0.website || "https://hafidzfarma.com",
        bankName: primaryAcc.bank || "BRI",
        bankAccountNumber: primaryAcc.accountNumber || "0123-01-000456-50-8",
        bankAccountHolder: primaryAcc.accountHolder || t0.name || "Apotek Hafidz Farma",
        bankAccounts: rawBankAccounts,
        signatureUrl: b0.signatureUrl || "",
        stampUrl: b0.stampUrl || "",
        taxPercent: Number(t0.taxPercent || 11)
      };

      const branch = {
        id: b0.id,
        code: b0.code,
        name: b0.name,
        address: b0.address || t0.address || "Jl. Letjen Ibrahim Adjie No. 125 Indihiang",
        phone: b0.phone || t0.phone || "081221672110",
        pharmacistName: b0Pharmacists,
        sipaNumber: b0Sipas,
        sipaExpiry: b0.sipaExpiry || "",
        siaNumber: b0.siaNumber || "",
        sia: b0.siaNumber || "",
        sipa: b0Sipas[0] || "",
        nib: b0.nib || "",
        npwp: b0.npwp || "",
        signatureUrl: b0.signatureUrl || "",
        stampUrl: b0.stampUrl || ""
      };

      // Shift kasir aktif
      const activeShift = await db
        .select()
        .from(schema.cashierShifts)
        .where(
          and(
            eq(schema.cashierShifts.branchId, branchId),
            eq(schema.cashierShifts.isOpen, true)
          )
        )
        .limit(1);

      const cashierShifts =
        activeShift.length > 0
          ? {
              id: activeShift[0].id,
              branchId: activeShift[0].branchId,
              branchShiftId: activeShift[0].branchShiftId || undefined,
              userId: activeShift[0].userId,
              shiftNumber: activeShift[0].shiftNumber,
              shiftName: resolveShiftName(
                activeShift[0].shiftNumber,
                activeShift[0].notes,
                activeShift[0].shiftName
              ),
              startTime: activeShift[0].startTime.toISOString(),
              initialCash: Number(activeShift[0].initialCash),
              startingCash: Number(activeShift[0].initialCash),
              isOpen: activeShift[0].isOpen,
              status: "OPEN" as const
            }
          : null;

      // Master jadwal shift aktif milik cabang ini
      const branchShiftsList = await branchShiftService.listByBranch(branchId, true, tenantId);

      // Fetch Products with Units (hanya produk aktif; kecualikan anchor sistem non-aktif seperti SYS-JASA)
      const productsList = await db
        .select()
        .from(schema.products)
        .where(
          and(
            eq(schema.products.tenantId, tenantId),
            eq(schema.products.isActive, true)
          )
        );

      const unitsList = await db
        .select()
        .from(schema.productUnits)
        .where(eq(schema.productUnits.tenantId, tenantId));

      const rawUnitsByProductId = new Map<string, Array<typeof schema.productUnits.$inferSelect>>();
      for (const u of unitsList) {
        const existing = rawUnitsByProductId.get(u.productId) || [];
        existing.push(u);
        rawUnitsByProductId.set(u.productId, existing);
      }

      const formattedProducts = productsList.map((p) => ({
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
        productType: p.productType || "REGULAR",
        baseUnit: p.baseUnit,
        defaultPurchaseUnit: p.defaultPurchaseUnit,
        referenceBuyPriceBase: Number(p.referenceBuyPriceBase || 0),
        minStock: Number(p.minStock || 0),
        isConsignment: Boolean(p.isConsignment),
        isActive: p.isActive,
        units: formatProductUnits(rawUnitsByProductId.get(p.id) || [], includeAllUnits)
      }));

      // Fetch Branches & Customers
      const branchesList = await db
        .select()
        .from(schema.branches)
        .where(eq(schema.branches.tenantId, tenantId));

      const customersList = await db
        .select()
        .from(schema.customers)
        .where(eq(schema.customers.tenantId, tenantId));

      const formattedBranches = branchesList.map((b) => {
        const pharmacists = Array.isArray(b.pharmacistName) ? b.pharmacistName.filter(Boolean) : [];
        const sipas = Array.isArray(b.sipaNumber) ? b.sipaNumber.filter(Boolean) : [];
        return {
          id: b.id,
          code: b.code,
          name: b.name,
          isCenter: b.code === "1" || b.code === "GUDANG",
          phone: b.phone || "",
          address: b.address || "",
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
      });

      const formattedCustomers = customersList.map((c) => ({
        id: c.id,
        code: c.code,
        name: c.name,
        phone: c.phone || "",
        address: c.address || "",
        priceTier: (c.customerType === "MEMBER" ? "member" : "general") as any,
        loyaltyPoints: c.pointBalance || 0
      }));

      // Fetch Inventory Locations khusus cabang ini (tanpa fallback ke cabang lain)
      let locationsList = await db
        .select()
        .from(schema.inventoryLocations)
        .where(eq(schema.inventoryLocations.branchId, branchId));

      if (locationsList.length === 0) {
        const [newLoc] = await db
          .insert(schema.inventoryLocations)
          .values({
            tenantId,
            branchId,
            code: "DEPO-UTAMA",
            name: "Etalase Depo Utama",
            isDefault: true,
            isActive: true
          })
          .returning();
        if (newLoc) locationsList = [newLoc];
      }

      // Fetch Branch Stocks & Batches STRICTLY scoped to branchId
      const branchStocksData = await db
        .select()
        .from(schema.branchStocks)
        .where(eq(schema.branchStocks.branchId, branchId));

      const branchBatchesData = await db
        .select({
          productId: schema.branchBatchStocks.productId,
          locationId: schema.branchBatchStocks.locationId,
          batchId: schema.branchBatchStocks.batchId,
          qtyBase: schema.branchBatchStocks.qtyBase,
          buyPrice: schema.branchBatchStocks.buyPrice,
          batchNo: schema.productBatches.batchNo,
          expiredDate: schema.productBatches.expiredDate
        })
        .from(schema.branchBatchStocks)
        .leftJoin(
          schema.productBatches,
          eq(schema.branchBatchStocks.batchId, schema.productBatches.id)
        )
        .where(eq(schema.branchBatchStocks.branchId, branchId));

      // Fetch Couriers, Services & Bundles
      const couriersList = await db
        .select()
        .from(schema.deliveryCouriers)
        .where(
          and(
            eq(schema.deliveryCouriers.tenantId, tenantId),
            eq(schema.deliveryCouriers.isActive, true)
          )
        );

      const servicesList = await db
        .select()
        .from(schema.clinicServices)
        .where(
          and(
            eq(schema.clinicServices.tenantId, tenantId),
            eq(schema.clinicServices.isActive, true)
          )
        );

      const bundleItemsList = await db
        .select()
        .from(schema.productBundleItems)
        .where(eq(schema.productBundleItems.tenantId, tenantId));

      // Calculate virtual available stock for BUNDLE products in this branch
      const defaultLocationId = locationsList.find((l) => l.isDefault)?.id || locationsList[0]?.id || null;
      const bundleProducts = formattedProducts.filter((p) => p.productType === "BUNDLE");
      if (bundleProducts.length > 0 && bundleItemsList.length > 0) {
        const compStockMap = new Map<string, number>();
        for (const s of branchStocksData) {
          compStockMap.set(s.productId, (compStockMap.get(s.productId) || 0) + (Number(s.totalQtyBase) || 0));
        }

        const bundleItemsMap = new Map<string, typeof bundleItemsList>();
        for (const bi of bundleItemsList) {
          const list = bundleItemsMap.get(bi.bundleProductId) || [];
          list.push(bi);
          bundleItemsMap.set(bi.bundleProductId, list);
        }

        for (const bp of bundleProducts) {
          const items = bundleItemsMap.get(bp.id) || [];
          const availableBundleStock = computeBundleAvailableQty(items, compStockMap);

          branchStocksData.push({
            id: `virt-stock-${bp.id}`,
            tenantId,
            branchId,
            productId: bp.id,
            locationId: defaultLocationId,
            totalQtyBase: String(availableBundleStock),
            unbatchedQtyBase: String(availableBundleStock),
            createdAt: new Date(),
            updatedAt: new Date()
          } as any);

          branchBatchesData.push({
            productId: bp.id,
            locationId: defaultLocationId,
            batchId: `virt-batch-${bp.id}`,
            qtyBase: String(availableBundleStock),
            buyPrice: "0",
            batchNo: "PAKET-BUNDLE",
            expiredDate: "2029-12-31"
          } as any);
        }
      }

      return {
        success: true,
        timestamp,
        data: {
          tenant,
          branch,
          branches: formattedBranches,
          customers: formattedCustomers,
          locations: locationsList.map((l) => ({
            id: l.id,
            code: l.code,
            name: l.name,
            isDefault: l.isDefault
          })),
          cashierShifts,
          branchShifts: branchShiftsList,
          products: formattedProducts,
          branchStocks: branchStocksData.map((s) => ({
            productId: s.productId,
            locationId: s.locationId,
            totalQtyBase: Number(s.totalQtyBase),
            unbatchedQtyBase: Number(s.unbatchedQtyBase)
          })),
          branchBatches: branchBatchesData.map((b) => ({
            productId: b.productId,
            locationId: b.locationId,
            batchId: b.batchId,
            batchNo: b.batchNo,
            expiredDate: b.expiredDate,
            qtyBase: Number(b.qtyBase),
            buyPrice: Number(b.buyPrice)
          })),
          couriers: couriersList.map((c) => ({
            id: c.id,
            code: c.code,
            name: c.name,
            defaultFee: Number(c.defaultFee || 0)
          })),
          services: servicesList.map((s) => ({
            id: s.id,
            code: s.code,
            name: s.name,
            category: s.category,
            tariff: Number(s.tariff || 0),
            description: s.description || ""
          })),
          bundleItems: bundleItemsList.map((b) => ({
            id: b.id,
            bundleProductId: b.bundleProductId,
            componentProductId: b.componentProductId,
            quantity: Number(b.quantity),
            sortOrder: b.sortOrder
          }))
        }
      };
    }
  } catch (err) {
    console.error("[PosService] Failed to fetch bootstrap from DB:", err);
  }

  return {
    success: false,
    timestamp,
    data: {
      tenant: {
        id: tenantId,
        name: "Apotek",
        taxPercent: 11
      },
      branch: {
        id: branchId,
        code: "-",
        name: "-",
        address: "",
        phone: ""
      },
      branches: [],
      customers: [],
      locations: [],
      cashierShifts: null,
      products: [],
      branchStocks: [],
      branchBatches: []
    }
  };
}
