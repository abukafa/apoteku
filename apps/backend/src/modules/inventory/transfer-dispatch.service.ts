import { db, schema } from "@apoteku/db";
import { and, asc, eq, sql } from "drizzle-orm";
import { generateTransferNumber } from "@apoteku/core";
import { emitPosCatalogStockChange } from "../pos/pos-realtime.js";
import { requireTenantId } from "../auth/tenant-scope.js";
import {
  getDefaultTransferLocation,
  getOrCreateTransferBatch,
  getTransferByIdFormatted,
  isTransferUuid,
  resolveTransferBranch,
  resolveTransferTenantId,
  resolveTransferUser,
  roundTransferQty,
  type CreateTransferPayload
} from "./transfer-helpers.service.js";
import { deductSourceStockForItem } from "./transfer-stock.service.js";

/**
 * Membuat dokumen permintaan/pengiriman transfer stok antar cabang.
 */
export async function createStockTransfer(payload: CreateTransferPayload) {
  if (!Array.isArray(payload.items) || payload.items.length === 0) {
    throw new Error("Daftar item pengiriman tidak boleh kosong");
  }

  const resultId = await db.transaction(async (tx) => {
    const tenantId = await resolveTransferTenantId(tx, payload.tenantId);
    const fromBranch = await resolveTransferBranch(tx, tenantId, payload.fromBranchId);
    const toBranch = await resolveTransferBranch(tx, tenantId, payload.toBranchId);

    if (fromBranch.id === toBranch.id) {
      throw new Error("Cabang asal dan cabang tujuan tidak boleh sama");
    }

    const sourceLocationId = await getDefaultTransferLocation(tx, fromBranch.id, tenantId);
    const destLocationId = await getDefaultTransferLocation(tx, toBranch.id, tenantId);
    const shipper = await resolveTransferUser(tx, tenantId, payload.userId, payload.operator);

    const now = new Date();
    const randomSeq = Math.floor(100 + Math.random() * 900);
    const transferNumber = payload.transferNumber || generateTransferNumber(randomSeq, now);
    const transferId = crypto.randomUUID();
    const status = payload.status || "IN_TRANSIT";

    await tx.insert(schema.stockTransfers).values({
      id: transferId,
      tenantId,
      transferNumber,
      sourceBranchId: fromBranch.id,
      destBranchId: toBranch.id,
      sourceLocationId,
      destLocationId,
      status,
      trackingCourier: (payload.courierName || "").trim() || "Kurir Internal",
      notes: (payload.notes || "").trim() || "Pengiriman stok antar cabang",
      shippedBy: shipper.id,
      shippedAt: now
    });

    const itemsToInsert: any[] = [];
    const ledgerMutations: any[] = [];
    let lineNo = 1;

    for (const it of payload.items) {
      if (!isTransferUuid(it.productId)) {
        throw new Error("ID produk tidak valid");
      }
      const [product] = await tx
        .select()
        .from(schema.products)
        .where(and(eq(schema.products.id, it.productId), eq(schema.products.tenantId, tenantId)))
        .limit(1);

      if (!product) {
        throw new Error(`Produk dengan ID ${it.productId} tidak ditemukan`);
      }

      const prodUnits = await tx
        .select()
        .from(schema.productUnits)
        .where(eq(schema.productUnits.productId, product.id));

      const requestedUnit = String(it.unit || product.baseUnit || "").trim().toUpperCase();
      const baseUnitUpper = String(product.baseUnit || "PCS").trim().toUpperCase();
      const matchedUnit = prodUnits.find(
        (u: any) => String(u.unitName || "").trim().toUpperCase() === requestedUnit
      );

      let conversionFactor = 1;
      let unitLabel = baseUnitUpper;
      if (matchedUnit) {
        conversionFactor = Math.max(1, Number(matchedUnit.conversionFactor || 1));
        unitLabel = String(matchedUnit.unitName || baseUnitUpper).trim().toUpperCase();
      } else if (requestedUnit && requestedUnit !== baseUnitUpper) {
        throw new Error(`Satuan "${requestedUnit}" tidak terdaftar pada produk ${product.name}`);
      }

      const inputQty = Number(it.qty);
      if (!Number.isFinite(inputQty) || inputQty <= 0) {
        throw new Error(`Jumlah pengiriman untuk ${product.name} harus lebih dari 0`);
      }

      const qtySentBase = roundTransferQty(inputQty * conversionFactor);

      if (status === "IN_TRANSIT") {
        const allocations = await deductSourceStockForItem(tx, {
          tenantId,
          sourceBranchId: fromBranch.id,
          defaultSourceLocationId: sourceLocationId,
          product,
          qtyBaseNeeded: qtySentBase,
          preferredBatchId: it.batchId,
          preferredBatchNo: it.batchNumber,
          preferredLocationId: it.locationId
        });

        for (const alloc of allocations) {
          itemsToInsert.push({
            id: crypto.randomUUID(),
            transferId,
            productId: product.id,
            batchId: alloc.batchId,
            lineNo: lineNo++,
            qtySentBase: String(alloc.qtyBase),
            qtyReceivedBase: null,
            discrepancyQtyBase: "0",
            discrepancyReason: null,
            costPerUnit: String(alloc.costPerUnit)
          });

          ledgerMutations.push({
            id: crypto.randomUUID(),
            tenantId,
            branchId: fromBranch.id,
            productId: product.id,
            locationId: alloc.locationId,
            batchId: alloc.batchId,
            mutationType: "TRANSFER_OUT",
            quantityBase: String(-alloc.qtyBase),
            costPerUnit: String(alloc.costPerUnit),
            referenceId: transferId,
            notes: `Transfer Out via ${transferNumber} (${inputQty} ${unitLabel} = ${qtySentBase} ${baseUnitUpper}) ke ${toBranch.name}`,
            createdBy: shipper.id,
            createdAt: now
          });
        }

        await tx
          .update(schema.products)
          .set({ updatedAt: now })
          .where(eq(schema.products.id, product.id));
      } else {
        let batchId: string;
        if (isTransferUuid(it.batchId)) {
          batchId = it.batchId;
        } else {
          const [existingBatch] = await tx
            .select({ id: schema.productBatches.id })
            .from(schema.productBatches)
            .where(eq(schema.productBatches.productId, product.id))
            .limit(1);
          batchId = existingBatch
            ? existingBatch.id
            : await getOrCreateTransferBatch(
                tx,
                product.id,
                it.batchNumber || "BATCH-REQ",
                tenantId,
                it.expiryDate
              );
        }

        itemsToInsert.push({
          id: crypto.randomUUID(),
          transferId,
          productId: product.id,
          batchId,
          lineNo: lineNo++,
          qtySentBase: String(qtySentBase),
          qtyReceivedBase: null,
          discrepancyQtyBase: "0",
          discrepancyReason: null,
          costPerUnit: String(Number(product.referenceBuyPriceBase || 0))
        });
      }
    }

    if (itemsToInsert.length > 0) {
      await tx.insert(schema.stockTransferItems).values(itemsToInsert);
    }
    if (ledgerMutations.length > 0) {
      await tx.insert(schema.stockLedger).values(ledgerMutations);
    }

    return {
      transferId,
      transferNumber,
      status,
      tenantId,
      sourceBranchId: fromBranch.id,
      productIds: itemsToInsert.map((it) => it.productId),
      fromBranchName: fromBranch.name,
      toBranchName: toBranch.name
    };
  });

  if (resultId.status === "IN_TRANSIT" && resultId.productIds.length > 0) {
    emitPosCatalogStockChange({
      tenantId: resultId.tenantId,
      branchId: resultId.sourceBranchId,
      productIds: resultId.productIds,
      reason: "TRANSFER_OUT"
    });
  }

  const formatted = await getTransferByIdFormatted(resultId.transferId);

  return {
    success: true,
    message:
      resultId.status === "IN_TRANSIT"
        ? `Surat Jalan ${resultId.transferNumber} berhasil diterbitkan dan stok ${resultId.fromBranchName} telah dipotong`
        : `Permintaan mutasi ${resultId.transferNumber} berhasil diajukan ke ${resultId.fromBranchName}`,
    data: formatted
  };
}

