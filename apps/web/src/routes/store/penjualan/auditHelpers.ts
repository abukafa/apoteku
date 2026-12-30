import type { UnifiedHeldCart, VoidedItemAuditRecord } from "./types";

export function isItemTrulyVoided(it: any): boolean {
  if (!it) return false;
  if (it.isVoided === true) return true;
  if (it.voidReason && typeof it.voidReason === "string" && it.voidReason.trim() !== "") return true;
  const origQty = Number(it.originalQty || 0);
  const hasCurrentQty = it.quantity !== undefined || it.qty !== undefined;
  const currentQty = it.quantity !== undefined ? Number(it.quantity) : Number(it.qty || 0);
  if (origQty > 0 && hasCurrentQty && currentQty === 0) return true;
  return false;
}

export function buildUnifiedHeldList(
  localHeldCarts: any[],
  sales: any[],
  selectedBranchId: string
): UnifiedHeldCart[] {
  const list: UnifiedHeldCart[] = [];
  for (const hc of localHeldCarts) {
    list.push({
      id: hc.id,
      refNo: hc.refNo || "-",
      heldAt: hc.heldAt || "-",
      patientName: hc.patientName || "Pasien Umum",
      customerName: hc.customerName || "Pelanggan Umum",
      customerType: hc.customerType || "UMUM",
      itemCount: Array.isArray(hc.cart) ? hc.cart.length : 0,
      total: Number(hc.total || 0),
      source: "POS_LOCAL",
      items: hc.cart || []
    });
  }
  for (const s of sales) {
    if (s.status === "HOLD") {
      if (selectedBranchId !== "ALL" && s.branchId && s.branchId !== selectedBranchId) {
        continue;
      }
      list.push({
        id: s.id,
        refNo: s.invoiceNo || s.invoiceNumber || "-",
        heldAt: s.createdAt || "-",
        patientName: s.patientName || "Pasien Umum",
        customerName: s.customerName || "Pelanggan Umum",
        customerType: s.transactionType || "UMUM",
        itemCount: Array.isArray(s.items) ? s.items.length : Number(s.itemsCount || 0),
        total: Number(s.grandTotal || 0),
        source: "SERVER_DB",
        items: s.items || [],
        rawSale: s
      });
    }
  }
  return list;
}

