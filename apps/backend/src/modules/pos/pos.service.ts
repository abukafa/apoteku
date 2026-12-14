import { db, schema } from "@apoteku/db";
import { eq, and, gt, sql, or, gte, desc, inArray } from "drizzle-orm";
import type { Static } from "elysia";
import type { SyncSalesBodySchema } from "./pos.schema.js";
import {
  calculateCashierShiftReconciliation,
  formatBranchShiftLabel,
  resolveShiftName
} from "@apoteku/core";
import { branchShiftService } from "../shift/branch-shift.service.js";
import { emitPosCatalogStockChange } from "./pos-realtime.js";

export class PosService {
  private formatProductUnits(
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
   * Initial Bootstrap POS: Mengambil seluruh data awal untuk IndexedDB kasir
   */
  async getBootstrap(tenantId: string, branchId: string, includeAllUnits = false) {
    const timestamp = new Date().toISOString();

    try {
      const isUuid = (val?: string | null) =>
        Boolean(val && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val.trim()));

      // 1. Fetch Tenant (validasi UUID agar string legacy tidak memicu error SQL)
      let tenantData = isUuid(tenantId)
        ? await db
            .select()
            .from(schema.tenants)
            .where(eq(schema.tenants.id, tenantId.trim()))
            .limit(1)
        : [];

      if (tenantData.length === 0) {
        tenantData = await db.select().from(schema.tenants).limit(1);
        if (tenantData.length > 0) {
          tenantId = tenantData[0].id;
        }
      }

      // 2. Fetch Branch (cek UUID dulu, lalu code cabang, lalu fallback cabang pertama tenant)
      let branchData = isUuid(branchId)
        ? await db
            .select()
            .from(schema.branches)
            .where(eq(schema.branches.id, branchId.trim()))
            .limit(1)
        : [];

      if (branchData.length === 0 && branchId && tenantData.length > 0) {
        branchData = await db
          .select()
          .from(schema.branches)
          .where(
            and(
              eq(schema.branches.tenantId, tenantId),
              eq(sql`LOWER(${schema.branches.code})`, branchId.trim().toLowerCase())
            )
          )
          .limit(1);
      }

      if (branchData.length === 0 && tenantData.length > 0) {
        branchData = await db
          .select()
          .from(schema.branches)
          .where(eq(schema.branches.tenantId, tenantId))
          .limit(1);
      }

      if (branchData.length > 0) {
        branchId = branchData[0].id;
      }

      // If database has records, build from DB
      if (tenantData.length > 0 && branchData.length > 0) {
        const t0 = tenantData[0];
        const b0 = branchData[0];
        const b0Pharmacists = Array.isArray(b0.pharmacistName) ? b0.pharmacistName.filter(Boolean) : [];
        const b0Sipas = Array.isArray(b0.sipaNumber) ? b0.sipaNumber.filter(Boolean) : [];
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
          ...(() => {
            const rawBankAccounts = Array.isArray(t0.bankAccounts)
              ? t0.bankAccounts
              : (typeof t0.bankAccounts === "string" ? JSON.parse(t0.bankAccounts || "[]") : []);
            const primaryAcc = rawBankAccounts.find((a: any) => a?.isDefault) || rawBankAccounts[0] || {
              bank: "BRI",
              accountNumber: "0123-01-000456-50-8",
              accountHolder: t0.name || "Apotek Hafidz Farma",
              isDefault: true
            };
            return {
              bankName: primaryAcc.bank || "BRI",
              bankAccountNumber: primaryAcc.accountNumber || "0123-01-000456-50-8",
              bankAccountHolder: primaryAcc.accountHolder || t0.name || "Apotek Hafidz Farma",
              bankAccounts: rawBankAccounts
            };
          })(),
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

        // Master jadwal shift aktif milik cabang ini (bisa kosong jika belum diatur)
        const branchShiftsList = await branchShiftService.listByBranch(branchId, true);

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
          units: this.formatProductUnits(rawUnitsByProductId.get(p.id) || [], includeAllUnits)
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

        // Fetch Branch Stocks & Batches STRICTLY scoped to branchId (NEVER fallback to tenant-wide stocks!)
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

        // 5. Calculate virtual available stock for BUNDLE products in this branch
        const defaultLocationId = locationsList.find((l) => l.isDefault)?.id || locationsList[0]?.id || null;
        const bundleProducts = formattedProducts.filter((p) => p.productType === "BUNDLE");
        if (bundleProducts.length > 0 && bundleItemsList.length > 0) {
          const compStockMap = new Map<string, number>();
          for (const s of branchStocksData) {
            const prev = compStockMap.get(s.productId) || 0;
            compStockMap.set(s.productId, prev + (Number(s.totalQtyBase) || 0));
          }

          const bundleItemsMap = new Map<string, typeof bundleItemsList>();
          for (const bi of bundleItemsList) {
            const list = bundleItemsMap.get(bi.bundleProductId) || [];
            list.push(bi);
            bundleItemsMap.set(bi.bundleProductId, list);
          }

          for (const bp of bundleProducts) {
            const items = bundleItemsMap.get(bp.id) || [];
            let availableBundleStock = items.length > 0 ? Infinity : 0;
            for (const item of items) {
              const reqQty = Number(item.quantity) || 1;
              const currentStock = compStockMap.get(item.componentProductId) || 0;
              const possible = reqQty > 0 ? Math.floor(currentStock / reqQty) : 0;
              if (possible < availableBundleStock) {
                availableBundleStock = possible;
              }
            }
            if (availableBundleStock === Infinity) availableBundleStock = 0;

            // Push virtual stock row to branchStocksData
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

            // Push virtual batch row to branchBatchesData so FEFO in POS has a valid batch to allocate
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

  /**
   * Up-Sync Penjualan Offline: Komit transaksi offline kasir secara idempotent
   * Memotong stok, mencatat mutasi ke stock_ledger, dan menangani defisit oversell
   */
  async syncSales(tenantId: string, payload: Static<typeof SyncSalesBodySchema>) {
    const results: Array<{
      clientTransactionId: string;
      serverTransactionId: string;
      invoiceNo: string;
      status: "SYNCED" | "ALREADY_EXISTS" | "FAILED" | "CANCELLED";
      errorMessage?: string;
    }> = [];

    const inventoryAlerts: Array<{
      productId: string;
      locationId: string;
      batchId: string | null;
      remainingStock: number;
      isDeficit: boolean;
      message: string;
    }> = [];

    let processedCount = 0;
    let duplicateCount = 0;
    let failedCount = 0;
    const syncedProductIds = new Set<string>();

    const isValidUuid = (str: string | null | undefined): str is string =>
      Boolean(str && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(str));

    // Validasi shift kasir aktif
    let validShiftId: string | null = isValidUuid(payload.cashierShiftId) ? payload.cashierShiftId : null;
    if (validShiftId) {
      try {
        const shiftRec = await db
          .select({ id: schema.cashierShifts.id })
          .from(schema.cashierShifts)
          .where(eq(schema.cashierShifts.id, validShiftId))
          .limit(1);
        if (shiftRec.length === 0) validShiftId = null;
      } catch (_) {
        validShiftId = null;
      }
    }

    // Cari lokasi inventaris default untuk cabang ini
    let defaultLocationId: string | null = null;
    try {
      const locList = await db
        .select({ id: schema.inventoryLocations.id })
        .from(schema.inventoryLocations)
        .where(eq(schema.inventoryLocations.branchId, payload.branchId))
        .limit(1);
      if (locList.length > 0) {
        defaultLocationId = locList[0].id;
      } else {
        const anyLoc = await db
          .select({ id: schema.inventoryLocations.id })
          .from(schema.inventoryLocations)
          .where(eq(schema.inventoryLocations.tenantId, tenantId))
          .limit(1);
        if (anyLoc.length > 0) {
          defaultLocationId = anyLoc[0].id;
        } else {
          const anyLocAll = await db
            .select({ id: schema.inventoryLocations.id })
            .from(schema.inventoryLocations)
            .limit(1);
          if (anyLocAll.length > 0) defaultLocationId = anyLocAll[0].id;
        }
      }
    } catch (_) {}

    for (const trx of payload.transactions) {
      const serverTrxId = isValidUuid(trx.id) ? trx.id : crypto.randomUUID();
      try {
        // 1. Idempotency & Lifecycle check: cek apakah ID transaksi atau nomor invoice sudah ada di DB
        let existingTrx: any[] = [];
        try {
          existingTrx = await db
            .select({
              id: schema.salesTransactions.id,
              status: schema.salesTransactions.status
            })
            .from(schema.salesTransactions)
            .where(
              or(
                eq(schema.salesTransactions.id, serverTrxId),
                trx.invoiceNo
                  ? eq(schema.salesTransactions.invoiceNo, trx.invoiceNo)
                  : sql`false`
              )
            )
            .limit(1);
        } catch (_) {}

        const newStatus = (trx.status || "COMPLETED") as
          | "COMPLETED"
          | "VOID"
          | "HOLD"
          | "DRAFT"
          | "PARKED"
          | "CANCELLED";

        if (existingTrx.length > 0) {
          const oldStatus = existingTrx[0].status;

          // Jika status lama sudah COMPLETED dan status baru tetap COMPLETED, skip (idempotent duplicate)
          if (
            (oldStatus === "COMPLETED" && newStatus === "COMPLETED") ||
            (oldStatus === "VOID" && newStatus === "VOID")
          ) {
            duplicateCount++;
            results.push({
              clientTransactionId: trx.id,
              serverTransactionId: existingTrx[0].id,
              invoiceNo: trx.invoiceNo,
              status: "ALREADY_EXISTS"
            });
            continue;
          }
        }

        // Sanitasi Foreign Key Pelanggan & Kasir
        let validCustomerId: string | null = isValidUuid(trx.customerId) ? trx.customerId : null;
        if (validCustomerId) {
          try {
            const custRec = await db
              .select({ id: schema.customers.id })
              .from(schema.customers)
              .where(eq(schema.customers.id, validCustomerId))
              .limit(1);
            if (custRec.length === 0) validCustomerId = null;
          } catch (_) {
            validCustomerId = null;
          }
        }

        let validCashierUserId = isValidUuid(trx.cashierUserId)
          ? trx.cashierUserId
          : isValidUuid(payload.cashierUserId)
            ? payload.cashierUserId
            : null;

        if (!validCashierUserId && (trx.cashierUserId === "usr-superadmin" || payload.cashierUserId === "usr-superadmin")) {
          validCashierUserId = "3432e172-c93c-4bbf-b920-83235c2cad79";
        }

        if (!validCashierUserId) {
          const [u] = await db.select({ id: schema.users.id }).from(schema.users).limit(1);
          validCashierUserId = u ? u.id : "3432e172-c93c-4bbf-b920-83235c2cad79";
        }
        const cashierAuditUserId = validCashierUserId;

        // 1B. Validasi satuan jual POS: tolak jika item secara eksplisit ditandai isSellable = false
        for (const item of trx.items) {
          if (!isValidUuid(item.productId) || !item.unitName) continue;
          const unitUpper = String(item.unitName).trim().toUpperCase();
          const [matchedUnit] = await db
            .select({
              isSellable: schema.productUnits.isSellable,
              unitName: schema.productUnits.unitName
            })
            .from(schema.productUnits)
            .where(
              and(
                eq(schema.productUnits.productId, item.productId),
                sql`UPPER(${schema.productUnits.unitName}) = ${unitUpper}`
              )
            )
            .limit(1);
          if (matchedUnit && matchedUnit.isSellable === false) {
            throw new Error(
              `Satuan "${matchedUnit.unitName}" bukan satuan jual kasir POS (khusus pembelian/PBF).`
            );
          }
        }

        // Jika status transaksi adalah CANCELLED (draft dibatalkan/dibersihkan di kasir)
        if (newStatus === "CANCELLED") {
          const targetCancelId = existingTrx[0]?.id || serverTrxId;
          if (existingTrx.length > 0) {
            // Hapus baris item dan header draft dari database agar tidak mengotori buku penjualan dengan faktur VOID palsu
            await db
              .delete(schema.salesTransactionItems)
              .where(eq(schema.salesTransactionItems.transactionId, targetCancelId));
            await db
              .delete(schema.salesTransactions)
              .where(eq(schema.salesTransactions.id, targetCancelId));
          }
          processedCount++;
          results.push({
            clientTransactionId: trx.id,
            serverTransactionId: targetCancelId,
            invoiceNo: trx.invoiceNo,
            status: "CANCELLED",
            errorMessage: "Draft transaksi kasir dibatalkan dan dibersihkan dari server."
          });
          continue;
        }

        // Jangan simpan draft kosong tanpa item obat
        if ((newStatus === "DRAFT" || newStatus === "PARKED" || newStatus === "HOLD") && (!trx.items || trx.items.length === 0)) {
          continue;
        }

        // 2. Commit transaction record to PostgreSQL (Insert atau Update Draft/Parked)
        // Catatan: Transaksi resmi VOID hanya boleh dilakukan melalui endpoint resmi /sales/:id/void oleh supervisor
        const finalStatus = newStatus === "VOID" ? "DRAFT" : newStatus;
        const voidReasonVal = null;
        const voidedAtVal = null;
        const voidedByVal = null;

        const rawType = String(trx.customerType || "UMUM").toUpperCase();
        const normalizedCustomerType =
          rawType.includes("RESEP") || rawType.includes("PRESCRIPTION") ? "RESEP" :
          rawType.includes("GROSIR") || rawType.includes("WHOLESALE") ? "GROSIR" :
          rawType.includes("MEMBER") ? "MEMBER" :
          rawType.includes("DELIVERY") || rawType.includes("ANTAR") ? "DELIVERY" :
          "UMUM";

        const rawPayment = String(trx.paymentMethod || "CASH").toUpperCase();
        const normalizedPaymentMethod =
          rawPayment === "DEBIT" || rawPayment === "EDC_DEBIT" ? "EDC_DEBIT" :
          rawPayment === "CREDIT" || rawPayment === "EDC_CREDIT" ? "EDC_CREDIT" :
          rawPayment === "QRIS" ? "QRIS" :
          rawPayment === "TRANSFER" ? "TRANSFER" :
          rawPayment === "TEMPO" ? "TEMPO" :
          "CASH";

        const effectiveTrxId = existingTrx[0]?.id || serverTrxId;
        try {
          if (existingTrx.length > 0) {
            // Update transaksi draft/parkir yang sudah ada sebelumnya
            await db
              .update(schema.salesTransactions)
              .set({
                customerType: normalizedCustomerType,
                customerId: validCustomerId,
                patientName: trx.patientName,
                doctorName: trx.doctorName,
                deliveryAddress: trx.deliveryAddress || null,
                deliveryPhone: trx.deliveryPhone || null,
                notes: trx.notes || null,
                paymentMethod: normalizedPaymentMethod,
                subtotal: String(trx.subtotal),
                discountPercent: String(trx.discountPercent),
                discountAmount: String(trx.discountAmount),
                taxPercent: String(trx.taxPercent),
                taxAmount: String(trx.taxAmount),
                tuslahAmount: String(trx.tuslahAmount),
                embalaseAmount: String(trx.embalaseAmount),
                shippingCost: String(trx.shippingCost || 0),
                shippingCourier: trx.shippingCourier || null,
                serviceFee: String(trx.serviceFee || 0),
                serviceFeeNote: trx.serviceFeeNote || null,
                grandTotal: String(trx.grandTotal),
                paidAmount: String(trx.paidAmount),
                changeAmount: String(trx.changeAmount),
                status: finalStatus,
                voidReason: voidReasonVal,
                voidedAt: voidedAtVal,
                voidedBy: voidedByVal,
                syncedAt: new Date()
              })
              .where(eq(schema.salesTransactions.id, effectiveTrxId));

            // Hapus baris item lama agar tersinkronisasi bersih dengan baris item terbaru
            await db
              .delete(schema.salesTransactionItems)
              .where(eq(schema.salesTransactionItems.transactionId, effectiveTrxId));
          } else {
            // Insert baru
            await db.insert(schema.salesTransactions).values({
              id: effectiveTrxId,
              tenantId,
              branchId: payload.branchId,
              cashierShiftId: validShiftId,
              invoiceNo: trx.invoiceNo,
              cashierUserId: validCashierUserId,
              customerType: normalizedCustomerType,
              customerId: validCustomerId,
              patientName: trx.patientName,
              doctorName: trx.doctorName,
              deliveryAddress: trx.deliveryAddress || null,
              deliveryPhone: trx.deliveryPhone || null,
              notes: trx.notes || null,
              paymentMethod: normalizedPaymentMethod,
              subtotal: String(trx.subtotal),
              discountPercent: String(trx.discountPercent),
              discountAmount: String(trx.discountAmount),
              taxPercent: String(trx.taxPercent),
              taxAmount: String(trx.taxAmount),
              tuslahAmount: String(trx.tuslahAmount),
              embalaseAmount: String(trx.embalaseAmount),
              shippingCost: String(trx.shippingCost || 0),
              shippingCourier: trx.shippingCourier || null,
              serviceFee: String(trx.serviceFee || 0),
              serviceFeeNote: trx.serviceFeeNote || null,
              grandTotal: String(trx.grandTotal),
              paidAmount: String(trx.paidAmount),
              changeAmount: String(trx.changeAmount),
              status: finalStatus,
              voidReason: voidReasonVal,
              voidedAt: voidedAtVal,
              voidedBy: voidedByVal,
              createdAt: new Date(trx.createdAt),
              syncedAt: new Date()
            });
          }

          // Helper internal: pastikan produk anchor sistem SYS-JASA (isActive: false, productType: SERVICE) tersedia untuk item jasa virtual
          let cachedServiceAnchorId: string | null = null;
          const resolveServiceAnchorProductId = async (): Promise<string> => {
            if (cachedServiceAnchorId) return cachedServiceAnchorId;
            const [existingAnchor] = await db
              .select({ id: schema.products.id })
              .from(schema.products)
              .where(
                and(
                  eq(schema.products.tenantId, tenantId),
                  eq(schema.products.sku, "SYS-JASA")
                )
              )
              .limit(1);
            if (existingAnchor) {
              cachedServiceAnchorId = existingAnchor.id;
              return existingAnchor.id;
            }
            const newId = crypto.randomUUID();
            await db.insert(schema.products).values({
              id: newId,
              tenantId,
              sku: "SYS-JASA",
              name: "Biaya Jasa & Tindakan Klinik",
              drugClass: "BEBAS",
              baseUnit: "TINDAKAN",
              productType: "SERVICE",
              isActive: false
            });
            cachedServiceAnchorId = newId;
            return newId;
          };

          // Insert items
          let lineNo = 1;
          for (const item of trx.items) {
            const isVirtualServiceItem = Boolean(
              item.isService ||
              item.sku === "SYS-JASA" ||
              String(item.productId || "").startsWith("srv-") ||
              String(item.productId || "").startsWith("service-") ||
              String(item.batchId || "").startsWith("service-")
            );

            let validBatchId: string | null = !isVirtualServiceItem && isValidUuid(item.batchId) ? item.batchId : null;
            if (validBatchId) {
              try {
                const batchRec = await db
                  .select({ id: schema.productBatches.id })
                  .from(schema.productBatches)
                  .where(eq(schema.productBatches.id, validBatchId))
                  .limit(1);
                if (batchRec.length === 0) validBatchId = null;
              } catch (_) {
                validBatchId = null;
              }
            }

            // Validasi & Sanitasi Lokasi Inventaris
            let itemLocationId: string | null = null;
            if (isValidUuid(item.locationId)) {
              try {
                const locCheck = await db
                  .select({ id: schema.inventoryLocations.id })
                  .from(schema.inventoryLocations)
                  .where(eq(schema.inventoryLocations.id, item.locationId!))
                  .limit(1);
                if (locCheck.length > 0) itemLocationId = locCheck[0].id;
              } catch (_) {}
            }
            if (!itemLocationId) {
              itemLocationId = defaultLocationId;
            }

            // Validasi & Sanitasi Foreign Key Product
            let validProductId: string | null = null;
            if (isVirtualServiceItem) {
              validProductId = await resolveServiceAnchorProductId();
            } else if (isValidUuid(item.productId)) {
              try {
                const prodRec = await db
                  .select({ id: schema.products.id })
                  .from(schema.products)
                  .where(eq(schema.products.id, item.productId))
                  .limit(1);
                if (prodRec.length > 0) validProductId = prodRec[0].id;
              } catch (_) {}
            }
            if (!validProductId) {
              try {
                const fallbackProd = await db
                  .select({ id: schema.products.id })
                  .from(schema.products)
                  .limit(1);
                if (fallbackProd.length > 0) validProductId = fallbackProd[0].id;
              } catch (_) {}
            }
            if (!validProductId) {
              console.warn(`[PosService] Skip item without valid product ID:`, item);
              continue;
            }

            // Resolusi Produk lebih awal agar bisa melakukan FEFO fallback saat client mengirim batchId null
            const isVoided = Boolean(item.isVoided || Number(item.qty || 0) <= 0);
            if (!isVoided && !isVirtualServiceItem && validProductId) {
              syncedProductIds.add(validProductId);
            }
            const [prodRec] = validProductId
              ? await db
                  .select({ productType: schema.products.productType, name: schema.products.name })
                  .from(schema.products)
                  .where(eq(schema.products.id, validProductId))
                  .limit(1)
              : [];

            // Jika client mengirim tanpa batchId (mis. PENDING-RECON / null) padahal saldo batch fisik di cabang > 0,
            // alokasikan batch FEFO terlebih dahulu agar tidak terjadi potongan (unbatched) diam-diam.
            let preallocatedFefoBatchId: string | null = null;
            if (
              !validBatchId &&
              !isVoided &&
              !isVirtualServiceItem &&
              Number(item.qtyBase || 0) > 0 &&
              finalStatus === "COMPLETED" &&
              prodRec?.productType !== "SERVICE" &&
              prodRec?.productType !== "BUNDLE" &&
              itemLocationId
            ) {
              const [firstFefo] = await db
                .select({ batchId: schema.branchBatchStocks.batchId })
                .from(schema.branchBatchStocks)
                .innerJoin(schema.productBatches, eq(schema.branchBatchStocks.batchId, schema.productBatches.id))
                .where(
                  and(
                    eq(schema.branchBatchStocks.branchId, payload.branchId),
                    eq(schema.branchBatchStocks.productId, validProductId),
                    eq(schema.branchBatchStocks.locationId, itemLocationId),
                    gt(schema.branchBatchStocks.qtyBase, "0")
                  )
                )
                .orderBy(schema.productBatches.expiredDate)
                .limit(1);
              if (firstFefo?.batchId) {
                preallocatedFefoBatchId = firstFefo.batchId;
              }
            }

            const recordedBatchId = validBatchId || preallocatedFefoBatchId;
            const validItemId = isValidUuid(item.id)
              ? item.id
              : crypto.randomUUID();

            const effectiveDosageRules = isVirtualServiceItem
              ? (item.dosageRules && item.dosageRules.startsWith("[JASA]")
                  ? item.dosageRules
                  : `[JASA] ${item.productName || "Biaya Jasa & Tindakan"}${item.dosageRules ? ` - ${item.dosageRules}` : ""}`)
              : (item.dosageRules || null);

            await db.insert(schema.salesTransactionItems).values({
              id: validItemId,
              transactionId: effectiveTrxId,
              productId: validProductId,
              lineNo: lineNo++,
              batchId: recordedBatchId,
              locationId: itemLocationId,
              unitName: item.unitName || (isVirtualServiceItem ? "Tindakan" : "TABLET"),
              conversionFactor: String(item.conversionFactor || 1),
              qty: String(item.qty || 0),
              qtyBase: String(item.qtyBase || 0),
              unitPrice: String(item.unitPrice || 0),
              discountPercent: String(item.discountPercent || 0),
              discountAmount: String(item.discountAmount || 0),
              subtotal: String(item.subtotal || 0),
              dosageRules: effectiveDosageRules,
              isVoided,
              originalQty: item.originalQty ? String(item.originalQty) : null,
              voidReason: item.voidReason || null
            });

            // 3. Stock Deductions & Deficit Oversell Handling (Hanya jika status COMPLETED, bukan item void, dan bukan item jasa virtual)
            if (!isVoided && !isVirtualServiceItem && Number(item.qty || 0) > 0 && finalStatus === "COMPLETED") {

              if (prodRec?.productType === "SERVICE") {
                // Layanan Jasa / Ongkir: tidak ada pengurangan stok fisik
              } else if (prodRec?.productType === "BUNDLE") {
                const bundleComponents = await db
                  .select()
                  .from(schema.productBundleItems)
                  .where(eq(schema.productBundleItems.bundleProductId, validProductId));

                for (const bc of bundleComponents) {
                  syncedProductIds.add(bc.componentProductId);
                  const compRequiredQtyBase = Number(bc.quantity) * Number(item.qtyBase || item.qty || 1);
                  if (compRequiredQtyBase <= 0) continue;

                  // FEFO Batches deduction
                  const compBatches = await db
                    .select({
                      batchId: schema.branchBatchStocks.batchId,
                      locationId: schema.branchBatchStocks.locationId,
                      qtyBase: schema.branchBatchStocks.qtyBase
                    })
                    .from(schema.branchBatchStocks)
                    .innerJoin(schema.productBatches, eq(schema.branchBatchStocks.batchId, schema.productBatches.id))
                    .where(
                      and(
                        eq(schema.branchBatchStocks.branchId, payload.branchId),
                        eq(schema.branchBatchStocks.productId, bc.componentProductId),
                        itemLocationId ? eq(schema.branchBatchStocks.locationId, itemLocationId) : sql`true`,
                        gt(schema.branchBatchStocks.qtyBase, "0")
                      )
                    )
                    .orderBy(schema.productBatches.expiredDate);

                  let remainingToDeduct = compRequiredQtyBase;
                  for (const b of compBatches) {
                    if (remainingToDeduct <= 0) break;
                    const availableInBatch = Number(b.qtyBase);
                    const take = Math.min(availableInBatch, remainingToDeduct);
                    const newBatchQty = availableInBatch - take;

                    await db
                      .update(schema.branchBatchStocks)
                      .set({ qtyBase: String(newBatchQty), updatedAt: new Date() })
                      .where(
                        and(
                          eq(schema.branchBatchStocks.branchId, payload.branchId),
                          eq(schema.branchBatchStocks.productId, bc.componentProductId),
                          eq(schema.branchBatchStocks.batchId, b.batchId),
                          eq(schema.branchBatchStocks.locationId, b.locationId)
                        )
                      );

                    remainingToDeduct -= take;
                  }

                  // Update branchStocks for component product
                  await db
                    .update(schema.branchStocks)
                    .set({
                      totalQtyBase: sql`${schema.branchStocks.totalQtyBase} - ${compRequiredQtyBase}`,
                      updatedAt: new Date()
                    })
                    .where(
                      and(
                        eq(schema.branchStocks.branchId, payload.branchId),
                        eq(schema.branchStocks.productId, bc.componentProductId),
                        itemLocationId ? eq(schema.branchStocks.locationId, itemLocationId) : sql`true`
                      )
                    );

                  // Audit trail for bundle component in stockLedger
                  await db.insert(schema.stockLedger).values({
                    tenantId,
                    branchId: payload.branchId,
                    locationId: itemLocationId || defaultLocationId!,
                    productId: bc.componentProductId,
                    batchId: compBatches[0]?.batchId || null,
                    mutationType: "POS_SALE",
                    quantityBase: String(-compRequiredQtyBase),
                    costPerUnit: "0",
                    referenceId: effectiveTrxId,
                    notes: `Penjualan paket ${trx.invoiceNo} (${prodRec?.name || "Paket"} -> komponen)`,
                    createdBy: cashierAuditUserId
                  });
                }
              } else if (validBatchId && itemLocationId) {
              const batchRecords = await db
                .select()
                .from(schema.branchBatchStocks)
                .where(
                  and(
                    eq(schema.branchBatchStocks.branchId, payload.branchId),
                    eq(schema.branchBatchStocks.productId, validProductId),
                    eq(schema.branchBatchStocks.batchId, validBatchId),
                    eq(schema.branchBatchStocks.locationId, itemLocationId)
                  )
                )
                .limit(1);

              if (batchRecords.length > 0) {
                const currentBatchStock = Number(batchRecords[0].qtyBase);
                if (item.qtyBase > currentBatchStock) {
                  // OVERSOLD / DEFICIT SCENARIO
                  const deficitQty = item.qtyBase - currentBatchStock;

                  // Set batch to 0
                  await db
                    .update(schema.branchBatchStocks)
                    .set({ qtyBase: "0", updatedAt: new Date() })
                    .where(
                      and(
                        eq(schema.branchBatchStocks.branchId, payload.branchId),
                        eq(schema.branchBatchStocks.productId, validProductId),
                        eq(schema.branchBatchStocks.batchId, validBatchId),
                        eq(schema.branchBatchStocks.locationId, itemLocationId)
                      )
                    );

                  // Update branch stock unbatchedQtyBase
                  await db
                    .update(schema.branchStocks)
                    .set({
                      totalQtyBase: sql`${schema.branchStocks.totalQtyBase} - ${item.qtyBase}`,
                      unbatchedQtyBase: sql`${schema.branchStocks.unbatchedQtyBase} + ${deficitQty}`,
                      updatedAt: new Date()
                    })
                    .where(
                      and(
                        eq(schema.branchStocks.branchId, payload.branchId),
                        eq(schema.branchStocks.productId, validProductId),
                        eq(schema.branchStocks.locationId, itemLocationId)
                      )
                    );

                  // Write DEFICIT_OVERSELL audit trail to stock_ledger
                  await db.insert(schema.stockLedger).values({
                    tenantId,
                    branchId: payload.branchId,
                    locationId: itemLocationId,
                    productId: validProductId,
                    batchId: validBatchId,
                    mutationType: "DEFICIT_OVERSELL",
                    quantityBase: String(-deficitQty),
                    costPerUnit: "0",
                    referenceId: effectiveTrxId,
                    notes: `Oversell offline: deficit ${deficitQty} base units pada transaksi ${trx.invoiceNo}`,
                    createdBy: cashierAuditUserId
                  });

                  inventoryAlerts.push({
                    productId: validProductId,
                    locationId: itemLocationId,
                    batchId: validBatchId,
                    remainingStock: 0,
                    isDeficit: true,
                    message: `Defisit stok offline: batch ${validBatchId} terpotong habis, selisih ${deficitQty} tercatat untuk audit APA.`
                  });
                } else {
                  // NORMAL DEDUCTION
                  const newQty = currentBatchStock - item.qtyBase;
                  await db
                    .update(schema.branchBatchStocks)
                    .set({ qtyBase: String(newQty), updatedAt: new Date() })
                    .where(
                      and(
                        eq(schema.branchBatchStocks.branchId, payload.branchId),
                        eq(schema.branchBatchStocks.productId, validProductId),
                        eq(schema.branchBatchStocks.batchId, validBatchId),
                        eq(schema.branchBatchStocks.locationId, itemLocationId)
                      )
                    );

                  await db
                    .update(schema.branchStocks)
                    .set({
                      totalQtyBase: sql`${schema.branchStocks.totalQtyBase} - ${item.qtyBase}`,
                      updatedAt: new Date()
                    })
                    .where(
                      and(
                        eq(schema.branchStocks.branchId, payload.branchId),
                        eq(schema.branchStocks.productId, validProductId),
                        eq(schema.branchStocks.locationId, itemLocationId)
                      )
                    );

                  // Audit trail POS_SALE
                  await db.insert(schema.stockLedger).values({
                    tenantId,
                    branchId: payload.branchId,
                    locationId: itemLocationId,
                    productId: validProductId,
                    batchId: validBatchId,
                    mutationType: "POS_SALE",
                    quantityBase: String(-item.qtyBase),
                    costPerUnit: "0",
                    referenceId: effectiveTrxId,
                    notes: `Penjualan POS nota ${trx.invoiceNo}`,
                    createdBy: cashierAuditUserId
                  });
                }
              }
            } else if (itemLocationId) {
              // Item tanpa batchId spesifik: alokasikan FEFO batch fisik yang masih ada qtyBase > 0 terlebih dahulu;
              // hanya sisa kekurangan (stok 0 / melebihi batch) yang dicatat sebagai unbatchedQtyBase + DEFICIT_OVERSELL.
              const requiredQtyBase = Number(item.qtyBase || 0);
              let remainingToDeduct = requiredQtyBase;

              const availableFefoBatches = await db
                .select({
                  id: schema.branchBatchStocks.id,
                  batchId: schema.branchBatchStocks.batchId,
                  qtyBase: schema.branchBatchStocks.qtyBase
                })
                .from(schema.branchBatchStocks)
                .innerJoin(schema.productBatches, eq(schema.branchBatchStocks.batchId, schema.productBatches.id))
                .where(
                  and(
                    eq(schema.branchBatchStocks.branchId, payload.branchId),
                    eq(schema.branchBatchStocks.productId, validProductId),
                    eq(schema.branchBatchStocks.locationId, itemLocationId),
                    gt(schema.branchBatchStocks.qtyBase, "0")
                  )
                )
                .orderBy(schema.productBatches.expiredDate);

              for (const fb of availableFefoBatches) {
                if (remainingToDeduct <= 0) break;
                const avail = Number(fb.qtyBase || 0);
                if (avail <= 0) continue;
                const take = Math.min(avail, remainingToDeduct);

                await db
                  .update(schema.branchBatchStocks)
                  .set({ qtyBase: String(avail - take), updatedAt: new Date() })
                  .where(eq(schema.branchBatchStocks.id, fb.id));

                await db
                  .update(schema.branchStocks)
                  .set({
                    totalQtyBase: sql`${schema.branchStocks.totalQtyBase} - ${take}`,
                    updatedAt: new Date()
                  })
                  .where(
                    and(
                      eq(schema.branchStocks.branchId, payload.branchId),
                      eq(schema.branchStocks.productId, validProductId),
                      eq(schema.branchStocks.locationId, itemLocationId)
                    )
                  );

                await db.insert(schema.stockLedger).values({
                  tenantId,
                  branchId: payload.branchId,
                  locationId: itemLocationId,
                  productId: validProductId,
                  batchId: fb.batchId,
                  mutationType: "POS_SALE",
                  quantityBase: String(-take),
                  costPerUnit: "0",
                  referenceId: effectiveTrxId,
                  notes: `Penjualan POS nota ${trx.invoiceNo}`,
                  createdBy: cashierAuditUserId
                });

                remainingToDeduct -= take;
              }

              if (remainingToDeduct > 0) {
                const [existingBranchStock] = await db
                  .select({ id: schema.branchStocks.id, totalQtyBase: schema.branchStocks.totalQtyBase })
                  .from(schema.branchStocks)
                  .where(
                    and(
                      eq(schema.branchStocks.branchId, payload.branchId),
                      eq(schema.branchStocks.productId, validProductId),
                      eq(schema.branchStocks.locationId, itemLocationId)
                    )
                  )
                  .limit(1);

                if (existingBranchStock) {
                  await db
                    .update(schema.branchStocks)
                    .set({
                      totalQtyBase: sql`${schema.branchStocks.totalQtyBase} - ${remainingToDeduct}`,
                      unbatchedQtyBase: sql`${schema.branchStocks.unbatchedQtyBase} + ${remainingToDeduct}`,
                      updatedAt: new Date()
                    })
                    .where(eq(schema.branchStocks.id, existingBranchStock.id));
                } else {
                  await db.insert(schema.branchStocks).values({
                    tenantId,
                    branchId: payload.branchId,
                    locationId: itemLocationId,
                    productId: validProductId,
                    totalQtyBase: String(-remainingToDeduct),
                    unbatchedQtyBase: String(remainingToDeduct),
                    updatedAt: new Date()
                  });
                }

                const noteText =
                  item.batchId === "PENDING-RECON"
                    ? `Stok minus (perlu rekonsiliasi): penjualan saat stok 0 nota ${trx.invoiceNo}`
                    : `Defisit stok kasir: penjualan nota ${trx.invoiceNo} melebihi saldo batch`;

                await db.insert(schema.stockLedger).values({
                  tenantId,
                  branchId: payload.branchId,
                  locationId: itemLocationId,
                  productId: validProductId,
                  batchId: null,
                  mutationType: "DEFICIT_OVERSELL",
                  quantityBase: String(-remainingToDeduct),
                  costPerUnit: "0",
                  referenceId: effectiveTrxId,
                  notes: noteText,
                  createdBy: cashierAuditUserId
                });

                inventoryAlerts.push({
                  productId: validProductId,
                  locationId: itemLocationId,
                  batchId: null,
                  remainingStock: 0,
                  isDeficit: true,
                  message: `Perlu rekonsiliasi stok minus: Produk ${validProductId} terjual ${remainingToDeduct} unit tanpa batch pada nota ${trx.invoiceNo}. Selesaikan melalui Faktur, Adjust, atau Tukar Stok.`
                });
              }
            }
          }
        }

          // Sinkronisasi otomatis ke profil resep (schema.prescriptionProfiles) jika transaksi bertipe RESEP
          if (trx.customerType === "RESEP") {
            try {
              const existingProfile = await db
                .select({ id: schema.prescriptionProfiles.id })
                .from(schema.prescriptionProfiles)
                .where(eq(schema.prescriptionProfiles.transactionId, effectiveTrxId))
                .limit(1);

              if (existingProfile.length === 0) {
                await db.insert(schema.prescriptionProfiles).values({
                  tenantId,
                  transactionId: effectiveTrxId,
                  prescriptionType: "NON_RACIKAN",
                  etiketType: "PUTIH",
                  signa: trx.items?.find((i) => i.dosageRules)?.dosageRules || "3 x Sehari 1",
                  instruction: "Sesudah Makan",
                  status: finalStatus === "COMPLETED" ? "DISPENSED" : "DRAFT",
                  adminComplete: true,
                  doseVerified: true,
                  noInteraction: true,
                  notes: trx.notes || `Pelayanan Resep Kasir (Nota ${trx.invoiceNo})`,
                  updatedAt: new Date()
                });
              } else {
                await db
                  .update(schema.prescriptionProfiles)
                  .set({
                    status: finalStatus === "COMPLETED" ? "DISPENSED" : "DRAFT",
                    updatedAt: new Date()
                  })
                  .where(eq(schema.prescriptionProfiles.transactionId, effectiveTrxId));
              }
            } catch (_) {}
          }
        } catch (dbErr: any) {
          const pgCode = dbErr?.code || dbErr?.cause?.code;
          const pgConstraint = dbErr?.constraint_name || dbErr?.cause?.constraint_name || "";
          const errMsg = String(dbErr?.message || dbErr?.cause?.message || "");
          const isDuplicateSalesKey =
            pgCode === "23505" &&
            (pgConstraint === "sales_transactions_pkey" ||
              pgConstraint === "uq_sales_invoice" ||
              errMsg.includes("sales_transactions_pkey") ||
              errMsg.includes("uq_sales_invoice"));

          if (isDuplicateSalesKey) {
            duplicateCount++;
            results.push({
              clientTransactionId: trx.id,
              serverTransactionId: effectiveTrxId,
              invoiceNo: trx.invoiceNo,
              status: "ALREADY_EXISTS"
            });
            continue;
          }

          console.error("[PosService] DB write error during transaction sync:", dbErr);
          throw dbErr;
        }

        processedCount++;
        results.push({
          clientTransactionId: trx.id,
          serverTransactionId: effectiveTrxId,
          invoiceNo: trx.invoiceNo,
          status: "SYNCED"
        });
      } catch (err: any) {
        failedCount++;
        results.push({
          clientTransactionId: trx.id,
          serverTransactionId: serverTrxId,
          invoiceNo: trx.invoiceNo,
          status: "FAILED",
          errorMessage: err?.message || "Unknown synchronization failure"
        });
      }
    }

    if (processedCount > 0 && syncedProductIds.size > 0) {
      emitPosCatalogStockChange({
        tenantId,
        branchId: payload.branchId,
        productIds: Array.from(syncedProductIds),
        reason: "POS_SALE"
      });
    }

    return {
      success: failedCount === 0,
      processedCount,
      duplicateCount,
      failedCount,
      results,
      inventoryAlerts
    };
  }

  /**
   * Down-Sync Perubahan Data Delta: Mengambil data produk, stok, & batch terbaru untuk produk yang berubah
   */
  async getDeltaSync(tenantId: string, branchId: string, since?: string, productIdsCsv?: string) {
    const serverTimestamp = new Date().toISOString();

    try {
      const isUuid = (val?: string | null) =>
        Boolean(val && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val.trim()));

      let resolvedTenantId = tenantId;
      if (!isUuid(resolvedTenantId)) {
        const [t] = await db.select({ id: schema.tenants.id }).from(schema.tenants).limit(1);
        if (t) resolvedTenantId = t.id;
      }

      let targetBranchId = branchId;
      if (!isUuid(targetBranchId)) {
        const [b] = await db
          .select({ id: schema.branches.id })
          .from(schema.branches)
          .where(eq(schema.branches.tenantId, resolvedTenantId))
          .limit(1);
        if (b) targetBranchId = b.id;
      }

      const explicitIds = Array.from(
        new Set(
          String(productIdsCsv || "")
            .split(",")
            .map((s) => s.trim())
            .filter((s) => isUuid(s))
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
                eq(schema.branchStocks.branchId, targetBranchId),
                gt(schema.branchStocks.updatedAt, sinceDate)
              )
            ),
          db
            .select({ productId: schema.branchBatchStocks.productId })
            .from(schema.branchBatchStocks)
            .where(
              and(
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
        units: this.formatProductUnits(unitsByProdId.get(p.id) || [], false)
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
          .where(inArray(schema.productBundleItems.bundleProductId, bundleIds));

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
                    eq(schema.branchStocks.branchId, targetBranchId),
                    inArray(schema.branchStocks.productId, compIds)
                  )
                )
            : [];
        const [defaultLoc] = await db
          .select({ id: schema.inventoryLocations.id })
          .from(schema.inventoryLocations)
          .where(eq(schema.inventoryLocations.branchId, targetBranchId))
          .limit(1);

        const compQtyMap = new Map<string, number>();
        for (const cs of compStocks) {
          compQtyMap.set(cs.productId, (compQtyMap.get(cs.productId) || 0) + Number(cs.totalQtyBase || 0));
        }

        const locId = defaultLoc?.id || targetBranchId;
        for (const bp of activeBundles) {
          const items = allBundleItems.filter((bi) => bi.bundleProductId === bp.id);
          let avail = items.length > 0 ? Infinity : 0;
          for (const bi of items) {
            const reqQty = Number(bi.quantity) || 1;
            const cur = compQtyMap.get(bi.componentProductId) || 0;
            const poss = reqQty > 0 ? Math.floor(cur / reqQty) : 0;
            if (poss < avail) avail = poss;
          }
          if (avail === Infinity) avail = 0;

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

  /**
   * Mengambil Shift Kasir Aktif & Rekap Penjualan Shift Tersebut
   */
  async getActiveShift(tenantId: string, branchId: string) {
    try {
      const isUuid = (val?: string | null) =>
        Boolean(val && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val?.trim() || ""));

      let targetBranch = branchId;
      if (!isUuid(targetBranch)) {
        const [b] = await db.select({ id: schema.branches.id }).from(schema.branches).limit(1);
        if (b) targetBranch = b.id;
      }

      const shiftConditions = [
        eq(schema.cashierShifts.branchId, targetBranch),
        eq(schema.cashierShifts.isOpen, true)
      ];
      if (tenantId && isUuid(tenantId) && !tenantId.startsWith("01931818-8000")) {
        shiftConditions.push(eq(schema.cashierShifts.tenantId, tenantId));
      }

      const shiftRows = await db
        .select()
        .from(schema.cashierShifts)
        .where(and(...shiftConditions))
        .limit(1);

      if (shiftRows.length === 0) {
        // Ambil 1 shift terakhir yang baru ditutup untuk referensi modal estafet kasir
        let lastClosedShift = null;
        try {
          const [lastClosed] = await db
            .select({
              id: schema.cashierShifts.id,
              shiftNumber: schema.cashierShifts.shiftNumber,
              endTime: schema.cashierShifts.endTime,
              actualCash: schema.cashierShifts.actualCash,
              expectedCash: schema.cashierShifts.expectedCash,
              notes: schema.cashierShifts.notes,
              userName: schema.users.fullName
            })
            .from(schema.cashierShifts)
            .leftJoin(schema.users, eq(schema.cashierShifts.userId, schema.users.id))
            .where(
              and(
                eq(schema.cashierShifts.branchId, targetBranch),
                eq(schema.cashierShifts.isOpen, false)
              )
            )
            .orderBy(desc(schema.cashierShifts.endTime))
            .limit(1);
          if (lastClosed) lastClosedShift = lastClosed;
        } catch (_) {}

        return {
          success: true,
          shift: null,
          lastClosedShift
        };
      }

      const shift = shiftRows[0];

      // Ambil seluruh penjualan pada shift ini untuk rekonsiliasi kas laci
      const sales = await db
        .select({
          paymentMethod: schema.salesTransactions.paymentMethod,
          grandTotal: schema.salesTransactions.grandTotal,
          paidAmount: schema.salesTransactions.paidAmount,
          changeAmount: schema.salesTransactions.changeAmount
        })
        .from(schema.salesTransactions)
        .where(
          or(
            eq(schema.salesTransactions.cashierShiftId, shift.id),
            and(
              eq(schema.salesTransactions.branchId, shift.branchId),
              gte(schema.salesTransactions.createdAt, shift.startTime)
            )
          )
        );

      let cashSales = 0;
      let nonCashSales = 0;
      let qrisSales = 0;

      for (const s of sales) {
        const netCash = Math.max(0, Number(s.paidAmount) - Number(s.changeAmount));
        const total = Number(s.grandTotal);

        if (s.paymentMethod === "CASH") {
          cashSales += netCash > 0 ? netCash : total;
        } else if (s.paymentMethod === "TEMPO") {
          // Uang muka (DP tunai) masuk ke kas laci, sisa piutang ke non-cash
          if (netCash > 0) {
            cashSales += netCash;
          }
          const remainingDebt = Math.max(0, total - netCash);
          if (remainingDebt > 0) {
            nonCashSales += remainingDebt;
          }
        } else {
          nonCashSales += total;
          if (s.paymentMethod === "QRIS") {
            qrisSales += total;
          }
        }
      }

      // Ambil refund tunai dari customer_returns selama shift ini
      const [refundsAgg] = await db
        .select({
          totalCashRefunds: sql<number>`COALESCE(SUM(${schema.customerReturns.refundAmount}), 0)::numeric`
        })
        .from(schema.customerReturns)
        .where(
          and(
            eq(schema.customerReturns.branchId, shift.branchId),
            eq(schema.customerReturns.compensationType, "REFUND_TUNAI"),
            eq(schema.customerReturns.status, "APPROVED"),
            or(
              eq(schema.customerReturns.cashierShiftId, shift.id),
              gte(schema.customerReturns.createdAt, shift.startTime)
            )
          )
        );

      // Ambil mutasi kas laci kasir (KAS_LACI) selama shift ini
      const [mutationsAgg] = await db
        .select({
          cashIn: sql<number>`COALESCE(SUM(CASE WHEN ${schema.cashMutations.type} = 'IN' THEN ${schema.cashMutations.amount} ELSE 0 END), 0)::numeric`,
          cashOut: sql<number>`COALESCE(SUM(CASE WHEN ${schema.cashMutations.type} = 'OUT' THEN ${schema.cashMutations.amount} ELSE 0 END), 0)::numeric`
        })
        .from(schema.cashMutations)
        .where(
          and(
            eq(schema.cashMutations.branchId, shift.branchId),
            eq(schema.cashMutations.account, "KAS_LACI"),
            sql`${schema.cashMutations.category} != 'RETUR_PENJUALAN'`,
            gte(schema.cashMutations.transactionDate, shift.startTime)
          )
        );

      const drawerMutIn = Number(mutationsAgg?.cashIn || 0);
      const drawerMutOut = Number(mutationsAgg?.cashOut || 0);
      const cashRefunds = Number(refundsAgg?.totalCashRefunds || 0);
      const initialCash = Number(shift.initialCash);
      const reconciliation = calculateCashierShiftReconciliation({
        initialCash,
        cashSales,
        actualCash: 0,
        cashRefunds,
        pettyCashIn: drawerMutIn,
        pettyCashOut: drawerMutOut
      });
      const expectedCash = reconciliation.expectedCash;
      const totalSales = cashSales + nonCashSales;

      const shiftName = resolveShiftName(shift.shiftNumber, shift.notes, shift.shiftName);

      return {
        success: true,
        shift: {
          id: shift.id,
          branchId: shift.branchId,
          branchShiftId: shift.branchShiftId || undefined,
          userId: shift.userId,
          shiftNumber: shift.shiftNumber,
          shiftName,
          startTime: shift.startTime.toISOString(),
          initialCash,
          startingCash: initialCash,
          cashSales,
          currentCashSales: cashSales,
          qrisSales,
          nonCashSales,
          currentNonCashSales: nonCashSales,
          totalSales,
          currentTotalSales: totalSales,
          cashRefunds,
          currentCashRefunds: cashRefunds,
          pettyCashOut: drawerMutOut,
          pettyCashIn: drawerMutIn,
          expectedCash,
          isOpen: shift.isOpen,
          notes: shift.notes
        }
      };
    } catch (err: any) {
      console.error("[PosService] getActiveShift error:", err);
      return { success: false, error: err?.message, shift: null };
    }
  }

  /**
   * Buka Shift Kasir Baru
   */
  async openShift(
    tenantId: string,
    branchId: string,
    userId: string,
    initialCash: number,
    shiftNumber = 1,
    notes?: string,
    branchShiftId?: string,
    shiftNameInput?: string
  ) {
    try {
      // Cek apakah sudah ada shift yang sedang terbuka di cabang ini
      const existing = await db
        .select()
        .from(schema.cashierShifts)
        .where(
          and(
            eq(schema.cashierShifts.tenantId, tenantId),
            eq(schema.cashierShifts.branchId, branchId),
            eq(schema.cashierShifts.isOpen, true)
          )
        )
        .limit(1);

      if (existing.length > 0) {
        const shift = existing[0];
        const shiftName = resolveShiftName(shift.shiftNumber, shift.notes, shift.shiftName);
        return {
          success: true,
          message: "Shift aktif sudah dibuka sebelumnya",
          shift: {
            id: shift.id,
            branchId: shift.branchId,
            branchShiftId: shift.branchShiftId || undefined,
            userId: shift.userId,
            shiftNumber: shift.shiftNumber,
            shiftName,
            startTime: shift.startTime.toISOString(),
            initialCash: Number(shift.initialCash),
            startingCash: Number(shift.initialCash),
            isOpen: shift.isOpen
          }
        };
      }

      // Wajib memilih jadwal shift aktif yang terdaftar pada cabang ini
      const activeBranchShifts = await branchShiftService.listByBranch(branchId, true);
      if (activeBranchShifts.length === 0) {
        return {
          success: false,
          error:
            "Cabang ini belum memiliki jadwal shift aktif. Silakan atur jadwal shift di Pengaturan → Daftar Cabang terlebih dahulu."
        };
      }

      const trimmedBranchShiftId = (branchShiftId || "").trim();
      if (!trimmedBranchShiftId) {
        return {
          success: false,
          error: "Silakan pilih jadwal shift cabang terlebih dahulu."
        };
      }

      const matchedShift = activeBranchShifts.find((s) => s.id === trimmedBranchShiftId);
      if (!matchedShift) {
        return {
          success: false,
          error: "Jadwal shift yang dipilih tidak valid atau sudah tidak aktif di cabang ini."
        };
      }

      const resolvedLabel = (shiftNameInput || "").trim() || formatBranchShiftLabel(matchedShift);
      const resolvedShiftNumber = matchedShift.sortOrder || shiftNumber || 1;

      const [newShift] = await db
        .insert(schema.cashierShifts)
        .values({
          tenantId,
          branchId,
          branchShiftId: matchedShift.id,
          shiftName: resolvedLabel,
          userId,
          shiftNumber: resolvedShiftNumber,
          initialCash: String(initialCash),
          expectedCash: String(initialCash),
          actualCash: "0",
          cashDifference: "0",
          totalNonCash: "0",
          totalSales: "0",
          notes: notes || null,
          isOpen: true
        })
        .returning();

      const shiftName = resolveShiftName(newShift.shiftNumber, newShift.notes, newShift.shiftName);

      return {
        success: true,
        shift: {
          id: newShift.id,
          branchId: newShift.branchId,
          branchShiftId: newShift.branchShiftId || undefined,
          userId: newShift.userId,
          shiftNumber: newShift.shiftNumber,
          shiftName,
          startTime: newShift.startTime.toISOString(),
          initialCash: Number(newShift.initialCash),
          startingCash: Number(newShift.initialCash),
          isOpen: newShift.isOpen,
          notes: newShift.notes
        }
      };
    } catch (err: any) {
      console.error("[PosService] openShift error:", err);
      return { success: false, error: err?.message };
    }
  }

  /**
   * Tutup Shift Kasir & Rekonsiliasi Kas Laci
   */
  async closeShift(
    tenantId: string,
    shiftId: string,
    actualCash: number,
    notes?: string
  ) {
    try {
      const shiftRows = await db
        .select()
        .from(schema.cashierShifts)
        .where(
          and(
            eq(schema.cashierShifts.id, shiftId),
            eq(schema.cashierShifts.tenantId, tenantId)
          )
        )
        .limit(1);

      if (shiftRows.length === 0) {
        return { success: false, error: "Shift tidak ditemukan" };
      }

      const shift = shiftRows[0];

      // Ambil transaksi penjualan pada shift ini
      const sales = await db
        .select({
          paymentMethod: schema.salesTransactions.paymentMethod,
          grandTotal: schema.salesTransactions.grandTotal,
          paidAmount: schema.salesTransactions.paidAmount,
          changeAmount: schema.salesTransactions.changeAmount
        })
        .from(schema.salesTransactions)
        .where(
          or(
            eq(schema.salesTransactions.cashierShiftId, shift.id),
            and(
              eq(schema.salesTransactions.branchId, shift.branchId),
              gte(schema.salesTransactions.createdAt, shift.startTime)
            )
          )
        );

      let cashSales = 0;
      let nonCashSales = 0;

      for (const s of sales) {
        const netCash = Math.max(0, Number(s.paidAmount) - Number(s.changeAmount));
        const total = Number(s.grandTotal);
        if (s.paymentMethod === "CASH") {
          cashSales += netCash > 0 ? netCash : total;
        } else if (s.paymentMethod === "TEMPO") {
          // Uang muka (DP tunai) masuk ke kas laci, sisa piutang ke non-cash
          if (netCash > 0) {
            cashSales += netCash;
          }
          const remainingDebt = Math.max(0, total - netCash);
          if (remainingDebt > 0) {
            nonCashSales += remainingDebt;
          }
        } else {
          nonCashSales += total;
        }
      }

      // Ambil refund tunai dari customer_returns selama shift ini
      const [refundsAgg] = await db
        .select({
          totalCashRefunds: sql<number>`COALESCE(SUM(${schema.customerReturns.refundAmount}), 0)::numeric`
        })
        .from(schema.customerReturns)
        .where(
          and(
            eq(schema.customerReturns.branchId, shift.branchId),
            eq(schema.customerReturns.compensationType, "REFUND_TUNAI"),
            eq(schema.customerReturns.status, "APPROVED"),
            or(
              eq(schema.customerReturns.cashierShiftId, shift.id),
              gte(schema.customerReturns.createdAt, shift.startTime)
            )
          )
        );

      // Ambil mutasi kas laci kasir (KAS_LACI) selama shift ini
      const [mutationsAgg] = await db
        .select({
          cashIn: sql<number>`COALESCE(SUM(CASE WHEN ${schema.cashMutations.type} = 'IN' THEN ${schema.cashMutations.amount} ELSE 0 END), 0)::numeric`,
          cashOut: sql<number>`COALESCE(SUM(CASE WHEN ${schema.cashMutations.type} = 'OUT' THEN ${schema.cashMutations.amount} ELSE 0 END), 0)::numeric`
        })
        .from(schema.cashMutations)
        .where(
          and(
            eq(schema.cashMutations.branchId, shift.branchId),
            eq(schema.cashMutations.account, "KAS_LACI"),
            sql`${schema.cashMutations.category} != 'RETUR_PENJUALAN'`,
            gte(schema.cashMutations.transactionDate, shift.startTime)
          )
        );

      const drawerMutIn = Number(mutationsAgg?.cashIn || 0);
      const drawerMutOut = Number(mutationsAgg?.cashOut || 0);
      const cashRefunds = Number(refundsAgg?.totalCashRefunds || 0);
      const initialCash = Number(shift.initialCash);
      const reconciliation = calculateCashierShiftReconciliation({
        initialCash,
        cashSales,
        actualCash,
        cashRefunds,
        pettyCashIn: drawerMutIn,
        pettyCashOut: drawerMutOut
      });
      const expectedCash = reconciliation.expectedCash;
      const cashDifference = reconciliation.cashDifference;
      const totalSales = cashSales + nonCashSales;
      const endTime = new Date();

      await db
        .update(schema.cashierShifts)
        .set({
          endTime,
          expectedCash: String(expectedCash),
          actualCash: String(actualCash),
          cashDifference: String(cashDifference),
          totalNonCash: String(nonCashSales),
          totalSales: String(totalSales),
          notes: notes || shift.notes,
          isOpen: false
        })
        .where(eq(schema.cashierShifts.id, shift.id));

      return {
        success: true,
        summary: {
          shiftId: shift.id,
          startTime: shift.startTime.toISOString(),
          endTime: endTime.toISOString(),
          initialCash,
          cashSales,
          nonCashSales,
          totalSales,
          expectedCash,
          actualCash,
          cashDifference,
          notes: notes || shift.notes
        }
      };
    } catch (err: any) {
      console.error("[PosService] closeShift error:", err);
      return { success: false, error: err?.message };
    }
  }

  /**
   * Mengambil daftar transaksi kasir yang sedang diparkir / pending di cabang ini
   */
  async getParkedTransactions(tenantId: string, branchId: string) {
    try {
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
   * Hapus Draft Transaksi Kasir (Clean Discard)
   */
  async deleteDraft(tenantId: string, draftId: string) {
    try {
      await db
        .delete(schema.salesTransactionItems)
        .where(eq(schema.salesTransactionItems.transactionId, draftId));
      await db
        .delete(schema.salesTransactions)
        .where(
          and(
            eq(schema.salesTransactions.id, draftId),
            eq(schema.salesTransactions.tenantId, tenantId),
            inArray(schema.salesTransactions.status, ["DRAFT", "PARKED", "HOLD"])
          )
        );
      return { success: true, message: "Draft berhasil dihapus" };
    } catch (err: any) {
      console.error("[PosService] Failed to delete draft:", err);
      return { success: false, error: err.message };
    }
  }
}

export const posService = new PosService();
