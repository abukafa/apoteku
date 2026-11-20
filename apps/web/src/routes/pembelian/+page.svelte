<script lang="ts">
  import { onMount } from "svelte";
  import {
    ShoppingBag,
    Plus,
    FileText,
    Clock,
    CheckCircle2,
    AlertCircle,
    Printer,
    Truck,
    Building2,
    Trash2,
    BanIcon,
    CreditCard,
    Eye,
    ArrowRightLeft,
    Store,
    X,
    Info,
    Ban,
    RefreshCw,
    Sparkles,
    User
  } from "lucide-svelte";
  import PageHeader from "$lib/components/ui/PageHeader.svelte";
  import MetricCard from "$lib/components/ui/MetricCard.svelte";
  import DataTable from "$lib/components/ui/DataTable.svelte";
  import SortableTh from "$lib/components/ui/SortableTh.svelte";
  import { compareTableValues, type SortDirection, type SortState } from "$lib/components/ui/DataTable.types";
  import Badge from "$lib/components/ui/Badge.svelte";
  import Select from "$lib/components/ui/Select.svelte";
  import SearchableSelect from "$lib/components/ui/SearchableSelect.svelte";
  import { alertStore } from "$lib/stores/alertStore.svelte";
  import { portal } from "$lib/actions/portal";
  import { api } from "$lib/services/api";
  import { mockApi } from "$lib/services/mock-api";
  import { authStore } from "$lib/stores/authStore.svelte";
  import { tenantStore } from "$lib/stores/tenantStore.svelte";
  import { formatRupiah, formatPurchaseOrderNumber, calculateInvoiceLineNet } from "@apoteku/core";

  interface InvoiceItemRow {
    productId: string;
    productName: string;
    batchNo: string;
    expiredDate: string;
    unit: string;
    conversionFactor?: number;
    baseUnit?: string;
    qty: number;
    hna: number;
    disc1: number;
    disc2: number;
    subtotal?: number;
    poItemId?: string;
    qtyOrdered?: number;
    qtyRemaining?: number;
    estimatedHna?: number;
    discrepancyReason?: string;
    isRejected?: boolean;
    showDiscrepancyMenu?: boolean;
  }

  interface PurchaseInvoiceRecord {
    id: string;
    invoiceNumber: string;
    poNumber?: string;
    supplierId: string;
    supplierName: string;
    branchId: string;
    branchName: string;
    invoiceDate: string;
    dueDate: string;
    totalAmount: number;
    paidAmount: number;
    status: string;
    itemsCount: number;
    taxPercent: number;
    notes: string;
    receivedBy?: string;
    receivedByName?: string;
    items?: InvoiceItemRow[];
    payments?: {
      paymentNumber: string;
      paymentDate: string;
      paymentMethod: string;
      amountPaid: number;
    }[];
  }

  interface SpItemRow {
    id?: string;
    productId: string;
    productName: string;
    qty: number;
    qtyOrdered?: number;
    qtyReceived?: number;
    qtyRemaining?: number;
    unit: string;
    estimatedHna: number;
    subtotal?: number;
    notes?: string;
    selected?: boolean;
    isFromPreviousOrder?: boolean;
  }

  interface PurchaseOrderRecord {
    id: string;
    orderNumber: string;
    orderType: string;
    supplierId: string;
    supplierName: string;
    branchId: string;
    branchName?: string;
    branchAddress?: string;
    branchPhone?: string;
    orderDate: string;
    status: string;
    pharmacistName: string;
    sipa: string;
    totalItems: number;
    estimatedAmount: number;
    createdBy?: string;
    createdByName?: string;
    items?: SpItemRow[];
  }

  interface ConsignmentRecord {
    id: string;
    receiptId?: string;
    receiptNumber: string;
    purchaseOrderId?: string | null;
    poNumber?: string | null;
    branchId?: string;
    branchName?: string;
    supplierId?: string;
    supplierName: string;
    date: string;
    productId?: string;
    productName: string;
    baseUnit?: string;
    unitName?: string;
    conversionFactor?: number;
    batchNo?: string;
    expiredDate?: string;
    receivedUnitQty?: number;
    receivedQty: number;
    soldQty: number;
    settledQty?: number;
    unsettledSoldQty?: number;
    returnedQty?: number;
    lostQty?: number;
    remainingQty: number;
    unitPrice: number;
    sellingPrice: number;
    unsettledAmount: number;
    totalPaidAmount?: number;
    status: string;
  }

  interface ConsignmentSettlementRecord {
    id: string;
    settlementNumber: string;
    settlementDate: string;
    branchId: string;
    branchName: string;
    supplierName: string;
    totalSoldAmount: number;
    discountAmount: number;
    totalPaidAmount: number;
    paymentMethod: string;
    notes: string;
    items: Array<{
      id: string;
      productName: string;
      baseUnit: string;
      batchNo: string;
      soldQty: number;
      returnedQty: number;
      lostQty: number;
      unitCost: number;
      subtotalPayable: number;
    }>;
  }

  interface KsnItemRow {
    poItemId?: string;
    productId: string;
    productName: string;
    unitName: string;
    batchNo: string;
    expiredDate: string;
    receivedQty: number;
    unitPrice: number;
    sellingPrice: number;
  }

  // Master Data & State
  let invoices = $state<PurchaseInvoiceRecord[]>([]);
  let purchaseOrders = $state<PurchaseOrderRecord[]>([]);
  let consignments = $state<ConsignmentRecord[]>([]);
  let consignmentSettlements = $state<ConsignmentSettlementRecord[]>([]);
  let ksnSubView = $state<"titipan" | "riwayat">("titipan");
  let suppliers = $state<any[]>([]);
  let products = $state<any[]>([]);
  let branches = $state<any[]>([]);

  // Navigation & Filters
  let selectedBranchId = $state(authStore.isAllBranches ? "ALL" : (authStore.user?.branchId || "1"));
  const canCreatePO = $derived(authStore.can("purchase:order:create"));
  const canReceiveInvoice = $derived(authStore.can("purchase:invoice:receive"));
  const canPayDebt = $derived(authStore.can("finance:debt:pay"));
  let activeTab = $state<"faktur" | "sp" | "konsinyasi">("faktur");
  let invoiceStatusFilter = $state<"ALL" | "UNPAID" | "PARTIAL" | "OVERDUE" | "DUE_SOON" | "PAID">("ALL");
  let searchQuery = $state("");
  let spSearchQuery = $state("");
  let ksnSearchQuery = $state("");

  function mapPurchaseRecord(p: any): PurchaseInvoiceRecord {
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
      supplierName: p.supplierName || "Distributor Farmasi",
      branchId: p.branchId || "1",
      branchName: p.branchName || tenantStore.current.name || "Apotek Hafidz Farma",
      invoiceDate: p.invoiceDate || p.receiveDate,
      dueDate: p.dueDate,
      totalAmount: Number(p.grandTotal ?? p.totalAmount ?? 0),
      paidAmount: Number(p.paidAmount ?? 0),
      status,
      itemsCount: Number(p.itemsCount ?? 1),
      taxPercent: Number(p.taxPercent ?? 11),
      notes: p.notes || "Faktur Pembelian PBF Terverifikasi",
      items: p.items,
      payments: p.payments
    };
  }

  async function reloadInvoices() {
    try {
      const purRes = await api.erp.getPurchases(100);
      if (purRes?.success && Array.isArray(purRes.data)) {
        invoices = purRes.data.map(mapPurchaseRecord);
      }
    } catch (_) {}
  }

  async function reloadPurchaseOrders() {
    try {
      const poRes = await api.erp.getPurchaseOrders(100);
      if (poRes?.success && Array.isArray(poRes.data)) {
        purchaseOrders = poRes.data.map((po: any) => {
          const br = branches.find((b: any) => b.id === po.branchId);
          return {
            ...po,
            branchName: po.branchName || br?.name || tenantStore.current.name,
            branchAddress: po.branchAddress || br?.address || tenantStore.current.address,
            branchPhone: po.branchPhone || br?.phone || tenantStore.current.phone
          };
        });
      }
    } catch (_) {}
  }

  async function reloadConsignments() {
    try {
      const [ksnRes, stlRes] = await Promise.all([
        api.erp.getConsignments(),
        api.erp.getConsignmentSettlements()
      ]);
      if (ksnRes?.success && Array.isArray(ksnRes.data)) {
        consignments = ksnRes.data;
      }
      if (stlRes?.success && Array.isArray(stlRes.data)) {
        consignmentSettlements = stlRes.data;
      }
    } catch (_) {}
  }

  onMount(async () => {
    if (authStore.user?.branchId) {
      selectedBranchId = authStore.user.branchId;
      newInvoiceBranchId = authStore.user.branchId;
      newSpForm.branchId = authStore.user.branchId;
      newKsnForm.branchId = authStore.user.branchId;
    }
    try {
      const [purRes, poRes, suppRes, prodRes, branchRes, ksnRes, stlRes] = await Promise.all([
        api.erp.getPurchases(100),
        api.erp.getPurchaseOrders(100),
        api.erp.getSuppliers(),
        api.erp.getProducts(),
        api.erp.getBranches(),
        api.erp.getConsignments(),
        api.erp.getConsignmentSettlements()
      ]);

      if (prodRes?.success && Array.isArray(prodRes.data) && prodRes.data.length > 0) {
        products = prodRes.data;
        const preferredConsignProd = products.find((p: any) => p.isConsignment) || products[0];
        const firstProd = products[0];
        const firstMeta = resolvePurchaseUnitMeta(firstProd);

        if (newInvoiceItems.length === 1 && newInvoiceItems[0].productId === "prod-amox-500") {
          newInvoiceItems = [
            {
              productId: firstProd.id,
              productName: firstProd.name,
              batchNo: `BCH-${Date.now().toString().slice(-6)}`,
              expiredDate: "2027-12-31",
              unit: firstMeta.unit,
              conversionFactor: firstMeta.factor,
              baseUnit: firstMeta.baseUnit,
              qty: 1,
              hna: firstMeta.buyPrice,
              disc1: 0,
              disc2: 0
            }
          ];
        }
        draftSpProductName = firstProd.name;
        draftSpUnit = firstMeta.unit;
        draftSpHna = firstMeta.buyPrice;
        if (preferredConsignProd) {
          const kMeta = resolvePurchaseUnitMeta(preferredConsignProd);
          newKsnForm.items = [
            {
              productId: preferredConsignProd.id,
              productName: preferredConsignProd.name,
              unitName: kMeta.unit,
              batchNo: `KSN-${new Date().toISOString().slice(2, 10).replace(/-/g, "")}-01`,
              expiredDate: "2027-12-31",
              receivedQty: 10,
              unitPrice: kMeta.buyPrice,
              sellingPrice: Math.round(kMeta.buyPrice * 1.3)
            }
          ];
        }
      }

      if (branchRes?.success && Array.isArray(branchRes.data) && branchRes.data.length > 0) {
        branches = branchRes.data;
        if (!authStore.user?.branchId && branchRes.data[0]?.id) {
          selectedBranchId = branchRes.data[0].id;
          newInvoiceBranchId = branchRes.data[0].id;
          newSpForm.branchId = branchRes.data[0].id;
          newKsnForm.branchId = branchRes.data[0].id;
        } else if (branchRes.data[0]?.id) {
          if (newInvoiceBranchId === "ALL" || newInvoiceBranchId === "1") newInvoiceBranchId = branchRes.data[0].id;
          if (newSpForm.branchId === "ALL" || newSpForm.branchId === "1") newSpForm.branchId = branchRes.data[0].id;
          if (newKsnForm.branchId === "ALL" || newKsnForm.branchId === "1") newKsnForm.branchId = branchRes.data[0].id;
        }
      }

      if (suppRes?.success && Array.isArray(suppRes.data) && suppRes.data.length > 0) {
        suppliers = suppRes.data;
        newInvoiceSupplier = suppliers[0].name;
        newSpForm.supplierName = suppliers[0].name;
        const preferredConsignSup = suppliers.find((s: any) => s.isConsignment) || suppliers[0];
        newKsnForm.supplierName = preferredConsignSup.name;
      }

      if (poRes?.success && Array.isArray(poRes.data)) {
        purchaseOrders = poRes.data.map((po: any) => {
          const br = branches.find((b: any) => b.id === po.branchId);
          return {
            ...po,
            branchName: po.branchName || br?.name || tenantStore.current.name,
            branchAddress: po.branchAddress || br?.address || tenantStore.current.address,
            branchPhone: po.branchPhone || br?.phone || tenantStore.current.phone
          };
        });
      }

      if (purRes?.success && Array.isArray(purRes.data)) {
        invoices = purRes.data.map(mapPurchaseRecord);
      }

      if (ksnRes?.success && Array.isArray(ksnRes.data)) {
        consignments = ksnRes.data;
      }

      if (stlRes?.success && Array.isArray(stlRes.data)) {
        consignmentSettlements = stlRes.data;
      }
    } catch (err) {
      console.error("[Pembelian onMount Error]:", err);
    }
  });

  // Modals State
  let isAddInvoiceModalOpen = $state(false);
  let isInvoiceDetailModalOpen = $state(false);
  let selectedInvoiceDetail = $state<PurchaseInvoiceRecord | null>(null);

  let isAddSpModalOpen = $state(false);
  let isPrintSpModalOpen = $state(false);
  let selectedSpForPrint = $state<PurchaseOrderRecord | null>(null);

  let isPayDebtModalOpen = $state(false);
  let selectedInvoiceForPayment = $state<PurchaseInvoiceRecord | null>(null);
  let paymentAmount = $state(0);
  let paymentMethod = $state("TRANSFER_BRI");

  let isSettleKsnModalOpen = $state(false);
  let selectedKsnForSettle = $state<ConsignmentRecord | null>(null);
  let ksnSettleMethod = $state("KAS_KASIR");
  let ksnSettleSoldQty = $state(0);
  let ksnSettleReturnedQty = $state(0);
  let ksnSettleLostQty = $state(0);
  let ksnSettleDiscount = $state(0);
  let ksnSettleNotes = $state("");
  let isSettlingKsn = $state(false);

  let isAddKsnModalOpen = $state(false);
  let isSavingKsn = $state(false);
  let newKsnForm = $state({
    branchId: authStore.user?.branchId || "1",
    poNumber: "NONE",
    purchaseOrderId: "",
    supplierName: "PT. Herbal Alam Sehat (Titipan)",
    receiptNumber: "",
    date: new Date().toISOString().slice(0, 10),
    notes: "",
    items: [] as KsnItemRow[]
  });

  // New Invoice Form State (Multi-Item Grid)
  let newInvoiceBranchId = $state(authStore.user?.branchId || "1");
  let newInvoicePoNumber = $state("NONE");
  let newInvoiceSupplier = $state("PT. Kimia Farma Trading & Distribution");
  let newInvoiceNumber = $state("");
  let newInvoiceDate = $state("2025-10-28");
  let newInvoiceDueDate = $state("2025-11-18");
  let newInvoiceTaxIncluded = $state(true);

  let fulfilledSpItemsCount = $state(0);
  let showAllSpItems = $state(false);
  let currentSelectedSpRawItems = $state<any[]>([]);

  let newInvoiceItems = $state<InvoiceItemRow[]>([
    {
      productId: "prod-amox-500",
      productName: "Amoxicillin 500mg (Errata)",
      batchNo: "BATCH-20251101",
      expiredDate: "2027-10-31",
      unit: "BOX",
      qty: 10,
      hna: 68000,
      disc1: 5,
      disc2: 0
    }
  ]);

  // New SP Form State
  let newSpForm = $state({
    branchId: authStore.user?.branchId || "1",
    orderType: "REGULER",
    supplierName: "PT. Kimia Farma Trading & Distribution",
    pharmacistName: tenantStore.current.pharmacistName,
    sipa: tenantStore.current.sipaNumber,
    items: [] as SpItemRow[]
  });

  let lastOrderInfo = $state<{
    found: boolean;
    sourceType: "SP" | "INVOICE";
    referenceNumber: string;
    orderDate: string;
    itemCount: number;
    rawItems: SpItemRow[];
  } | null>(null);
  let isLoadingLastOrder = $state(false);

  let selectedSpItems = $derived(
    newSpForm.items.filter((it) => it.selected !== false)
  );

  let totalEstimatedSpAmount = $derived(
    selectedSpItems.reduce(
      (sum, it) => sum + Number(it.qty || 0) * Number(it.estimatedHna || 0),
      0
    )
  );

  let allSpItemsSelected = $derived(
    newSpForm.items.length > 0 && newSpForm.items.every((it) => it.selected !== false)
  );

  let draftSpProductName = $state("");
  let draftSpQty = $state(1);
  let draftSpUnit = $state("BOX");
  let draftSpHna = $state(0);
  let showAllSpUnits = $state(false);

  let currentSpProduct = $derived(
    products.find((p) => p.name === draftSpProductName)
  );

  function getSpCandidateUnits(prod: any, includeAll = false): any[] {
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

  let availableSpUnits = $derived.by(() => {
    const candidates = getSpCandidateUnits(currentSpProduct, showAllSpUnits);
    if (candidates.length === 0) {
      const defUnit = currentSpProduct?.defaultPurchaseUnit || currentSpProduct?.baseUnit || "BOX";
      return [{ value: defUnit, label: defUnit }];
    }
    return candidates.map((u: any) => ({
      value: u.unitName,
      label: `${u.unitName} (Isi ${Number(u.conversionFactor || 1)} ${currentSpProduct.baseUnit})`
    }));
  });

  function resolvePurchaseUnitMeta(prod: any, unitName?: string) {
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

  function handleSpProductChange(val: string) {
    draftSpProductName = val;
    const prod = products.find((p) => p.name === val);
    if (prod) {
      const meta = resolvePurchaseUnitMeta(prod);
      draftSpUnit = meta.unit;
      draftSpHna = meta.buyPrice;
    }
  }

  function handleSpUnitChange(val: string) {
    draftSpUnit = val;
    if (!currentSpProduct) return;
    const meta = resolvePurchaseUnitMeta(currentSpProduct, val);
    draftSpHna = meta.buyPrice;
  }

  function updateDueDateFromSupplier(supplierName: string, invDate: string) {
    const sup = suppliers.find((s) => s.name === supplierName);
    const topDays = sup?.topDays ?? 30;
    const baseTime = invDate ? new Date(invDate).getTime() : Date.now();
    if (!Number.isNaN(baseTime)) {
      newInvoiceDueDate = new Date(baseTime + topDays * 86400000)
        .toISOString()
        .split("T")[0];
    }
  }

  function resolveInvoiceUnitMeta(productIdOrName: string, unitName?: string) {
    const prod = products.find((p) => p.id === productIdOrName || p.name === productIdOrName);
    return resolvePurchaseUnitMeta(prod, unitName);
  }

  function addNewInvoiceItem() {
    const p = products[0];
    const meta = resolveInvoiceUnitMeta(p?.id || "");

    newInvoiceItems.push({
      productId: p?.id || "",
      productName: p?.name || "Produk Baru",
      batchNo: `BATCH-${Date.now().toString().slice(-6)}`,
      expiredDate: "2027-12-31",
      unit: meta.unit,
      conversionFactor: meta.factor,
      baseUnit: meta.baseUnit,
      qty: 1,
      hna: meta.buyPrice,
      disc1: 0,
      disc2: 0
    });
  }

  function removeInvoiceItem(index: number) {
    if (newInvoiceItems.length > 1) {
      newInvoiceItems.splice(index, 1);
    }
  }

  function calcRowSubtotal(item: InvoiceItemRow): number {
    if (item.isRejected || (item.qty || 0) <= 0) return 0;
    return calculateInvoiceLineNet(item.qty || 0, item.hna || 0, item.disc1 || 0, item.disc2 || 0).netto;
  }

  // Invoice Totals Breakdown (Hanya menghitung barang yang diterima dan tidak ditolak)
  let invoiceSubtotalBruto = $derived(
    newInvoiceItems
      .filter((it) => !it.isRejected && (it.qty || 0) > 0)
      .reduce((acc, it) => acc + (it.qty || 0) * (it.hna || 0), 0)
  );

  let invoiceTotalNetto = $derived(
    newInvoiceItems
      .filter((it) => !it.isRejected && (it.qty || 0) > 0)
      .reduce((acc, it) => acc + calcRowSubtotal(it), 0)
  );

  let invoiceTotalDiscount = $derived(invoiceSubtotalBruto - invoiceTotalNetto);

  let invoiceTaxAmount = $derived(
    newInvoiceTaxIncluded ? Math.round(invoiceTotalNetto * 0.11) : 0
  );

  let invoiceGrandTotal = $derived(invoiceTotalNetto + invoiceTaxAmount);

  // Branch-Filtered Collections
  let branchInvoices = $derived(
    invoices.filter(
      (inv) => selectedBranchId === "ALL" || inv.branchId === selectedBranchId
    )
  );

  let branchPurchaseOrders = $derived(
    purchaseOrders.filter(
      (sp) => selectedBranchId === "ALL" || sp.branchId === selectedBranchId
    )
  );

  let pendingPurchaseOrders = $derived(
    branchPurchaseOrders.filter((sp) => sp.status !== "RECEIVED" && sp.orderType !== "KONSINYASI")
  );

  let pendingConsignmentPurchaseOrders = $derived(
    branchPurchaseOrders.filter((sp) => sp.status !== "RECEIVED" && sp.orderType === "KONSINYASI")
  );

  let branchConsignments = $derived(
    consignments.filter(
      (c) =>
        selectedBranchId === "ALL" ||
        c.branchId === selectedBranchId ||
        (selectedBranchId === "1" && branches[0]?.id && c.branchId === branches[0].id)
    )
  );

  let branchSettlements = $derived(
    consignmentSettlements.filter(
      (s) =>
        selectedBranchId === "ALL" ||
        s.branchId === selectedBranchId ||
        (selectedBranchId === "1" && branches[0]?.id && s.branchId === branches[0].id)
    )
  );

  let sortedSuppliersForKsn = $derived(
    [...suppliers].sort((a, b) => Number(Boolean(b.isConsignment)) - Number(Boolean(a.isConsignment)))
  );

  let sortedProductsForKsn = $derived(
    [...products].sort((a, b) => Number(Boolean(b.isConsignment)) - Number(Boolean(a.isConsignment)))
  );

  let invoiceConsignmentWarning = $derived.by(() => {
    const sup = suppliers.find((s) => s.name === newInvoiceSupplier);
    const consignProd = newInvoiceItems.find((it) => {
      const p = products.find((prod) => prod.id === it.productId || prod.name === it.productName);
      return Boolean(p?.isConsignment);
    });
    if (sup?.isConsignment) {
      return `Supplier "${sup.name}" bertanda Vendor Konsinyasi. Jika ini barang titip jual (bayar sesuai laku), gunakan Tab "Konsinyasi Masuk (Titipan)" agar tidak menjadi hutang dagang PBF.`;
    }
    if (consignProd) {
      return `Produk "${consignProd.productName}" bertanda Konsinyasi di Master Obat. Pastikan transaksi ini memang beli putus (bukan titipan).`;
    }
    return "";
  });

  function getDueAlert(dueDateStr?: string, isPaid?: boolean) {
    if (isPaid) return { label: "Lunas", daysLeft: 0, color: "text-emerald-600 font-medium", isOverdue: false, isDueSoon: false };
    if (!dueDateStr) return { label: "-", daysLeft: 0, color: "text-slate-500", isOverdue: false, isDueSoon: false };

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const due = new Date(dueDateStr);
    due.setHours(0, 0, 0, 0);

    const diffDays = Math.ceil((due.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
    if (diffDays < 0) {
      return {
        label: `Lewat ${Math.abs(diffDays)} Hari`,
        daysLeft: diffDays,
        color: "text-brand-red-600 font-bold",
        isOverdue: true,
        isDueSoon: false
      };
    }
    if (diffDays <= 7) {
      return {
        label: diffDays === 0 ? "Jatuh Tempo Hari Ini" : `H-${diffDays} Segera Bayar`,
        daysLeft: diffDays,
        color: "text-amber-600 font-bold",
        isOverdue: false,
        isDueSoon: true
      };
    }
    return {
      label: `${diffDays} hari lagi`,
      daysLeft: diffDays,
      color: "text-slate-500",
      isOverdue: false,
      isDueSoon: false
    };
  }

  // Filtered Lists for Tables
  let filteredInvoices = $derived(
    branchInvoices.filter((inv) => {
      const isPaid = inv.status === "PAID" || inv.paidAmount >= inv.totalAmount;
      const dueInfo = getDueAlert(inv.dueDate, isPaid);

      let matchStatus = invoiceStatusFilter === "ALL";
      if (invoiceStatusFilter === "PAID") {
        matchStatus = isPaid;
      } else if (invoiceStatusFilter === "OVERDUE") {
        matchStatus = !isPaid && dueInfo.isOverdue;
      } else if (invoiceStatusFilter === "DUE_SOON") {
        matchStatus = !isPaid && dueInfo.isDueSoon;
      } else if (invoiceStatusFilter === "PARTIAL") {
        matchStatus = !isPaid && inv.paidAmount > 0;
      } else if (invoiceStatusFilter === "UNPAID") {
        matchStatus = !isPaid;
      }

      const q = searchQuery.toLowerCase();
      const matchSearch =
        inv.invoiceNumber.toLowerCase().includes(q) ||
        inv.supplierName.toLowerCase().includes(q);
      return matchStatus && matchSearch;
    })
  );

  let filteredPurchaseOrders = $derived(
    branchPurchaseOrders.filter((sp) => {
      const q = spSearchQuery.toLowerCase();
      return (
        sp.orderNumber.toLowerCase().includes(q) ||
        sp.supplierName.toLowerCase().includes(q) ||
        sp.orderType.toLowerCase().includes(q) ||
        (sp.branchName && sp.branchName.toLowerCase().includes(q))
      );
    })
  );

  let filteredConsignments = $derived(
    branchConsignments.filter((c) => {
      const q = ksnSearchQuery.toLowerCase();
      return (
        c.receiptNumber.toLowerCase().includes(q) ||
        c.supplierName.toLowerCase().includes(q) ||
        c.productName.toLowerCase().includes(q) ||
        (c.batchNo || "").toLowerCase().includes(q)
      );
    })
  );

  let filteredSettlements = $derived(
    branchSettlements.filter((s) => {
      const q = ksnSearchQuery.toLowerCase();
      return (
        s.settlementNumber.toLowerCase().includes(q) ||
        s.supplierName.toLowerCase().includes(q) ||
        s.items.some((it) => it.productName.toLowerCase().includes(q))
      );
    })
  );

  // Pagination & Sorting State
  const PAGE_SIZE = 25;
  let invoicePage = $state(1);
  let spPage = $state(1);
  let ksnPage = $state(1);
  let settlementPage = $state(1);

  // Tab 1 Sorting State: Faktur Pembelian
  let invoiceSortKey = $state<string>("invoiceDate");
  let invoiceSortDirection = $state<SortDirection>("desc");

  function handleInvoiceSort(state: SortState) {
    invoiceSortKey = state.key;
    invoiceSortDirection = state.direction;
    invoicePage = 1;
  }

  let sortedInvoices = $derived.by(() => {
    if (!invoiceSortKey || !invoiceSortDirection) return filteredInvoices;
    const copy = [...filteredInvoices];
    return copy.sort((a, b) => {
      let valA: any;
      let valB: any;
      let type: "string" | "number" | "date" = "string";

      switch (invoiceSortKey) {
        case "invoiceNumber":
          valA = a.invoiceNumber;
          valB = b.invoiceNumber;
          break;
        case "supplierName":
          valA = a.supplierName;
          valB = b.supplierName;
          break;
        case "invoiceDate":
          valA = a.invoiceDate;
          valB = b.invoiceDate;
          type = "date";
          break;
        case "dueDate":
          valA = a.dueDate;
          valB = b.dueDate;
          type = "date";
          break;
        case "status":
          valA = a.status;
          valB = b.status;
          break;
        case "totalAmount":
          valA = Number(a.totalAmount || 0);
          valB = Number(b.totalAmount || 0);
          type = "number";
          break;
        case "remainingDebt":
          valA = Math.max(0, Number(a.totalAmount || 0) - Number(a.paidAmount || 0));
          valB = Math.max(0, Number(b.totalAmount || 0) - Number(b.paidAmount || 0));
          type = "number";
          break;
        default:
          valA = (a as Record<string, any>)[invoiceSortKey];
          valB = (b as Record<string, any>)[invoiceSortKey];
      }
      return compareTableValues(valA, valB, invoiceSortDirection, type);
    });
  });

  let invoiceTotalPages = $derived(
    Math.max(1, Math.ceil(sortedInvoices.length / PAGE_SIZE))
  );
  let paginatedInvoices = $derived(
    sortedInvoices.slice((invoicePage - 1) * PAGE_SIZE, invoicePage * PAGE_SIZE)
  );

  // Tab 2 Sorting State: Surat Pesanan (SP)
  let spSortKey = $state<string>("orderDate");
  let spSortDirection = $state<SortDirection>("desc");

  function handleSpSort(state: SortState) {
    spSortKey = state.key;
    spSortDirection = state.direction;
    spPage = 1;
  }

  let sortedPurchaseOrders = $derived.by(() => {
    if (!spSortKey || !spSortDirection) return filteredPurchaseOrders;
    const copy = [...filteredPurchaseOrders];
    return copy.sort((a, b) => {
      let valA: any;
      let valB: any;
      let type: "string" | "number" | "date" = "string";

      switch (spSortKey) {
        case "orderNumber":
          valA = a.orderNumber;
          valB = b.orderNumber;
          break;
        case "orderType":
          valA = a.orderType;
          valB = b.orderType;
          break;
        case "supplierName":
          valA = a.supplierName;
          valB = b.supplierName;
          break;
        case "branchName":
          valA = a.branchName || "";
          valB = b.branchName || "";
          break;
        case "pharmacistName":
          valA = a.pharmacistName;
          valB = b.pharmacistName;
          break;
        case "totalItems":
          valA = Number(a.totalItems || (a.items?.length ?? 0));
          valB = Number(b.totalItems || (b.items?.length ?? 0));
          type = "number";
          break;
        case "estimatedAmount":
          valA = Number(a.estimatedAmount || 0);
          valB = Number(b.estimatedAmount || 0);
          type = "number";
          break;
        case "status":
          valA = a.status;
          valB = b.status;
          break;
        default:
          valA = (a as Record<string, any>)[spSortKey];
          valB = (b as Record<string, any>)[spSortKey];
      }
      return compareTableValues(valA, valB, spSortDirection, type);
    });
  });

  let spTotalPages = $derived(
    Math.max(1, Math.ceil(sortedPurchaseOrders.length / PAGE_SIZE))
  );
  let paginatedPurchaseOrders = $derived(
    sortedPurchaseOrders.slice((spPage - 1) * PAGE_SIZE, spPage * PAGE_SIZE)
  );

  // Tab 3 Sorting State: Titipan Konsinyasi
  let ksnSortKey = $state<string>("date");
  let ksnSortDirection = $state<SortDirection>("desc");

  function handleKsnSort(state: SortState) {
    ksnSortKey = state.key;
    ksnSortDirection = state.direction;
    ksnPage = 1;
  }

  let sortedConsignments = $derived.by(() => {
    if (!ksnSortKey || !ksnSortDirection) return filteredConsignments;
    const copy = [...filteredConsignments];
    return copy.sort((a, b) => {
      let valA: any;
      let valB: any;
      let type: "string" | "number" | "date" = "string";

      switch (ksnSortKey) {
        case "receiptNumber":
          valA = a.receiptNumber;
          valB = b.receiptNumber;
          break;
        case "supplierName":
          valA = a.supplierName;
          valB = b.supplierName;
          break;
        case "productName":
          valA = a.productName;
          valB = b.productName;
          break;
        case "receivedQty":
          valA = Number(a.receivedQty || 0);
          valB = Number(b.receivedQty || 0);
          type = "number";
          break;
        case "soldQty":
          valA = Number(a.soldQty || 0);
          valB = Number(b.soldQty || 0);
          type = "number";
          break;
        case "remainingQty":
          valA = Number(a.remainingQty || 0);
          valB = Number(b.remainingQty || 0);
          type = "number";
          break;
        case "unitPrice":
          valA = Number(a.unitPrice || 0);
          valB = Number(b.unitPrice || 0);
          type = "number";
          break;
        case "unsettledAmount":
          valA = Number(a.unsettledAmount || 0);
          valB = Number(b.unsettledAmount || 0);
          type = "number";
          break;
        case "status":
          valA = a.status;
          valB = b.status;
          break;
        default:
          valA = (a as Record<string, any>)[ksnSortKey];
          valB = (b as Record<string, any>)[ksnSortKey];
      }
      return compareTableValues(valA, valB, ksnSortDirection, type);
    });
  });

  let ksnTotalPages = $derived(
    Math.max(1, Math.ceil(sortedConsignments.length / PAGE_SIZE))
  );
  let paginatedConsignments = $derived(
    sortedConsignments.slice((ksnPage - 1) * PAGE_SIZE, ksnPage * PAGE_SIZE)
  );

  // Tab 4 Sorting State: Setoran & Retur Konsinyasi
  let settlementSortKey = $state<string>("settlementDate");
  let settlementSortDirection = $state<SortDirection>("desc");

  function handleSettlementSort(state: SortState) {
    settlementSortKey = state.key;
    settlementSortDirection = state.direction;
    settlementPage = 1;
  }

  let sortedSettlements = $derived.by(() => {
    if (!settlementSortKey || !settlementSortDirection) return filteredSettlements;
    const copy = [...filteredSettlements];
    return copy.sort((a, b) => {
      let valA: any;
      let valB: any;
      let type: "string" | "number" | "date" = "string";

      switch (settlementSortKey) {
        case "settlementNumber":
          valA = a.settlementNumber;
          valB = b.settlementNumber;
          break;
        case "supplierName":
          valA = a.supplierName;
          valB = b.supplierName;
          break;
        case "settlementDate":
          valA = a.settlementDate;
          valB = b.settlementDate;
          type = "date";
          break;
        case "totalPaidAmount":
          valA = Number(a.totalPaidAmount || 0);
          valB = Number(b.totalPaidAmount || 0);
          type = "number";
          break;
        default:
          valA = (a as Record<string, any>)[settlementSortKey];
          valB = (b as Record<string, any>)[settlementSortKey];
      }
      return compareTableValues(valA, valB, settlementSortDirection, type);
    });
  });

  let settlementTotalPages = $derived(
    Math.max(1, Math.ceil(sortedSettlements.length / PAGE_SIZE))
  );
  let paginatedSettlements = $derived(
    sortedSettlements.slice((settlementPage - 1) * PAGE_SIZE, settlementPage * PAGE_SIZE)
  );

  // Reactive Metrics
  let totalPurchases = $derived(
    branchInvoices.reduce((a, b) => a + b.totalAmount, 0)
  );
  let totalUnpaidDebt = $derived(
    branchInvoices.reduce((a, b) => a + (b.totalAmount - b.paidAmount), 0)
  );
  let unpaidInvoicesCount = $derived(
    branchInvoices.filter((inv) => inv.totalAmount > inv.paidAmount).length
  );
  let overdueOrDueInvoices = $derived(
    branchInvoices.filter((inv) => inv.status === "OVERDUE" || inv.status === "UNPAID")
  );
  let totalConsignmentUnsettled = $derived(
    branchConsignments.reduce((a, b) => a + b.unsettledAmount, 0)
  );

  let isSavingInvoice = $state(false);

  async function handleSaveNewInvoice() {
    if (!canReceiveInvoice) {
      alertStore.danger("Akses Ditolak", "Anda tidak memiliki wewenang mencatat faktur pembelian (purchase:invoice:receive).");
      return;
    }
    if (!newInvoiceNumber.trim()) {
      alertStore.warning("Validasi Faktur", "Nomor faktur dari supplier/PBF wajib diisi.");
      return;
    }
    if (newInvoiceItems.length === 0) {
      alertStore.warning("Item Faktur Kosong", "Tambahkan minimal 1 baris item obat pada faktur pembelian.");
      return;
    }

    const acceptedItems = newInvoiceItems.filter((it) => !it.isRejected && (it.qty || 0) > 0);
    if (acceptedItems.length === 0) {
      alertStore.warning(
        "Tidak Ada Barang Diterima",
        "Seluruh item berstatus ditolak / berjumlah 0. Faktur tidak dapat disimpan tanpa ada fisik barang yang diterima."
      );
      return;
    }

    const supplierObj =
      suppliers.find((s) => s.name === newInvoiceSupplier) || suppliers[0];
    const branchObj =
      branches.find((b) => b.id === newInvoiceBranchId) || branches[0];
    const selectedPo = purchaseOrders.find((p) => p.orderNumber === newInvoicePoNumber);

    isSavingInvoice = true;
    try {
      const payload = {
        branchId: newInvoiceBranchId,
        supplierId: supplierObj?.id,
        supplierName: newInvoiceSupplier,
        invoiceNumber: newInvoiceNumber.trim().toUpperCase(),
        invoiceDate: newInvoiceDate,
        dueDate: newInvoiceDueDate,
        isCredit: true,
        subtotal: invoiceSubtotalBruto,
        discountAmount: invoiceTotalDiscount,
        taxAmount: invoiceTaxAmount,
        grandTotal: invoiceGrandTotal,
        purchaseOrderId: selectedPo?.id,
        poNumber: newInvoicePoNumber !== "NONE" ? newInvoicePoNumber : undefined,
        items: newInvoiceItems.map((item) => {
          const meta = resolveInvoiceUnitMeta(item.productId || item.productName, item.unit);
          const factor = Math.max(1, Number(item.conversionFactor || meta.factor || 1));
          const finalQty = item.isRejected ? 0 : Number(item.qty || 0);
          return {
            poItemId: item.poItemId,
            productId: item.productId,
            productName: item.productName,
            batchNo: (item.batchNo || "").trim().toUpperCase() || `BCH-${Date.now().toString().slice(-4)}`,
            expiredDate: item.expiredDate,
            unitName: item.unit,
            conversionFactor: factor,
            qty: finalQty,
            qtyBase: finalQty * factor,
            buyPrice: item.hna,
            discountPercent: item.disc1,
            discountAmount: calculateInvoiceLineNet(item.qty || 0, item.hna || 0, item.disc1 || 0, item.disc2 || 0).discountAmount,
            subtotal: calcRowSubtotal(item),
            qtyOrdered: item.qtyOrdered,
            discrepancyReason: item.discrepancyReason,
            isRejected: Boolean(item.isRejected)
          };
        })
      };

      const res = await api.erp.createPurchase(payload);

      if (res?.success) {
        await reloadInvoices();
        await reloadPurchaseOrders();
        isAddInvoiceModalOpen = false;
        newInvoiceNumber = "";
        newInvoicePoNumber = "NONE";
        alertStore.success(
          "Faktur Berhasil Disimpan",
          res.message || `Faktur ${payload.invoiceNumber} berhasil dicatat dan stok gudang otomatis bertambah.`
        );
      } else {
        alertStore.danger("Gagal Menyimpan Faktur", res?.error || "Terjadi kesalahan sistem.");
      }
    } catch (err: any) {
      alertStore.danger(
        "Gagal Menyimpan Faktur",
        err?.message || "Terjadi kesalahan sistem saat menyimpan faktur pembelian."
      );
    } finally {
      isSavingInvoice = false;
    }
  }

  async function handleDeleteInvoice(inv: PurchaseInvoiceRecord) {
    if (!canReceiveInvoice) {
      alertStore.danger("Akses Ditolak", "Anda tidak memiliki wewenang membatalkan faktur (purchase:invoice:receive).");
      return;
    }
    if (inv.paidAmount > 0) {
      alertStore.warning("Tidak Dapat Dihapus", "Faktur yang sudah memiliki riwayat pembayaran tidak dapat dihapus.");
      return;
    }

    const confirmed = await alertStore.confirm({
      type: "danger",
      title: "Batalkan / Void Faktur Pembelian",
      message: `Apakah Anda yakin ingin membatalkan Faktur ${inv.invoiceNumber}?\n\nStok obat yang masuk dari faktur ini akan ditarik kembali dan status Surat Pesanan (SP) terkait akan dipulihkan otomatis.`,
      confirmText: "Ya, Batalkan Faktur",
      cancelText: "Kembali"
    });
    if (!confirmed) return;

    try {
      const res = await api.erp.deletePurchase(inv.id);
      if (res?.success) {
        await Promise.all([reloadInvoices(), reloadPurchaseOrders()]);
        alertStore.success("Faktur Dibatalkan", res.message || `Faktur ${inv.invoiceNumber} berhasil dibatalkan.`);
      } else {
        alertStore.danger("Gagal Membatalkan", res?.error || "Terjadi kesalahan sistem.");
      }
    } catch (err: any) {
      alertStore.danger("Gagal Membatalkan", err?.message || "Terjadi gangguan jaringan.");
    }
  }

  function loadSpItemsIntoInvoice(itemsToLoad: any[], includeFulfilled = false) {
    if (itemsToLoad.length > 0) {
      const pendingItems = itemsToLoad.filter((it) => {
        const ordered = it.qtyOrdered ?? it.qty;
        const remaining = it.qtyRemaining !== undefined ? it.qtyRemaining : ordered;
        return remaining > 0;
      });

      fulfilledSpItemsCount = itemsToLoad.length - pendingItems.length;

      // Jika includeFulfilled false dan ada pendingItems, muat item yang masih membutuhkan penerimaan.
      // Jika includeFulfilled true atau seluruh item memang sisa 0, muat semua itemsToLoad.
      const targetItems = (!includeFulfilled && pendingItems.length > 0)
        ? pendingItems
        : itemsToLoad;

      newInvoiceItems = targetItems.map((it, idx) => {
        const ordered = it.qtyOrdered ?? it.qty;
        const remaining = it.qtyRemaining !== undefined ? it.qtyRemaining : ordered;
        const estHna = Number(it.estimatedHna || 0);
        const unitStr = it.unit || "BOX";
        const meta = resolveInvoiceUnitMeta(it.productId || it.productName, unitStr);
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
          hna: estHna,
          disc1: 0,
          disc2: 0,
          isRejected: false, // JANGAN PERNAH OTOMATIS MENOLAK BARANG!
          discrepancyReason: "",
          showDiscrepancyMenu: false
        };
      });
    } else {
      fulfilledSpItemsCount = 0;
      const p = products[0];
      const meta = resolveInvoiceUnitMeta(p?.id || "");
      newInvoiceItems = [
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
          disc1: 0,
          disc2: 0,
          isRejected: false,
          discrepancyReason: "",
          showDiscrepancyMenu: false
        }
      ];
    }
  }

  async function selectSpForInvoice(sp: PurchaseOrderRecord) {
    newInvoiceBranchId = sp.branchId || selectedBranchId;
    newInvoicePoNumber = sp.orderNumber;
    newInvoiceSupplier = sp.supplierName;
    updateDueDateFromSupplier(sp.supplierName, newInvoiceDate);

    let itemsToLoad = sp.items || [];
    if (itemsToLoad.length === 0) {
      try {
        const detailRes = await api.erp.getPurchaseOrderById(sp.id);
        if (detailRes?.success && Array.isArray(detailRes.data?.items)) {
          itemsToLoad = detailRes.data.items;
        }
      } catch (_) {}
    }

    currentSelectedSpRawItems = itemsToLoad;
    showAllSpItems = false;
    loadSpItemsIntoInvoice(itemsToLoad, false);
  }

  function resetInvoiceToDirectPurchase() {
    newInvoicePoNumber = "NONE";
    fulfilledSpItemsCount = 0;
    showAllSpItems = false;
    currentSelectedSpRawItems = [];
    const p = products[0];
    newInvoiceItems = [
      {
        productId: p?.id || "",
        productName: p?.name || "Produk",
        batchNo: `BCH-${Date.now().toString().slice(-6)}`,
        expiredDate: "2027-12-31",
        unit: p?.baseUnit || "BOX",
        qty: 1,
        hna: Number(p?.buyPrice || 15000),
        disc1: 0,
        disc2: 0,
        isRejected: false,
        discrepancyReason: "",
        showDiscrepancyMenu: false
      }
    ];
  }

  async function openReceiveSpIntoInvoice(sp: PurchaseOrderRecord) {
    newInvoiceNumber = `FP-${new Date().toISOString().slice(2, 7).replace("-", "")}-${Math.floor(1000 + Math.random() * 9000)}`;
    await selectSpForInvoice(sp);
    isAddInvoiceModalOpen = true;
  }

  async function openInvoiceDetail(inv: PurchaseInvoiceRecord) {
    selectedInvoiceDetail = inv;
    isInvoiceDetailModalOpen = true;
    try {
      const [detailRes, payRes] = await Promise.all([
        api.erp.getPurchaseById(inv.id),
        api.finance.getDebtPayments({ invoiceId: inv.id })
      ]);

      let currentDetail: PurchaseInvoiceRecord = { ...inv };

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

      selectedInvoiceDetail = currentDetail;
    } catch (_) {}
  }

  function openDebtPayment(inv: PurchaseInvoiceRecord) {
    if (!canPayDebt) {
      alertStore.danger("Akses Ditolak", "Anda tidak memiliki hak akses pelunasan hutang (finance:debt:pay).");
      return;
    }
    selectedInvoiceForPayment = inv;
    paymentAmount = inv.totalAmount - inv.paidAmount;
    isPayDebtModalOpen = true;
  }

  async function handleSavePayment() {
    if (!canPayDebt) {
      alertStore.danger("Akses Ditolak", "Anda tidak memiliki hak akses pelunasan hutang (finance:debt:pay).");
      return;
    }
    if (!selectedInvoiceForPayment || paymentAmount <= 0) return;

    const rlNumber = `RLH-${String(Date.now()).slice(-6)}`;
    const today = new Date().toISOString().slice(0, 10);

    try {
      const res = await api.finance.recordDebtPayment({
        purchaseInvoiceId: selectedInvoiceForPayment.id,
        branchId: selectedInvoiceForPayment.branchId || "1",
        amountPaid: Number(paymentAmount),
        paymentMethod,
        paymentDate: today,
        paymentNumber: rlNumber,
        paidBy: "Apoteker Pengelola Apotek (APA)"
      });

      if (res?.success) {
        await reloadInvoices();
        alertStore.success("Pembayaran Berhasil", `Pembayaran hutang untuk Faktur ${selectedInvoiceForPayment.invoiceNumber} berhasil dicatat.`);
      } else {
        alertStore.danger("Gagal Membayar", res?.error || "Gagal mencatat pembayaran hutang.");
      }
    } catch (err: any) {
      alertStore.danger("Gagal Membayar", err?.message || "Terjadi kesalahan jaringan.");
    } finally {
      isPayDebtModalOpen = false;
      selectedInvoiceForPayment = null;
    }
  }

  function formatSpDate(dateStr?: string | null): string {
    if (!dateStr) return "-";
    const d = new Date(dateStr);
    if (Number.isNaN(d.getTime())) return String(dateStr);
    return d.toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" });
  }

  function toggleSelectAllSpItems(val: boolean) {
    newSpForm.items.forEach((it) => (it.selected = val));
  }

  function reloadLastOrderItems() {
    if (!lastOrderInfo?.rawItems) return;
    newSpForm.items = lastOrderInfo.rawItems.map((it) => ({
      ...it,
      selected: true
    }));
    alertStore.toast("Daftar obat dikembalikan sesuai pesanan terakhir.", "info");
  }

  function clearSpItems() {
    newSpForm.items = [];
  }

  function updateSpItemQty(idx: number, delta: number) {
    if (!newSpForm.items[idx]) return;
    const current = Number(newSpForm.items[idx].qty || 1);
    newSpForm.items[idx].qty = Math.max(1, current + delta);
  }

  async function detectAndLoadLastOrderForSp(supplierName: string, branchId: string) {
    if (!supplierName || !branchId) {
      lastOrderInfo = null;
      return;
    }

    isLoadingLastOrder = true;
    try {
      const targetSupplier = suppliers.find(
        (s) => s.name.trim().toLowerCase() === supplierName.trim().toLowerCase()
      );
      const targetSupId = targetSupplier?.id;
      const targetSupName = supplierName.trim().toLowerCase();

      // 1. Cari riwayat SP (Purchase Orders) dari cabang ini ke PBF ini
      const matchingPOs = purchaseOrders.filter((sp) => {
        const branchMatch = branchId === "ALL" || sp.branchId === branchId;
        const supMatch =
          sp.supplierName?.trim().toLowerCase() === targetSupName ||
          Boolean(targetSupId && sp.supplierId === targetSupId);
        return branchMatch && supMatch;
      });

      // 2. Cari riwayat Faktur Pembelian (Purchase Invoices) dari cabang ini ke PBF ini
      const matchingInvoices = invoices.filter((inv) => {
        const branchMatch = branchId === "ALL" || inv.branchId === branchId;
        const supMatch =
          inv.supplierName?.trim().toLowerCase() === targetSupName ||
          Boolean(targetSupId && inv.supplierId === targetSupId);
        return branchMatch && supMatch;
      });

      let latestPO: PurchaseOrderRecord | undefined;
      if (matchingPOs.length > 0) {
        latestPO = [...matchingPOs].sort(
          (a, b) => new Date(b.orderDate).getTime() - new Date(a.orderDate).getTime()
        )[0];
      }

      let latestInv: PurchaseInvoiceRecord | undefined;
      if (matchingInvoices.length > 0) {
        latestInv = [...matchingInvoices].sort(
          (a, b) => new Date(b.invoiceDate).getTime() - new Date(a.invoiceDate).getTime()
        )[0];
      }

      // Tentukan mana yang paling baru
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
        let items: SpItemRow[] = [];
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
          const mapped: SpItemRow[] = items.map((it) => {
            const prod = products.find((p) => p.id === it.productId || p.name === it.productName);
            const meta = resolvePurchaseUnitMeta(prod, it.unit);
            return {
              productId: it.productId || prod?.id || crypto.randomUUID(),
              productName: it.productName,
              unit: it.unit || meta.unit,
              qty: Math.max(1, Number(it.qty || it.qtyOrdered || 1)),
              estimatedHna: Number(it.estimatedHna || meta.buyPrice || 0),
              selected: true,
              isFromPreviousOrder: true
            };
          });

          lastOrderInfo = {
            found: true,
            sourceType: "SP",
            referenceNumber: latestPO.orderNumber,
            orderDate: latestPO.orderDate,
            itemCount: mapped.length,
            rawItems: mapped
          };

          newSpForm.items = mapped.map((it) => ({ ...it }));
          return;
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
          const mapped: SpItemRow[] = invoiceItems.map((it) => {
            const prod = products.find((p) => p.id === it.productId || p.name === it.productName);
            const meta = resolvePurchaseUnitMeta(prod, it.unit);
            return {
              productId: it.productId || prod?.id || crypto.randomUUID(),
              productName: it.productName,
              unit: it.unit || meta.unit,
              qty: Math.max(1, Number(it.qty || 1)),
              estimatedHna: Number(it.hna || meta.buyPrice || 0),
              selected: true,
              isFromPreviousOrder: true
            };
          });

          lastOrderInfo = {
            found: true,
            sourceType: "INVOICE",
            referenceNumber: latestInv.invoiceNumber,
            orderDate: latestInv.invoiceDate,
            itemCount: mapped.length,
            rawItems: mapped
          };

          newSpForm.items = mapped.map((it) => ({ ...it }));
          return;
        }
      }

      // Jika belum pernah ada riwayat pembelian ke PBF ini di cabang ini
      lastOrderInfo = null;
      newSpForm.items = [];
    } finally {
      isLoadingLastOrder = false;
    }
  }

  function handleSpSupplierChange(val: string) {
    newSpForm.supplierName = val;
    detectAndLoadLastOrderForSp(val, newSpForm.branchId);
  }

  function handleSpBranchChange(val: string) {
    newSpForm.branchId = val;
    detectAndLoadLastOrderForSp(newSpForm.supplierName, val);
  }

  function openAddSpModal() {
    const branchToUse =
      selectedBranchId !== "ALL"
        ? selectedBranchId
        : authStore.user?.branchId || branches[0]?.id || "1";
    newSpForm.branchId = branchToUse;
    if (!newSpForm.supplierName && suppliers.length > 0) {
      newSpForm.supplierName = suppliers[0].name;
    }
    newSpForm.pharmacistName = tenantStore.current.pharmacistName;
    newSpForm.sipa = tenantStore.current.sipaNumber;
    isAddSpModalOpen = true;
    detectAndLoadLastOrderForSp(newSpForm.supplierName, newSpForm.branchId);
  }

  function addDraftItemToSp() {
    if (!draftSpProductName.trim() || draftSpQty <= 0) {
      alertStore.warning("Obat Belum Dipilih", "Pilih nama obat dan tentukan jumlah pesanan.");
      return;
    }
    const prod = products.find((p) => p.name === draftSpProductName);
    const existingIdx = newSpForm.items.findIndex(
      (it) =>
        it.productName.toLowerCase() === draftSpProductName.trim().toLowerCase() &&
        it.unit === draftSpUnit
    );
    if (existingIdx >= 0) {
      newSpForm.items[existingIdx].qty += Number(draftSpQty);
      newSpForm.items[existingIdx].selected = true;
      alertStore.toast(`Jumlah ${draftSpProductName} ditambahkan ke item yang sudah ada.`, "info");
    } else {
      newSpForm.items = [
        ...newSpForm.items,
        {
          productId: prod?.id || crypto.randomUUID(),
          productName: draftSpProductName,
          qty: Number(draftSpQty),
          unit: draftSpUnit,
          estimatedHna: Math.max(0, Number(draftSpHna) || 0),
          selected: true,
          isFromPreviousOrder: false
        }
      ];
    }
    draftSpQty = 1;
  }

  function removeDraftItemFromSp(idx: number) {
    newSpForm.items = newSpForm.items.filter((_, i) => i !== idx);
  }

  async function handleCreateSp() {
    if (!canCreatePO) {
      alertStore.danger("Akses Ditolak", "Anda tidak memiliki wewenang membuat Surat Pesanan (purchase:order:create).");
      return;
    }
    if (selectedSpItems.length === 0) {
      alertStore.warning("Item SP Kosong", "Pilih atau centang minimal 1 obat yang akan dipesan pada Surat Pesanan.");
      return;
    }
    const currentYear = new Date().getFullYear();
    const existingYearPos = purchaseOrders.filter((p) => p.orderNumber && p.orderNumber.includes(String(currentYear)));
    const poNumber = formatPurchaseOrderNumber({
      type: newSpForm.orderType,
      branchCode: "HF",
      year: currentYear,
      sequence: existingYearPos.length + 1
    });
    const today = new Date().toISOString().slice(0, 10);
    const estimatedTotal = totalEstimatedSpAmount;

    const sup = suppliers.find((s) => s.name === newSpForm.supplierName);

    try {
      const payload = {
        branchId: newSpForm.branchId,
        supplierId: sup?.id,
        supplierName: newSpForm.supplierName,
        orderType: newSpForm.orderType,
        poNumber,
        orderDate: today,
        totalAmount: estimatedTotal,
        items: selectedSpItems.map((it) => ({
          productId: it.productId,
          productName: it.productName,
          unit: it.unit,
          qty: it.qty,
          estimatedHna: it.estimatedHna
        }))
      };

      const res = await api.erp.createPurchaseOrder(payload);

      if (res?.success) {
        await reloadPurchaseOrders();
        newSpForm.items = [];
        lastOrderInfo = null;
        isAddSpModalOpen = false;
        const savedPoNumber = res?.data?.order?.poNumber || poNumber;
        alertStore.success(
          "Surat Pesanan Diterbitkan",
          `Surat Pesanan ${savedPoNumber} (${newSpForm.orderType}) berisi ${selectedSpItems.length} obat berhasil disimpan ke database dan siap dicetak.`
        );
      } else {
        alertStore.danger("Gagal Menerbitkan SP", res?.error || "Gagal menyimpan surat pesanan.");
      }
    } catch (err: any) {
      alertStore.danger("Gagal Menerbitkan SP", err?.message || "Terjadi kesalahan jaringan.");
    }
  }

  function openAddKsnModal(prefillSp?: PurchaseOrderRecord) {
    const dateTag = new Date().toISOString().slice(2, 10).replace(/-/g, "");
    newKsnForm.branchId =
      prefillSp?.branchId ||
      (selectedBranchId !== "ALL" && selectedBranchId !== "1" ? selectedBranchId : branches[0]?.id || "1");
    newKsnForm.receiptNumber = `KSN-HF-${dateTag.slice(0, 4)}-${Math.floor(1000 + Math.random() * 9000)}`;
    newKsnForm.date = new Date().toISOString().slice(0, 10);
    newKsnForm.notes = "";

    if (prefillSp) {
      selectSpForConsignment(prefillSp);
    } else {
      newKsnForm.poNumber = "NONE";
      newKsnForm.purchaseOrderId = "";
      const preferredSup = suppliers.find((s) => s.isConsignment) || suppliers[0];
      if (preferredSup) newKsnForm.supplierName = preferredSup.name;

      const preferredProd = products.find((p) => p.isConsignment) || products[0];
      if (preferredProd) {
        const defaultUnitObj = preferredProd.units?.[0];
        const factor = Number(defaultUnitObj?.conversionFactor || 1);
        const buy = Math.round(Number(preferredProd.buyPrice || 1000) * factor);
        newKsnForm.items = [
          {
            productId: preferredProd.id,
            productName: preferredProd.name,
            unitName: defaultUnitObj?.unitName || preferredProd.baseUnit || "PCS",
            batchNo: `KSN-${dateTag}-01`,
            expiredDate: "2027-12-31",
            receivedQty: 10,
            unitPrice: buy,
            sellingPrice: Math.round(buy * 1.3)
          }
        ];
      }
    }
    isAddKsnModalOpen = true;
  }

  async function selectSpForConsignment(sp: PurchaseOrderRecord) {
    newKsnForm.branchId = sp.branchId || newKsnForm.branchId;
    newKsnForm.poNumber = sp.orderNumber;
    newKsnForm.purchaseOrderId = sp.id;
    newKsnForm.supplierName = sp.supplierName;

    let itemsToLoad = sp.items || [];
    if (itemsToLoad.length === 0) {
      try {
        const detailRes = await api.erp.getPurchaseOrderById(sp.id);
        if (detailRes?.success && Array.isArray(detailRes.data?.items)) {
          itemsToLoad = detailRes.data.items;
        }
      } catch (_) {}
    }

    const dateTag = new Date().toISOString().slice(2, 10).replace(/-/g, "");
    if (itemsToLoad.length > 0) {
      newKsnForm.items = itemsToLoad.map((it, idx) => {
        const remaining = it.qtyRemaining !== undefined ? it.qtyRemaining : (it.qtyOrdered ?? it.qty);
        const estHna = Number(it.estimatedHna || 0);
        return {
          poItemId: it.id,
          productId: it.productId,
          productName: it.productName,
          unitName: it.unit || "PCS",
          batchNo: `KSN-${dateTag}-0${idx + 1}`,
          expiredDate: "2027-12-31",
          receivedQty: Math.max(1, Number(remaining || 1)),
          unitPrice: estHna,
          sellingPrice: Math.round(estHna * 1.3)
        };
      });
    }
  }

  function addNewKsnItem() {
    const p = sortedProductsForKsn[0];
    const defaultUnitObj = p?.units?.[0];
    const factor = Number(defaultUnitObj?.conversionFactor || 1);
    const buy = Math.round(Number(p?.buyPrice || 1000) * factor);
    const dateTag = new Date().toISOString().slice(2, 10).replace(/-/g, "");
    newKsnForm.items = [
      ...newKsnForm.items,
      {
        productId: p?.id || "",
        productName: p?.name || "",
        unitName: defaultUnitObj?.unitName || p?.baseUnit || "PCS",
        batchNo: `KSN-${dateTag}-${String(newKsnForm.items.length + 1).padStart(2, "0")}`,
        expiredDate: "2027-12-31",
        receivedQty: 1,
        unitPrice: buy,
        sellingPrice: Math.round(buy * 1.3)
      }
    ];
  }

  function removeKsnItem(index: number) {
    if (newKsnForm.items.length > 1) {
      newKsnForm.items = newKsnForm.items.filter((_, i) => i !== index);
    }
  }

  function openKsnSettleModal(ksn: ConsignmentRecord) {
    selectedKsnForSettle = ksn;
    ksnSettleSoldQty = Number(ksn.unsettledSoldQty ?? 0);
    ksnSettleReturnedQty = 0;
    ksnSettleLostQty = 0;
    ksnSettleDiscount = 0;
    ksnSettleNotes = "";
    isSettleKsnModalOpen = true;
  }

  async function handleConfirmSettleKsn() {
    if (!selectedKsnForSettle) return;
    if (ksnSettleSoldQty <= 0 && ksnSettleReturnedQty <= 0 && ksnSettleLostQty <= 0) {
      alertStore.warning(
        "Belum Ada Qty Diproses",
        "Masukkan jumlah terjual yang disetor atau jumlah retur kembali ke vendor."
      );
      return;
    }

    isSettlingKsn = true;
    try {
      const res = await api.erp.settleConsignment(selectedKsnForSettle.id, {
        soldQty: Number(ksnSettleSoldQty || 0),
        returnedQty: Number(ksnSettleReturnedQty || 0),
        lostQty: Number(ksnSettleLostQty || 0),
        discountAmount: Number(ksnSettleDiscount || 0),
        paymentMethod: ksnSettleMethod,
        notes: ksnSettleNotes.trim() || undefined,
        operator: authStore.user?.fullName || "Staf Keuangan"
      });
      if (res?.success) {
        mockApi.invalidateCache();
        await Promise.all([
          reloadConsignments(),
          mockApi.ensureDataLoaded(selectedKsnForSettle?.branchId, true)
        ]);
        alertStore.success(
          "Setor & Rekonsiliasi Berhasil",
          res.message || "Bagi hasil konsinyasi berhasil disetor dan tercatat di Keuangan."
        );
        isSettleKsnModalOpen = false;
        selectedKsnForSettle = null;
      } else {
        alertStore.danger("Gagal Setor", res?.error || "Terjadi kesalahan sistem.");
      }
    } catch (err: any) {
      alertStore.danger("Gagal Setor Konsinyasi", err?.message || "Kesalahan jaringan.");
    } finally {
      isSettlingKsn = false;
    }
  }

  async function handleCreateConsignment() {
    if (!canReceiveInvoice) {
      alertStore.danger("Akses Ditolak", "Anda tidak memiliki wewenang mencatat titipan konsinyasi (purchase:invoice:receive).");
      return;
    }
    const validItems = newKsnForm.items.filter((it) => Number(it.receivedQty) > 0);
    if (validItems.length === 0) {
      alertStore.warning("Item Kosong", "Minimal 1 produk konsinyasi dengan Qty > 0 wajib diisi.");
      return;
    }

    const sup = suppliers.find((s) => s.name === newKsnForm.supplierName);
    isSavingKsn = true;
    try {
      const payload = {
        branchId: newKsnForm.branchId,
        supplierId: sup?.id,
        supplierName: newKsnForm.supplierName,
        purchaseOrderId: newKsnForm.purchaseOrderId || undefined,
        poNumber: newKsnForm.poNumber !== "NONE" ? newKsnForm.poNumber : undefined,
        receiptNumber: newKsnForm.receiptNumber.trim() || undefined,
        date: newKsnForm.date || new Date().toISOString().slice(0, 10),
        notes: newKsnForm.notes.trim() || undefined,
        items: validItems.map((it) => {
          const prod = products.find((p) => p.id === it.productId || p.name === it.productName);
          return {
            poItemId: it.poItemId,
            productId: prod?.id || it.productId,
            productName: it.productName,
            unitName: it.unitName,
            batchNo: it.batchNo,
            expiredDate: it.expiredDate,
            receivedQty: Number(it.receivedQty),
            unitPrice: Number(it.unitPrice),
            sellingPrice: Number(it.sellingPrice)
          };
        })
      };

      const res = await api.erp.createConsignment(payload);
      if (res?.success) {
        mockApi.invalidateCache();
        await Promise.all([
          reloadConsignments(),
          reloadPurchaseOrders(),
          api.erp.getProducts().then((pRes) => {
            if (pRes?.success && Array.isArray(pRes.data)) products = pRes.data;
          }),
          mockApi.ensureDataLoaded(newKsnForm.branchId, true)
        ]);
        isAddKsnModalOpen = false;
        alertStore.success(
          "Titipan Konsinyasi Diterima",
          res.message || "Penerimaan titipan konsinyasi berhasil disimpan & stok bertambah di POS."
        );
      } else {
        alertStore.danger("Gagal Menyimpan", res?.error || "Gagal mencatat konsinyasi.");
      }
    } catch (err: any) {
      alertStore.danger("Gagal Mencatat Konsinyasi", err?.message || "Kesalahan jaringan.");
    } finally {
      isSavingKsn = false;
    }
  }

  async function handleDeleteConsignment(ksn: ConsignmentRecord) {
    const confirmed = await alertStore.confirm({
      type: "danger",
      title: "Batalkan Penerimaan Konsinyasi",
      message: `Yakin ingin membatalkan tanda terima "${ksn.receiptNumber}" (${ksn.productName})? Stok batch titipan akan ditarik kembali.`,
      confirmText: "Ya, Batalkan",
      cancelText: "Kembali"
    });
    if (!confirmed) return;

    try {
      const res = await api.erp.deleteConsignment(ksn.receiptId || ksn.id);
      if (res?.success) {
        mockApi.invalidateCache();
        await Promise.all([
          reloadConsignments(),
          reloadPurchaseOrders(),
          api.erp.getProducts().then((pRes) => {
            if (pRes?.success && Array.isArray(pRes.data)) products = pRes.data;
          }),
          mockApi.ensureDataLoaded(ksn.branchId, true)
        ]);
        alertStore.toast(res.message || "Titipan konsinyasi berhasil dibatalkan.", "success");
      } else {
        alertStore.danger("Gagal Membatalkan", res?.error || "Tidak dapat menghapus titipan.");
      }
    } catch (err: any) {
      alertStore.danger("Gagal Membatalkan", err?.message || "Kesalahan jaringan.");
    }
  }