export function buildVoidedItems(
  sales: any[],
  localPendingSalesList: any[],
  localHeldCarts: any[],
  selectedBranchId: string
): VoidedItemAuditRecord[] {
  const records: VoidedItemAuditRecord[] = [];
  const seenItemKeys = new Set<string>();

  // A. Dari Server Database
  for (const sale of sales) {
    if (selectedBranchId !== "ALL" && sale.branchId && sale.branchId !== selectedBranchId) {
      continue;
    }
    if (Array.isArray(sale.items)) {
      for (const it of sale.items) {
        if (isItemTrulyVoided(it)) {
          const key = it.id || `${sale.id}-${it.productId || it.productName}`;
          seenItemKeys.add(key);
          const origQty = Number(it.originalQty) > 0 ? Number(it.originalQty) : 1;
          const price = Number(it.price || it.unitPrice || 0);
          records.push({
            id: key,
            transactionId: sale.id,
            invoiceNo: sale.invoiceNo || sale.invoiceNumber || "-",
            createdAt: sale.createdAt || "-",
            cashierName: sale.cashierName || "Kasir",
            branchName: sale.branchName || "Pusat",
            customerName: sale.customerName || "Umum",
            productName: it.productName || it.name || "Obat",
            batchNo: it.batchNo || "-",
            unit: it.unit || it.unitName || "PCS",
            originalQty: origQty,
            price,
            lostSubtotal: origQty * price,
            voidReason: it.voidReason || "Dinolkan di keranjang kasir",
            parentSale: sale
          });
        }
      }
    }
  }

  // B. Dari IndexedDB Pending Sales Kasir
  for (const ps of localPendingSalesList) {
    const p = ps.payload || ps;
    if (selectedBranchId !== "ALL" && p.branchId && p.branchId !== selectedBranchId) {
      continue;
    }
    if (Array.isArray(p.items)) {
      for (const it of p.items) {
        if (isItemTrulyVoided(it)) {
          const key = it.id || `${ps.id || p.invoiceNumber}-${it.productId || it.name}`;
          if (seenItemKeys.has(key)) continue;
          seenItemKeys.add(key);

          const origQty = Number(it.originalQty) > 0 ? Number(it.originalQty) : 1;
          const price = Number(it.unitPrice || it.price || 0);
          const saleDate = ps.createdAt ? new Date(ps.createdAt).toLocaleString("id-ID") : "Baru saja (Lokal)";

          const normalizedParentSale = {
            id: ps.id || "LOCAL-PENDING",
            invoiceNo: ps.invoiceNo || p.invoiceNumber || p.invoiceNo || "INV-OFFLINE",
            invoiceNumber: ps.invoiceNo || p.invoiceNumber || p.invoiceNo || "INV-OFFLINE",
            createdAt: saleDate,
            cashierName: p.cashierName || "Kasir Utama",
            branchName: "Kasir POS (Lokal / Antrean Sync)",
            customerName: p.customerName || p.patientName || "Pelanggan Umum",
            patientName: p.patientName || p.customerName || "Pasien Umum",
            transactionType: p.customerType || "UMUM",
            paymentMethod: p.paymentMethod || "CASH",
            subtotal: p.subtotal || 0,
            grandTotal: p.grandTotal || 0,
            paidAmount: p.cashPaid || p.grandTotal || 0,
            status: p.status || "COMPLETED",
            items: p.items.map((pi: any) => ({
              id: pi.id,
              productName: pi.name || pi.productName || "Obat",
              batchNo: (pi.batches && pi.batches[0]?.batchNo) || "BATCH-REG",
              expDate: (pi.batches && pi.batches[0]?.expiryDate) || "-",
              qty: Number(pi.quantity !== undefined ? pi.quantity : (pi.qty || 0)),
              unit: pi.selectedUnit || pi.unit || "PCS",
              price: Number(pi.unitPrice || pi.price || 0),
              subtotal: Number(pi.subtotal || 0),
              isVoided: Boolean(pi.isVoided || Number(pi.quantity || 0) <= 0),
              originalQty: pi.originalQty || 1,
              voidReason: pi.voidReason || null
            }))
          };

          records.push({
            id: key,
            transactionId: ps.id || "LOKAL-OFFLINE",
            invoiceNo: ps.invoiceNo || p.invoiceNumber || p.invoiceNo || "INV-OFFLINE",
            createdAt: saleDate,
            cashierName: p.cashierName || "Kasir Utama",
            branchName: "Kasir POS (Lokal / Antrean Sync)",
            customerName: p.customerName || p.patientName || "Pelanggan Umum",
            productName: it.name || it.productName || "Obat",
            batchNo: (it.batches && it.batches[0]?.batchNo) || "-",
            unit: it.selectedUnit || it.unit || "PCS",
            originalQty: origQty,
            price,
            lostSubtotal: origQty * price,
            voidReason: it.voidReason || "Dinolkan di keranjang kasir",
            parentSale: normalizedParentSale
          });
        }
      }
    }
  }

  // C. Dari Antrean Parkir / Held Carts
  for (const hc of localHeldCarts) {
    if (Array.isArray(hc.cart)) {
      for (const it of hc.cart) {
        if (isItemTrulyVoided(it)) {
          const key = `held-${hc.id}-${it.productId || it.name}`;
          if (seenItemKeys.has(key)) continue;
          seenItemKeys.add(key);

          const origQty = Number(it.originalQty) > 0 ? Number(it.originalQty) : 1;
          const price = Number(it.unitPrice || it.price || 0);

          const normalizedHeldSale = {
            id: hc.id,
            invoiceNo: `HOLD: ${hc.refNo || hc.id}`,
            invoiceNumber: `HOLD: ${hc.refNo || hc.id}`,
            createdAt: hc.heldAt || "Parkir Kasir",
            cashierName: "Kasir (Parkir)",
            branchName: "Kasir POS (F6 Parkir)",
            customerName: hc.customerName || hc.patientName || "Pelanggan Umum",
            patientName: hc.patientName || "Pasien Umum",
            transactionType: hc.customerType || "UMUM",
            paymentMethod: "HOLD",
            subtotal: hc.total || 0,
            grandTotal: hc.total || 0,
            paidAmount: 0,
            status: "HOLD",
            items: hc.cart.map((hi: any) => ({
              id: hi.id,
              productName: hi.name || hi.productName || "Obat",
              batchNo: "-",
              expDate: "-",
              qty: Number(hi.quantity || 0),
              unit: hi.selectedUnit || hi.unit || "PCS",
              price: Number(hi.unitPrice || hi.price || 0),
              subtotal: Number(hi.subtotal || 0),
              isVoided: Boolean(hi.isVoided || Number(hi.quantity || 0) <= 0),
              originalQty: hi.originalQty || 1,
              voidReason: hi.voidReason || null
            }))
          };

          records.push({
            id: key,
            transactionId: hc.id,
            invoiceNo: `HOLD: ${hc.refNo || hc.id}`,
            createdAt: hc.heldAt || "Parkir Kasir",
            cashierName: "Kasir (Parkir)",
            branchName: "Kasir POS (F6 Parkir)",
            customerName: hc.customerName || hc.patientName || "Pelanggan Umum",
            productName: it.name || it.productName || "Obat",
            batchNo: "-",
            unit: it.selectedUnit || it.unit || "PCS",
            originalQty: origQty,
            price,
            lostSubtotal: origQty * price,
            voidReason: it.voidReason || "Dinolkan saat transaksi diparkir",
            parentSale: normalizedHeldSale
          });
        }
      }
    }
  }

  return records;
}

