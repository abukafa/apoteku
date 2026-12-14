import { api } from "$lib/services/api";
import { generateUuid } from "$lib/utils/uuid";
import { calculatePriceGrowthFromCatalog } from "@apoteku/core";
import type { PurchaseInvoiceRecord, PurchaseOrderRecord } from "./types";

export function getSpCandidateUnits(prod: any, includeAll = false): any[] {
  if (!prod) return [];
  const all = Array.isArray(prod.units) ? prod.units : [];
  if (includeAll) return all;
  if (Array.isArray(prod.purchaseUnits) && prod.purchaseUnits.length > 0) {
    return prod.purchaseUnits;
  }
  const flagged = all.filter((u: any) => Boolean(u.isPurchaseUnit));
  if (flagged.length > 0) return flagged;
  const packUnits = all.filter((u: any) => Number(u.conversionFactor || 1) > 1);
  return packUnits.length > 0 ? packUnits : all;
}

export function resolvePurchaseUnitMeta(prod: any, unitName?: string) {
  const targetUpper = String(unitName || "").trim().toUpperCase();
  const candidates = getSpCandidateUnits(prod, false);
  const allUnits: any[] = Array.isArray(prod?.units) ? prod.units : [];
  const matched =
    (targetUpper
      ? allUnits.find((u: any) => String(u.unitName || "").trim().toUpperCase() === targetUpper)
      : undefined) ||
    (prod?.defaultPurchaseUnit
      ? allUnits.find(
          (u: any) =>
            String(u.unitName || "").trim().toUpperCase() ===
            String(prod.defaultPurchaseUnit).trim().toUpperCase()
        )
      : undefined) ||
    candidates[0] ||
    allUnits[0];

  const unit = matched?.unitName || targetUpper || prod?.defaultPurchaseUnit || prod?.baseUnit || "BOX";
  const factor = Math.max(1, Number(matched?.conversionFactor || 1));
  const baseUnit = prod?.baseUnit || "PCS";
  const explicitUnitBuy = Number(matched?.estimatedBuyPrice ?? matched?.buyPrice ?? 0);
  const refBaseBuy = Number(prod?.buyPrice || prod?.referenceBuyPriceBase || 0);
  const buyPrice =
    explicitUnitBuy > 0
      ? Math.round(explicitUnitBuy)
      : refBaseBuy > 0
        ? Math.round(refBaseBuy * factor)
        : 0;
  return { prod, unit, factor, baseUnit, buyPrice };
}

export function resolveInvoiceUnitMeta(products: any[], productIdOrName: string, unitName?: string) {
  const prod = products.find((p) => p.id === productIdOrName || p.name === productIdOrName);
  return resolvePurchaseUnitMeta(prod, unitName);
}

export interface LastOrderResult {
  found: boolean;
  sourceType: "SP" | "INVOICE";
  referenceNumber: string;
  orderDate: string;
  itemCount: number;
  rawItems: any[];
}

