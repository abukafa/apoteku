import { db, schema } from "@apoteku/db";
import { and, asc, eq } from "drizzle-orm";
import { applyStockInflowWithReconciliation } from "./reconciliation.service.js";
import { emitPosCatalogStockChange } from "../pos/pos-realtime.js";
import { requireTenantId } from "../auth/tenant-scope.js";
import {
  getDefaultTransferLocation,
  getTransferByIdFormatted,
  isTransferUuid,
  resolveTransferUser,
  roundTransferQty,
  type ReceiveTransferPayload
} from "./transfer-helpers.service.js";

/**
 * Verifikasi penerimaan surat jalan transfer antar cabang & rekonsiliasi stok cabang tujuan.
 */
export async function receiveStockTransfer(payload: ReceiveTransferPayload) {
  if (!isTransferUuid(payload.transferId)) {
    throw new Error("ID surat jalan tidak valid");
  }

  const txResult = await db.transaction(async (tx) => {
    const verifiedTenantId = payload.tenantId ? requireTenantId(payload.tenantId, "verifikasi transfer") : undefined;
    const [transfer] = await tx
      .select()
      .from(schema.stockTransfers)
      .where(
        verifiedTenantId
          ? and(
              eq(schema.stockTransfers.id, payload.transferId),
              eq(schema.stockTransfers.tenantId, verifiedTenantId)
            )
          : eq(schema.stockTransfers.id, payload.transferId)
      )
      .limit(1);

    if (!transfer) {
      throw new Error(`Surat jalan dengan ID ${payload.transferId} tidak ditemukan`);
    }

    if (transfer.status === "RECEIVED" || transfer.status === "RECEIVED_DISCREPANCY") {
      return { alreadyReceived: true, transfer };
    }

    if (transfer.status === "REQUESTED") {
      throw new Error(
        `Surat jalan ${transfer.transferNumber} masih berstatus DIMINTA dan belum diberangkatkan oleh cabang pengirim`
      );
    }

    const receiver = await resolveTransferUser(
      tx,
      transfer.tenantId,
      payload.userId,
      payload.receivedBy
    );

    const destLocationId =
      transfer.destLocationId ||
      (await getDefaultTransferLocation(tx, transfer.destBranchId, transfer.tenantId));

    const items = await tx
      .select()
      .from(schema.stockTransferItems)
      .where(eq(schema.stockTransferItems.transferId, transfer.id))
      .orderBy(asc(schema.stockTransferItems.lineNo));

    if (items.length === 0) {
      throw new Error("Surat jalan tidak memiliki daftar item obat");
    }

    let anyDiff = false;
    const now = new Date();
    const ledgerMutations: any[] = [];

    for (const line of items) {
      const match = payload.items.find((p) => p.lineNo === line.lineNo);
      const sentQty = roundTransferQty(Number(line.qtySentBase));
      const recQty = match ? roundTransferQty(Math.max(0, Number(match.qtyReceived))) : sentQty;
      const diff = roundTransferQty(recQty - sentQty);
      if (diff !== 0) anyDiff = true;

      await tx
        .update(schema.stockTransferItems)
        .set({
          qtyReceivedBase: String(recQty),
          discrepancyQtyBase: String(diff),
          discrepancyReason:
            diff !== 0
              ? match?.discrepancyReason?.trim() || "Selisih hitung fisik saat penerimaan"
              : null
        })
        .where(eq(schema.stockTransferItems.id, line.id));

      const itemCost = Number(line.costPerUnit || 0);

      if (recQty > 0) {
        const [existingBatchStock] = await tx
          .select()
          .from(schema.branchBatchStocks)
          .where(
            and(
              eq(schema.branchBatchStocks.branchId, transfer.destBranchId),
              eq(schema.branchBatchStocks.locationId, destLocationId),
              eq(schema.branchBatchStocks.productId, line.productId),
              eq(schema.branchBatchStocks.batchId, line.batchId)
            )
          )
          .limit(1);

        const recon = await applyStockInflowWithReconciliation(tx, {
          tenantId: transfer.tenantId,
          branchId: transfer.destBranchId,
          locationId: destLocationId,
          productId: line.productId,
          inflowQtyBase: recQty,
          now
        });

        if (recon.netBatchAdd > 0) {
          if (existingBatchStock) {
            const newBatchQty = roundTransferQty(Number(existingBatchStock.qtyBase || 0) + recon.netBatchAdd);
            await tx
              .update(schema.branchBatchStocks)
              .set({
                qtyBase: String(newBatchQty),
                buyPrice: itemCost > 0 ? String(itemCost) : existingBatchStock.buyPrice,
                updatedAt: now
              })
              .where(eq(schema.branchBatchStocks.id, existingBatchStock.id));
          } else {
            await tx.insert(schema.branchBatchStocks).values({
              id: crypto.randomUUID(),
              tenantId: transfer.tenantId,
              branchId: transfer.destBranchId,
              locationId: destLocationId,
              productId: line.productId,
              batchId: line.batchId,
              qtyBase: String(recon.netBatchAdd),
              buyPrice: String(itemCost),
              updatedAt: now
            });
          }
        }

        await tx
          .update(schema.products)
          .set({ updatedAt: now })
          .where(eq(schema.products.id, line.productId));

        const reconNote =
          recon.reconciledOffset > 0
            ? ` [auto-rekonsiliasi ${recon.reconciledOffset} satuan stok minus]`
            : "";

        ledgerMutations.push({
          id: crypto.randomUUID(),
          tenantId: transfer.tenantId,
          branchId: transfer.destBranchId,
          productId: line.productId,
          locationId: destLocationId,
          batchId: line.batchId,
          mutationType: "TRANSFER_IN",
          quantityBase: String(recQty),
          costPerUnit: String(itemCost),
          referenceId: transfer.id,
          notes: `Transfer In dari ${transfer.transferNumber}${diff !== 0 ? ` (Selisih ${diff > 0 ? `+${diff}` : diff})` : ""}${reconNote}`,
          createdBy: receiver.id,
          createdAt: now
        });
      }
    }

    if (ledgerMutations.length > 0) {
      await tx.insert(schema.stockLedger).values(ledgerMutations);
    }

    const finalStatus = anyDiff ? "RECEIVED_DISCREPANCY" : "RECEIVED";
    const rtbNo = `RTB-${transfer.transferNumber.replace(/^(RKB|SJL)[-/]/, "")}`;

    await tx
      .update(schema.stockTransfers)
      .set({
        status: finalStatus,
        receivedAt: now,
        receivedBy: receiver.id,
        receiptNotes:
          (payload.receiptNotes || "").trim() ||
          (anyDiff ? "Diterima dengan selisih fisik" : "Diterima lengkap dan cocok")
      })
      .where(eq(schema.stockTransfers.id, transfer.id));

    return {
      alreadyReceived: false,
      anyDiff,
      rtbNo,
      transferId: transfer.id,
      tenantId: transfer.tenantId,
      destBranchId: transfer.destBranchId,
      productIds: Array.from(new Set(items.map((it) => it.productId)))
    };
  });

  if (txResult.alreadyReceived || !txResult.transferId) {
    return {
      success: false,
      error: "Pengiriman ini sudah diverifikasi sebelumnya",
      message: "Pengiriman ini sudah diverifikasi sebelumnya"
    };
  }

  emitPosCatalogStockChange({
    tenantId: txResult.tenantId,
    branchId: txResult.destBranchId,
    productIds: txResult.productIds || [],
    reason: "TRANSFER_IN"
  });

  const formatted = await getTransferByIdFormatted(txResult.transferId);

  return {
    success: true,
    message: txResult.anyDiff
      ? `Penerimaan ${txResult.rtbNo} berhasil diverifikasi dengan Status: DITERIMA SELISIH`
      : `Penerimaan ${txResult.rtbNo} berhasil diverifikasi 100% Cocok!`,
    data: formatted
  };
}
