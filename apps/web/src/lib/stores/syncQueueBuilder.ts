import type { LocalPendingSale, LocalPendingShift } from "@apoteku/db/client-indexeddb";
import { generateUuid } from "$lib/utils/uuid";

export const POS_ACTIVE_SHIFT_STORAGE_KEY = "apoteku_active_cashier_shift";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function normalizeCustomerType(raw: any): "UMUM" | "RESEP" | "GROSIR" | "MEMBER" | "DELIVERY" {
  if (!raw || typeof raw !== "string") return "UMUM";
  const s = raw.toUpperCase().trim();
  if (s.includes("RESEP") || s.includes("PRESCRIPTION")) return "RESEP";
  if (s.includes("GROSIR") || s.includes("WHOLESALE")) return "GROSIR";
  if (s.includes("MEMBER")) return "MEMBER";
  if (s.includes("DELIVERY") || s.includes("ANTAR")) return "DELIVERY";
  return "UMUM";
}

export function normalizePaymentMethod(raw: any): "CASH" | "QRIS" | "EDC_DEBIT" | "EDC_CREDIT" | "TRANSFER" | "TEMPO" {
  if (!raw || typeof raw !== "string") return "CASH";
  const s = raw.toUpperCase().trim();
  if (s === "QRIS") return "QRIS";
  if (s === "DEBIT" || s === "EDC_DEBIT") return "EDC_DEBIT";
  if (s === "CREDIT" || s === "EDC_CREDIT") return "EDC_CREDIT";
  if (s === "TRANSFER") return "TRANSFER";
  if (s === "TEMPO") return "TEMPO";
  return "CASH";
}