</script>

<svelte:head>
  <title>Pembelian &bull; {tenantStore.current.name || "Hafidz Farma"}</title>
  {#if isPrintSpModalOpen}
    <style>
      @media print {
        @page {
          size: A4 portrait;
          margin: 12mm 15mm;
        }
      }
    </style>
  {/if}
</svelte:head>

<div class="space-y-6">
  <!-- PAGE HEADER -->
  <PageHeader
    title="Riwayat Pembelian"
    subtitle="SP, PBF, dan konsinyasi."
    icon={ShoppingBag}
    breadcrumbs={[{ label: "Pembelian" }]}
  >
    {#snippet actions()}
      <div class="grid grid-rows-2 sm:justify-items-end gap-2">
        <div class="flex sm:justify-end gap-2">
          {#if canCreatePO}
            <button
              type="button"
              onclick={openAddSpModal}
              class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold transition-all shadow-xs cursor-pointer"
            >
              <FileText class="w-4 h-4 text-brand-blue" />
              <span>Buat Pesanan (SP)</span>
            </button>
          {/if}

          {#if canReceiveInvoice}
            <button
              type="button"
              onclick={() => {
                newInvoiceNumber = `FP-${new Date().toISOString().slice(2, 7).replace("-", "")}-${Math.floor(1000 + Math.random() * 9000)}`;
                updateDueDateFromSupplier(newInvoiceSupplier, newInvoiceDate);
                isAddInvoiceModalOpen = true;
              }}
              class="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-brand-red-600 to-brand-blue-700 hover:from-brand-red-700 hover:to-brand-blue-800 text-white text-xs font-bold transition-all shadow-sm"
            >
              <Plus class="w-4 h-4" />
              <span>Faktur Masuk PBF</span>
            </button>
          {/if}
        </div>
      
        <!-- Branch selector (for Multi-branch User) or locked badge (for Single Branch Staff) -->
        {#if authStore.canSelectBranch}
          <div class="w-56">
            <Select
              value={selectedBranchId}
              onchange={(val) => (selectedBranchId = val)}
              options={[
                { value: "ALL", label: "Semua Cabang Apotek" },
                ...branches.map((b) => ({ value: b.id, label: b.name }))
              ]}
            />
          </div>
        {:else}
          <div class="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200 text-slate-700 font-bold text-xs" title="Cabang Penugasan">
            <Store class="w-3.5 h-3.5 text-brand-blue" />
            <span>{authStore.user?.branchName || branches.find((b) => b.id === selectedBranchId)?.name || (tenantStore.current.name ? `${tenantStore.current.name} Pusat` : "Apotek Hafidz Farma Pusat")}</span>
          </div>
        {/if}
      </div>
    {/snippet}
  </PageHeader>

  <!-- METRIC CARDS -->
  <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
    <MetricCard
      title="Pembelian Bulan Ini"
      value={formatRupiah(totalPurchases)}
      subtext={`${branchInvoices.length} Faktur PBF diterima`}
      icon={ShoppingBag}
      variant="brand"
    />
    <MetricCard
      title="Hutang Belum Lunas"
      value={formatRupiah(totalUnpaidDebt)}
      subtext={`${unpaidInvoicesCount} Faktur kredit berjalan`}
      icon={Clock}
      variant="warning"
    />
    <MetricCard
      title="Jatuh Tempo"
      value={`${overdueOrDueInvoices.length} Faktur`}
      subtext={overdueOrDueInvoices[0]?.supplierName || "Tidak ada tagihan mendesak"}
      icon={AlertCircle}
      variant="danger"
    />
    <MetricCard
      title="Setoran Konsinyasi"
      value={formatRupiah(totalConsignmentUnsettled)}
      subtext={`${branchConsignments.filter((c) => c.status !== "SETTLED").length} item titipan aktif`}
      icon={Building2}
      variant="default"
    />
  </div>

  <!-- TAB NAVIGATION -->
  <div class="flex items-center gap-2 border-b border-slate-200 text-xs font-bold overflow-x-auto no-scrollbar">
    <button
      type="button"
      onclick={() => (activeTab = "faktur")}
      class="pb-3 px-3 transition-colors relative whitespace-nowrap {activeTab === 'faktur' ? 'text-brand-blue-700' : 'text-slate-500 hover:text-slate-800'}"
    >
      <div class="flex items-center gap-2">
        <FileText class="w-4 h-4" />
        <span>Faktur Pembelian PBF</span>
        <span class="px-2 py-0.5 rounded-full text-[10px] {activeTab === 'faktur' ? 'bg-brand-blue-50 text-brand-blue-700' : 'bg-slate-100 text-slate-500'}">
          {branchInvoices.length}
        </span>
      </div>
      {#if activeTab === "faktur"}
        <div class="absolute bottom-0 left-0 right-0 h-0.5 bg-brand-blue-700 rounded-full"></div>
      {/if}
    </button>

    <button
      type="button"
      onclick={() => (activeTab = "sp")}
      class="pb-3 px-3 transition-colors relative whitespace-nowrap {activeTab === 'sp' ? 'text-brand-blue-700' : 'text-slate-500 hover:text-slate-800'}"
    >
      <div class="flex items-center gap-2">
        <Printer class="w-4 h-4" />
        <span>Surat Pesanan (SP Resmi)</span>
        <span class="px-2 py-0.5 rounded-full text-[10px] bg-slate-100 text-slate-500">
          {branchPurchaseOrders.length}
        </span>
      </div>
      {#if activeTab === "sp"}
        <div class="absolute bottom-0 left-0 right-0 h-0.5 bg-brand-blue-700 rounded-full"></div>
      {/if}
    </button>

    <button
      type="button"
      onclick={() => (activeTab = "konsinyasi")}
      class="pb-3 px-3 transition-colors relative whitespace-nowrap {activeTab === 'konsinyasi' ? 'text-brand-blue-700' : 'text-slate-500 hover:text-slate-800'}"
    >
      <div class="flex items-center gap-2">
        <Truck class="w-4 h-4" />
        <span>Konsinyasi Masuk (Titipan)</span>
        <span class="px-2 py-0.5 rounded-full text-[10px] bg-slate-100 text-slate-500">
          {branchConsignments.length}
        </span>
      </div>
      {#if activeTab === "konsinyasi"}
        <div class="absolute bottom-0 left-0 right-0 h-0.5 bg-brand-blue-700 rounded-full"></div>
      {/if}
    </button>
  </div>

  <!-- TAB 1: FAKTUR PEMBELIAN -->
  {#if activeTab === "faktur"}
    <DataTable
      title="Daftar Faktur Pembelian Masuk"
      subtitle="Faktur masuk dari PBF, jatuh tempo hutang, dan verifikasi penerimaan barang"
      searchPlaceholder="Cari nomor faktur atau nama distributor PBF..."
      bind:searchValue={searchQuery}
      totalCount={sortedInvoices.length}
      currentPage={invoicePage}
      totalPages={invoiceTotalPages}
      pageSize={PAGE_SIZE}
      onPageChange={(p) => (invoicePage = p)}
      emptyText="Tidak ada faktur pembelian yang cocok dengan filter pencarian."
      emptyIcon={ShoppingBag}
    >
      {#snippet titleContent()}
        <div class="flex items-center gap-2.5">
          <div class="w-9 h-9 rounded-xl bg-blue-50 text-[#1d63d8] flex items-center justify-center font-bold">
            <ShoppingBag class="w-5 h-5" />
          </div>
          <div>
            <h3 class="text-sm sm:text-base font-bold text-slate-900 tracking-tight flex items-center gap-2">
              <span>Daftar Faktur Pembelian Masuk</span>
              <span class="px-2 py-0.5 rounded-full text-xs font-bold bg-blue-50 text-[#1d63d8] border border-blue-200/60">
                {sortedInvoices.length} Faktur
              </span>
            </h3>
            <p class="text-[11px] text-slate-500 font-medium">Faktur masuk dari PBF, jatuh tempo hutang, dan verifikasi penerimaan barang</p>
          </div>
        </div>
      {/snippet}

      {#snippet filters()}
        <div class="w-52 shrink-0">
          <Select
            value={invoiceStatusFilter}
            onchange={(val) => {
              invoiceStatusFilter = val as typeof invoiceStatusFilter;
              invoicePage = 1;
            }}
            options={[
              { value: "ALL", label: "Semua Status Tagihan" },
              { value: "DUE_SOON", label: "Segera Jatuh Tempo (H-7)", badge: "Penting" },
              { value: "OVERDUE", label: "Lewat Tempo (Overdue)", badge: "Prioritas" },
              { value: "UNPAID", label: "Semua Belum Lunas" },
              { value: "PARTIAL", label: "Dibayar Sebagian" },
              { value: "PAID", label: "Sudah Lunas" }
            ]}
          />
        </div>
      {/snippet}

      {#snippet header()}
        <SortableTh key="invoiceNumber" label="Faktur" sortKey={invoiceSortKey} sortDirection={invoiceSortDirection} onsort={handleInvoiceSort} />
        <SortableTh key="supplierName" label="Distributor" sortKey={invoiceSortKey} sortDirection={invoiceSortDirection} onsort={handleInvoiceSort} />
        <SortableTh key="invoiceDate" label="Tanggal" dataType="date" sortKey={invoiceSortKey} sortDirection={invoiceSortDirection} onsort={handleInvoiceSort} />
        <SortableTh key="dueDate" label="Tempo" dataType="date" sortKey={invoiceSortKey} sortDirection={invoiceSortDirection} onsort={handleInvoiceSort} />
        <SortableTh key="status" label="Status" align="center" sortKey={invoiceSortKey} sortDirection={invoiceSortDirection} onsort={handleInvoiceSort} />
        <SortableTh key="totalAmount" label="Total" dataType="currency" align="right" sortKey={invoiceSortKey} sortDirection={invoiceSortDirection} onsort={handleInvoiceSort} />
        <SortableTh key="remainingDebt" label="Sisa" dataType="currency" align="right" sortKey={invoiceSortKey} sortDirection={invoiceSortDirection} onsort={handleInvoiceSort} />
        <th class="py-3 px-4 text-center">Aksi</th>
      {/snippet}

      {#snippet rows()}
        {#if paginatedInvoices.length === 0}
          <tr>
            <td colspan="8" class="py-12 text-center text-xs text-slate-400">
              <div class="flex flex-col items-center justify-center gap-2">
                <ShoppingBag class="w-8 h-8 text-slate-300" />
                <span>Tidak ada faktur pembelian yang cocok dengan filter pencarian.</span>
              </div>
            </td>
          </tr>
        {:else}
          {#each paginatedInvoices as inv}
          {@const remainingDebt = Math.max(0, inv.totalAmount - inv.paidAmount)}
          {@const isPaid = inv.status === "PAID" || remainingDebt === 0}
          {@const dueInfo = getDueAlert(inv.dueDate, isPaid)}
          <tr class="hover:bg-blue-50/40 transition-colors">
            <td class="py-3.5 px-4 font-mono font-bold text-slate-900">
              {inv.invoiceNumber}
              {#if inv.poNumber}
                <div class="text-[10px] text-brand-blue font-sans font-semibold">
                  Ref: {inv.poNumber}
                </div>
              {/if}
            </td>
            <td class="py-3.5 px-4">
              <div class="font-bold text-slate-800">{inv.supplierName}</div>
              <div class="text-[11px] text-slate-400">{inv.branchName} • {inv.itemsCount} Item</div>
            </td>
            <td class="py-3.5 px-4 font-mono text-slate-600">{inv.invoiceDate}</td>
            <td class="py-3.5 px-4 font-mono">
              <div class="font-bold {dueInfo.isOverdue ? 'text-brand-red-600' : dueInfo.isDueSoon ? 'text-amber-600' : 'text-slate-800'}">
                {inv.dueDate}
              </div>
              <div class="text-[10px] {dueInfo.color}">
                {dueInfo.label}
              </div>
            </td>
            <td class="py-3.5 px-4 text-center">
              {#if isPaid}
                <Badge type="SUCCESS" label="LUNAS" />
              {:else if dueInfo.isOverdue}
                <Badge type="DANGER" label="LEWAT TEMPO" />
              {:else if dueInfo.isDueSoon}
                <Badge type="WARNING" label="SEGERA BAYAR" />
              {:else if inv.paidAmount > 0}
                <Badge type="WARNING" label="SEBAGIAN" />
              {:else}
                <Badge type="INFO" label="BELUM LUNAS" />
              {/if}
            </td>
            <td class="py-3.5 px-4 text-right font-mono font-bold text-slate-900">
              {formatRupiah(inv.totalAmount)}
            </td>
            <td class="py-3.5 px-4 text-right font-mono font-black {remainingDebt > 0 ? 'text-brand-red-600' : 'text-emerald-600'}">
              {formatRupiah(remainingDebt)}
            </td>
            <td class="py-3.5 px-4 text-center">
              <div class="flex items-start justify-start gap-1.5">
                {#if remainingDebt > 0}
                  {#if canPayDebt}
                    <button
                      type="button"
                      onclick={() => openDebtPayment(inv)}
                      class="px-2.5 py-1 rounded-lg bg-brand-blue-50 hover:bg-brand-blue-100 text-brand-blue-700 text-[11px] font-bold transition-colors inline-flex items-center gap-1"
                    >
                      <CreditCard class="w-3 h-3" />
                      <span>Bayar</span>
                    </button>
                  {:else}
                    <span class="text-amber-600 font-bold text-[11px]">Belum Lunas</span>
                  {/if}
                {:else}
                  <span class="text-emerald-600 font-bold text-[11px] flex items-center justify-center gap-1">
                    <CheckCircle2 class="w-3.5 h-3.5" /> Lunas
                  </span>
                {/if}

                <button
                  type="button"
                  onclick={() => openInvoiceDetail(inv)}
                  class="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-600 hover:text-brand-blue"
                  title="Detail Faktur & Riwayat Pembayaran"
                >
                  <Eye class="w-3.5 h-3.5" />
                </button>

                {#if inv.paidAmount === 0 && canReceiveInvoice}
                  <button
                    type="button"
                    onclick={() => handleDeleteInvoice(inv)}
                    class="p-1.5 rounded-lg border border-slate-200 hover:bg-red-50 text-slate-400 hover:text-brand-red-600 transition-colors"
                    title="Batalkan / Void Faktur"
                  >
                    <Trash2 class="w-3.5 h-3.5" />
                  </button>
                {/if}
              </div>
            </td>
          </tr>
        {/each}
      {/if}
      {/snippet}
    </DataTable>

  <!-- TAB 2: SURAT PESANAN (SP) -->
  {:else if activeTab === "sp"}
    <DataTable
      title="Daftar Surat Pesanan (SP) Resmi Apotek"
      subtitle="Dokumen legal pemesanan obat reguler, prekursor, dan psikotropika ke PBF"
      searchPlaceholder="Cari nomor SP, jenis SP, atau distributor PBF..."
      bind:searchValue={spSearchQuery}
      totalCount={sortedPurchaseOrders.length}
      currentPage={spPage}
      totalPages={spTotalPages}
      pageSize={PAGE_SIZE}
      onPageChange={(p) => (spPage = p)}
      emptyText="Tidak ada Surat Pesanan (SP) yang ditemukan."
      emptyIcon={FileText}
    >
      {#snippet titleContent()}
        <div class="flex items-center gap-2.5">
          <div class="w-9 h-9 rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center font-bold">
            <FileText class="w-5 h-5" />
          </div>
          <div>
            <h3 class="text-sm sm:text-base font-bold text-slate-900 tracking-tight flex items-center gap-2">
              <span>Daftar Surat Pesanan (SP) Resmi Apotek</span>
              <span class="px-2 py-0.5 rounded-full text-xs font-bold bg-purple-50 text-purple-700 border border-purple-200/60">
                {sortedPurchaseOrders.length} Dokumen SP
              </span>
            </h3>
            <p class="text-[11px] text-slate-500 font-medium">Dokumen legal pemesanan obat reguler, prekursor, dan psikotropika ke PBF</p>
          </div>
        </div>
      {/snippet}

      {#snippet header()}
        <SortableTh key="orderNumber" label="Nomor" sortKey={spSortKey} sortDirection={spSortDirection} onsort={handleSpSort} />
        <SortableTh key="orderType" label="Jenis" sortKey={spSortKey} sortDirection={spSortDirection} onsort={handleSpSort} />
        <SortableTh key="supplierName" label="Distributor" sortKey={spSortKey} sortDirection={spSortDirection} onsort={handleSpSort} />
        <SortableTh key="branchName" label="Cabang Apotek" sortKey={spSortKey} sortDirection={spSortDirection} onsort={handleSpSort} />
        <SortableTh key="totalItems" label="Item" align="center" dataType="number" sortKey={spSortKey} sortDirection={spSortDirection} onsort={handleSpSort} />
        <SortableTh key="estimatedAmount" label="Nilai" align="right" dataType="currency" sortKey={spSortKey} sortDirection={spSortDirection} onsort={handleSpSort} />
        <SortableTh key="status" label="Status" align="center" sortKey={spSortKey} sortDirection={spSortDirection} onsort={handleSpSort} />
        <th class="py-3 px-4 text-center">Aksi</th>
      {/snippet}

      {#snippet rows()}
        {#if paginatedPurchaseOrders.length === 0}
          <tr>
            <td colspan="8" class="py-12 text-center text-xs text-slate-400">
              <div class="flex flex-col items-center justify-center gap-2">
                <FileText class="w-8 h-8 text-slate-300" />
                <span>Tidak ada Surat Pesanan (SP) yang ditemukan.</span>
              </div>
            </td>
          </tr>
        {:else}
          {#each paginatedPurchaseOrders as sp}
          <tr class="hover:bg-blue-50/40 transition-colors">
            <td class="py-3.5 px-4 font-mono font-bold text-slate-900">
              {sp.orderNumber}
              <div class="text-[10px] text-slate-400 font-normal">{sp.orderDate}</div>
            </td>
            <td class="py-3.5 px-4">
              <span class="px-2 py-0.5 rounded text-[10px] font-bold {sp.orderType === 'PSIKOTROPIKA' ? 'bg-purple-100 text-purple-700' : sp.orderType === 'PREKURSOR' ? 'bg-amber-100 text-amber-700' : sp.orderType === 'KONSINYASI' ? 'bg-fuchsia-100 text-fuchsia-700' : 'bg-blue-100 text-blue-700'}">
                {sp.orderType}
              </span>
            </td>
            <td class="py-3.5 px-4 font-bold text-slate-800">{sp.supplierName}</td>
            <td class="py-3.5 px-4">
              <div class="font-bold text-slate-800 text-xs flex items-center gap-1.5">
                <Store class="w-3.5 h-3.5 text-brand-blue flex-shrink-0" />
                <span>{branches.find((b) => b.id === sp.branchId)?.code || sp.branchName}</span>
              </div>
              <div class="text-[10px] text-slate-600 font-medium flex items-center gap-1 mt-0.5">
                <span>by: {sp.createdByName || "Petugas Pengadaan"}</span>
              </div>
            </td>
            <td class="py-3.5 px-4 text-center font-bold text-slate-800">{sp.totalItems} Obat</td>
            <td class="py-3.5 px-4 text-right font-mono font-bold text-slate-800">
              {formatRupiah(sp.estimatedAmount)}
            </td>
            <td class="py-3.5 px-4 text-center">
              <span class="px-2 py-0.5 rounded-full text-[10px] font-bold {sp.status === 'RECEIVED' ? 'bg-emerald-100 text-emerald-700' : sp.status === 'SENT' ? 'bg-sky-100 text-sky-700' : 'bg-slate-100 text-slate-600'}">
                {sp.status}
              </span>
            </td>
            <td class="py-3.5 px-4 text-center">
              <div class="flex items-end justify-end gap-1.5">
                {#if sp.status !== "RECEIVED" && canReceiveInvoice}
                  {#if sp.orderType === "KONSINYASI"}
                    <button
                      type="button"
                      onclick={() => openAddKsnModal(sp)}
                      class="px-2.5 py-1 rounded-lg bg-purple-600 hover:bg-purple-700 text-white text-[11px] font-bold transition-colors inline-flex items-center gap-1"
                      title="Terima barang titipan konsinyasi berdasarkan SP ini"
                    >
                      <Truck class="w-3 h-3" />
                      <span>Terima Titipan</span>
                    </button>
                  {:else}
                    <button
                      type="button"
                      onclick={() => openReceiveSpIntoInvoice(sp)}
                      class="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold transition-colors inline-flex items-center gap-1"
                      title="Konversi SP menjadi Faktur Penerimaan PBF"
                    >
                      <ArrowRightLeft class="w-3 h-3" />
                      <span>Terima Faktur</span>
                    </button>
                  {/if}
                {/if}
                <button
                  type="button"
                  onclick={async () => {
                    const br = branches.find((b: any) => b.id === sp.branchId);
                    const resolvedBranchName =
                      sp.branchName ||
                      br?.name ||
                      tenantStore.current.name;
                    const resolvedBranchAddress =
                      sp.branchAddress ||
                      br?.address ||
                      (tenantStore.current.city ? `${tenantStore.current.address}, ${tenantStore.current.city}` : tenantStore.current.address);
                    const resolvedBranchPhone =
                      sp.branchPhone ||
                      br?.phone ||
                      tenantStore.current.phone;
                    selectedSpForPrint = {
                      ...sp,
                      branchName: resolvedBranchName,
                      branchAddress: resolvedBranchAddress,
                      branchPhone: resolvedBranchPhone
                    };
                    if (!sp.items || sp.items.length === 0) {
                      try {
                        const detailRes = await api.erp.getPurchaseOrderById(sp.id);
                        if (detailRes?.success && Array.isArray(detailRes.data?.items)) {
                          selectedSpForPrint = {
                            ...selectedSpForPrint,
                            ...detailRes.data,
                            branchName:
                              detailRes.data?.branchName ||
                              resolvedBranchName,
                            branchAddress:
                              detailRes.data?.branchAddress ||
                              resolvedBranchAddress,
                            branchPhone:
                              detailRes.data?.branchPhone ||
                              resolvedBranchPhone,
                            items: detailRes.data.items
                          };
                        }
                      } catch (_) {}
                    }
                    isPrintSpModalOpen = true;
                  }}
                  class="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-600 hover:text-brand-blue"
                  title="Cetak Dokumen SP Resmi BPOM"
                >
                  <Printer class="w-4 h-4" />
                </button>
              </div>
            </td>
          </tr>
        {/each}
      {/if}
      {/snippet}
    </DataTable>

  <!-- TAB 3: KONSINYASI MASUK -->
  {:else if activeTab === "konsinyasi"}
    <div class="flex flex-wrap items-center justify-between gap-2 mb-3">
      <div class="inline-flex rounded-xl bg-slate-100 p-1 text-xs font-bold">
        <button
          type="button"
          onclick={() => (ksnSubView = "titipan")}
          class="px-3 py-1.5 rounded-lg transition-all {ksnSubView === 'titipan' ? 'bg-white text-brand-blue-700 shadow-2xs' : 'text-slate-500 hover:text-slate-700'}"
        >
          Daftar Titipan Barang ({filteredConsignments.length})
        </button>
        <button
          type="button"
          onclick={() => (ksnSubView = "riwayat")}
          class="px-3 py-1.5 rounded-lg transition-all {ksnSubView === 'riwayat' ? 'bg-white text-brand-blue-700 shadow-2xs' : 'text-slate-500 hover:text-slate-700'}"
        >
          Riwayat Setoran & Retur ({filteredSettlements.length})
        </button>
      </div>
      <div class="text-[11px] text-slate-500 font-medium">
        Penjualan POS pada batch konsinyasi (<span class="font-mono font-bold text-purple-700">KSN-*</span>) otomatis terhitung riil untuk setor bagi hasil.
      </div>
    </div>

    {#if ksnSubView === "titipan"}
    <DataTable
      title="Manajemen Konsinyasi (Titipan)"
      subtitle="Pencatatan barang titipan vendor, kalkulasi penjualan POS, dan sisa stok fisik"
      searchPlaceholder="Cari nomor tanda terima, batch, vendor konsinyor, atau produk..."
      bind:searchValue={ksnSearchQuery}
      totalCount={sortedConsignments.length}
      currentPage={ksnPage}
      totalPages={ksnTotalPages}
      pageSize={PAGE_SIZE}
      onPageChange={(p) => (ksnPage = p)}
      emptyText="Belum ada titipan barang konsinyasi aktif."
      emptyIcon={Truck}
    >
      {#snippet titleContent()}
        <div class="flex items-center gap-2.5">
          <div class="w-9 h-9 rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center font-bold">
            <Truck class="w-5 h-5" />
          </div>
          <div>
            <h3 class="text-sm sm:text-base font-bold text-slate-900 tracking-tight flex items-center gap-2">
              <span>Manajemen Konsinyasi (Titipan)</span>
              <span class="px-2 py-0.5 rounded-full text-xs font-bold bg-purple-50 text-purple-700 border border-purple-200/60">
                {sortedConsignments.length} Batch Titipan
              </span>
            </h3>
            <p class="text-[11px] text-slate-500 font-medium">Pencatatan barang titipan vendor, kalkulasi penjualan POS, dan sisa stok fisik</p>
          </div>
        </div>
      {/snippet}

      {#snippet actions()}
        {#if canReceiveInvoice}
          <button
            type="button"
            onclick={() => openAddKsnModal()}
            class="px-3 py-1.5 rounded-xl bg-brand-blue-700 hover:bg-brand-blue-800 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-xs shrink-0"
          >
            <Plus class="w-3.5 h-3.5" />
            <span>Terima Titipan Baru</span>
          </button>
        {/if}
      {/snippet}

      {#snippet header()}
        <SortableTh key="receiptNumber" label="Nomor & Batch" sortKey={ksnSortKey} sortDirection={ksnSortDirection} onsort={handleKsnSort} />
        <SortableTh key="supplierName" label="Vendor" sortKey={ksnSortKey} sortDirection={ksnSortDirection} onsort={handleKsnSort} />
        <SortableTh key="productName" label="Produk" sortKey={ksnSortKey} sortDirection={ksnSortDirection} onsort={handleKsnSort} />
        <SortableTh key="receivedQty" label="Titip" align="center" dataType="number" sortKey={ksnSortKey} sortDirection={ksnSortDirection} onsort={handleKsnSort} />
        <SortableTh key="soldQty" label="Laku" align="center" dataType="number" sortKey={ksnSortKey} sortDirection={ksnSortDirection} onsort={handleKsnSort} />
        <SortableTh key="remainingQty" label="Sisa" align="center" dataType="number" sortKey={ksnSortKey} sortDirection={ksnSortDirection} onsort={handleKsnSort} />
        <SortableTh key="unitPrice" label="Setor" align="right" dataType="currency" sortKey={ksnSortKey} sortDirection={ksnSortDirection} onsort={handleKsnSort} />
        <SortableTh key="unsettledAmount" label="Belum" align="right" dataType="currency" sortKey={ksnSortKey} sortDirection={ksnSortDirection} onsort={handleKsnSort} />
        <SortableTh key="status" label="Status" align="center" sortKey={ksnSortKey} sortDirection={ksnSortDirection} onsort={handleKsnSort} />
        <th class="py-3 px-4 text-center">Aksi</th>
      {/snippet}

      {#snippet rows()}
        {#if paginatedConsignments.length === 0}
          <tr>
            <td colspan="10" class="py-12 text-center text-xs text-slate-400">
              <div class="flex flex-col items-center justify-center gap-2">
                <Truck class="w-8 h-8 text-slate-300" />
                <span>Belum ada titipan barang konsinyasi aktif.</span>
              </div>
            </td>
          </tr>
        {:else}
          {#each paginatedConsignments as ksn}
          {@const canSettle = (ksn.unsettledSoldQty ?? 0) > 0 || ksn.remainingQty > 0}
          {@const canDelete = ksn.soldQty === 0 && (ksn.settledQty ?? 0) === 0 && (ksn.returnedQty ?? 0) === 0}
          <tr class="hover:bg-blue-50/40 transition-colors">
            <td class="py-3.5 px-4 font-mono font-bold text-slate-900 min-w-[160px]">
              {ksn.receiptNumber}
              <div class="text-[10px] text-slate-400 font-normal">{ksn.date} • Batch: {ksn.batchNo || "-"}</div>
              {#if ksn.poNumber}
                <div class="text-[10px] text-purple-600 font-sans font-semibold">Ref: {ksn.poNumber}</div>
              {/if}
            </td>
            <td class="py-3.5 px-4 font-bold text-slate-800">
              {ksn.supplierName}
              <div class="text-[10px] text-slate-400 font-normal">{ksn.branchName || "Pusat"}</div>
            </td>
            <td class="py-3.5 px-4 font-semibold text-slate-900 min-w-[140px]">
              {ksn.productName}
              <div class="text-[10px] text-slate-400 font-normal">
                ED: {ksn.expiredDate || "-"} • Satuan Dasar: {ksn.baseUnit || "PCS"}
              </div>
            </td>
            <td class="py-3.5 px-4 text-center font-bold text-slate-700 font-mono">
              {ksn.receivedQty}
              <div class="text-[10px] text-slate-400 font-normal">{ksn.baseUnit || "PCS"}</div>
            </td>
            <td class="py-3.5 px-4 text-center font-mono">
              <span class="font-black text-emerald-600">{ksn.soldQty}</span>
              {#if (ksn.settledQty ?? 0) > 0}
                <div class="text-[10px] text-slate-400">Disetor: {ksn.settledQty}</div>
              {/if}
            </td>
            <td class="py-3.5 px-4 text-center font-mono">
              <span class="font-bold text-amber-600">{ksn.remainingQty}</span>
              <div class="text-[10px] text-slate-400 font-normal">{ksn.baseUnit || "PCS"}</div>
              {#if (ksn.returnedQty ?? 0) > 0}
                <div class="text-[10px] text-slate-400">Retur: {ksn.returnedQty}</div>
              {/if}
            </td>
            <td class="py-3.5 px-4 text-right font-mono text-slate-600">
              {formatRupiah(ksn.unitPrice)}
              <div class="text-[10px] text-slate-400">Jual: {formatRupiah(ksn.sellingPrice)}</div>
            </td>
            <td class="py-3.5 px-4 text-right font-mono font-black {ksn.unsettledAmount > 0 ? 'text-brand-blue' : 'text-slate-400'}">
              {formatRupiah(ksn.unsettledAmount)}
              {#if (ksn.totalPaidAmount ?? 0) > 0}
                <div class="text-[10px] text-emerald-600 font-normal">Terbayar: {formatRupiah(ksn.totalPaidAmount || 0)}</div>
              {/if}
            </td>
            <td class="py-3.5 px-4 text-center">
              {#if ksn.status === "SETTLED"}
                <Badge type="SUCCESS" label="LUNAS SELESAI" />
              {:else if ksn.status === "READY_TO_SETTLE"}
                <Badge type="WARNING" label="SIAP SETOR" />
              {:else}
                <Badge type="INFO" label="DITITIP" />
              {/if}
            </td>
            <td class="py-3.5 px-4 text-center max-w-[100px]">
              <div class="flex items-center justify-center gap-1.5">
                {#if canSettle && ksn.status !== "SETTLED"}
                  <button
                    type="button"
                    onclick={() => openKsnSettleModal(ksn)}
                    class="px-2.5 py-1 rounded-lg font-bold text-[11px] transition-colors {ksn.unsettledAmount > 0 ? 'bg-emerald-600 hover:bg-emerald-700 text-white' : 'bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200'}"
                  >
                    {ksn.unsettledAmount > 0 ? "Setor" : "Retur"}
                  </button>
                {:else}
                  <span class="text-emerald-600 font-bold text-[11px] inline-flex items-center gap-1">
                    <CheckCircle2 class="w-3.5 h-3.5" /> Selesai
                  </span>
                {/if}
                {#if canDelete}
                  <button
                    type="button"
                    onclick={() => handleDeleteConsignment(ksn)}
                    class="p-1.5 rounded-lg border border-slate-200 hover:bg-red-50 text-slate-400 hover:text-brand-red-600 transition-colors"
                    title="Batalkan / Hapus Penerimaan Konsinyasi"
                  >
                    <Trash2 class="w-3.5 h-3.5" />
                  </button>
                {/if}
              </div>
            </td>
          </tr>
        {/each}
      {/if}
      {/snippet}
    </DataTable>
    {:else}
    <DataTable
      title="Riwayat Setoran Bagi Hasil & Retur Konsinyasi"
      subtitle="Bukti kas keluar pembayaran bagi hasil titipan dan pengembalian barang sisa"
      searchPlaceholder="Cari nomor bukti setor, vendor konsinyor, atau produk..."
      bind:searchValue={ksnSearchQuery}
      totalCount={sortedSettlements.length}
      currentPage={settlementPage}
      totalPages={settlementTotalPages}
      pageSize={PAGE_SIZE}
      onPageChange={(p) => (settlementPage = p)}
      emptyText="Belum ada riwayat setoran bagi hasil maupun retur konsinyasi."
      emptyIcon={CheckCircle2}
    >
      {#snippet titleContent()}
        <div class="flex items-center gap-2.5">
          <div class="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center font-bold">
            <CheckCircle2 class="w-5 h-5" />
          </div>
          <div>
            <h3 class="text-sm sm:text-base font-bold text-slate-900 tracking-tight flex items-center gap-2">
              <span>Riwayat Setoran Bagi Hasil & Retur Konsinyasi</span>
              <span class="px-2 py-0.5 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200/60">
                {sortedSettlements.length} Bukti Setoran
              </span>
            </h3>
            <p class="text-[11px] text-slate-500 font-medium">Bukti kas keluar pembayaran bagi hasil titipan dan pengembalian barang sisa</p>
          </div>
        </div>
      {/snippet}

      {#snippet header()}
        <SortableTh key="settlementNumber" label="No. Setoran" sortKey={settlementSortKey} sortDirection={settlementSortDirection} onsort={handleSettlementSort} />
        <SortableTh key="supplierName" label="Vendor Konsinyor" sortKey={settlementSortKey} sortDirection={settlementSortDirection} onsort={handleSettlementSort} />
        <th class="py-3 px-4">Rincian Item</th>
        <th class="py-3 px-4 text-center">Qty Laku</th>
        <th class="py-3 px-4 text-center">Qty Retur</th>
        <th class="py-3 px-4">Metode / Akun</th>
        <SortableTh key="totalPaidAmount" label="Total Disetor" dataType="currency" align="right" sortKey={settlementSortKey} sortDirection={settlementSortDirection} onsort={handleSettlementSort} />
      {/snippet}

      {#snippet rows()}
        {#if paginatedSettlements.length === 0}
          <tr>
            <td colspan="7" class="py-12 text-center text-xs text-slate-400">
              <div class="flex flex-col items-center justify-center gap-2">
                <CheckCircle2 class="w-8 h-8 text-slate-300" />
                <span>Belum ada riwayat setoran bagi hasil maupun retur konsinyasi.</span>
              </div>
            </td>
          </tr>
        {:else}
          {#each paginatedSettlements as stl}
            {@const totalSold = stl.items.reduce((a, b) => a + b.soldQty, 0)}
            {@const totalRet = stl.items.reduce((a, b) => a + b.returnedQty, 0)}
            <tr class="hover:bg-blue-50/40 transition-colors">
              <td class="py-3.5 px-4 font-mono font-bold text-slate-900">
                {stl.settlementNumber}
                <div class="text-[10px] text-slate-400 font-normal">{stl.settlementDate}</div>
              </td>
              <td class="py-3.5 px-4 font-bold text-slate-800">
                {stl.supplierName}
                <div class="text-[10px] text-slate-400 font-normal">{stl.branchName}</div>
              </td>
              <td class="py-3.5 px-4 text-slate-700">
                {#each stl.items as it}
                  <div class="font-semibold text-xs">{it.productName}</div>
                  <div class="text-[10px] text-slate-400 font-mono">Batch: {it.batchNo} • {formatRupiah(it.unitCost)}/{it.baseUnit}</div>
                {/each}
              </td>
              <td class="py-3.5 px-4 text-center font-mono font-bold text-emerald-700">{totalSold}</td>
              <td class="py-3.5 px-4 text-center font-mono font-bold text-amber-600">{totalRet}</td>
              <td class="py-3.5 px-4 font-mono text-[11px] text-slate-600">{stl.paymentMethod}</td>
              <td class="py-3.5 px-4 text-right font-mono font-black text-brand-blue">
                {formatRupiah(stl.totalPaidAmount)}
              </td>
            </tr>
          {/each}
        {/if}
      {/snippet}
    </DataTable>
    {/if}
  {/if}
</div>

<!-- MODAL MULTI-ITEM INPUT FAKTUR MASUK PBF -->
{#if isAddInvoiceModalOpen}
  <div
    use:portal
    data-modal-overlay
    class="modal-overlay fixed inset-0 top-0 left-0 right-0 bottom-0 !m-0 !mt-0 !p-4 bg-[#0a192f]/50 backdrop-blur-md z-[100] flex items-center justify-center overflow-y-auto w-screen h-screen"
    onclick={(e) => {
      if (e.target === e.currentTarget) isAddInvoiceModalOpen = false;
    }}
    role="presentation"
  >
    <div class="bg-white/95 backdrop-blur-xl rounded-2xl max-w-5xl w-full p-6 shadow-2xl border border-white/80 space-y-4 animate-in fade-in zoom-in-95 duration-150 my-auto max-h-[92vh] flex flex-col">
      <!-- HEADER -->
      <div class="flex items-center justify-between border-b border-slate-100 pb-3 flex-shrink-0">
        <div class="flex items-center gap-2 text-slate-900 font-bold">
          <FileText class="w-5 h-5 text-brand-blue" />
          <span>Input Faktur Pembelian PBF Masuk</span>
        </div>
        <button
          onclick={() => (isAddInvoiceModalOpen = false)}
          class="p-1 text-slate-400 hover:text-slate-600 rounded-lg"
          aria-label="Tutup"
        >
          <X class="w-5 h-5" />
        </button>
      </div>

      <!-- BODY SCROLLABLE -->
      <div class="flex-1 overflow-y-auto space-y-4 pr-1 text-xs scrollbar-minimalist">
        <!-- LIST SURAT PESANAN (SP) YANG BELUM DITERIMA -->
        <div class="bg-blue-50/70 p-3.5 rounded-xl border border-blue-200/90 space-y-2.5">
          <div class="flex items-center justify-between">
            <div class="flex items-center gap-2 font-bold text-slate-800">
              <ArrowRightLeft class="w-4 h-4 text-brand-blue" />
              <span>Surat Pesanan (SP) Menunggu Penerimaan Barang</span>
            </div>
            <span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-brand-blue/10 text-brand-blue">
              {pendingPurchaseOrders.length} SP Menunggu
            </span>
          </div>

          {#if pendingPurchaseOrders.length === 0}
            <div class="text-slate-500 text-[11px] italic py-1">
              Tidak ada Surat Pesanan tertunda. Anda dapat langsung menginput Faktur Bebas (Non-SP) pada form di bawah.
            </div>
          {:else}
            <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {#each pendingPurchaseOrders as sp}
                <button
                  type="button"
                  onclick={() => selectSpForInvoice(sp)}
                  class="p-2.5 rounded-xl border text-left transition-all flex flex-col justify-between {newInvoicePoNumber === sp.orderNumber ? 'bg-brand-blue-700 text-white border-brand-blue shadow-sm ring-2 ring-brand-blue/30' : 'bg-white hover:bg-blue-50 border-slate-200 text-slate-800'}"
                >
                  <div class="flex items-center justify-between w-full mb-1">
                    <span class="font-mono font-bold text-xs">{sp.orderNumber}</span>
                    <span class="px-1.5 py-0.5 rounded text-[9px] font-bold {newInvoicePoNumber === sp.orderNumber ? 'bg-white/20 text-white' : 'bg-blue-100 text-brand-blue'}">
                      {sp.orderType}
                    </span>
                  </div>
                  <div class="text-[11px] font-semibold truncate {newInvoicePoNumber === sp.orderNumber ? 'text-white' : 'text-slate-700'}">
                    {sp.supplierName}
                  </div>
                  <div class="flex items-center justify-between mt-2 pt-1 border-t {newInvoicePoNumber === sp.orderNumber ? 'border-white/20 text-blue-100' : 'border-slate-100 text-slate-500'} text-[10px]">
                    <span>{sp.totalItems} Obat Dipesan</span>
                    <span class="font-mono font-bold {newInvoicePoNumber === sp.orderNumber ? 'text-white' : 'text-slate-800'}">
                      {formatRupiah(sp.estimatedAmount)}
                    </span>
                  </div>
                </button>
              {/each}
            </div>
          {/if}

          {#if newInvoicePoNumber !== "NONE"}
            <div class="flex flex-col sm:flex-row sm:items-center justify-between pt-1 border-t border-blue-200/50 text-[11px] gap-2">
              <div class="flex items-center gap-1.5 text-emerald-700 font-bold flex-wrap">
                <CheckCircle2 class="w-4 h-4 text-emerald-600 flex-shrink-0" />
                <span>Memuat {newInvoiceItems.length} item {fulfilledSpItemsCount > 0 && !showAllSpItems ? 'sisa pesanan' : 'obat'} dari {newInvoicePoNumber}</span>
                {#if fulfilledSpItemsCount > 0}
                  <span class="text-slate-500 font-normal">({fulfilledSpItemsCount} item sudah selesai diterima di faktur sebelumnya)</span>
                  <button
                    type="button"
                    onclick={() => {
                      showAllSpItems = !showAllSpItems;
                      loadSpItemsIntoInvoice(currentSelectedSpRawItems, showAllSpItems);
                    }}
                    class="text-brand-blue hover:text-brand-blue-800 hover:underline font-bold text-[10px] ml-1"
                  >
                    {showAllSpItems ? 'Sembunyikan yang sudah selesai' : `Tampilkan semua (${currentSelectedSpRawItems.length} item)`}
                  </button>
                {/if}
              </div>
              <button
                type="button"
                onclick={resetInvoiceToDirectPurchase}
                class="text-brand-red-600 hover:text-brand-red-700 hover:underline font-bold text-left sm:text-right shrink-0"
              >
                Batalkan Pilihan SP (Input Faktur Bebas)
              </button>
            </div>
          {/if}
        </div>

        <!-- HEADER FAKTUR -->
        <div class="grid grid-cols-1 sm:grid-cols-4 gap-3 bg-slate-50 p-3.5 rounded-xl border border-slate-100">
          <div class="sm:col-span-2">
            <label for="inv-supplier" class="font-bold text-slate-700 block mb-1">Distributor / PBF</label>
            <SearchableSelect
              id="inv-supplier"
              variant="default"
              bind:value={newInvoiceSupplier}
              onchange={(val) => updateDueDateFromSupplier(val, newInvoiceDate)}
              searchPlaceholder="Cari distributor PBF..."
              options={suppliers.map((s) => ({
                value: s.name,
                label: s.name,
                sublabel: `${s.code} • TOP ${s.topDays} Hari${s.isConsignment ? " • [Konsinyasi]" : ""}`
              }))}
            />
          </div>
          <div>
            <label for="inv-sp-ref" class="font-bold text-slate-700 block mb-1">Referensi SP</label>
            <Select
              id="inv-sp-ref"
              value={newInvoicePoNumber}
              onchange={(val) => {
                if (val === "NONE") {
                  resetInvoiceToDirectPurchase();
                } else {
                  const sp = purchaseOrders.find((p) => p.orderNumber === val);
                  if (sp) selectSpForInvoice(sp);
                }
              }}
              options={[
                { value: "NONE", label: "Tanpa Referensi SP (Faktur Bebas)" },
                ...purchaseOrders.map((sp) => ({
                  value: sp.orderNumber,
                  label: `${sp.orderNumber} (${sp.orderType} - ${sp.status})`
                }))
              ]}
            />
          </div>
          <div>
            <label for="inv-no" class="font-bold text-slate-700 block mb-1">Nomor Faktur</label>
            <input
              id="inv-no"
              type="text"
              bind:value={newInvoiceNumber}
              placeholder="FP-..."
              class="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 font-mono font-bold"
            />
          </div>
          <div>
            {#if authStore.canSelectBranch}
              <label for="inv-branch" class="font-bold text-slate-700 block mb-1">Cabang Penerima</label>
              <Select
                id="inv-branch"
                value={newInvoiceBranchId}
                onchange={(val) => (newInvoiceBranchId = val)}
                options={branches.map((b) => ({ value: b.id, label: b.name }))}
              />
            {:else}
              <span class="font-bold text-slate-700 block mb-1">Cabang Penerima</span>
              <div class="px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-semibold text-slate-700 flex items-center gap-2">
                <Store class="w-4 h-4 text-brand-blue" />
                <span>{authStore.user?.branchName || branches.find((b) => b.id === newInvoiceBranchId)?.name || "Cabang Utama"}</span>
              </div>
            {/if}
          </div>
          <div>
            <label for="inv-date" class="font-bold text-slate-700 block mb-1">Tanggal Faktur</label>
            <input
              id="inv-date"
              type="date"
              bind:value={newInvoiceDate}
              onchange={() => updateDueDateFromSupplier(newInvoiceSupplier, newInvoiceDate)}
              class="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 font-mono"
            />
          </div>
          <div>
            <label for="inv-due" class="font-bold text-slate-700 block mb-1">Jatuh Tempo (TOP)</label>
            <input
              id="inv-due"
              type="date"
              bind:value={newInvoiceDueDate}
              class="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 font-mono text-brand-red-600 font-bold"
            />
          </div>
          <div class="flex items-center gap-2 pt-6">
            <input
              type="checkbox"
              id="inv-tax"
              bind:checked={newInvoiceTaxIncluded}
              class="rounded text-brand-blue focus:ring-brand-blue"
            />
            <label for="inv-tax" class="font-bold text-slate-700 select-none cursor-pointer">
              PPN 11% (Faktur Pajak)
            </label>
          </div>
        </div>

        <!-- PERINGATAN KONSINYASI JIKA ADA ITEM/VENDOR KONSINYASI -->
        {#if invoiceConsignmentWarning}
          <div class="p-3 rounded-xl bg-purple-50 border border-purple-200 text-[11px] text-purple-900 flex items-start gap-2.5">
            <AlertCircle class="w-4 h-4 text-purple-600 flex-shrink-0 mt-0.5" />
            <div class="flex-1">{invoiceConsignmentWarning}</div>
          </div>
        {/if}

        <!-- PANDUAN PENJELASAN MODE PEMBELIAN -->
        {#if newInvoicePoNumber === "NONE"}
          <div class="p-3 rounded-xl bg-amber-50/80 border border-amber-200/90 text-[11px] text-amber-900 flex items-start gap-2.5">
            <Info class="w-4 h-4 text-amber-600 flex-shrink-0 mt-0.5" />
            <div>
              <span class="font-bold">Mode Non-SP:</span> Digunakan untuk <strong>Pembelian Darurat (CITO)</strong> langsung secara tunai/bon, Pengadaan yang tidak mensyaratkan SP BPOM, atau input faktur manual/arsip lama.
            </div>
          </div>
        {:else}
          <div class="p-3 rounded-xl bg-emerald-50/80 border border-emerald-200/90 text-[11px] text-emerald-900 flex items-start gap-2.5">
            <CheckCircle2 class="w-4 h-4 text-emerald-600 flex-shrink-0 mt-0.5" />
            <div class="flex-1">
              <span class="font-bold">Berdasarkan SP:</span> Memverifikasi fisik obat. Jika ada barang rusak, kadaluarsa dekat, atau kosong di PBF, gunakan tombol <span class="font-bold text-brand-red-600 px-1 py-0.5 rounded"><BanIcon class="w-3.5 h-3.5 inline" /></span> agar tidak tercatat hutang dan terekonsiliasi.
            </div>
          </div>
        {/if}

        <!-- MULTI-ITEM GRID TABLE -->
        <div class="space-y-2">
          <div class="flex items-center justify-between">
            <h4 class="font-bold text-slate-800 text-xs">Rincian Obat, Nomor Batch & Verifikasi Fisik</h4>
            <button
              type="button"
              onclick={addNewInvoiceItem}
              class="px-2.5 py-1 rounded-lg bg-brand-blue-50 hover:bg-brand-blue-100 text-brand-blue-700 font-bold text-xs inline-flex items-center gap-1 transition-colors"
            >
              <Plus class="w-3.5 h-3.5" />
              <span>Tambah Obat / Bonus</span>
            </button>
          </div>

          <div class="border border-slate-200 rounded-xl overflow-visible shadow-xs">
            <table class="w-full text-left text-xs">
              <thead class="bg-slate-100 text-slate-600 font-bold border-b border-slate-200 text-[11px]">
                <tr>
                  <th class="py-2.5 px-3">Nama Obat</th>
                  <th class="py-2.5 px-3 w-40">No. Batch & ED</th>
                  <th class="py-2.5 px-3 w-28 text-center">Qty Diterima</th>
                  <th class="py-2.5 px-3 w-28 text-right">HNA Beli</th>
                  <th class="py-2.5 px-3 w-14 text-center">Disc%</th>
                  <th class="py-2.5 px-2 w-28 text-center">Subtotal</th>
                  <th class="py-2.5 px-2 w-28 text-center">Aksi</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-100 bg-white">
                {#each newInvoiceItems as item, idx}
                  {@const rowMeta = resolveInvoiceUnitMeta(item.productId || item.productName, item.unit)}
                  {@const rowProd = rowMeta.prod}
                  {@const rowOrderedUnits = rowProd
                    ? [
                        ...getSpCandidateUnits(rowProd, false),
                        ...(rowProd.units || []).filter(
                          (u: any) => !getSpCandidateUnits(rowProd, false).some((pu: any) => pu.unitName === u.unitName)
                        )
                      ]
                    : []}
                  {@const rowUnitOptions = rowOrderedUnits.length
                    ? rowOrderedUnits.map((u: any) => ({
                        value: u.unitName,
                        label: `${u.unitName} (${Number(u.conversionFactor || 1)} ${rowProd.baseUnit || "PCS"})`
                      }))
                    : [{ value: item.unit || "BOX", label: item.unit || "BOX" }]}
                  {@const activeFactor = Math.max(1, Number(item.conversionFactor || rowMeta.factor || 1))}
                  <tr class="transition-colors {item.isRejected ? 'bg-red-50/50 text-slate-500' : (item.qtyRemaining !== undefined && item.qtyRemaining <= 0 ? 'bg-slate-50/70 text-slate-600' : 'hover:bg-slate-50/50')}">
                    <td class="p-2">
                      {#if item.isRejected}
                        <div class="py-1">
                          <div class="font-bold text-slate-500 line-through">{item.productName}</div>
                          <div class="inline-flex items-center gap-1 text-[10px] text-red-600 font-bold bg-red-100 px-1.5 py-0.5 rounded mt-0.5">
                            <Ban class="w-3 h-3" />
                            <span>Ditolak: {item.discrepancyReason || "Barang tidak diterima"}</span>
                          </div>
                        </div>
                      {:else if item.qtyRemaining !== undefined && item.qtyRemaining <= 0}
                        <div class="py-1">
                          <div class="font-bold text-slate-800">{item.productName}</div>
                          <div class="inline-flex items-center gap-1 text-[10px] text-emerald-700 font-bold bg-emerald-50 border border-emerald-200/80 px-1.5 py-0.5 rounded mt-0.5">
                            <CheckCircle2 class="w-3 h-3 text-emerald-600" />
                            <span>Sudah Selesai Diterima ({item.qtyOrdered} {item.unit})</span>
                          </div>
                        </div>
                      {:else}
                        <SearchableSelect
                          id={`inv-product-${idx}`}
                          value={item.productName}
                          onchange={(val) => {
                            item.productName = val;
                            const p = products.find((prod) => prod.name === val);
                            if (p) {
                              item.productId = p.id;
                              const m = resolveInvoiceUnitMeta(p.id);
                              item.unit = m.unit;
                              item.conversionFactor = m.factor;
                              item.baseUnit = m.baseUnit;
                              item.hna = m.buyPrice;
                            }
                          }}
                          variant="default"
                          size="sm"
                          searchPlaceholder="Cari nama obat..."
                          options={products.map((p) => {
                            const invMeta = resolvePurchaseUnitMeta(p);
                            return {
                              value: p.name,
                              label: p.name,
                              sublabel: `Beli: ${invMeta.unit} (${invMeta.factor} ${p.baseUnit}) • HNA: ${formatRupiah(invMeta.buyPrice)}`
                            };
                          })}
                        />
                      {/if}
                    </td>
                    <td class="p-2 w-40">
                      <div class={item.isRejected ? 'hidden' : 'space-y-1.5'}>
                        <div class="relative">
                          <input
                            type="text"
                            bind:value={item.batchNo}
                            placeholder="No. Batch"
                            title="Nomor Batch Fisik Kemasan Obat"
                            class="w-full bg-slate-50 hover:bg-white focus:bg-white border border-slate-200 focus:border-brand-blue-500 rounded-lg px-2 py-1 font-mono font-bold text-xs uppercase placeholder:normal-case placeholder:font-normal placeholder:text-slate-400 tracking-wider transition-colors disabled:opacity-40 disabled:bg-slate-100"
                          />
                        </div>
                        <input
                          type="date"
                          bind:value={item.expiredDate}
                          title="Tanggal Kadaluarsa (ED)"
                          class="w-full bg-slate-50 hover:bg-white focus:bg-white border border-slate-200 focus:border-brand-blue-500 rounded-lg px-2 py-1 font-mono text-xs transition-colors disabled:opacity-40 disabled:bg-slate-100"
                        />
                      </div>
                    </td>
                    <td class="p-2 item-center">
                      <div class="flex items-center gap-1 {item.isRejected ? 'hidden' : ''}">
                        <div>
                          <input
                            type="number"
                            min="0"
                            bind:value={item.qty}
                            class="w-20 bg-slate-50 border border-slate-200 rounded-lg px-2 py-1.5 font-bold text-center text-xs disabled:opacity-40 disabled:bg-slate-100"
                          />
                          {#if !item.isRejected && activeFactor > 1}
                            <div class="text-[9px] font-bold text-brand-blue-700 text-center rounded-md bg-blue-50 border border-blue-100 mt-0.5 font-mono">
                              {((item.qty || 0) * activeFactor).toLocaleString("id-ID")} {item.baseUnit || rowMeta.baseUnit}
                            </div>
                          {/if}
                        </div>
                        <div>
                          <select
                            aria-label="Satuan {item.productName}"
                            value={item.unit}
                            onchange={(e) => {
                              const selectedUnit = (e.currentTarget as HTMLSelectElement).value;
                              item.unit = selectedUnit;
                              const m = resolveInvoiceUnitMeta(item.productId || item.productName, selectedUnit);
                              item.conversionFactor = m.factor;
                              item.baseUnit = m.baseUnit;
                              item.hna = m.buyPrice;
                            }}
                            class="w-20 flex-1 bg-slate-50 border border-slate-200 rounded-lg px-1.5 py-1.5 text-[11px] font-bold text-slate-700 disabled:opacity-40 disabled:bg-slate-100"
                          >
                            {#each rowUnitOptions as opt}
                              <option value={opt.value}>{opt.label}</option>
                            {/each}
                          </select>
                          {#if newInvoicePoNumber !== "NONE" && item.qtyOrdered !== undefined}
                            {@const expectedTarget = item.qtyRemaining !== undefined ? item.qtyRemaining : item.qtyOrdered}
                            {#if item.qty === expectedTarget}
                              <div class="text-[9px] font-bold text-center rounded-md bg-emerald-50 border border-emerald-100 text-emerald-600 mt-0.5">
                                ✓ Pas {expectedTarget} {item.unit}
                              </div>
                            {:else if item.qty < expectedTarget}
                              <div class="text-[9px] font-bold text-amber-700 rounded-md bg-amber-50 border border-amber-100 text-center mt-0.5">
                                ⚠ Kurang {expectedTarget - item.qty}
                              </div>
                            {:else}
                              <div class="text-[9px] font-bold text-blue-700 text-center rounded-md bg-blue-50 border border-blue-100 mt-0.5">
                                ⚠ Lebih {item.qty - expectedTarget}
                              </div>
                            {/if}
                          {/if}
                        </div>
                      </div>
                    </td>
                    <td class="p-2 w-32">
                      <input
                        type="number"
                        min="0"
                        step="500"
                        bind:value={item.hna}
                        class="w-full bg-slate-50 border border-slate-200 rounded-lg px-2 py-1.5 font-mono text-center text-xs disabled:opacity-40 disabled:bg-slate-100 {item.isRejected ? 'hidden' : ''}"
                      />
                      {#if item.estimatedHna && item.hna !== item.estimatedHna}
                        <div class="text-[9px] font-semibold text-center rounded-md mt-0.5 {item.hna > item.estimatedHna ? 'text-amber-700 border border-amber-100 bg-amber-50' : 'text-emerald-700 border border-emerald-100 bg-emerald-50'} {item.isRejected ? 'hidden' : ''}">
                          SP: {formatRupiah(item.estimatedHna, false)}
                        </div>
                      {/if}
                    </td>
                    <td class="p-2 w-32">
                      <input
                        type="number"
                        min="0"
                        step="500"
                        bind:value={item.disc1}
                        class="w-full bg-slate-50 border border-slate-200 rounded-lg px-1.5 py-1.5 text-center text-xs disabled:opacity-40 disabled:bg-slate-100 {item.isRejected ? 'hidden' : ''}"
                      />
                    </td>
                    <td class="text-sm text-center font-mono font-bold text-slate-900">
                      {formatRupiah(calcRowSubtotal(item), false)}
                    </td>
                    <td class="p-2 text-center">
                      <div class="flex items-center justify-center gap-1 relative">
                        {#if item.isRejected}
                          <button
                            type="button"
                            onclick={() => {
                              item.isRejected = false;
                              item.qty = item.qtyRemaining !== undefined && item.qtyRemaining > 0 ? item.qtyRemaining : (item.qtyOrdered || 1);
                              item.discrepancyReason = "";
                            }}
                            class="px-2 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 font-bold text-[10px] border border-emerald-300 shadow-xs transition-colors"
                            title="Batal tolak barang ini"
                          >
                            Batal Tolak
                          </button>
                        {:else if newInvoicePoNumber !== "NONE"}
                          <div class="relative">
                            <button
                              type="button"
                              onclick={() => {
                                item.showDiscrepancyMenu = !item.showDiscrepancyMenu;
                              }}
                              class="px-2 py-1 rounded-lg bg-red-50 hover:bg-red-100 text-red-700 font-bold text-[10px] border border-red-200 transition-colors whitespace-nowrap"
                              title="Tolak atau catat diskrepansi barang"
                            >
                              <BanIcon class="w-3.5 h-3.5" />
                            </button>
                            {#if item.showDiscrepancyMenu}
                              <div class="fixed inset-0 z-40" onclick={() => (item.showDiscrepancyMenu = false)} role="presentation"></div>
                              <div class="absolute right-0 top-full mt-1 w-48 bg-white rounded-xl shadow-2xl border border-slate-200 p-1.5 z-50 text-[11px] space-y-0.5 text-left animate-in fade-in zoom-in-95">
                                <div class="font-bold text-slate-700 px-2 py-1 border-b border-slate-100 text-[10px]">Alasan Penolakan:</div>
                                <button
                                  type="button"
                                  onclick={() => {
                                    item.isRejected = true;
                                    item.qty = 0;
                                    item.discrepancyReason = "Stok PBF Kosong";
                                    item.showDiscrepancyMenu = false;
                                  }}
                                  class="w-full text-left px-2 py-1.5 rounded-lg hover:bg-red-50 text-red-700 font-medium"
                                >
                                  📦 Stok PBF Kosong
                                </button>
                                <button
                                  type="button"
                                  onclick={() => {
                                    item.isRejected = true;
                                    item.qty = 0;
                                    item.discrepancyReason = "Kemasan Rusak / Pecah";
                                    item.showDiscrepancyMenu = false;
                                  }}
                                  class="w-full text-left px-2 py-1.5 rounded-lg hover:bg-red-50 text-red-700 font-medium"
                                >
                                  💥 Kemasan Rusak / Cacat
                                </button>
                                <button
                                  type="button"
                                  onclick={() => {
                                    item.isRejected = true;
                                    item.qty = 0;
                                    item.discrepancyReason = "Kadaluarsa Dekat (<6 bln)";
                                    item.showDiscrepancyMenu = false;
                                  }}
                                  class="w-full text-left px-2 py-1.5 rounded-lg hover:bg-red-50 text-red-700 font-medium"
                                >
                                  ⏳ Kadaluarsa Dekat (&lt;6 Bln)
                                </button>
                                <button
                                  type="button"
                                  onclick={() => {
                                    item.isRejected = true;
                                    item.qty = 0;
                                    item.discrepancyReason = "Barang Salah / Tidak Dipesan";
                                    item.showDiscrepancyMenu = false;
                                  }}
                                  class="w-full text-left px-2 py-1.5 rounded-lg hover:bg-red-50 text-red-700 font-medium"
                                >
                                  🚫 Salah / Tidak Sesuai
                                </button>
                                <button
                                  type="button"
                                  onclick={() => {
                                    item.isRejected = true;
                                    item.qty = 0;
                                    item.discrepancyReason = "Kenaikan Harga Ditolak";
                                    item.showDiscrepancyMenu = false;
                                  }}
                                  class="w-full text-left px-2 py-1.5 rounded-lg hover:bg-red-50 text-red-700 font-medium"
                                >
                                  📈 Harga Naik
                                </button>
                              </div>
                            {/if}
                          </div>
                        {/if}

                        <button
                          type="button"
                          onclick={() => removeInvoiceItem(idx)}
                          disabled={newInvoiceItems.length <= 1}
                          class="p-1 rounded text-slate-400 hover:text-brand-red-600 disabled:opacity-30"
                          title="Hapus baris"
                        >
                          <Trash2 class="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                {/each}
              </tbody>
            </table>
          </div>
        </div>

        <!-- TOTALS BREAKDOWN -->
        <div class="flex flex-col sm:flex-row justify-between items-start gap-4 bg-slate-50 p-3.5 rounded-xl border border-slate-100">
          <div class="text-[11px] text-slate-500 space-y-1">
            <div>• Tanggal jatuh tempo dihitung otomatis sesuai TOP distributor PBF.</div>
            <div>• Nomor batch & kadaluarsa langsung masuk ke stok FEFO cabang penerima.</div>
          </div>
          <div class="w-full sm:w-64 space-y-1 text-xs font-semibold">
            <div class="flex justify-between text-slate-600">
              <span>Subtotal Bruto:</span>
              <span class="font-mono">{formatRupiah(invoiceSubtotalBruto)}</span>
            </div>
            {#if invoiceTotalDiscount > 0}
              <div class="flex justify-between text-emerald-600">
                <span>Diskon PBF:</span>
                <span class="font-mono">- {formatRupiah(invoiceTotalDiscount)}</span>
              </div>
            {/if}
            {#if newInvoiceTaxIncluded}
              <div class="flex justify-between text-slate-600">
                <span>PPN 11%:</span>
                <span class="font-mono">{formatRupiah(invoiceTaxAmount)}</span>
              </div>
            {/if}
            <div class="flex justify-between text-sm font-bold text-slate-900 pt-1.5 border-t border-slate-200">
              <span>Grand Total:</span>
              <span class="font-mono text-brand-blue">{formatRupiah(invoiceGrandTotal)}</span>
            </div>
          </div>
        </div>
      </div>

      <!-- FOOTER -->
      <div class="border-t border-slate-100 pt-3 flex items-center justify-end gap-2 flex-shrink-0">
        <button
          type="button"
          onclick={() => (isAddInvoiceModalOpen = false)}
          class="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 font-bold text-xs hover:bg-slate-50"
        >
          Batal
        </button>
        <button
          type="button"
          onclick={handleSaveNewInvoice}
          disabled={isSavingInvoice}
          class="px-4 py-2 rounded-xl bg-brand-blue-700 hover:bg-brand-blue-800 text-white font-bold text-xs shadow-sm disabled:opacity-50 inline-flex items-center gap-1.5"
        >
          {#if isSavingInvoice}
            <div class="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
            <span>Menyimpan & Menambah Stok...</span>
          {:else}
            <span>Simpan Faktur</span>
          {/if}
        </button>
      </div>
    </div>
  </div>
{/if}

<!-- MODAL DETAIL FAKTUR & RIWAYAT PEMBAYARAN (RLH) -->
{#if isInvoiceDetailModalOpen && selectedInvoiceDetail}
  <div
    use:portal
    data-modal-overlay
    class="modal-overlay fixed inset-0 top-0 left-0 right-0 bottom-0 !m-0 !mt-0 !p-4 bg-[#0a192f]/50 backdrop-blur-md z-[100] flex items-center justify-center overflow-y-auto w-screen h-screen"
    onclick={(e) => {
      if (e.target === e.currentTarget) isInvoiceDetailModalOpen = false;
    }}
    role="presentation"
  >
    <div class="bg-white/95 backdrop-blur-xl rounded-2xl max-w-2xl w-full p-6 shadow-2xl border border-white/80 space-y-4 animate-in fade-in zoom-in-95 duration-150 my-auto max-h-[92vh] overflow-y-auto scrollbar-minimalist">
      <div class="flex items-center justify-between border-b border-slate-100 pb-3">
        <div>
          <div class="font-mono font-bold text-brand-blue text-xs">{selectedInvoiceDetail.invoiceNumber}</div>
          <div class="font-bold text-slate-900 text-sm">{selectedInvoiceDetail.supplierName}</div>
        </div>
        <button
          onclick={() => (isInvoiceDetailModalOpen = false)}
          class="p-1 text-slate-400 hover:text-slate-600 rounded-lg"
          aria-label="Tutup"
        >
          <X class="w-5 h-5" />
        </button>
      </div>

      <div class="grid grid-cols-2 gap-2 bg-slate-50 p-3 rounded-xl border border-slate-200 text-xs">
        <div>Cabang: <strong>{selectedInvoiceDetail.branchName}</strong></div>
        <div>Petugas: <strong>{selectedInvoiceDetail.receivedByName || "Petugas Gudang"}</strong></div>
        <div>Tgl Faktur: <strong class="font-mono">{selectedInvoiceDetail.invoiceDate}</strong></div>
        <div>Jatuh Tempo: <strong class="font-mono text-brand-red-600">{selectedInvoiceDetail.dueDate}</strong></div>
        <div>PPN: <strong>{selectedInvoiceDetail.taxPercent}% ({selectedInvoiceDetail.itemsCount} Item)</strong></div>
        <div>Catatan: <strong>{selectedInvoiceDetail.notes}</strong></div>
      </div>

      <div class="grid grid-cols-3 gap-2 text-center text-xs">
        <div class="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
          <div class="text-slate-500 text-[10px]">Total Tagihan</div>
          <div class="font-mono font-bold text-slate-900">{formatRupiah(selectedInvoiceDetail.totalAmount)}</div>
        </div>
        <div class="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200">
          <div class="text-emerald-700 text-[10px]">Sudah Dibayar</div>
          <div class="font-mono font-bold text-emerald-700">{formatRupiah(selectedInvoiceDetail.paidAmount)}</div>
        </div>
        <div class="p-2.5 rounded-xl bg-red-50 border border-red-200">
          <div class="text-red-700 text-[10px]">Sisa Hutang</div>
          <div class="font-mono font-bold text-red-700">
            {formatRupiah(selectedInvoiceDetail.totalAmount - selectedInvoiceDetail.paidAmount)}
          </div>
        </div>
      </div>

      <!-- RINCIAN ITEM OBAT MASUK -->
      {#if selectedInvoiceDetail.items && selectedInvoiceDetail.items.length > 0}
        <div class="space-y-2 text-xs">
          <div class="font-bold text-slate-800 flex justify-between items-center">
            <span>Rincian Item Obat ({selectedInvoiceDetail.items.length} Macam)</span>
            <span class="text-[11px] text-slate-500 font-mono">Tervalidasi Gudang</span>
          </div>
          <div class="border border-slate-200 rounded-xl overflow-hidden shadow-xs">
            <table class="w-full text-left text-xs">
              <thead class="bg-slate-100 text-slate-700 font-bold border-b border-slate-200 text-[11px]">
                <tr>
                  <th class="py-2 px-3">Nama Obat</th>
                  <th class="py-2 px-3">Batch & ED</th>
                  <th class="py-2 px-3 text-center">Qty</th>
                  <th class="py-2 px-3 text-right">Harga Beli</th>
                  <th class="py-2 px-3 text-center">Disc%</th>
                  <th class="py-2 px-3 text-right">Subtotal</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-100 bg-white">
                {#each selectedInvoiceDetail.items as item}
                  <tr class="hover:bg-slate-50/50">
                    <td class="py-2 px-3 font-medium text-slate-900">{item.productName}</td>
                    <td class="py-2 px-3 font-mono text-[11px] text-slate-600">
                      {item.batchNo} <span class="text-slate-400">({item.expiredDate})</span>
                    </td>
                    <td class="py-2 px-3 text-center font-bold text-slate-800 font-mono">
                      {item.qty} {item.unit}
                    </td>
                    <td class="py-2 px-3 text-right font-mono text-slate-700">
                      {formatRupiah(item.hna)}
                    </td>
                    <td class="py-2 px-3 text-center font-mono text-slate-600">
                      {item.disc1}%
                    </td>
                    <td class="py-2 px-3 text-right font-mono font-bold text-slate-900">
                      {formatRupiah(item.subtotal || (item.qty * item.hna * (1 - item.disc1 / 100)))}
                    </td>
                  </tr>
                {/each}
              </tbody>
            </table>
          </div>
        </div>
      {/if}

      {#if selectedInvoiceDetail.payments && selectedInvoiceDetail.payments.length > 0}
        <div class="space-y-1.5 text-xs">
          <div class="font-bold text-slate-800">Riwayat Bukti Pelunasan (RLH)</div>
          <div class="divide-y divide-slate-100 border border-slate-200 rounded-xl">
            {#each selectedInvoiceDetail.payments as pay}
              <div class="p-2.5 flex items-center justify-between">
                <div>
                  <div class="font-mono font-bold text-slate-800">{pay.paymentNumber}</div>
                  <div class="text-[10px] text-slate-500">{pay.paymentDate} • {pay.paymentMethod}</div>
                </div>
                <div class="font-mono font-bold text-emerald-700">{formatRupiah(pay.amountPaid)}</div>
              </div>
            {/each}
          </div>
        </div>
      {/if}
    </div>
  </div>
{/if}

<!-- MODAL PELUNASAN HUTANG FAKTUR PBF -->
{#if isPayDebtModalOpen && selectedInvoiceForPayment}
  <div
    use:portal
    data-modal-overlay
    class="modal-overlay fixed inset-0 top-0 left-0 right-0 bottom-0 !m-0 !mt-0 !p-4 bg-[#0a192f]/50 backdrop-blur-md z-[100] flex items-center justify-center overflow-y-auto w-screen h-screen"
    onclick={(e) => {
      if (e.target === e.currentTarget) isPayDebtModalOpen = false;
    }}
    role="presentation"
  >
    <div class="bg-white/95 backdrop-blur-xl rounded-2xl max-w-md w-full p-6 shadow-2xl border border-white/80 space-y-4 animate-in fade-in zoom-in-95 duration-150 my-auto">
      <div class="flex items-center justify-between border-b border-slate-100 pb-3">
        <div class="flex items-center gap-2 text-slate-900 font-bold">
          <CreditCard class="w-5 h-5 text-brand-blue" />
          <span>Pembayaran Hutang PBF</span>
        </div>
        <button
          onclick={() => (isPayDebtModalOpen = false)}
          class="p-1 text-slate-400 hover:text-slate-600 rounded-lg"
          aria-label="Tutup"
        >
          <X class="w-5 h-5" />
        </button>
      </div>

      <div class="space-y-3 text-xs">
        <div class="bg-slate-50 p-3 rounded-xl border border-slate-100 space-y-1">
          <div class="text-slate-500 text-[11px]">No. Faktur:</div>
          <div class="font-mono font-bold text-slate-900 text-sm">{selectedInvoiceForPayment.invoiceNumber}</div>
          <div class="text-slate-700 font-semibold">{selectedInvoiceForPayment.supplierName}</div>
          <div class="flex justify-between pt-2 border-t border-slate-200 font-bold">
            <span class="text-slate-500">Sisa Hutang:</span>
            <span class="text-brand-red-600 font-mono">
              {formatRupiah(selectedInvoiceForPayment.totalAmount - selectedInvoiceForPayment.paidAmount)}
            </span>
          </div>
        </div>

        <div>
          <label for="pay-method" class="font-bold text-slate-700 block mb-1">Metode Pembayaran</label>
          <Select
            id="pay-method"
            bind:value={paymentMethod}
            options={[
              "TRANSFER_BRI (Rekening Apotek BRI)",
              "TRANSFER_MANDIRI (Rekening Mandiri)",
              "BILYET_GIRO (Giro Jatuh Tempo)",
              "KAS_KASIR (Tunai Kas Operasional)"
            ]}
          />
        </div>

        <div>
          <label for="pay-amount" class="font-bold text-slate-700 block mb-1">Nominal Pembayaran (Rp)</label>
          <input
            id="pay-amount"
            type="number"
            bind:value={paymentAmount}
            max={selectedInvoiceForPayment.totalAmount - selectedInvoiceForPayment.paidAmount}
            class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-mono font-bold text-brand-blue"
          />
        </div>
      </div>

      <div class="border-t border-slate-100 pt-3 flex items-center justify-end gap-2">
        <button
          type="button"
          onclick={() => (isPayDebtModalOpen = false)}
          class="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 font-bold text-xs hover:bg-slate-50"
        >
          Batal
        </button>
        <button
          type="button"
          onclick={handleSavePayment}
          class="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-sm"
        >
          Konfirmasi Bayar
        </button>
      </div>
    </div>
  </div>
{/if}

<!-- MODAL BUAT SP RESMI (MULTI-ITEM) -->
{#if isAddSpModalOpen}
  <div
    use:portal
    data-modal-overlay
    class="modal-overlay fixed inset-0 top-0 left-0 right-0 bottom-0 !m-0 !mt-0 !p-4 bg-[#0a192f]/50 backdrop-blur-md z-[100] flex items-center justify-center overflow-y-auto w-screen h-screen"
    onclick={(e) => {
      if (e.target === e.currentTarget) isAddSpModalOpen = false;
    }}
    role="presentation"
  >
    <div class="bg-white/95 backdrop-blur-xl rounded-2xl max-w-3xl w-full p-6 shadow-2xl border border-white/80 space-y-4 animate-in fade-in zoom-in-95 duration-150 my-auto max-h-[92vh] overflow-y-auto scrollbar-minimalist">
      <div class="flex items-center justify-between border-b border-slate-100 pb-3">
        <div class="flex items-center gap-2 text-slate-900 font-bold">
          <Printer class="w-5 h-5 text-brand-blue" />
          <span>Buat Surat Pesanan (SP) Resmi</span>
        </div>
        <button
          onclick={() => (isAddSpModalOpen = false)}
          class="p-1 text-slate-400 hover:text-slate-600 rounded-lg"
          aria-label="Tutup"
        >
          <X class="w-5 h-5" />
        </button>
      </div>

      <div class="grid grid-cols-2 gap-3 text-xs">
        <div>
          <label for="sp-type" class="font-bold text-slate-700 block mb-1">Jenis Surat Pesanan</label>
          <Select
            id="sp-type"
            value={newSpForm.orderType}
            onchange={(val) => (newSpForm.orderType = val)}
            options={[
              { value: "REGULER", label: "SP REGULER (Obat Bebas & Keras)" },
              { value: "PREKURSOR", label: "SP PREKURSOR FARMASI" },
              { value: "OOT", label: "SP OBAT-OBAT TERTENTU (OOT)" },
              { value: "PSIKOTROPIKA", label: "SP PSIKOTROPIKA (Khusus Apoteker)" },
              { value: "KONSINYASI", label: "SP KONSINYASI (Pesanan Barang Titipan)" }
            ]}
          />
        </div>
        <div>
          {#if authStore.canSelectBranch}
            <label for="sp-branch" class="font-bold text-slate-700 block mb-1">Cabang Pemesan</label>
            <Select
              id="sp-branch"
              value={newSpForm.branchId}
              onchange={handleSpBranchChange}
              options={branches.map((b) => ({ value: b.id, label: b.name }))}
            />
          {:else}
            <span class="font-bold text-slate-700 block mb-1">Cabang Pemesan</span>
            <div class="px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-semibold text-slate-700 flex items-center gap-2">
              <Store class="w-4 h-4 text-brand-blue" />
              <span>{authStore.user?.branchName || branches.find((b) => b.id === newSpForm.branchId)?.name || "Cabang Utama"}</span>
            </div>
          {/if}
        </div>
        <div class="col-span-2">
          <label for="sp-target" class="font-bold text-slate-700 block mb-1">Distributor PBF Dituju</label>
          <SearchableSelect
            id="sp-target"
            variant="default"
            value={newSpForm.supplierName}
            onchange={handleSpSupplierChange}
            searchPlaceholder="Cari distributor PBF..."
            options={suppliers.map((s) => ({
              value: s.name,
              label: s.name,
              sublabel: `${s.code} • ${s.phone}`
            }))}
          />
        </div>
      </div>

      <!-- DAFTAR ITEM SP -->
      <div class="bg-slate-50 p-3.5 rounded-xl border border-slate-200 space-y-3 text-xs">
        <!-- Header Card & Quick Actions -->
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-1 border-b border-slate-200/80">
          <div class="flex items-center gap-2">
            <span class="font-bold text-slate-800 text-sm">Daftar Item SP</span>
            {#if newSpForm.items.length > 0}
              <span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-brand-blue/10 text-brand-blue font-mono">
                {selectedSpItems.length} dari {newSpForm.items.length} dipilih
              </span>
            {/if}
          </div>

          {#if newSpForm.items.length > 0}
            <div class="flex items-center gap-1.5 self-end sm:self-auto">
              <button
                type="button"
                onclick={() => toggleSelectAllSpItems(!allSpItemsSelected)}
                class="px-2 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-600 font-bold text-[11px] transition-colors cursor-pointer"
              >
                {allSpItemsSelected ? "Batal Pilih Semua" : "Pilih Semua"}
              </button>
              {#if lastOrderInfo}
                <button
                  type="button"
                  onclick={reloadLastOrderItems}
                  class="px-2 py-1 rounded-lg border border-purple-200 bg-purple-50 hover:bg-purple-100 text-purple-700 font-bold text-[11px] transition-colors cursor-pointer flex items-center gap-1"
                  title="Muat ulang seluruh item dari pesanan terakhir"
                >
                  <RefreshCw class="w-3 h-3" />
                  <span>Reset Terakhir</span>
                </button>
              {/if}
              <button
                type="button"
                onclick={clearSpItems}
                class="px-2 py-1 rounded-lg border border-red-200 bg-red-50 hover:bg-red-100 text-red-600 font-bold text-[11px] transition-colors cursor-pointer"
                title="Hapus semua item"
              >
                Kosongkan
              </button>
            </div>
          {/if}
        </div>

        <!-- Input Tambah Manual Obat Lain -->
        <div class="p-2.5 bg-white rounded-xl border border-slate-200 space-y-1.5">
          <div class="text-[11px] font-bold text-slate-700 flex items-center gap-1.5">
            <Plus class="w-3.5 h-3.5 text-brand-blue" />
            <span>Tambah Manual Obat Lain ke Surat Pesanan:</span>
          </div>
          <div class="grid grid-cols-12 gap-2 items-end">
            <div class="col-span-5">
              <label for="sp-item-prod" class="text-[10px] font-semibold text-slate-500 block mb-0.5">Pilih Obat</label>
              <SearchableSelect
                id="sp-item-prod"
                value={draftSpProductName}
                onchange={handleSpProductChange}
                searchPlaceholder="Pilih atau cari nama obat..."
                options={products.map((p) => {
                  const spMeta = resolvePurchaseUnitMeta(p);
                  return {
                    value: p.name,
                    label: p.name,
                    sublabel: `Beli: ${spMeta.unit} (${spMeta.factor} ${p.baseUnit}) • HNA: ${formatRupiah(spMeta.buyPrice)}`
                  };
                })}
              />
            </div>
            <div class="col-span-2">
              <label for="sp-item-qty" class="text-[10px] font-semibold text-slate-500 block mb-0.5">Jumlah Qty</label>
              <input
                id="sp-item-qty"
                type="number"
                min="1"
                bind:value={draftSpQty}
                class="w-full bg-slate-50 border border-slate-200 rounded-xl px-2 py-2 font-mono font-bold text-center text-xs focus:bg-white"
              />
            </div>
            <div class="col-span-2">
              <div class="flex items-center justify-between mb-0.5 gap-1">
                <label for="sp-item-unit" class="text-[10px] font-semibold text-slate-500">Satuan Beli</label>
                <button
                  type="button"
                  onclick={() => (showAllSpUnits = !showAllSpUnits)}
                  class="text-[9px] font-bold {showAllSpUnits ? 'text-brand-blue underline' : 'text-slate-400 hover:text-slate-600'} cursor-pointer"
                  title="Tampilkan juga satuan eceran"
                >
                  {showAllSpUnits ? "Semua" : "Beli"}
                </button>
              </div>
              <Select
                id="sp-item-unit"
                value={draftSpUnit}
                onchange={handleSpUnitChange}
                options={availableSpUnits}
              />
            </div>
            <div class="col-span-2">
              <label for="sp-item-hna" class="text-[10px] font-semibold text-slate-500 block mb-0.5">Estimasi HNA</label>
              <input
                id="sp-item-hna"
                type="number"
                min="0"
                step="500"
                bind:value={draftSpHna}
                class="w-full bg-slate-50 border border-slate-200 rounded-xl px-2 py-2 font-mono font-bold text-right text-xs focus:bg-white"
              />
            </div>
            <div class="col-span-1">
              <button
                type="button"
                onclick={addDraftItemToSp}
                class="w-full py-2.5 rounded-xl bg-brand-blue-700 hover:bg-brand-blue-800 text-white font-bold flex items-center justify-center shadow-xs cursor-pointer transition-colors"
                title="Tambah ke Daftar SP"
              >
                <Plus class="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

        <!-- LIST ITEM OBAT -->
        <div class="divide-y divide-slate-200 bg-white rounded-xl border border-slate-200 overflow-hidden max-h-72 overflow-y-auto scrollbar-minimalist shadow-inner">
          {#if newSpForm.items.length === 0}
            <div class="py-10 text-center text-slate-400 space-y-1.5">
              <ShoppingBag class="w-7 h-7 mx-auto text-slate-300" />
              <div class="font-medium text-xs text-slate-600">Daftar Item Surat Pesanan Masih Kosong</div>
              <div class="text-[11px] text-slate-400 max-w-sm mx-auto">
                {lastOrderInfo ? "Pilih obat di atas untuk ditambahkan, atau klik 'Reset Terakhir'." : "Pilih nama obat di atas, atur jumlah dan satuan, lalu klik tombol (+)."}
              </div>
            </div>
          {:else}
            {#each newSpForm.items as item, idx}
              <div
                class="px-3 py-2.5 flex items-center justify-between gap-3 transition-colors {item.selected === false
                  ? 'bg-slate-50/70 opacity-60'
                  : 'hover:bg-slate-50/80 bg-white'}"
              >
                <!-- Checkbox & Drug Info -->
                <div class="flex items-center gap-3 min-w-0 flex-1">
                  <label class="flex items-center cursor-pointer p-1 -m-1" title={item.selected === false ? "Centang untuk memesan obat ini" : "Batal memesan obat ini"}>
                    <input
                      type="checkbox"
                      bind:checked={item.selected}
                      class="w-4 h-4 rounded text-brand-blue focus:ring-brand-blue border-slate-300 cursor-pointer"
                    />
                  </label>
                  <div class="min-w-0 flex-1">
                    <div class="flex items-center gap-2 flex-wrap">
                      <span class="font-bold text-slate-800 text-xs {item.selected === false ? 'line-through text-slate-400' : ''}">
                        {idx + 1}. {item.productName}
                      </span>
                      {#if item.isFromPreviousOrder}
                        <span class="px-1.5 py-0.2 rounded text-[9px] font-bold bg-purple-50 text-purple-700 border border-purple-200">
                          Riwayat
                        </span>
                      {:else}
                        <span class="px-1.5 py-0.2 rounded text-[9px] font-bold bg-blue-50 text-brand-blue border border-blue-200">
                          Manual
                        </span>
                      {/if}
                    </div>
                    <div class="text-[10px] text-slate-500 font-mono mt-0.5">
                      HNA: {formatRupiah(item.estimatedHna)} / {item.unit}
                    </div>
                  </div>
                </div>

                <!-- Quantity, Subtotal, & Delete Button -->
                <div class="flex items-center gap-3 flex-shrink-0">
                  <div class="flex items-center gap-1 bg-slate-50 p-1 rounded-xl border border-slate-200">
                    <button
                      type="button"
                      disabled={item.selected === false}
                      onclick={() => updateSpItemQty(idx, -1)}
                      class="w-6 h-6 rounded-lg bg-white hover:bg-slate-200 text-slate-700 disabled:opacity-40 flex items-center justify-center font-bold text-xs shadow-2xs cursor-pointer"
                      title="Kurangi Qty"
                    >
                      -
                    </button>
                    <input
                      type="number"
                      min="1"
                      disabled={item.selected === false}
                      bind:value={item.qty}
                      class="w-12 bg-transparent text-center font-mono font-bold text-xs text-slate-900 border-none p-0 focus:ring-0 disabled:text-slate-400"
                    />
                    <button
                      type="button"
                      disabled={item.selected === false}
                      onclick={() => updateSpItemQty(idx, 1)}
                      class="w-6 h-6 rounded-lg bg-white hover:bg-slate-200 text-slate-700 disabled:opacity-40 flex items-center justify-center font-bold text-xs shadow-2xs cursor-pointer"
                      title="Tambah Qty"
                    >
                      +
                    </button>
                    <span class="text-[10.5px] font-bold text-slate-600 px-1">{item.unit}</span>
                  </div>

                  <div class="text-right min-w-[90px]">
                    <div class="font-mono font-bold text-xs {item.selected === false ? 'text-slate-300 line-through' : 'text-slate-900'}">
                      {formatRupiah(item.estimatedHna * item.qty)}
                    </div>
                  </div>

                  <button
                    type="button"
                    onclick={() => removeDraftItemFromSp(idx)}
                    class="p-1.5 rounded-lg hover:bg-red-50 text-slate-400 hover:text-red-600 transition-colors cursor-pointer"
                    title="Hapus obat ini dari daftar"
                  >
                    <Trash2 class="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            {/each}
          {/if}
        </div>

        {#if newSpForm.items.length > 0}
          <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-1 font-bold text-xs pt-2 border-t border-slate-200">
            <div class="text-slate-600 flex items-center gap-1.5">
              <span>Total Estimasi Nilai Pesanan:</span>
              <span class="text-[11px] font-normal text-slate-500">
                ({selectedSpItems.length} dari {newSpForm.items.length} obat dipesan)
              </span>
            </div>
            <span class="font-mono text-brand-blue text-base font-black">
              {formatRupiah(totalEstimatedSpAmount)}
            </span>
          </div>
        {/if}
      </div>

      <div class="p-3 bg-blue-50/50 rounded-xl border border-blue-100 text-slate-600 text-xs space-y-1">
        <div class="font-bold text-brand-blue text-[11px]">Penanggung Jawab:</div>
        <div>Apoteker: <strong>{newSpForm.pharmacistName}</strong> • SIPA: <strong>{newSpForm.sipa}</strong></div>
      </div>

      <div class="border-t border-slate-100 pt-4 flex items-center justify-end gap-2">
        <button
          type="button"
          onclick={() => (isAddSpModalOpen = false)}
          class="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 font-bold text-xs hover:bg-slate-50"
        >
          Batal
        </button>
        <button
          type="button"
          onclick={handleCreateSp}
          class="px-4 py-2 rounded-xl bg-brand-blue-700 hover:bg-brand-blue-800 text-white font-bold text-xs shadow-sm"
        >
          Terbitkan & Simpan SP
        </button>
      </div>
    </div>
  </div>
{/if}

<!-- MODAL CETAK SP RESMI STANDAR BPOM (A4 PORTRAIT) -->
{#if isPrintSpModalOpen && selectedSpForPrint}
  <div
    use:portal
    data-modal-overlay
    class="modal-overlay print-active-sheet fixed inset-0 top-0 left-0 right-0 bottom-0 !m-0 !mt-0 !p-4 bg-[#0a192f]/50 backdrop-blur-md z-[100] flex items-center justify-center overflow-y-auto w-screen h-screen"
    onclick={(e) => {
      if (e.target === e.currentTarget) isPrintSpModalOpen = false;
    }}
    role="presentation"
  >
    <div class="bg-white rounded-2xl max-w-2xl w-full p-6 sm:p-8 shadow-2xl border border-slate-200 space-y-4 my-auto text-xs print-sheet-card">
      <!-- KOP APOTEK RESMI -->
      <div class="border-b-2 border-slate-900 pb-3 text-center space-y-0.5">
        <div class="font-black text-sm uppercase tracking-wide text-slate-900">{selectedSpForPrint.branchName || tenantStore.current.name}</div>
        <div class="text-[11px] text-slate-600">SIA: {tenantStore.current.siaNumber} &bull; {selectedSpForPrint.branchAddress || (tenantStore.current.city ? `${tenantStore.current.address}, ${tenantStore.current.city}` : tenantStore.current.address)}</div>
        <div class="text-[10px] text-slate-500 font-mono">Telp: {selectedSpForPrint.branchPhone || tenantStore.current.phone} &bull; Email: {tenantStore.current.email}</div>
      </div>

      <!-- JUDUL SP SESUAI PERATURAN BPOM -->
      <div class="text-center space-y-0.5 py-1">
        <div class="font-black text-sm uppercase text-slate-900 tracking-wider">
          SURAT PESANAN OBAT {selectedSpForPrint.orderType}
        </div>
        <div class="font-mono text-xs font-bold text-brand-blue">
          Nomor: {selectedSpForPrint.orderNumber}
        </div>
      </div>

      <!-- IDENTITAS APOTEKER & PBF -->
      <div class="bg-slate-50 p-3 rounded-xl border border-slate-200 text-[11px] space-y-1.5">
        <div class="text-slate-600 font-medium">Yang bertanda tangan di bawah ini:</div>
        <div class="grid grid-cols-[120px_1fr] gap-1 pl-1">
          <span class="text-slate-500">Nama Apoteker:</span>
          <strong class="text-slate-900">{selectedSpForPrint.pharmacistName}</strong>
          <span class="text-slate-500">Nomor SIPA:</span>
          <span class="font-mono font-bold text-slate-800">{selectedSpForPrint.sipa}</span>
          <span class="text-slate-500">Jabatan:</span>
          <span class="text-slate-800">Apoteker Pengelola Apotek (APA)</span>
        </div>
        <div class="pt-2 border-t border-slate-200 text-slate-700 pl-1">
          Mengajukan pesanan obat kepada Distributor Farmasi (PBF):
          <strong class="text-slate-900 block pt-0.5">{selectedSpForPrint.supplierName}</strong>
        </div>
      </div>

      <!-- TABEL RINCIAN OBAT DIPESAN -->
      <div class="border border-slate-200 rounded-xl overflow-hidden">
        <table class="w-full text-[11px]">
          <thead class="bg-slate-100 border-b border-slate-200 text-slate-700 font-bold">
            <tr>
              <th class="py-2 px-2.5 text-center w-8">No</th>
              <th class="py-2 px-2.5 text-left">Nama Obat / Zat Aktif / Bentuk Sediaan</th>
              <th class="py-2 px-2.5 text-center w-20">Satuan</th>
              <th class="py-2 px-2.5 text-center w-16">Jumlah</th>
              <th class="py-2 px-2.5 text-right w-24">Estimasi HNA</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-100">
            {#if selectedSpForPrint.items && selectedSpForPrint.items.length > 0}
              {#each selectedSpForPrint.items as item, idx}
                <tr>
                  <td class="py-2 px-2.5 text-center text-slate-500 font-mono">{idx + 1}</td>
                  <td class="py-2 px-2.5 font-medium text-slate-900">{item.productName}</td>
                  <td class="py-2 px-2.5 text-center text-slate-600">{item.unit}</td>
                  <td class="py-2 px-2.5 text-center font-mono font-bold text-slate-900">{item.qty}</td>
                  <td class="py-2 px-2.5 text-right font-mono text-slate-700">{formatRupiah(item.estimatedHna * item.qty)}</td>
                </tr>
              {/each}
            {:else}
              <tr>
                <td class="py-2 px-2.5 text-center font-mono text-slate-500">1</td>
                <td class="py-2 px-2.5 font-medium text-slate-900">Amoxicillin 500mg Kaplet</td>
                <td class="py-2 px-2.5 text-center text-slate-600">BOX</td>
                <td class="py-2 px-2.5 text-center font-mono font-bold text-slate-900">5</td>
                <td class="py-2 px-2.5 text-right font-mono text-slate-700">{formatRupiah(selectedSpForPrint.estimatedAmount)}</td>
              </tr>
            {/if}
          </tbody>
          <tfoot class="bg-slate-50 font-bold border-t border-slate-200">
            <tr>
              <td colspan="4" class="py-2 px-2.5 text-right text-slate-700">Total Perkiraan Pesanan:</td>
              <td class="py-2 px-2.5 text-right font-mono text-brand-blue">{formatRupiah(selectedSpForPrint.estimatedAmount)}</td>
            </tr>
          </tfoot>
        </table>
      </div>

      <!-- KETERANGAN RANGKAP & TANDA TANGAN -->
      <div class="grid grid-cols-2 gap-4 items-end pt-2 text-[11px] text-slate-600 print-avoid-break">
        <div class="text-[10px] space-y-0.5 border-l-2 border-slate-300 pl-2">
          <div class="font-bold text-slate-700">Ketentuan Rangkap (BPOM):</div>
          <div>• Lembar 1: PBF Asli (Distributor)</div>
          <div>• Lembar 2: Balai Besar POM / Dinkes</div>
          <div>• Lembar 3: Arsip Apotek (Dokumen Kendali)</div>
          <div class="pt-1 text-slate-500">Dibuat oleh: <strong class="text-slate-800">{selectedSpForPrint.createdByName || "Petugas Pengadaan"}</strong></div>
        </div>
        <div class="text-right space-y-1">
          <div>{tenantStore.current.city}, {selectedSpForPrint.orderDate}</div>
          <div class="text-slate-500 text-[10px]">Apoteker Pengelola Apotek (APA),</div>
          <div class="h-14 flex items-center justify-end relative">
            {#if tenantStore.current.signatureUrl}
              <img src={tenantStore.current.signatureUrl} alt="TTD APA" class="h-12 w-auto object-contain" />
            {/if}
            {#if tenantStore.current.stampUrl}
              <img src={tenantStore.current.stampUrl} alt="Stempel Apotek" class="h-12 w-auto object-contain -ml-6 opacity-85" />
            {/if}
            {#if !tenantStore.current.signatureUrl && !tenantStore.current.stampUrl}
              <span class="text-[9px] text-slate-400 italic">(Tanda Tangan & Stempel)</span>
            {/if}
          </div>
          <div class="font-bold text-slate-900 underline">{selectedSpForPrint.pharmacistName || tenantStore.current.pharmacistName}</div>
          <div class="text-[10px] text-slate-500 font-mono">SIPA: {selectedSpForPrint.sipa || tenantStore.current.sipaNumber}</div>
        </div>
      </div>

      <div class="border-t border-slate-100 pt-3 flex justify-end gap-2 no-print">
        <button
          type="button"
          onclick={() => (isPrintSpModalOpen = false)}
          class="px-3 py-1.5 rounded-xl border border-slate-200 text-slate-600 font-bold hover:bg-slate-50 text-xs transition-colors"
        >
          Tutup
        </button>
        <button
          type="button"
          onclick={() => {
            window.print();
          }}
          class="px-4 py-1.5 rounded-xl bg-brand-blue-700 hover:bg-brand-blue-800 text-white font-bold inline-flex items-center gap-1.5 shadow-sm text-xs transition-colors"
        >
          <Printer class="w-3.5 h-3.5" />
          <span>Cetak Dokumen Resmi (A4)</span>
        </button>
      </div>
    </div>
  </div>
{/if}

<!-- MODAL SETOR BAGI HASIL & RETUR KONSINYASI -->
{#if isSettleKsnModalOpen && selectedKsnForSettle}
  {@const ksnGrossPay = Math.round((Number(ksnSettleSoldQty || 0) + Number(ksnSettleLostQty || 0)) * selectedKsnForSettle.unitPrice)}
  {@const ksnNetPay = Math.max(0, ksnGrossPay - Number(ksnSettleDiscount || 0))}
  <div
    use:portal
    data-modal-overlay
    class="modal-overlay fixed inset-0 top-0 left-0 right-0 bottom-0 !m-0 !mt-0 !p-4 bg-[#0a192f]/50 backdrop-blur-md z-[100] flex items-center justify-center overflow-y-auto w-screen h-screen"
    onclick={(e) => {
      if (e.target === e.currentTarget) isSettleKsnModalOpen = false;
    }}
    role="presentation"
  >
    <div class="bg-white/95 backdrop-blur-xl rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-white/80 space-y-4 animate-in fade-in zoom-in-95 duration-150 my-auto text-xs">
      <div class="flex items-center justify-between border-b border-slate-100 pb-3">
        <div class="font-bold text-slate-900 flex items-center gap-2 text-sm">
          <CheckCircle2 class="w-5 h-5 text-emerald-600" />
          <span>Setor Bagi Hasil & Retur Konsinyasi</span>
        </div>
        <button
          onclick={() => (isSettleKsnModalOpen = false)}
          class="p-1 text-slate-400 hover:text-slate-600 rounded-lg"
          aria-label="Tutup"
        >
          <X class="w-5 h-5" />
        </button>
      </div>

      <div class="bg-slate-50 p-3.5 rounded-xl border border-slate-200 space-y-1.5">
        <div class="flex items-center justify-between">
          <span class="font-mono font-bold text-brand-blue">{selectedKsnForSettle.receiptNumber}</span>
          <span class="font-mono text-[10px] text-slate-500">Batch: {selectedKsnForSettle.batchNo || "-"}</span>
        </div>
        <div class="font-bold text-slate-900 text-sm">{selectedKsnForSettle.supplierName}</div>
        <div class="text-slate-700 font-semibold">{selectedKsnForSettle.productName}</div>
        <div class="grid grid-cols-4 gap-2 pt-2 border-t border-slate-200 text-center">
          <div>
            <div class="text-[10px] text-slate-400">Titip Awal</div>
            <div class="font-mono font-bold text-slate-700">{selectedKsnForSettle.receivedQty}</div>
          </div>
          <div>
            <div class="text-[10px] text-slate-400">Laku POS</div>
            <div class="font-mono font-bold text-emerald-700">{selectedKsnForSettle.soldQty}</div>
          </div>
          <div>
            <div class="text-[10px] text-slate-400">Belum Disetor</div>
            <div class="font-mono font-black text-brand-blue">{selectedKsnForSettle.unsettledSoldQty ?? 0}</div>
          </div>
          <div>
            <div class="text-[10px] text-slate-400">Sisa Fisik</div>
            <div class="font-mono font-bold text-amber-600">{selectedKsnForSettle.remainingQty}</div>
          </div>
        </div>
      </div>

      <div class="grid grid-cols-2 gap-3">
        <div>
          <label for="ksn-settle-sold" class="font-bold text-slate-700 block mb-1">
            Qty Laku Disetor ({selectedKsnForSettle.baseUnit || "Unit"})
          </label>
          <input
            id="ksn-settle-sold"
            type="number"
            min="0"
            max={selectedKsnForSettle.unsettledSoldQty ?? 0}
            bind:value={ksnSettleSoldQty}
            class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-mono font-bold text-emerald-700"
          />
          <div class="text-[10px] text-slate-400 mt-0.5">Maks: {selectedKsnForSettle.unsettledSoldQty ?? 0} @ {formatRupiah(selectedKsnForSettle.unitPrice)}</div>
        </div>
        <div>
          <div class="flex items-center justify-between mb-1">
            <label for="ksn-settle-ret" class="font-bold text-slate-700">Retur Sisa ke Vendor</label>
            {#if selectedKsnForSettle.remainingQty > 0}
              <button
                type="button"
                onclick={() => (ksnSettleReturnedQty = selectedKsnForSettle?.remainingQty || 0)}
                class="text-[10px] font-bold text-brand-blue hover:underline"
              >
                Retur Semua ({selectedKsnForSettle.remainingQty})
              </button>
            {/if}
          </div>
          <input
            id="ksn-settle-ret"
            type="number"
            min="0"
            max={selectedKsnForSettle.remainingQty}
            bind:value={ksnSettleReturnedQty}
            class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-mono font-bold text-amber-700"
          />
          <div class="text-[10px] text-slate-400 mt-0.5">Memotong stok sisa batch & kartu stok</div>
        </div>
        <div>
          <label for="ksn-settle-lost" class="font-bold text-slate-700 block mb-1">Qty Hilang / Susut</label>
          <input
            id="ksn-settle-lost"
            type="number"
            min="0"
            max={Math.max(0, selectedKsnForSettle.remainingQty - ksnSettleReturnedQty)}
            bind:value={ksnSettleLostQty}
            class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-mono"
          />
        </div>
        <div>
          <label for="ksn-settle-disc" class="font-bold text-slate-700 block mb-1">Potongan / Komisi (Rp)</label>
          <input
            id="ksn-settle-disc"
            type="number"
            min="0"
            bind:value={ksnSettleDiscount}
            class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-mono"
          />
        </div>
      </div>

      <div>
        <label for="ksn-method" class="font-bold text-slate-700 block mb-1">Metode Penyetoran / Akun Kas `/keuangan`</label>
        <Select
          id="ksn-method"
          bind:value={ksnSettleMethod}
          options={[
            "KAS_KASIR (Tunai Kas Operasional)",
            "TRANSFER_BANK (Transfer Rekening Vendor)"
          ]}
        />
      </div>

      <div>
        <label for="ksn-settle-notes" class="font-bold text-slate-700 block mb-1">Catatan Rekonsiliasi (Opsional)</label>
        <input
          id="ksn-settle-notes"
          type="text"
          bind:value={ksnSettleNotes}
          placeholder="Contoh: Setoran periode bulan ini + retur sisa ED dekat"
          class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2"
        />
      </div>

      <div class="bg-emerald-50 border border-emerald-200 rounded-xl p-3 flex items-center justify-between">
        <div>
          <div class="font-bold text-emerald-900">Total Disetor ke Vendor</div>
          <div class="text-[10px] text-emerald-700">
            {ksnNetPay > 0 ? "Otomatis dicatat sebagai kas keluar di /keuangan." : "Hanya penyesuaian/retur stok (tanpa pengeluaran kas)."}
          </div>
        </div>
        <div class="font-mono font-black text-base text-emerald-700">{formatRupiah(ksnNetPay)}</div>
      </div>

      <div class="border-t border-slate-100 pt-3 flex justify-end gap-2">
        <button
          type="button"
          onclick={() => (isSettleKsnModalOpen = false)}
          disabled={isSettlingKsn}
          class="px-3 py-1.5 rounded-xl border border-slate-200 text-slate-600 font-bold"
        >
          Batal
        </button>
        <button
          type="button"
          onclick={handleConfirmSettleKsn}
          disabled={isSettlingKsn}
          class="px-4 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold disabled:opacity-50"
        >
          {isSettlingKsn ? "Memproses..." : "Konfirmasi Setor & Simpan"}
        </button>
      </div>
    </div>
  </div>
{/if}

<!-- MODAL TERIMA TITIPAN KONSINYASI BARU (MULTI-ITEM & OPSIONAL SP) -->
{#if isAddKsnModalOpen}
  <div
    use:portal
    data-modal-overlay
    class="modal-overlay fixed inset-0 top-0 left-0 right-0 bottom-0 !m-0 !mt-0 !p-4 bg-[#0a192f]/50 backdrop-blur-md z-[100] flex items-center justify-center overflow-y-auto w-screen h-screen"
    onclick={(e) => {
      if (e.target === e.currentTarget) isAddKsnModalOpen = false;
    }}
    role="presentation"
  >
    <div class="bg-white/95 backdrop-blur-xl rounded-2xl max-w-5xl w-full p-6 shadow-2xl border border-white/80 space-y-4 animate-in fade-in zoom-in-95 duration-150 my-auto max-h-[92vh] flex flex-col text-xs">
      <div class="flex items-center justify-between border-b border-slate-100 pb-3 flex-shrink-0">
        <div class="font-bold text-slate-900 flex items-center gap-2 text-sm">
          <Truck class="w-5 h-5 text-purple-600" />
          <span>Terima Produk Konsinyasi (Titipan Vendor)</span>
        </div>
        <button
          onclick={() => (isAddKsnModalOpen = false)}
          class="p-1 text-slate-400 hover:text-slate-600 rounded-lg"
          aria-label="Tutup"
        >
          <X class="w-5 h-5" />
        </button>
      </div>

      <div class="flex-1 overflow-y-auto space-y-4 pr-1">
        {#if pendingConsignmentPurchaseOrders.length > 0}
          <div class="bg-purple-50/70 p-3 rounded-xl border border-purple-200 space-y-2">
            <div class="flex items-center justify-between font-bold text-purple-900">
              <span>SP Konsinyasi Menunggu Penerimaan ({pendingConsignmentPurchaseOrders.length})</span>
              <span class="text-[10px] font-normal text-purple-700">Klik SP untuk mengisi form otomatis</span>
            </div>
            <div class="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {#each pendingConsignmentPurchaseOrders as sp}
                <button
                  type="button"
                  onclick={() => selectSpForConsignment(sp)}
                  class="p-2 rounded-xl border text-left transition-all {newKsnForm.poNumber === sp.orderNumber ? 'bg-purple-700 text-white border-purple-700' : 'bg-white hover:bg-purple-50 border-purple-200 text-slate-800'}"
                >
                  <div class="font-mono font-bold text-xs">{sp.orderNumber}</div>
                  <div class="text-[11px] truncate">{sp.supplierName}</div>
                </button>
              {/each}
            </div>
          </div>
        {/if}

        <div class="grid grid-cols-1 sm:grid-cols-4 gap-3 bg-slate-50 p-3.5 rounded-xl border border-slate-100">
          <div class="sm:col-span-2">
            <label for="ksn-sup" class="font-bold text-slate-700 block mb-1">Vendor / Konsinyor</label>
            <SearchableSelect
              id="ksn-sup"
              variant="default"
              value={newKsnForm.supplierName}
              onchange={(val) => (newKsnForm.supplierName = val)}
              searchPlaceholder="Pilih atau cari supplier konsinyor..."
              options={sortedSuppliersForKsn.map((s) => ({
                value: s.name,
                label: s.name,
                sublabel: `${s.isConsignment ? "[Vendor Konsinyasi] • " : ""}${s.code} • ${s.phone || "-"}`
              }))}
            />
          </div>
          <div>
            <label for="ksn-receipt-no" class="font-bold text-slate-700 block mb-1">No. Tanda Terima</label>
            <input
              id="ksn-receipt-no"
              type="text"
              bind:value={newKsnForm.receiptNumber}
              placeholder="KSN-..."
              class="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 font-mono font-bold"
            />
          </div>
          <div>
            <label for="ksn-date" class="font-bold text-slate-700 block mb-1">Tanggal Terima</label>
            <input
              id="ksn-date"
              type="date"
              bind:value={newKsnForm.date}
              class="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 font-mono"
            />
          </div>
          {#if authStore.canSelectBranch}
            <div class="sm:col-span-2">
              <label for="ksn-branch" class="font-bold text-slate-700 block mb-1">Cabang Penerima</label>
              <Select
                id="ksn-branch"
                value={newKsnForm.branchId}
                onchange={(val) => (newKsnForm.branchId = val)}
                options={branches.map((b) => ({ value: b.id, label: b.name }))}
              />
            </div>
          {/if}
          <div class="sm:col-span-2">
            <label for="ksn-notes" class="font-bold text-slate-700 block mb-1">Catatan Titipan (Opsional)</label>
            <input
              id="ksn-notes"
              type="text"
              bind:value={newKsnForm.notes}
              placeholder="Misal: Titipan jatuh tempo cek bulanan"
              class="w-full bg-white border border-slate-200 rounded-xl px-3 py-2"
            />
          </div>
        </div>

        <div class="space-y-2">
          <div class="flex items-center justify-between">
            <h4 class="font-bold text-slate-800 text-xs">Rincian Produk Titipan (Langsung Masuk Stok Jual POS)</h4>
            <button
              type="button"
              onclick={addNewKsnItem}
              class="px-2.5 py-1 rounded-lg bg-purple-50 hover:bg-purple-100 text-purple-700 font-bold text-xs inline-flex items-center gap-1"
            >
              <Plus class="w-3.5 h-3.5" />
              <span>Tambah Produk</span>
            </button>
          </div>

          <div class="border border-slate-200 rounded-xl overflow-visible shadow-xs">
            <table class="w-full text-left text-xs">
              <thead class="bg-slate-100 text-slate-600 font-bold border-b border-slate-200 text-[11px]">
                <tr>
                  <th class="py-2 px-3">Nama Produk</th>
                  <th class="py-2 px-2 w-28">Satuan</th>
                  <th class="py-2 px-2 w-28">Batch</th>
                  <th class="py-2 px-2 w-28">ED</th>
                  <th class="py-2 px-2 w-16 text-center">Qty</th>
                  <th class="py-2 px-2 w-28 text-right">Harga Setor</th>
                  <th class="py-2 px-2 w-28 text-right">Harga Jual</th>
                  <th class="py-2 px-2 w-10 text-center"></th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-100 bg-white">
                {#each newKsnForm.items as kItem, kIdx}
                  {@const selectedProd = products.find((p) => p.id === kItem.productId || p.name === kItem.productName)}
                  {@const unitOpts = selectedProd?.units?.length
                    ? selectedProd.units.map((u: any) => ({ value: u.unitName, label: `${u.unitName} (${u.conversionFactor})` }))
                    : [{ value: kItem.unitName || "PCS", label: kItem.unitName || "PCS" }]}
                  <tr>
                    <td class="p-2 max-w-44">
                      <SearchableSelect
                        id={`ksn-prod-${kIdx}`}
                        value={kItem.productName}
                        onchange={(val) => {
                          kItem.productName = val;
                          const p = products.find((prod) => prod.name === val);
                          if (p) {
                            kItem.productId = p.id;
                            const u0 = p.units?.[0];
                            kItem.unitName = u0?.unitName || p.baseUnit || "PCS";
                            const factor = Number(u0?.conversionFactor || 1);
                            const buy = Math.round(Number(p.buyPrice || 1000) * factor);
                            kItem.unitPrice = buy;
                            kItem.sellingPrice = Math.round(buy * 1.3);
                          }
                        }}
                        variant="default"
                        size="sm"
                        searchPlaceholder="Cari produk..."
                        options={sortedProductsForKsn.map((p) => ({
                          value: p.name,
                          label: p.name,
                          sublabel: `${p.isConsignment ? "[Konsinyasi] • " : ""}${p.baseUnit} • Est. Beli: ${formatRupiah(p.buyPrice || 0)}`
                        }))}
                      />
                    </td>
                    <td class="p-2">
                      <Select
                        id={`ksn-unit-${kIdx}`}
                        size="sm"
                        value={kItem.unitName}
                        onchange={(val) => {
                          kItem.unitName = val;
                          const u = selectedProd?.units?.find((x: any) => x.unitName === val);
                          const factor = Number(u?.conversionFactor || 1);
                          const buy = Math.round(Number(selectedProd?.buyPrice || 1000) * factor);
                          kItem.unitPrice = buy;
                          kItem.sellingPrice = Math.round(buy * 1.3);
                        }}
                        options={unitOpts}
                      />
                    </td>
                    <td class="p-2 w-36">
                      <input
                        type="text"
                        bind:value={kItem.batchNo}
                        class="w-full bg-slate-50 border border-slate-200 rounded-lg px-2 py-1.5 font-mono text-[11px]"
                      />
                    </td>
                    <td class="p-2">
                      <input
                        type="date"
                        bind:value={kItem.expiredDate}
                        class="w-full bg-slate-50 border border-slate-200 rounded-lg px-2 py-1.5 font-mono text-[11px]"
                      />
                    </td>
                    <td class="p-2 w-24">
                      <input
                        type="number"
                        min="1"
                        bind:value={kItem.receivedQty}
                        class="w-full bg-slate-50 border border-slate-200 rounded-lg px-2 py-1.5 font-mono font-bold text-center"
                      />
                    </td>
                    <td class="p-2">
                      <input
                        type="number"
                        min="0"
                        bind:value={kItem.unitPrice}
                        class="w-full bg-slate-50 border border-slate-200 rounded-lg px-2 py-1.5 font-mono text-right"
                      />
                    </td>
                    <td class="p-2">
                      <input
                        type="number"
                        min="0"
                        bind:value={kItem.sellingPrice}
                        class="w-full bg-slate-50 border border-slate-200 rounded-lg px-2 py-1.5 font-mono font-bold text-right text-brand-blue"
                      />
                    </td>
                    <td class="p-2 text-center">
                      {#if newKsnForm.items.length > 1}
                        <button
                          type="button"
                          onclick={() => removeKsnItem(kIdx)}
                          class="p-1 text-slate-400 hover:text-rose-600"
                          title="Hapus Baris"
                        >
                          <Trash2 class="w-3.5 h-3.5" />
                        </button>
                      {/if}
                    </td>
                  </tr>
                {/each}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <div class="border-t border-slate-100 pt-3 flex items-center justify-between flex-shrink-0">
        <div class="text-[11px] text-slate-500">
          Nilai Titipan: <strong class="font-mono text-slate-800">{formatRupiah(newKsnForm.items.reduce((a, b) => a + (Number(b.receivedQty || 0) * Number(b.unitPrice || 0)), 0))}</strong> (tidak masuk hutang PBF sampai terjual)
        </div>
        <div class="flex gap-2">
          <button
            type="button"
            onclick={() => (isAddKsnModalOpen = false)}
            disabled={isSavingKsn}
            class="px-3 py-1.5 rounded-xl border border-slate-200 text-slate-600 font-bold"
          >
            Batal
          </button>
          <button
            type="button"
            onclick={handleCreateConsignment}
            disabled={isSavingKsn}
            class="px-4 py-1.5 rounded-xl bg-purple-700 hover:bg-purple-800 text-white font-bold disabled:opacity-50"
          >
            {isSavingKsn ? "Menyimpan..." : "Simpan Titipan & Tambah Stok"}
          </button>
        </div>
      </div>
    </div>
  </div>
{/if}
