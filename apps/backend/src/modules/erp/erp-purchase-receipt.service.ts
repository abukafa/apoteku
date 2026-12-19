import { db, schema } from "@apoteku/db";
import { and, eq, sql } from "drizzle-orm";
import { emitPosCatalogStockChange } from "../pos/pos-realtime.js";
import { applyStockInflowWithReconciliation } from "../inventory/reconciliation.service.js";
import { syncCatalogPricesFromPurchaseItem } from "./purchase-price-sync.service.js";
import {
  normalizeDirectPurchaseAccount,
  recordDirectPurchaseCashOutflow,
  resolveDirectPurchaseSupplierId
} from "./direct-purchase.service.js";
import {
  assertEntityBelongsToTenant,
  requireTenantId,
  resolveActorUserIdForTenant,
  resolveBranchInTenant
} from "../auth/tenant-scope.js";

const isUuid = (val?: string) =>
  Boolean(val && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val));

async function resolvePurchaseLocationId(tenantId: string, branchId: string, candidateLocationId?: string) {
  if (isUuid(candidateLocationId)) {
    const [ownedLoc] = await db
      .select({ id: schema.inventoryLocations.id })
      .from(schema.inventoryLocations)
      .where(
        and(
          eq(schema.inventoryLocations.id, candidateLocationId!),
          eq(schema.inventoryLocations.tenantId, tenantId),
          eq(schema.inventoryLocations.branchId, branchId)
        )
      )
      .limit(1);
    if (ownedLoc) return ownedLoc.id;
  }

  const [loc] = await db
    .select({ id: schema.inventoryLocations.id })
    .from(schema.inventoryLocations)
    .where(
      and(
        eq(schema.inventoryLocations.tenantId, tenantId),
        eq(schema.inventoryLocations.branchId, branchId),
        eq(schema.inventoryLocations.isDefault, true)
      )
    )
    .limit(1);
  if (loc) return loc.id;

  const [anyLoc] = await db
    .select({ id: schema.inventoryLocations.id })
    .from(schema.inventoryLocations)
    .where(and(eq(schema.inventoryLocations.tenantId, tenantId), eq(schema.inventoryLocations.branchId, branchId)))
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
 * Mencatat penerimaan faktur pembelian PBF / pembelian langsung secara atomik (stok, batch, rekonsiliasi defisit, HNA, PO, & kas).
 */
export async function recordPurchaseInvoiceReceipt(params: {
  tenantId?: string;
  assignedBranchId?: string | null;
  userId?: string;
  body: any;
}) {
  const { body } = params;
  const tenantId = requireTenantId(params.tenantId, "simpan faktur pembelian");
  const resolvedBranch = await resolveBranchInTenant(db, tenantId, body.branchId, params.assignedBranchId);
  const branchId = resolvedBranch.id;
  const locationId = await resolvePurchaseLocationId(tenantId, branchId, body.locationId);
  const isDirectPurchase = body.isCredit === false;

  let supplierId: string | undefined;
  if (!isDirectPurchase) {
    if (isUuid(body.supplierId)) {
      supplierId = await assertEntityBelongsToTenant(db, schema.suppliers, body.supplierId, tenantId, "Supplier PBF");
    }
    if (!supplierId && body.supplierName) {
      const [s] = await db
        .select({ id: schema.suppliers.id })
        .from(schema.suppliers)
        .where(and(eq(schema.suppliers.tenantId, tenantId), sql`${schema.suppliers.name} ILIKE ${body.supplierName}`))
        .limit(1);
      if (s) supplierId = s.id;
    }
    if (!supplierId) {
      const [anySup] = await db
        .select({ id: schema.suppliers.id })
        .from(schema.suppliers)
        .where(eq(schema.suppliers.tenantId, tenantId))
        .limit(1);
      if (!anySup) throw new Error("Master distributor/supplier belum tersedia pada tenant ini.");
      supplierId = anySup.id;
    }
  }

  const receivedByCandidate = isUuid(body.receivedBy) ? body.receivedBy : isUuid(params.userId) ? params.userId : undefined;
  const receivedBy = (await resolveActorUserIdForTenant(db, receivedByCandidate, tenantId)) || crypto.randomUUID();

  let operatorName = String(body.operatorName || "").trim();
  if (!operatorName) {
    const [u] = await db
      .select({ fullName: schema.users.fullName })
      .from(schema.users)
      .where(eq(schema.users.id, receivedBy))
      .limit(1);
    operatorName = u?.fullName || "Petugas Gudang";
  }

  const invoiceId = crypto.randomUUID();
  const invoiceNumber = (body.invoiceNumber || `${isDirectPurchase ? "PL" : "INV"}-${Date.now().toString().slice(-6)}`)
    .trim()
    .toUpperCase();
  const now = new Date();
  const receiveDate = body.receiveDate || now.toISOString().slice(0, 10);
  const invoiceDate = body.invoiceDate || receiveDate;
  const dueDate = isDirectPurchase
    ? invoiceDate
    : body.dueDate || new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const subtotal = Number(body.subtotal || 0);
  const discountAmount = Number(body.discountAmount || 0);
  const taxAmount = Number(body.taxAmount || 0);
  const grandTotal = Number(body.grandTotal || subtotal - discountAmount + taxAmount);

  const result = await db.transaction(async (tx) => {
    if (isDirectPurchase) {
      const resolvedSup = await resolveDirectPurchaseSupplierId(tx, tenantId, body.supplierId, body.supplierName);
      supplierId = resolvedSup.supplierId;
      const paymentAccount = normalizeDirectPurchaseAccount(body.paymentAccount || body.paymentMethod);
      const customVendorName =
        String(body.directVendorName || "").trim() ||
        (resolvedSup.isSystemFallback ? String(body.supplierName || "").trim() : "");

      await recordDirectPurchaseCashOutflow(tx, {
        tenantId,
        branchId,
        invoiceNumber,
        grandTotal,
        paymentAccount,
        directVendorName: customVendorName || null,
        notes: body.notes || null,
        operatorName,
        now
      });
    }

    let targetPoId: string | null = null;
    if (!isDirectPurchase) {
      if (body.purchaseOrderId && isUuid(body.purchaseOrderId)) {
        targetPoId = await assertEntityBelongsToTenant(tx, schema.purchaseOrders, body.purchaseOrderId, tenantId, "Surat Pesanan (PO)");
      } else if (body.poNumber && body.poNumber !== "NONE") {
        const [foundPo] = await tx
          .select({ id: schema.purchaseOrders.id })
          .from(schema.purchaseOrders)
          .where(and(eq(schema.purchaseOrders.tenantId, tenantId), eq(schema.purchaseOrders.poNumber, body.poNumber)))
          .limit(1);
        if (foundPo) targetPoId = foundPo.id;
      }
    }

    const [createdInvoice] = await tx
      .insert(schema.purchaseInvoices)
      .values({
        id: invoiceId,
        tenantId,
        branchId,
        supplierId: supplierId!,
        purchaseOrderId: targetPoId,
        invoiceNumber,
        receiveDate,
        invoiceDate,
        dueDate,
        isCredit: !isDirectPurchase,
        subtotal: String(subtotal),
        discountAmount: String(discountAmount),
        taxAmount: String(taxAmount),
        grandTotal: String(grandTotal),
        paidAmount: isDirectPurchase ? String(grandTotal) : "0",
        isPaidOff: isDirectPurchase,
        receivedBy
      })
      .returning();

    const rawItems = Array.isArray(body.items) ? body.items : [];
    const globalUpdateSalePrice = Boolean(body.updateSalePriceByMargin);
    let lineNo = 1;
    const insertedItems = [];

    for (const item of rawItems) {
      if (Boolean(item.isRejected || Number(item.qty || 0) <= 0)) continue;

      let productId: string | undefined;
      if (isUuid(item.productId)) {
        productId = await assertEntityBelongsToTenant(tx, schema.products, item.productId, tenantId, "Produk");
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
        throw new Error(`Produk "${item.productName || item.productId || "-"}" tidak ditemukan pada tenant ini.`);
      }

      const batchNo = String(item.batchNo || item.batchNumber || "").trim().toUpperCase() || "NON-BATCH";
      const rawExpDate = String(item.expiredDate || item.expiryDate || "").trim();
      const expDate = /^\d{4}-\d{2}-\d{2}$/.test(rawExpDate) ? rawExpDate : null;
      const rawUnitName = String(item.unitName || item.unit || "").trim().toUpperCase();

      const prodUnits = await tx.select().from(schema.productUnits).where(eq(schema.productUnits.productId, productId));
      const matchedUnit =
        prodUnits.find((pu) => String(pu.unitName || "").trim().toUpperCase() === rawUnitName) ||
        prodUnits.find((pu) => pu.isBaseUnit) ||
        prodUnits[0];

      const unitName = matchedUnit?.unitName || rawUnitName || "BOX";
      const dbFactor = matchedUnit ? Number(matchedUnit.conversionFactor || 1) : 1;
      const conversionFactor = Math.max(1, dbFactor > 1 ? dbFactor : Number(item.conversionFactor || dbFactor || 1));
      const qty = Number(item.qty || 1);
      const qtyBase = item.qtyBase && Number(item.qtyBase) >= qty * conversionFactor ? Number(item.qtyBase) : qty * conversionFactor;
      const buyPrice = Number(item.buyPrice || 0);
      const costPerBase = conversionFactor > 0 ? buyPrice / conversionFactor : buyPrice;
      const itemDiscountPercent = Number(item.discountPercent || 0);
      const itemDiscountAmount = Number(item.discountAmount || 0);
      const itemSubtotal = Number(item.subtotal || qty * buyPrice - itemDiscountAmount);

      let batchId: string;
      const [existingBatch] = await tx
        .select({ id: schema.productBatches.id })
        .from(schema.productBatches)
        .where(
          and(
            eq(schema.productBatches.tenantId, tenantId),
            eq(schema.productBatches.productId, productId),
            eq(schema.productBatches.batchNo, batchNo)
          )
        )
        .limit(1);

      if (existingBatch) {
        batchId = existingBatch.id;
      } else {
        batchId = crypto.randomUUID();
        await tx.insert(schema.productBatches).values({ id: batchId, tenantId, productId, batchNo, expiredDate: expDate });
      }

      const shouldUpdateCatalogHna = Boolean(item.updateCatalogHna ?? item.hnaUpdatedToCatalog ?? false);
      const shouldUpdateSalePrice =
        shouldUpdateCatalogHna && Boolean(item.updateSalePriceByMargin ?? globalUpdateSalePrice);
      const itemDiscount2Percent = Number(item.discount2Percent || item.disc2 || 0);

      const priceSync = await syncCatalogPricesFromPurchaseItem(tx, {
        productId,
        invoiceUnitName: unitName,
        conversionFactor,
        buyPrice,
        discountPercent: itemDiscountPercent,
        discount2Percent: itemDiscount2Percent,
        updateCatalogHna: shouldUpdateCatalogHna,
        updateSalePriceByMargin: shouldUpdateSalePrice,
        prodUnits
      });

      await tx.insert(schema.purchaseInvoiceItems).values({
        id: crypto.randomUUID(),
        invoiceId,
        productId,
        locationId,
        batchId,
        lineNo: lineNo++,
        unitName,
        conversionFactor: String(conversionFactor),
        qty: String(qty),
        qtyBase: String(qtyBase),
        buyPrice: String(buyPrice),
        priceGrowthAmount: String(priceSync.priceGrowthAmount),
        priceGrowthPercent: String(priceSync.priceGrowthPercent),
        hnaUpdatedToCatalog: priceSync.hnaUpdated,
        salePriceUpdated: priceSync.salePriceUpdated,
        discountPercent: String(itemDiscountPercent),
        discountAmount: String(itemDiscountAmount),
        subtotal: String(itemSubtotal)
      });

      const recon = await applyStockInflowWithReconciliation(tx, {
        tenantId,
        branchId,
        locationId,
        productId,
        inflowQtyBase: qtyBase,
        now
      });

      if (recon.netBatchAdd > 0) {
        const [existingBatchStock] = await tx
          .select({ id: schema.branchBatchStocks.id, qtyBase: schema.branchBatchStocks.qtyBase })
          .from(schema.branchBatchStocks)
          .where(
            and(
              eq(schema.branchBatchStocks.branchId, branchId),
              eq(schema.branchBatchStocks.locationId, locationId),
              eq(schema.branchBatchStocks.productId, productId),
              eq(schema.branchBatchStocks.batchId, batchId)
            )
          )
          .limit(1);

        if (existingBatchStock) {
          await tx
            .update(schema.branchBatchStocks)
            .set({
              qtyBase: String(Number(existingBatchStock.qtyBase || 0) + recon.netBatchAdd),
              buyPrice: String(costPerBase),
              updatedAt: new Date()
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
            qtyBase: String(recon.netBatchAdd),
            buyPrice: String(costPerBase),
            updatedAt: new Date()
          });
        }
      }

      const reconNote =
        recon.reconciledOffset > 0
          ? ` [auto-rekonsiliasi ${recon.reconciledOffset} satuan stok minus, sisa fisik batch: ${recon.netBatchAdd}]`
          : "";
      await tx.insert(schema.stockLedger).values({
        id: crypto.randomUUID(),
        tenantId,
        branchId,
        locationId,
        productId,
        batchId,
        mutationType: "PURCHASE_RECEIPT",
        quantityBase: String(qtyBase),
        costPerUnit: String(costPerBase),
        referenceId: invoiceId,
        notes: `Penerimaan Faktur ${invoiceNumber} dari PBF (${qty} ${unitName} = ${qtyBase} satuan dasar)${reconNote}`,
        createdBy: receivedBy,
        createdAt: now
      });

      await tx.update(schema.products).set({ updatedAt: new Date() }).where(eq(schema.products.id, productId));
      insertedItems.push({ productId, batchId, batchNo, qtyBase, buyPrice });
    }

    if (targetPoId) {
      const poItems = await tx.select().from(schema.purchaseOrderItems).where(eq(schema.purchaseOrderItems.purchaseOrderId, targetPoId));
      for (const item of rawItems) {
        let matchingPoItem = item.poItemId && isUuid(item.poItemId) ? poItems.find((p) => p.id === item.poItemId) : null;
        if (!matchingPoItem && item.productId) matchingPoItem = poItems.find((p) => p.productId === item.productId);
        if (!matchingPoItem) continue;

        const prevReceived = Number(matchingPoItem.qtyReceived || 0);
        const isItemRejected = Boolean(item.isRejected || Number(item.qty || 0) <= 0);
        const qtyAccepted = isItemRejected ? 0 : Number(item.qty || 0);
        const newReceived = prevReceived + qtyAccepted;
        const ordered = Number(matchingPoItem.qtyOrdered || 0);

        let noteAppend = "";
        if (isItemRejected) {
          const reason = item.discrepancyReason || "Ditolak saat pemeriksaan fisik";
          noteAppend = `[Faktur ${invoiceNumber}: Ditolak (${reason})]`;
        } else if (newReceived < ordered) {
          noteAppend = `[Faktur ${invoiceNumber}: Terima ${qtyAccepted}/${ordered} (Sisa ${ordered - newReceived})]`;
        } else if (newReceived > ordered) {
          noteAppend = `[Faktur ${invoiceNumber}: Lebih kirim (+${newReceived - ordered})]`;
        } else {
          noteAppend = `[Faktur ${invoiceNumber}: Lengkap (${newReceived}/${ordered})]`;
        }

        const updatedNotes = matchingPoItem.notes ? `${matchingPoItem.notes} | ${noteAppend}` : noteAppend;
        await tx
          .update(schema.purchaseOrderItems)
          .set({ qtyReceived: String(newReceived), notes: updatedNotes })
          .where(eq(schema.purchaseOrderItems.id, matchingPoItem.id));
      }

      const updatedPoItems = await tx
        .select({ qtyOrdered: schema.purchaseOrderItems.qtyOrdered, qtyReceived: schema.purchaseOrderItems.qtyReceived })
        .from(schema.purchaseOrderItems)
        .where(eq(schema.purchaseOrderItems.purchaseOrderId, targetPoId));

      let allFulfilled = true;
      let anyReceived = false;
      for (const pit of updatedPoItems) {
        const ord = Number(pit.qtyOrdered || 0);
        const rcv = Number(pit.qtyReceived || 0);
        if (rcv > 0) anyReceived = true;
        if (rcv < ord) allFulfilled = false;
      }

      const poStatus = allFulfilled && updatedPoItems.length > 0 ? "RECEIVED" : anyReceived ? "PARTIAL" : "ORDERED";
      await tx.update(schema.purchaseOrders).set({ status: poStatus }).where(eq(schema.purchaseOrders.id, targetPoId));
    }

    return { invoice: createdInvoice, itemsCount: insertedItems.length, productIds: insertedItems.map((it) => it.productId) };
  });

  const hasCatalogPriceUpdate = Array.isArray(body.items)
    ? body.items.some((it: any) => Boolean(it?.updateHna || it?.updateSellingPrices || it?.syncHnaCatalog))
    : false;
  emitPosCatalogStockChange({
    tenantId,
    branchId: hasCatalogPriceUpdate ? null : branchId,
    productIds: result.productIds,
    reason: "PURCHASE_IN"
  });

  return {
    success: true,
    message: `Faktur Pembelian ${invoiceNumber} berhasil dicatat. Stok batch dan buku besar (stock_ledger) telah otomatis terisi.`,
    data: result
  };
}