export function mapLocalSaleToSyncTransaction(
  u: LocalPendingSale,
  resolvedShiftIdOverride?: string | null
) {
  const p = u.payload || {};
  const trxItems: any[] = [];

  for (const it of p.items || []) {
    const itemLocationId =
      it.locationId && !it.locationId.startsWith("01931818-8000")
        ? it.locationId
        : p.locationId && !p.locationId.startsWith("01931818-8000")
          ? p.locationId
          : null;
    const mult = it.multiplier || 1;
    const uPrice = it.unitPrice || 0;
    const dosage = it.dosageInstruction || it.dosageRules || it.dosage || null;
    const isServiceItem = Boolean(
      it.sku === "SYS-JASA" ||
        String(it.productId || "").startsWith("srv-") ||
        String(it.productId || "").startsWith("service-")
    );
    const isItemVoided = Boolean(it.isVoided || Number(it.quantity || 0) <= 0);
    const origQty =
      it.originalQty && Number(it.originalQty) > 0
        ? Number(it.originalQty)
        : it.quantity > 0
          ? it.quantity
          : 1;
    const vReason = it.voidReason || (isItemVoided ? "Dinolkan di keranjang kasir" : null);

    if (isItemVoided) {
      trxItems.push({
        id: generateUuid(),
        productId: it.productId,
        sku: it.sku,
        productName: it.name,
        isService: isServiceItem,
        batchId: null,
        locationId: itemLocationId,
        unitName: it.selectedUnit || (isServiceItem ? "Tindakan" : "Tablet"),
        conversionFactor: mult,
        qty: 0,
        qtyBase: 0,
        unitPrice: uPrice,
        discountPercent: it.discountPercent || 0,
        discountAmount: 0,
        subtotal: 0,
        dosageRules: dosage,
        isVoided: true,
        originalQty: origQty,
        voidReason: vReason
      });
    } else if (isServiceItem) {
      trxItems.push({
        id: generateUuid(),
        productId: it.productId,
        sku: it.sku || "SYS-JASA",
        productName: it.name || "Biaya Jasa & Tindakan",
        isService: true,
        batchId: "service-jasa",
        locationId: itemLocationId,
        unitName: it.selectedUnit || "Tindakan",
        conversionFactor: 1,
        qty: it.quantity || 1,
        qtyBase: it.quantity || 1,
        unitPrice: uPrice,
        discountPercent: it.discountPercent || 0,
        discountAmount: it.discountAmount || 0,
        subtotal: it.subtotal || Math.round((it.quantity || 1) * uPrice) - (it.discountAmount || 0),
        dosageRules: dosage,
        isVoided: false,
        originalQty: null,
        voidReason: null
      });
    } else if (
      it.batches &&
      it.batches.length === 1 &&
      (!it.batches[0].batchId || it.batches[0].batchId === "batch-local-01")
    ) {
      const expectedTotalBase = (it.quantity || 1) * mult;
      trxItems.push({
        id: generateUuid(),
        productId: it.productId,
        batchId: null,
        locationId: itemLocationId,
        unitName: it.selectedUnit || "Tablet",
        conversionFactor: mult,
        qty: it.quantity || 1,
        qtyBase: expectedTotalBase,
        unitPrice: uPrice,
        discountPercent: it.discountPercent || 0,
        discountAmount: it.discountAmount || 0,
        subtotal: it.subtotal || Math.round((it.quantity || 1) * uPrice),
        dosageRules: dosage,
        isVoided: false,
        originalQty: null,
        voidReason: null
      });
    } else if (it.batches && Array.isArray(it.batches) && it.batches.length > 0) {
      const expectedTotalBase = (it.quantity || 1) * mult;
      let totalBatchQtyBase = 0;

      for (const b of it.batches) {
        const bQtyBase = Number(b.quantity || 0);
        if (bQtyBase <= 0) continue;
        totalBatchQtyBase += bQtyBase;

        const batchQtyUnit = bQtyBase / mult;
        const batchSubtotal = Math.round(batchQtyUnit * uPrice);
        const safeBatchId =
          b.batchId === "batch-local-01" ||
          b.batchId === "PENDING-RECON" ||
          String(b.batchId || "").startsWith("deficit-")
            ? null
            : b.batchId;

        trxItems.push({
          id: generateUuid(),
          productId: it.productId,
          batchId: safeBatchId,
          locationId: itemLocationId,
          unitName: it.selectedUnit || "Tablet",
          conversionFactor: mult,
          qty: batchQtyUnit,
          qtyBase: bQtyBase,
          unitPrice: uPrice,
          discountPercent: it.discountPercent || 0,
          discountAmount: it.discountAmount || 0,
          subtotal: batchSubtotal,
          dosageRules: dosage,
          isVoided: false,
          originalQty: null,
          voidReason: null
        });
      }

      if (expectedTotalBase > totalBatchQtyBase) {
        const deficitBase = expectedTotalBase - totalBatchQtyBase;
        const deficitQty = deficitBase / mult;
        trxItems.push({
          id: generateUuid(),
          productId: it.productId,
          batchId: null,
          locationId: itemLocationId,
          unitName: it.selectedUnit || "Tablet",
          conversionFactor: mult,
          qty: deficitQty,
          qtyBase: deficitBase,
          unitPrice: uPrice,
          discountPercent: it.discountPercent || 0,
          discountAmount: it.discountAmount || 0,
          subtotal: Math.round(deficitQty * uPrice),
          dosageRules: dosage,
          isVoided: false,
          originalQty: null,
          voidReason: null
        });
      }
    } else {
      const singleQtyBase = (it.quantity || 1) * mult;
      trxItems.push({
        id: generateUuid(),
        productId: it.productId,
        batchId: null,
        locationId: itemLocationId,
        unitName: it.selectedUnit || "Tablet",
        conversionFactor: mult,
        qty: it.quantity !== undefined ? it.quantity : 1,
        qtyBase: singleQtyBase,
        unitPrice: uPrice,
        discountPercent: it.discountPercent || 0,
        discountAmount: it.discountAmount || 0,
        subtotal: it.subtotal || 0,
        dosageRules: dosage,
        isVoided: false,
        originalQty: null,
        voidReason: null
      });
    }
  }

  return {
    id: u.id,
    invoiceNo: u.invoiceNo,
    status: (p.status || "COMPLETED") as
      | "COMPLETED"
      | "VOID"
      | "HOLD"
      | "DRAFT"
      | "PARKED"
      | "CANCELLED",
    cashierShiftId: resolvedShiftIdOverride ?? p.cashierShiftId ?? undefined,
    cashierUserId: p.cashierId || "01931818-8000-7000-8000-000000000003",
    prescriptionNo: p.prescriptionNo || p.prescriptionNumber || null,
    customerType: normalizeCustomerType(p.customerType),
    customerId: p.customerId || null,
    customerName: p.customerName || p.patientName || null,
    patientName: p.patientName || p.customerName || null,
    doctorId: UUID_REGEX.test(String(p.doctorId || "")) ? p.doctorId : null,
    doctorName: p.doctorName || null,
    deliveryAddress: p.deliveryAddress || p.deliveryRecipientAddress || null,
    deliveryPhone: p.deliveryRecipientPhone || p.deliveryPhone || null,
    notes: p.notes || null,
    shippingCost: Number(p.shippingCost || 0),
    shippingCourier: p.shippingCourier || p.deliveryCourier || null,
    serviceFee: Number(p.serviceFee || 0),
    serviceFeeNote: p.serviceFeeNote || null,
    paymentMethod: normalizePaymentMethod(p.paymentMethod),
    subtotal: Number(p.subtotal || 0),
    discountPercent: Number(p.discountPercent || 0),
    discountAmount: Number(p.invoiceDiscount || p.discountAmount || 0),
    taxPercent: Number(p.taxPercent || 11),
    taxAmount: Number(p.taxAmount || 0),
    tuslahAmount: Number(p.tuslahAmount || 0),
    embalaseAmount: Number(p.embalaseAmount || 0),
    grandTotal: Number(p.grandTotal || 0),
    paidAmount:
      p.paymentMethod === "TEMPO"
        ? Number(p.cashPaid !== undefined && p.cashPaid !== null ? p.cashPaid : 0)
        : p.paymentMethod === "QRIS"
          ? Number(p.grandTotal || 0)
          : Number(p.cashPaid ?? p.grandTotal ?? 0),
    changeAmount: Number(p.changeAmount || 0),
    createdAt: u.createdAt,
    items: trxItems
  };
}

