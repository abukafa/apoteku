import { db, schema } from "@apoteku/db";
import { eq, and, gt, sql, or } from "drizzle-orm";
import type { Static } from "elysia";
import type { SyncSalesBodySchema } from "./pos.schema.js";
import { emitPosCatalogStockChange } from "./pos-realtime.js";
import {
  assertBranchBelongsToTenant,
  requireTenantId,
  resolveActorUserIdForTenant
} from "../auth/tenant-scope.js";
import { getPosBootstrap, isValidUuid } from "./pos-catalog.service.js";
import { getPosDeltaSync } from "./pos-delta.service.js";
import { closePosShift, getActivePosShift, openPosShift } from "./pos-shift.service.js";
import { deletePosDraft, getParkedPosTransactions } from "./pos-draft.service.js";

export class PosService {
  /**
   * Initial Bootstrap POS: Mengambil seluruh data awal untuk IndexedDB kasir
   */
  async getBootstrap(tenantId: string, branchId: string, includeAllUnits = false) {
    return getPosBootstrap(tenantId, branchId, includeAllUnits);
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

    const validTenantId = requireTenantId(tenantId, "syncSales");
    tenantId = validTenantId;
    await assertBranchBelongsToTenant(db, payload.branchId, tenantId);

    // Validasi shift kasir aktif milik tenant & cabang ini
    let validShiftId: string | null = isValidUuid(payload.cashierShiftId) ? payload.cashierShiftId : null;
    if (validShiftId) {
      try {
        const shiftRec = await db
          .select({ id: schema.cashierShifts.id })
          .from(schema.cashierShifts)
          .where(
            and(
              eq(schema.cashierShifts.id, validShiftId),
              eq(schema.cashierShifts.tenantId, tenantId),
              eq(schema.cashierShifts.branchId, payload.branchId)
            )
          )
          .limit(1);
        if (shiftRec.length === 0) validShiftId = null;
      } catch (_) {
        validShiftId = null;
      }
    }

    // Cari lokasi inventaris default khusus cabang/tenant ini (tanpa lintas tenant)
    let defaultLocationId: string | null = null;
    try {
      const locList = await db
        .select({ id: schema.inventoryLocations.id })
        .from(schema.inventoryLocations)
        .where(
          and(
            eq(schema.inventoryLocations.branchId, payload.branchId),
            eq(schema.inventoryLocations.tenantId, tenantId)
          )
        )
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
        }
      }
    } catch (_) {}

    for (const trx of payload.transactions) {
      const serverTrxId = isValidUuid(trx.id) ? trx.id : crypto.randomUUID();
      try {
        // 1. Idempotency & Lifecycle check terisolasi per tenantId
        let existingTrx: any[] = [];
        try {
          existingTrx = await db
            .select({
              id: schema.salesTransactions.id,
              status: schema.salesTransactions.status
            })
            .from(schema.salesTransactions)
            .where(
              and(
                eq(schema.salesTransactions.tenantId, tenantId),
                or(
                  eq(schema.salesTransactions.id, serverTrxId),
                  trx.invoiceNo
                    ? eq(schema.salesTransactions.invoiceNo, trx.invoiceNo)
                    : sql`false`
                )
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

        // Sanitasi Foreign Key Pelanggan & Kasir milik tenant aktif
        let validCustomerId: string | null = isValidUuid(trx.customerId) ? trx.customerId : null;
        if (validCustomerId) {
          try {
            const custRec = await db
              .select({ id: schema.customers.id })
              .from(schema.customers)
              .where(and(eq(schema.customers.id, validCustomerId), eq(schema.customers.tenantId, tenantId)))
              .limit(1);
            if (custRec.length === 0) validCustomerId = null;
          } catch (_) {
            validCustomerId = null;
          }
        }

        const cashierCandidate = isValidUuid(trx.cashierUserId)
          ? trx.cashierUserId
          : isValidUuid(payload.cashierUserId)
            ? payload.cashierUserId
            : null;
        const validCashierUserId =
          (await resolveActorUserIdForTenant(db, cashierCandidate, tenantId)) || crypto.randomUUID();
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
                eq(schema.productUnits.tenantId, tenantId),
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
            const [deletedTrx] = await db
              .delete(schema.salesTransactions)
              .where(
                and(
                  eq(schema.salesTransactions.id, targetCancelId),
                  eq(schema.salesTransactions.tenantId, tenantId)
                )
              )
              .returning({ id: schema.salesTransactions.id });
            if (deletedTrx) {
              await db
                .delete(schema.salesTransactionItems)
                .where(eq(schema.salesTransactionItems.transactionId, deletedTrx.id));
            }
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
          rawPayment === "QRIS" || rawPayment === "GOPAY" || rawPayment === "SHOPEEPAY" || rawPayment === "EWALLET" ? "QRIS" :
          rawPayment === "TRANSFER" || rawPayment.startsWith("VA_") ? "TRANSFER" :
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
              .where(
                and(
                  eq(schema.salesTransactions.id, effectiveTrxId),
                  eq(schema.salesTransactions.tenantId, tenantId)
                )
              );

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
                  .where(and(eq(schema.productBatches.id, validBatchId), eq(schema.productBatches.tenantId, tenantId)))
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
                  .where(and(eq(schema.inventoryLocations.id, item.locationId!), eq(schema.inventoryLocations.tenantId, tenantId)))
                  .limit(1);
                if (locCheck.length > 0) itemLocationId = locCheck[0].id;
              } catch (_) {}
            }
            if (!itemLocationId) {
              itemLocationId = defaultLocationId;
            }

            // Validasi & Sanitasi Foreign Key Product milik tenant aktif
            let validProductId: string | null = null;
            if (isVirtualServiceItem) {
              validProductId = await resolveServiceAnchorProductId();
            } else if (isValidUuid(item.productId)) {
              try {
                const prodRec = await db
                  .select({ id: schema.products.id })
                  .from(schema.products)
                  .where(and(eq(schema.products.id, item.productId), eq(schema.products.tenantId, tenantId)))
                  .limit(1);
                if (prodRec.length > 0) validProductId = prodRec[0].id;
              } catch (_) {}
            }
            if (!validProductId) {
              console.warn(`[PosService] Skip item without valid tenant product ID:`, item);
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
                  .where(
                    and(
                      eq(schema.productBundleItems.tenantId, tenantId),
                      eq(schema.productBundleItems.bundleProductId, validProductId)
                    )
                  );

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
    return getPosDeltaSync(tenantId, branchId, since, productIdsCsv);
  }

  /**
   * Mengambil Shift Kasir Aktif & Rekap Penjualan Shift Tersebut
   */
  async getActiveShift(tenantId: string, branchId: string) {
    return getActivePosShift(tenantId, branchId);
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
    return openPosShift(
      tenantId,
      branchId,
      userId,
      initialCash,
      shiftNumber,
      notes,
      branchShiftId,
      shiftNameInput
    );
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
    return closePosShift(tenantId, shiftId, actualCash, notes);
  }

  /**
   * Mengambil daftar transaksi kasir yang sedang diparkir / pending di cabang ini
   */
  async getParkedTransactions(tenantId: string, branchId: string) {
    return getParkedPosTransactions(tenantId, branchId);
  }

  /**
   * Hapus Draft Transaksi Kasir (Clean Discard)
   */
  async deleteDraft(tenantId: string, draftId: string) {
    return deletePosDraft(tenantId, draftId);
  }
}

export const posService = new PosService();