export async function detectLastOrderForSp(
  supplierName: string,
  branchId: string,
  context: {
    suppliers: any[];
    purchaseOrders: any[];
    invoices: any[];
    products: any[];
    api: any;
  }
): Promise<LastOrderResult | null> {
  if (!supplierName || !branchId) return null;

  const { suppliers, purchaseOrders, invoices, products, api } = context;
  const targetSupplier = suppliers.find(
    (s) => s.name.trim().toLowerCase() === supplierName.trim().toLowerCase()
  );
  const targetSupId = targetSupplier?.id;
  const targetSupName = supplierName.trim().toLowerCase();

  const matchingPOs = purchaseOrders.filter((sp) => {
    const branchMatch = branchId === "ALL" || sp.branchId === branchId;
    const supMatch =
      sp.supplierName?.trim().toLowerCase() === targetSupName ||
      Boolean(targetSupId && sp.supplierId === targetSupId);
    return branchMatch && supMatch;
  });

  const matchingInvoices = invoices.filter((inv) => {
    const branchMatch = branchId === "ALL" || inv.branchId === branchId;
    const supMatch =
      inv.supplierName?.trim().toLowerCase() === targetSupName ||
      Boolean(targetSupId && inv.supplierId === targetSupId);
    return branchMatch && supMatch;
  });

  let latestPO: any;
  if (matchingPOs.length > 0) {
    latestPO = [...matchingPOs].sort(
      (a, b) => new Date(b.orderDate).getTime() - new Date(a.orderDate).getTime()
    )[0];
  }

  let latestInv: any;
  if (matchingInvoices.length > 0) {
    latestInv = [...matchingInvoices].sort(
      (a, b) => new Date(b.invoiceDate).getTime() - new Date(a.invoiceDate).getTime()
    )[0];
  }

  let chosenType: "SP" | "INVOICE" | null = null;
  if (latestPO && latestInv) {
    const poTime = new Date(latestPO.orderDate).getTime();
    const invTime = new Date(latestInv.invoiceDate).getTime();
    chosenType = poTime >= invTime ? "SP" : "INVOICE";
  } else if (latestPO) {
    chosenType = "SP";
  } else if (latestInv) {
    chosenType = "INVOICE";
  }

  if (chosenType === "SP" && latestPO) {
    let items: any[] = [];
    if (Array.isArray(latestPO.items) && latestPO.items.length > 0) {
      items = latestPO.items;
    } else {
      try {
        const poDetailRes = await api.erp.getPurchaseOrderById(latestPO.id);
        if (poDetailRes?.success && Array.isArray(poDetailRes.data?.items)) {
          items = poDetailRes.data.items;
        }
      } catch (_) {}
    }

    if (items.length > 0) {
      const mapped = items.map((it) => {
        const prod = products.find((p) => p.id === it.productId || p.name === it.productName);
        const meta = resolvePurchaseUnitMeta(prod, it.unit);
        return {
          productId: it.productId || prod?.id || generateUuid(),
          productName: it.productName,
          unit: it.unit || meta.unit,
          qty: Math.max(1, Number(it.qty || it.qtyOrdered || 1)),
          estimatedHna: Number(it.estimatedHna || meta.buyPrice || 0),
          selected: true,
          isFromPreviousOrder: true
        };
      });

      return {
        found: true,
        sourceType: "SP",
        referenceNumber: latestPO.orderNumber,
        orderDate: latestPO.orderDate,
        itemCount: mapped.length,
        rawItems: mapped
      };
    }
  } else if (chosenType === "INVOICE" && latestInv) {
    let invoiceItems: any[] = [];
    try {
      const invDetailRes = await api.erp.getPurchaseById(latestInv.id);
      if (invDetailRes?.success && Array.isArray(invDetailRes.data?.items)) {
        invoiceItems = invDetailRes.data.items;
      }
    } catch (_) {}

    if (invoiceItems.length > 0) {
      const mapped = invoiceItems.map((it) => {
        const prod = products.find((p) => p.id === it.productId || p.name === it.productName);
        const meta = resolvePurchaseUnitMeta(prod, it.unit);
        return {
          productId: it.productId || prod?.id || generateUuid(),
          productName: it.productName,
          unit: it.unit || meta.unit,
          qty: Math.max(1, Number(it.qty || 1)),
          estimatedHna: Number(it.hna || meta.buyPrice || 0),
          selected: true,
          isFromPreviousOrder: true
        };
      });

      return {
        found: true,
        sourceType: "INVOICE",
        referenceNumber: latestInv.invoiceNumber,
        orderDate: latestInv.invoiceDate,
        itemCount: mapped.length,
        rawItems: mapped
      };
    }
  }

  return null;
}

export function calcRowSubtotal(item: any): number {
  if (item.isRejected || (item.qty || 0) <= 0) return 0;
  const qty = Number(item.qty || 0);
  const hna = Number(item.hna || 0);
  const disc1 = Number(item.disc1 || 0);
  const disc2 = Number(item.disc2 || 0);
  const gross = qty * hna;
  const netAfterDisc1 = gross * (1 - disc1 / 100);
  const netAfterDisc2 = netAfterDisc1 * (1 - disc2 / 100);
  return Math.round(netAfterDisc2);
}