export interface PendingSalesSyncGroup {
  groupKey: string;
  branchId: string;
  cashierShiftId: string;
  blockedByUnsyncedShift: boolean;
  items: LocalPendingSale[];
  transactions: ReturnType<typeof mapLocalSaleToSyncTransaction>[];
}

/**
 * Mengelompokkan antrean transaksi offline berdasarkan (branchId, cashierShiftId)
 * agar nota dari shift atau cabang berbeda tidak tercampur, serta menahan nota
 * yang shift lokalnya ("shift-...") belum berhasil dibuat di server.
 */
export function groupPendingSalesForSync(
  unsyncedSales: LocalPendingSale[],
  resolvedShiftMap: Map<string, string> = new Map()
): PendingSalesSyncGroup[] {
  const groupsMap = new Map<string, PendingSalesSyncGroup>();

  for (const sale of unsyncedSales) {
    const p = sale.payload || {};
    const branchId = String(p.branchId || "01931818-8000-7000-8000-000000000002");
    const rawShiftId = String(p.cashierShiftId || "01931818-8000-7000-8000-000000000005");
    const effectiveShiftId = resolvedShiftMap.get(rawShiftId) || rawShiftId;
    const isBlockedByLocalShift = effectiveShiftId.startsWith("shift-");
    const groupKey = `${branchId}::${effectiveShiftId}`;

    let grp = groupsMap.get(groupKey);
    if (!grp) {
      grp = {
        groupKey,
        branchId,
        cashierShiftId: effectiveShiftId,
        blockedByUnsyncedShift: isBlockedByLocalShift,
        items: [],
        transactions: []
      };
      groupsMap.set(groupKey, grp);
    }

    grp.items.push(sale);
    grp.transactions.push(mapLocalSaleToSyncTransaction(sale, effectiveShiftId));
  }

  return Array.from(groupsMap.values());
}

/**
 * Memastikan event CLOSE shift hanya dikirim ke server bila ID shift sudah berupa UUID valid
 * DAN tidak ada lagi antrean transaksi offline (synced === 0) milik shift tersebut.
 */
export function evaluateCloseShiftReadiness(
  closeShift: LocalPendingShift,
  remainingUnsyncedSales: LocalPendingSale[],
  resolvedShiftMap: Map<string, string> = new Map()
): { ready: boolean; targetServerShiftId: string | null } {
  const mappedId = resolvedShiftMap.get(closeShift.localShiftId) || closeShift.serverShiftId || "";
  if (!mappedId || mappedId.startsWith("shift-") || !UUID_REGEX.test(mappedId)) {
    return { ready: false, targetServerShiftId: null };
  }

  const hasUnsyncedSalesForShift = remainingUnsyncedSales.some((s) => {
    const saleShiftId = String(s.payload?.cashierShiftId || "");
    const effectiveSaleShiftId = resolvedShiftMap.get(saleShiftId) || saleShiftId;
    return (
      saleShiftId === closeShift.localShiftId ||
      effectiveSaleShiftId === mappedId
    );
  });

  if (hasUnsyncedSalesForShift) {
    return { ready: false, targetServerShiftId: mappedId };
  }

  return { ready: true, targetServerShiftId: mappedId };
}