/**
 * Memetakan transaksi antrean Dexie (LocalPendingSale) ke kontrak baris Riwayat Penjualan
 * agar SalesTable, ModalSalesDetail, dan ThermalReceiptSheet menampilkan item, batch, & harga lengkap saat offline.
 */
export function mapPendingSaleToSalesRow(
  s: any,
  branches: Array<{ id: string; name?: string }> = [],
  fallbackBranchName = "Cabang Lokal",
  fallbackCashierName = "Kasir",
  defaultBranchId = ""
) {
  const p = s?.payload || {};
  const payMethod = String(p.paymentMethod || "CASH").toUpperCase();
  const grandTotal = Number(p.grandTotal || 0);
  const paidAmount = Number(p.cashPaid ?? grandTotal);
  const rawItems = Array.isArray(p.items) ? p.items : [];

  const normalizedItems = rawItems.map((it: any) => {
    const qty = Number(it.quantity ?? it.qty ?? 0);
    const unitPrice = Number(it.unitPrice ?? it.price ?? 0);
    const firstBatch = Array.isArray(it.batches) && it.batches.length > 0 ? it.batches[0] : null;
    const isVoided = Boolean(it.isVoided || qty <= 0);
    return {
      id: it.id,
      productId: it.productId,
      productName: it.name || it.productName || "Obat",
      unit: it.selectedUnit || it.unit || "PCS",
      qty,
      quantity: qty,
      price: unitPrice,
      unitPrice,
      subtotal: Number(it.subtotal ?? qty * unitPrice),
      batchNo: it.batchNo || firstBatch?.batchNumber || (firstBatch ? "FEFO-LOKAL" : "-"),
      expDate: it.expDate || firstBatch?.expiryDate || "-",
      batches: Array.isArray(it.batches) ? it.batches : [],
      isVoided,
      originalQty: it.originalQty ?? (isVoided ? 1 : qty),
      voidReason: it.voidReason || null
    };
  });

  const matchedBranch = branches.find((b) => b.id === p.branchId);

  return {
    id: s.id,
    invoiceNo: s.invoiceNo,
    invoiceNumber: s.invoiceNo,
    branchId: p.branchId || defaultBranchId,
    branchName: matchedBranch?.name || fallbackBranchName,
    customerName: p.customerName || p.patientName || "Pelanggan Umum",
    patientName: p.patientName || "",
    doctorName: p.doctorName || "",
    cashierName: p.cashierName || fallbackCashierName,
    transactionType: p.customerType || "UMUM",
    paymentMethod: payMethod,
    paymentStatus: payMethod === "TEMPO" ? "UNPAID" : "PAID",
    status: p.status || "COMPLETED",
    subtotal: Number(p.subtotal || grandTotal),
    discountAmount: Number(p.invoiceDiscount || p.discountAmount || 0),
    taxAmount: Number(p.taxAmount || 0),
    tuslahAmount: Number(p.tuslahAmount || 0),
    embalaseAmount: Number(p.embalaseAmount || 0),
    grandTotal,
    paidAmount,
    changeAmount: Number(p.changeAmount || 0),
    createdAt: s.createdAt,
    transactionTime: s.createdAt,
    itemsCount: normalizedItems.filter((i: any) => !i.isVoided && i.qty > 0).length || normalizedItems.length,
    items: normalizedItems,
    isLocalPending: s.synced === 0
  };
}