export function prepareInvoiceItemsFromSp(
  itemsToLoad: any[],
  products: any[],
  includeFulfilled = false
): { items: any[]; fulfilledCount: number } {
  if (!itemsToLoad || itemsToLoad.length === 0) {
    const p = products[0];
    const meta = resolveInvoiceUnitMeta(products, p?.id || "");
    return {
      items: [
        {
          productId: p?.id || "",
          productName: p?.name || "Produk",
          batchNo: `BCH-${Date.now().toString().slice(-6)}`,
          expiredDate: "2027-12-31",
          unit: meta.unit,
          conversionFactor: meta.factor,
          baseUnit: meta.baseUnit,
          qty: 1,
          hna: meta.buyPrice,
          growPrice: 0,
          updateCatalogHna: false,
          updateCatalogHnaTouched: false,
          disc1: 0,
          disc2: 0,
          isRejected: false,
          discrepancyReason: "",
          showDiscrepancyMenu: false
        }
      ],
      fulfilledCount: 0
    };
  }

  const pendingItems = itemsToLoad.filter((it) => {
    const ordered = it.qtyOrdered ?? it.qty;
    const remaining = it.qtyRemaining !== undefined ? it.qtyRemaining : ordered;
    return remaining > 0;
  });

  const fulfilledCount = itemsToLoad.length - pendingItems.length;
  const targetItems = (!includeFulfilled && pendingItems.length > 0) ? pendingItems : itemsToLoad;

  const items = targetItems.map((it, idx) => {
    const ordered = it.qtyOrdered ?? it.qty;
    const remaining = it.qtyRemaining !== undefined ? it.qtyRemaining : ordered;
    const estHna = Number(it.estimatedHna || 0);
    const unitStr = it.unit || "BOX";
    const meta = resolveInvoiceUnitMeta(products, it.productId || it.productName, unitStr);
    const initialHna = estHna > 0 ? estHna : meta.buyPrice;
    const initGrowth = calculatePriceGrowthFromCatalog(meta.buyPrice, initialHna);
    return {
      poItemId: it.id,
      productId: it.productId,
      productName: it.productName,
      batchNo: `BCH-${Date.now().toString().slice(-4)}${idx + 1}`,
      expiredDate: "2027-12-31",
      unit: unitStr,
      conversionFactor: meta.factor,
      baseUnit: meta.baseUnit,
      qtyOrdered: ordered,
      qtyRemaining: remaining,
      qty: remaining > 0 ? remaining : 0,
      estimatedHna: estHna,
      hna: initialHna,
      growPrice: initGrowth.growPrice,
      growPercent: initGrowth.growPercent,
      updateCatalogHna: initGrowth.growPrice !== 0,
      updateCatalogHnaTouched: false,
      disc1: 0,
      disc2: 0,
      isRejected: false,
      discrepancyReason: "",
      showDiscrepancyMenu: false
    };
  });

  return { items, fulfilledCount };
}

export function mapPurchaseRecord(p: any, defaultBranchName = "Apotek Hafidz Farma"): PurchaseInvoiceRecord {
  const todayStr = new Date().toISOString().slice(0, 10);
  const dueStr = p.dueDate ? String(p.dueDate).slice(0, 10) : "";
  let status: "PAID" | "PARTIAL" | "UNPAID" | "OVERDUE" = p.isPaidOff
    ? "PAID"
    : (Number(p.paidAmount) > 0 ? "PARTIAL" : "UNPAID");
  if (!p.isPaidOff && dueStr && dueStr < todayStr) {
    status = "OVERDUE";
  }
  return {
    id: p.id,
    invoiceNumber: p.invoiceNumber,
    poNumber: p.poNumber,
    supplierId: p.supplierId || "",
    supplierName: p.supplierName || (p.isCredit === false ? "Pembelian Langsung" : "Distributor Farmasi"),
    directVendorName: p.directVendorName,
    branchId: p.branchId || "1",
    branchName: p.branchName || defaultBranchName,
    invoiceDate: p.invoiceDate || p.receiveDate,
    dueDate: p.dueDate,
    isCredit: p.isCredit !== false,
    paymentMethod: p.paymentMethod,
    paymentAccount: p.paymentAccount,
    totalAmount: Number(p.grandTotal ?? p.totalAmount ?? 0),
    paidAmount: Number(p.paidAmount ?? 0),
    status,
    itemsCount: Number(p.itemsCount ?? 1),
    taxPercent: Number(p.taxPercent ?? (Number(p.taxAmount || 0) > 0 ? 11 : 0)),
    notes: p.notes || (p.isCredit === false ? "Pembelian Langsung (Lunas)" : "Faktur Pembelian PBF Terverifikasi"),
    items: p.items,
    payments: p.payments
  };
}

