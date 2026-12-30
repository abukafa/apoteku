import { api } from "$lib/services/api";
import { mockApi } from "$lib/services/mock-api";
import { alertStore } from "$lib/stores/alertStore.svelte";
import type { NewReturFormData, CustomerReturnRecord, SupplierReturnRecord } from "./types";

export async function fetchInitialReturnData(canSupplierReturn: boolean) {
  const [branchList, suppRes, custList, purchaseRes, salesRes] = await Promise.all([
    api.erp.getBranches().catch(() => ({ success: false, data: [] })),
    canSupplierReturn
      ? api.erp.getSuppliers().catch(() => ({ success: false, data: [] }))
      : Promise.resolve({ success: true, data: [] }),
    api.erp.getCustomers().catch(() => ({ success: false, data: [] })),
    canSupplierReturn
      ? api.erp.getPurchases(100).catch(() => ({ success: false, data: [] }))
      : Promise.resolve({ success: true, data: [] }),
    api.erp.getSales(100).catch(() => ({ success: false, data: [] }))
  ]);

  const branches = branchList?.data || (Array.isArray(branchList) ? branchList : []);
  const suppliers = suppRes?.success && Array.isArray(suppRes.data) ? suppRes.data : Array.isArray(suppRes) ? suppRes : [];
  const customers = custList?.data || (Array.isArray(custList) ? custList : []);
  const purchaseInvoices = purchaseRes?.success && Array.isArray(purchaseRes.data) ? purchaseRes.data : Array.isArray(purchaseRes) ? purchaseRes : [];
  const salesInvoices = salesRes?.success && Array.isArray(salesRes.data) ? salesRes.data : Array.isArray(salesRes) ? salesRes : [];

  return { branches, suppliers, customers, purchaseInvoices, salesInvoices };
}

export async function fetchReturnsForBranch(targetBranch: string, canCustomerReturn: boolean, canSupplierReturn: boolean) {
  const [custRetRes, suppRetRes] = await Promise.all([
    canCustomerReturn
      ? api.returns.getCustomerReturns({ branchId: targetBranch }).catch(() => ({ success: false, data: [] }))
      : Promise.resolve({ success: true, data: [] }),
    canSupplierReturn
      ? api.returns.getSupplierReturns({ branchId: targetBranch }).catch(() => ({ success: false, data: [] }))
      : Promise.resolve({ success: true, data: [] })
  ]);
  const customerReturns = custRetRes?.success && Array.isArray(custRetRes.data) ? custRetRes.data : [];
  const supplierReturns = suppRetRes?.success && Array.isArray(suppRetRes.data) ? suppRetRes.data : [];
  return { customerReturns, supplierReturns };
}

export async function saveNewReturn(
  form: NewReturFormData,
  totalAmount: number,
  cashierOrPic: string
): Promise<{ success: boolean; data?: CustomerReturnRecord | SupplierReturnRecord; error?: string }> {
  const qtyVal = Number(form.qty) || 0;
  if (form.returCategory === "PENJUALAN") {
    return api.returns.createCustomerReturn({
      branchId: form.branchId,
      customerName: form.customerName || "Pelanggan Umum (Walk-in)",
      originalTrx: form.referenceNo || "PJ-UMUM",
      productId: form.productId || undefined,
      productName: form.productName,
      batchNo: form.batchNo || "BATCH-REG",
      qty: qtyVal,
      unit: form.unit,
      refundAmount: totalAmount,
      stockDisposition: form.stockDisposition,
      compensationType: form.compensationType,
      reason: form.reason.trim() || "Retur penjualan terverifikasi",
      cashier: cashierOrPic || "apt. Hafidz Nurul"
    });
  } else {
    return api.returns.createSupplierReturn({
      branchId: form.branchId,
      supplierName: form.supplierName || "Distributor PBF",
      invoiceRef: form.referenceNo || "FP-PBF",
      productId: form.productId || undefined,
      productName: form.productName,
      batchNo: form.batchNo || "BATCH-REG",
      qty: qtyVal,
      unit: form.unit,
      totalValue: totalAmount,
      settlementType: form.settlementType,
      reason: form.reason.trim() || "Klaim retur barang ke PBF",
      pic: cashierOrPic || "apt. Hafidz Nurul"
    });
  }
}