/**
 * Memberangkatkan dokumen permintaan mutasi (REQUESTED -> IN_TRANSIT) & memotong stok cabang asal.
 */
export async function dispatchStockTransfer(
  transferId: string,
  courierName?: string,
  userId?: string,
  operatorName?: string,
  tenantId?: string
) {
  if (!isTransferUuid(transferId)) {
    throw new Error("ID surat jalan tidak valid");
  }

  const verifiedTenantId = tenantId ? requireTenantId(tenantId, "dispatch transfer") : undefined;
  const dispatched = await db.transaction(async (tx) => {
    const [transfer] = await tx
      .select()
      .from(schema.stockTransfers)
      .where(
        verifiedTenantId
          ? and(
              eq(schema.stockTransfers.id, transferId),
              eq(schema.stockTransfers.tenantId, verifiedTenantId)
            )
          : eq(schema.stockTransfers.id, transferId)
      )
      .limit(1);

    if (!transfer) {
      throw new Error(`Surat jalan dengan ID ${transferId} tidak ditemukan`);
    }

    if (transfer.status !== "REQUESTED") {
      throw new Error(`Surat jalan ${transfer.transferNumber} sudah berstatus ${transfer.status}`);
    }

    const shipper = await resolveTransferUser(tx, transfer.tenantId, userId, operatorName);
    const now = new Date();
    const items = await tx
      .select()
      .from(schema.stockTransferItems)
      .where(eq(schema.stockTransferItems.transferId, transfer.id))
      .orderBy(asc(schema.stockTransferItems.lineNo));

    const rebuiltItems: any[] = [];
    const ledgerMutations: any[] = [];
    let lineNo = 1;

    for (const line of items) {
      const [product] = await tx
        .select()
        .from(schema.products)
        .where(eq(schema.products.id, line.productId))
        .limit(1);

      if (!product) {
        throw new Error("Produk pada surat jalan tidak ditemukan");
      }

      const qtySentBase = roundTransferQty(Number(line.qtySentBase));
      const [hasLineBatch] = await tx
        .select({ qtyBase: schema.branchBatchStocks.qtyBase })
        .from(schema.branchBatchStocks)
        .where(
          and(
            eq(schema.branchBatchStocks.branchId, transfer.sourceBranchId),
            eq(schema.branchBatchStocks.productId, line.productId),
            eq(schema.branchBatchStocks.batchId, line.batchId),
            sql`${schema.branchBatchStocks.qtyBase} >= ${qtySentBase}`
          )
        )
        .limit(1);

      const allocations = await deductSourceStockForItem(tx, {
        tenantId: transfer.tenantId,
        sourceBranchId: transfer.sourceBranchId,
        defaultSourceLocationId: transfer.sourceLocationId,
        product,
        qtyBaseNeeded: qtySentBase,
        preferredBatchId: hasLineBatch ? line.batchId : undefined
      });

      for (const alloc of allocations) {
        rebuiltItems.push({
          id: crypto.randomUUID(),
          transferId: transfer.id,
          productId: line.productId,
          batchId: alloc.batchId,
          lineNo: lineNo++,
          qtySentBase: String(alloc.qtyBase),
          qtyReceivedBase: null,
          discrepancyQtyBase: "0",
          discrepancyReason: null,
          costPerUnit: String(alloc.costPerUnit)
        });

        ledgerMutations.push({
          id: crypto.randomUUID(),
          tenantId: transfer.tenantId,
          branchId: transfer.sourceBranchId,
          productId: line.productId,
          locationId: alloc.locationId,
          batchId: alloc.batchId,
          mutationType: "TRANSFER_OUT",
          quantityBase: String(-alloc.qtyBase),
          costPerUnit: String(alloc.costPerUnit),
          referenceId: transfer.id,
          notes: `Transfer Out via ${transfer.transferNumber} (Dispatch permintaan)`,
          createdBy: shipper.id,
          createdAt: now
        });
      }

      await tx
        .update(schema.products)
        .set({ updatedAt: now })
        .where(eq(schema.products.id, line.productId));
    }

    await tx
      .delete(schema.stockTransferItems)
      .where(eq(schema.stockTransferItems.transferId, transfer.id));
    if (rebuiltItems.length > 0) {
      await tx.insert(schema.stockTransferItems).values(rebuiltItems);
    }
    if (ledgerMutations.length > 0) {
      await tx.insert(schema.stockLedger).values(ledgerMutations);
    }

    await tx
      .update(schema.stockTransfers)
      .set({
        status: "IN_TRANSIT",
        shippedAt: now,
        shippedBy: shipper.id,
        trackingCourier: (courierName || "").trim() || transfer.trackingCourier || "Kurir Internal"
      })
      .where(eq(schema.stockTransfers.id, transfer.id));

    return {
      transfer,
      productIds: rebuiltItems.map((it) => it.productId)
    };
  });

  emitPosCatalogStockChange({
    tenantId: dispatched.transfer.tenantId,
    branchId: dispatched.transfer.sourceBranchId,
    productIds: dispatched.productIds,
    reason: "TRANSFER_OUT"
  });

  const formatted = await getTransferByIdFormatted(dispatched.transfer.id);

  return {
    success: true,
    message: `Surat jalan ${dispatched.transfer.transferNumber} telah diberangkatkan & stok cabang pengirim dipotong`,
    data: formatted
  };
}