export async function fetchInvoiceDetail(inv: PurchaseInvoiceRecord): Promise<PurchaseInvoiceRecord> {
  let currentDetail: PurchaseInvoiceRecord = { ...inv };
  try {
    const [detailRes, payRes] = await Promise.all([
      api.erp.getPurchaseById(inv.id),
      api.finance.getDebtPayments({ invoiceId: inv.id })
    ]);

    if (detailRes?.success && detailRes.data) {
      currentDetail = {
        ...currentDetail,
        ...detailRes.data,
        items: detailRes.data.items || []
      };
    }

    if (payRes?.success && Array.isArray(payRes.data)) {
      currentDetail.payments = payRes.data.map((p: any) => ({
        paymentNumber: p.paymentNumber,
        paymentDate: p.paymentDate,
        paymentMethod: p.paymentMethod,
        amountPaid: Number(p.amountPaid)
      }));
    }
  } catch (_) {}
  return currentDetail;
}

export async function fetchSpForPrint(
  sp: PurchaseOrderRecord,
  branches: any[],
  tenant: { name?: string; address?: string; city?: string; phone?: string; siaNumber?: string; pharmacistName?: string; sipaNumber?: string; signatureUrl?: string; stampUrl?: string }
): Promise<PurchaseOrderRecord> {
  const br = branches.find((b: any) => b.id === sp.branchId || (sp.branchName && b.name === sp.branchName));
  const brPharmacist = Array.isArray(br?.pharmacistName) ? br.pharmacistName[0] : br?.pharmacistName;
  const brSipa = Array.isArray(br?.sipaNumber) ? br.sipaNumber[0] : br?.sipa;
  const resolvedBranchName = sp.branchName || br?.name || tenant.name;
  const resolvedBranchAddress = sp.branchAddress || br?.address || (tenant.city ? `${tenant.address}, ${tenant.city}` : tenant.address);
  const resolvedBranchPhone = sp.branchPhone || br?.phone || tenant.phone;
  const resolvedBranchSia = sp.branchSiaNumber || br?.siaNumber || br?.sia || tenant.siaNumber;
  const resolvedBranchSignature = sp.branchSignatureUrl || br?.signatureUrl || tenant.signatureUrl;
  const resolvedBranchStamp = sp.branchStampUrl || br?.stampUrl || tenant.stampUrl;
  const resolvedPharmacist = sp.pharmacistName || brPharmacist || tenant.pharmacistName || "";
  const resolvedSipa = sp.sipa || brSipa || tenant.sipaNumber || "";

  let resolvedSp: PurchaseOrderRecord = {
    ...sp,
    branchName: resolvedBranchName,
    branchAddress: resolvedBranchAddress,
    branchPhone: resolvedBranchPhone,
    branchSiaNumber: resolvedBranchSia,
    branchSignatureUrl: resolvedBranchSignature,
    branchStampUrl: resolvedBranchStamp,
    pharmacistName: resolvedPharmacist,
    sipa: resolvedSipa
  };
  if (!sp.items || sp.items.length === 0) {
    try {
      const detailRes = await api.erp.getPurchaseOrderById(sp.id);
      if (detailRes?.success && Array.isArray(detailRes.data?.items)) {
        const d = detailRes.data;
        const dPharmacist = Array.isArray(d?.branchPharmacistName) ? d.branchPharmacistName[0] : d?.pharmacistName;
        const dSipa = Array.isArray(d?.branchSipaNumber) ? d.branchSipaNumber[0] : d?.sipa;
        resolvedSp = {
          ...resolvedSp,
          ...d,
          branchName: d?.branchName || resolvedBranchName,
          branchAddress: d?.branchAddress || resolvedBranchAddress,
          branchPhone: d?.branchPhone || resolvedBranchPhone,
          branchSiaNumber: d?.branchSiaNumber || resolvedBranchSia,
          branchSignatureUrl: d?.branchSignatureUrl || resolvedBranchSignature,
          branchStampUrl: d?.branchStampUrl || resolvedBranchStamp,
          pharmacistName: dPharmacist || resolvedPharmacist,
          sipa: dSipa || resolvedSipa,
          items: d.items
        };
      }
    } catch (_) {}
  }
  return resolvedSp;
}
