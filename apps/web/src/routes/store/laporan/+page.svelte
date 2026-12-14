<script lang="ts">
  import { onMount } from "svelte";
  import {
    BarChart3,
    FileSpreadsheet,
    Printer,
    TrendingUp,
    ShieldAlert,
    PieChart,
    Eye,
    CheckCircle2,
    Store,
    User,
    ShoppingBag,
    ShoppingCart,
    Receipt,
    CreditCard,
    ArrowLeftRight,
    X
  } from "lucide-svelte";
  import PageHeader from "$lib/components/ui/PageHeader.svelte";
  import MetricCard from "$lib/components/ui/MetricCard.svelte";
  import DataTable from "$lib/components/ui/DataTable.svelte";
  import SortableTh from "$lib/components/ui/SortableTh.svelte";
  import { compareTableValues, type SortDirection, type SortState } from "$lib/components/ui/DataTable.types";
  import Badge from "$lib/components/ui/Badge.svelte";
  import Select from "$lib/components/ui/Select.svelte";
  import { portal } from "$lib/actions/portal";
  import { api } from "$lib/services/api";
  import { authStore } from "$lib/stores/authStore.svelte";
  import { alertStore } from "$lib/stores/alertStore.svelte";
  import { tenantStore } from "$lib/stores/tenantStore.svelte";
  import { bindUrlTab } from "$lib/utils/useUrlTab.svelte";
  import { formatRupiah, calculateGrossMarginPercent } from "@apoteku/core";

  interface SalesShiftReportRow {
    id: string;
    date: string;
    branchId: string;
    branchName: string;
    shiftName: string;
    cashierName: string;
    trxCount: number;
    paymentChannel: "CASH" | "NON_CASH" | "RESEP";
    grossSales: number;
    cogsHpp: number;
    grossProfit: number;
    cashVariance: number;
  }

  interface SipnapReportRow {
    id: string;
    branchId: string;
    period: string;
    drugName: string;
    group: "NARKOTIKA" | "PSIKOTROPIKA" | "PREKURSOR";
    initialStock: number;
    receivedQty: number;
    supplier: string;
    spRef: string;
    dispensedQty: number;
    recipeCount: number;
    expiredOrDestroyedQty: number;
    finalStock: number;
    physicalStock: number;
    unit: string;
    verifiedBy: string;
  }

  interface ParetoReportRow {
    id: string;
    branchId: string;
    name: string;
    sku: string;
    category: "A" | "B" | "C";
    unitsSold: number;
    unit: string;
    totalRevenue: number;
    grossMarginPercent: number;
    revenueShare: number;
    cumulativeShare: number;
    currentStock: number;
  }

  // Pilihan Periode Otomatis (6 Bulan Berjalan)
  const now = new Date();
  const periodOptions = Array.from({ length: 6 }).map((_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const monthNames = [
      "Jan", "Feb", "Mar", "Apr", "Mei", "Jun",
      "Jul", "Agu", "Sep", "Okt", "Nov", "Des"
    ];
    return {
      value: `${y}-${m}`,
      label: `${monthNames[d.getMonth()]} ${y}`
    };
  });

  // Master Data & Filters
  let branches = $state<any[]>([]);
  let selectedBranchId = $state(authStore.getInitialBranchId({ allowAll: true, fallback: "ALL" }));
  let selectedPeriod = $state(periodOptions[0].value);
  type LaporanTab = "penjualan" | "pembelian" | "sipnap" | "pareto";
  let activeTab = $state<LaporanTab>("penjualan");

  bindUrlTab<LaporanTab>({
    allowedTabs: ["penjualan", "pembelian", "sipnap", "pareto"],
    defaultTab: "penjualan",
    getTab: () => activeTab,
    setTab: (tab) => {
      activeTab = tab;
    }
  });

  // RBAC Permission Derivations
  let canSalesReport = $derived(authStore.can("reports:sales:view"));
  let canInventoryReport = $derived(authStore.can("reports:inventory:view"));
  let canFinancialReport = $derived(authStore.can("reports:financial:view"));
  let canSipnapExport = $derived(authStore.can("reports:sipnap:export"));
  let canPurchaseReport = $derived(
    canFinancialReport ||
    authStore.can("purchase:read") ||
    authStore.can("purchase:invoice:receive") ||
    authStore.can("reports:financial:view")
  );

  // Sifat fallback otomatis tab yang aktif jika pengguna tidak memiliki izin ke tab tertentu
  $effect(() => {
    if (activeTab === "penjualan" && !canSalesReport) {
      if (canPurchaseReport) activeTab = "pembelian";
      else if (canSipnapExport) activeTab = "sipnap";
      else if (canInventoryReport) activeTab = "pareto";
    } else if (activeTab === "pembelian" && !canPurchaseReport) {
      if (canSalesReport) activeTab = "penjualan";
      else if (canSipnapExport) activeTab = "sipnap";
      else if (canInventoryReport) activeTab = "pareto";
    } else if (activeTab === "sipnap" && !canSipnapExport) {
      if (canSalesReport) activeTab = "penjualan";
      else if (canPurchaseReport) activeTab = "pembelian";
      else if (canInventoryReport) activeTab = "pareto";
    } else if (activeTab === "pareto" && !canInventoryReport) {
      if (canSalesReport) activeTab = "penjualan";
      else if (canPurchaseReport) activeTab = "pembelian";
      else if (canSipnapExport) activeTab = "sipnap";
    }
  });

  // Mode Tampilan Tab Penjualan (Rekap Shift Kasir vs Rincian Faktur Transaksi)
  let salesViewMode = $state<"shift" | "detail">("shift");

  // Table Filters (placed in top-right corner of DataTable)
  let salesChannelFilter = $state<"ALL" | "CASH" | "NON_CASH" | "RESEP">("ALL");
  let purchaseStatusFilter = $state<"ALL" | "PAID" | "UNPAID">("ALL");
  let sipnapGroupFilter = $state<"ALL" | "NARKOTIKA" | "PSIKOTROPIKA" | "PREKURSOR">("ALL");
  let paretoClassFilter = $state<"ALL" | "A" | "B" | "C">("ALL");

  let salesSearchQuery = $state("");
  let purchaseSearchQuery = $state("");
  let sipnapSearchQuery = $state("");
  let paretoSearchQuery = $state("");

  // Modals
  let isPrintModalOpen = $state(false);
  let isSipnapDetailModalOpen = $state(false);
  let selectedSipnapRow = $state<SipnapReportRow | null>(null);

  // Live Records
  let salesShiftRecords = $state<SalesShiftReportRow[]>([]);
  let detailedSalesRecords = $state<any[]>([]);
  let purchaseRecords = $state<any[]>([]);
  let sipnapRecords = $state<SipnapReportRow[]>([]);
  let paretoRecords = $state<ParetoReportRow[]>([]);
  let isLoading = $state(false);

  async function loadReports() {
    isLoading = true;
    try {
      const promises: Promise<any>[] = [
        canSalesReport
          ? api.reports.getSalesShifts({ branchId: selectedBranchId, period: selectedPeriod }).catch(() => null)
          : Promise.resolve(null),
        canSalesReport
          ? api.erp.getSales({ limit: 300, branchId: selectedBranchId }).catch(() => null)
          : Promise.resolve(null),
        canPurchaseReport
          ? api.erp.getPurchases(200).catch(() => null)
          : Promise.resolve(null),
        canSipnapExport
          ? api.reports.getSipnap({ branchId: selectedBranchId, period: selectedPeriod }).catch(() => null)
          : Promise.resolve(null),
        canInventoryReport
          ? api.reports.getPareto({ branchId: selectedBranchId, period: selectedPeriod }).catch(() => null)
          : Promise.resolve(null)
      ];

      const [salesRes, detailRes, purRes, sipRes, parRes] = await Promise.all(promises);

      if (salesRes?.success && Array.isArray(salesRes.data)) {
        salesShiftRecords = salesRes.data;
      } else if (!canSalesReport) {
        salesShiftRecords = [];
      }
      if (detailRes?.success && Array.isArray(detailRes.data)) {
        detailedSalesRecords = detailRes.data;
      } else {
        detailedSalesRecords = [];
      }
      if (purRes?.success && Array.isArray(purRes.data)) {
        purchaseRecords = purRes.data;
      } else {
        purchaseRecords = [];
      }
      if (sipRes?.success && Array.isArray(sipRes.data)) {
        sipnapRecords = sipRes.data;
      } else if (!canSipnapExport) {
        sipnapRecords = [];
      }
      if (parRes?.success && Array.isArray(parRes.data)) {
        paretoRecords = parRes.data;
      } else if (!canInventoryReport) {
        paretoRecords = [];
      }
    } catch (err) {
      console.error("Load reports error:", err);
    } finally {
      isLoading = false;
    }
  }

  onMount(async () => {
    try {
      const bRes = await api.erp.getBranches();
      if (bRes?.success && Array.isArray(bRes.data) && bRes.data.length > 0) {
        branches = bRes.data;
        const resolved = authStore.resolveBranchSelection(branches, {
          allowAll: true,
          currentBranchId: selectedBranchId
        });
        selectedBranchId = resolved.branchId;
      }
    } catch (_) {}

    await loadReports();
  });

  // Re-fetch saat cabang atau periode berubah
  $effect(() => {
    const _b = selectedBranchId;
    const _p = selectedPeriod;
    loadReports();
  });

  // Active branch for report header & pharmacist signature
  let activeReportBranch = $derived.by(() => {
    if (selectedBranchId && selectedBranchId !== "ALL") {
      return branches.find((b) => b.id === selectedBranchId) || null;
    }
    if (authStore.user?.branchId) {
      return branches.find((b) => b.id === authStore.user?.branchId) || branches[0] || null;
    }
    return branches[0] || null;
  });

  let reportBranchPharmacist = $derived.by(() => {
    const ph = activeReportBranch?.pharmacistName;
    if (Array.isArray(ph)) return ph.filter(Boolean)[0] || tenantStore.current.pharmacistName || "-";
    return ph || tenantStore.current.pharmacistName || "-";
  });

  let reportBranchSipa = $derived.by(() => {
    const sp = activeReportBranch?.sipaNumber;
    if (Array.isArray(sp)) return sp.filter(Boolean)[0] || tenantStore.current.sipaNumber || "-";
    return activeReportBranch?.sipa || sp || tenantStore.current.sipaNumber || "-";
  });

  // Branch-filtered arrays
  let branchSalesRecords = $derived(
    salesShiftRecords.filter(
      (r) => selectedBranchId === "ALL" || r.branchId === selectedBranchId
    )
  );

  let branchSipnapRecords = $derived(
    sipnapRecords.filter(
      (r) => selectedBranchId === "ALL" || r.branchId === selectedBranchId
    )
  );

  let branchParetoRecords = $derived(
    paretoRecords.filter(
      (r) => selectedBranchId === "ALL" || !r.branchId || r.branchId === "ALL" || r.branchId === selectedBranchId
    )
  );

  // Table-filtered arrays
  let filteredSalesRecords = $derived(
    branchSalesRecords.filter((r) => {
      const matchChannel =
        salesChannelFilter === "ALL" || r.paymentChannel === salesChannelFilter;
      const q = salesSearchQuery.toLowerCase();
      const matchSearch =
        r.cashierName.toLowerCase().includes(q) ||
        r.shiftName.toLowerCase().includes(q) ||
        r.branchName.toLowerCase().includes(q);
      return matchChannel && matchSearch;
    })
  );

  let branchDetailSales = $derived(
    detailedSalesRecords.filter((trx) => {
      const matchBranch = selectedBranchId === "ALL" || trx.branchId === selectedBranchId;
      const rawDate = trx.transactionTime || "";
      const matchPeriod = !selectedPeriod || rawDate.startsWith(selectedPeriod);
      return matchBranch && matchPeriod;
    })
  );

  let filteredDetailSales = $derived(
    branchDetailSales.filter((trx) => {
      const q = salesSearchQuery.toLowerCase();
      const matchSearch =
        (trx.invoiceNo || "").toLowerCase().includes(q) ||
        (trx.cashierName || "").toLowerCase().includes(q) ||
        (trx.customerName || "").toLowerCase().includes(q) ||
        (trx.branchName || "").toLowerCase().includes(q);
      const matchChannel =
        salesChannelFilter === "ALL" ||
        (salesChannelFilter === "CASH" && trx.paymentMethod === "CASH") ||
        (salesChannelFilter === "NON_CASH" && trx.paymentMethod !== "CASH" && trx.transactionType !== "RESEP") ||
        (salesChannelFilter === "RESEP" && trx.transactionType === "RESEP");
      return matchSearch && matchChannel;
    })
  );

  let branchPurchaseRecords = $derived(
    purchaseRecords.filter((p) => {
      const matchBranch = selectedBranchId === "ALL" || p.branchId === selectedBranchId;
      const datePrefix = (p.invoiceDate || p.receiveDate || "").slice(0, 7);
      const matchPeriod = !selectedPeriod || datePrefix === selectedPeriod;
      return matchBranch && matchPeriod;
    })
  );

  let filteredPurchaseRecords = $derived(
    branchPurchaseRecords.filter((p) => {
      const q = purchaseSearchQuery.toLowerCase();
      const matchSearch =
        (p.invoiceNumber || "").toLowerCase().includes(q) ||
        (p.supplierName || "").toLowerCase().includes(q) ||
        (p.receivedByName || "").toLowerCase().includes(q) ||
        (p.branchName || "").toLowerCase().includes(q);
      const matchStatus =
        purchaseStatusFilter === "ALL" ||
        (purchaseStatusFilter === "PAID" && p.isPaidOff) ||
        (purchaseStatusFilter === "UNPAID" && !p.isPaidOff);
      return matchSearch && matchStatus;
    })
  );

  let filteredSipnapRecords = $derived(
    branchSipnapRecords.filter((r) => {
      const matchGroup =
        sipnapGroupFilter === "ALL" || r.group === sipnapGroupFilter;
      const q = sipnapSearchQuery.toLowerCase();
      const matchSearch =
        r.drugName.toLowerCase().includes(q) ||
        r.supplier.toLowerCase().includes(q) ||
        r.spRef.toLowerCase().includes(q);
      return matchGroup && matchSearch;
    })
  );

  let filteredParetoRecords = $derived(
    branchParetoRecords.filter((r) => {
      const matchClass =
        paretoClassFilter === "ALL" || r.category === paretoClassFilter;
      const q = paretoSearchQuery.toLowerCase();
      const matchSearch =
        r.name.toLowerCase().includes(q) || r.sku.toLowerCase().includes(q);
      return matchClass && matchSearch;
    })
  );

  // Pagination & Sorting State
  const PAGE_SIZE = 25;
  let salesPage = $state(1);
  let sipnapPage = $state(1);
  let paretoPage = $state(1);

  // Tab 1: Sales Shift Sorting
  let salesSortKey = $state<string>("date");
  let salesSortDirection = $state<SortDirection>("desc");

  function handleSalesSort(state: SortState) {
    salesSortKey = state.key;
    salesSortDirection = state.direction;
    salesPage = 1;
  }

  let sortedSalesRecords = $derived.by(() => {
    if (!salesSortKey || !salesSortDirection) return filteredSalesRecords;
    const copy = [...filteredSalesRecords];
    return copy.sort((a, b) => {
      let valA: any;
      let valB: any;
      let type: "string" | "number" | "date" = "string";

      switch (salesSortKey) {
        case "date":
          valA = a.date;
          valB = b.date;
          type = "date";
          break;
        case "cashierName":
          valA = a.cashierName;
          valB = b.cashierName;
          break;
        case "paymentChannel":
          valA = a.paymentChannel;
          valB = b.paymentChannel;
          break;
        case "trxCount":
          valA = Number(a.trxCount || 0);
          valB = Number(b.trxCount || 0);
          type = "number";
          break;
        case "grossSales":
          valA = Number(a.grossSales || 0);
          valB = Number(b.grossSales || 0);
          type = "number";
          break;
        case "cogsHpp":
          valA = Number(a.cogsHpp || 0);
          valB = Number(b.cogsHpp || 0);
          type = "number";
          break;
        case "grossProfit":
          valA = Number(a.grossProfit || 0);
          valB = Number(b.grossProfit || 0);
          type = "number";
          break;
        case "cashVariance":
          valA = Number(a.cashVariance || 0);
          valB = Number(b.cashVariance || 0);
          type = "number";
          break;
        default:
          valA = (a as Record<string, any>)[salesSortKey];
          valB = (b as Record<string, any>)[salesSortKey];
      }
      return compareTableValues(valA, valB, salesSortDirection, type);
    });
  });

  let salesTotalPages = $derived(
    Math.max(1, Math.ceil(sortedSalesRecords.length / PAGE_SIZE))
  );
  let paginatedSalesRecords = $derived(
    sortedSalesRecords.slice((salesPage - 1) * PAGE_SIZE, salesPage * PAGE_SIZE)
  );

  // Tab 1 (Detail Mode) Sorting & Pagination
  let detailSalesPage = $state(1);
  let detailSalesSortKey = $state<string>("transactionTime");
  let detailSalesSortDirection = $state<SortDirection>("desc");

  function handleDetailSalesSort(state: SortState) {
    detailSalesSortKey = state.key;
    detailSalesSortDirection = state.direction;
    detailSalesPage = 1;
  }

  let sortedDetailSales = $derived.by(() => {
    if (!detailSalesSortKey || !detailSalesSortDirection) return filteredDetailSales;
    const copy = [...filteredDetailSales];
    return copy.sort((a, b) => {
      let valA: any;
      let valB: any;
      let type: "string" | "number" | "date" = "string";

      switch (detailSalesSortKey) {
        case "transactionTime":
        case "createdAt":
          valA = a.transactionTime || a.createdAt;
          valB = b.transactionTime || b.createdAt;
          type = "date";
          break;
        case "invoiceNo":
          valA = a.invoiceNo;
          valB = b.invoiceNo;
          break;
        case "cashierName":
          valA = a.cashierName;
          valB = b.cashierName;
          break;
        case "customerName":
          valA = a.customerName;
          valB = b.customerName;
          break;
        case "grandTotal":
          valA = Number(a.grandTotal || 0);
          valB = Number(b.grandTotal || 0);
          type = "number";
          break;
        case "paymentMethod":
          valA = a.paymentMethod;
          valB = b.paymentMethod;
          break;
        case "status":
          valA = a.status;
          valB = b.status;
          break;
        default:
          valA = a[detailSalesSortKey];
          valB = b[detailSalesSortKey];
      }
      return compareTableValues(valA, valB, detailSalesSortDirection, type);
    });
  });

  let detailSalesTotalPages = $derived(
    Math.max(1, Math.ceil(sortedDetailSales.length / PAGE_SIZE))
  );
  let paginatedDetailSales = $derived(
    sortedDetailSales.slice((detailSalesPage - 1) * PAGE_SIZE, detailSalesPage * PAGE_SIZE)
  );

  // Tab Pembelian Sorting & Pagination
  let purchasePage = $state(1);
  let purchaseSortKey = $state<string>("receiveDate");
  let purchaseSortDirection = $state<SortDirection>("desc");

  function handlePurchaseSort(state: SortState) {
    purchaseSortKey = state.key;
    purchaseSortDirection = state.direction;
    purchasePage = 1;
  }

  let sortedPurchaseRecords = $derived.by(() => {
    if (!purchaseSortKey || !purchaseSortDirection) return filteredPurchaseRecords;
    const copy = [...filteredPurchaseRecords];
    return copy.sort((a, b) => {
      let valA: any;
      let valB: any;
      let type: "string" | "number" | "date" = "string";

      switch (purchaseSortKey) {
        case "receiveDate":
        case "invoiceDate":
          valA = a.invoiceDate || a.receiveDate;
          valB = b.invoiceDate || b.receiveDate;
          type = "date";
          break;
        case "dueDate":
          valA = a.dueDate;
          valB = b.dueDate;
          type = "date";
          break;
        case "invoiceNumber":
          valA = a.invoiceNumber;
          valB = b.invoiceNumber;
          break;
        case "supplierName":
          valA = a.supplierName;
          valB = b.supplierName;
          break;
        case "receivedByName":
          valA = a.receivedByName;
          valB = b.receivedByName;
          break;
        case "totalAmount":
          valA = Number(a.totalAmount || a.grandTotal || 0);
          valB = Number(b.totalAmount || b.grandTotal || 0);
          type = "number";
          break;
        case "status":
          valA = a.isPaidOff ? 1 : 0;
          valB = b.isPaidOff ? 1 : 0;
          type = "number";
          break;
        default:
          valA = a[purchaseSortKey];
          valB = b[purchaseSortKey];
      }
      return compareTableValues(valA, valB, purchaseSortDirection, type);
    });
  });

  let purchaseTotalPages = $derived(
    Math.max(1, Math.ceil(sortedPurchaseRecords.length / PAGE_SIZE))
  );
  let paginatedPurchaseRecords = $derived(
    sortedPurchaseRecords.slice((purchasePage - 1) * PAGE_SIZE, purchasePage * PAGE_SIZE)
  );

  let totalPurchasesAmount = $derived(
    branchPurchaseRecords.reduce((acc, p) => acc + Number(p.totalAmount || p.grandTotal || 0), 0)
  );
  let totalPurchasesPaid = $derived(
    branchPurchaseRecords.reduce((acc, p) => acc + Number(p.paidAmount || 0), 0)
  );
  let totalPurchasesDebt = $derived(
    Math.max(0, totalPurchasesAmount - totalPurchasesPaid)
  );

  // Tab 2: SIPNAP Sorting
  let sipnapSortKey = $state<string>("drugName");
  let sipnapSortDirection = $state<SortDirection>("asc");

  function handleSipnapSort(state: SortState) {
    sipnapSortKey = state.key;
    sipnapSortDirection = state.direction;
    sipnapPage = 1;
  }

  let sortedSipnapRecords = $derived.by(() => {
    if (!sipnapSortKey || !sipnapSortDirection) return filteredSipnapRecords;
    const copy = [...filteredSipnapRecords];
    return copy.sort((a, b) => {
      let valA: any;
      let valB: any;
      let type: "string" | "number" = "string";

      switch (sipnapSortKey) {
        case "drugName":
          valA = a.drugName;
          valB = b.drugName;
          break;
        case "group":
          valA = a.group;
          valB = b.group;
          break;
        case "initialStock":
          valA = Number(a.initialStock || 0);
          valB = Number(b.initialStock || 0);
          type = "number";
          break;
        case "receivedQty":
          valA = Number(a.receivedQty || 0);
          valB = Number(b.receivedQty || 0);
          type = "number";
          break;
        case "supplier":
          valA = a.supplier;
          valB = b.supplier;
          break;
        case "dispensedQty":
          valA = Number(a.dispensedQty || 0);
          valB = Number(b.dispensedQty || 0);
          type = "number";
          break;
        case "finalStock":
          valA = Number(a.finalStock || 0);
          valB = Number(b.finalStock || 0);
          type = "number";
          break;
        case "physicalStock":
          valA = Number(a.physicalStock || 0);
          valB = Number(b.physicalStock || 0);
          type = "number";
          break;
        default:
          valA = (a as Record<string, any>)[sipnapSortKey];
          valB = (b as Record<string, any>)[sipnapSortKey];
      }
      return compareTableValues(valA, valB, sipnapSortDirection, type);
    });
  });

  let sipnapTotalPages = $derived(
    Math.max(1, Math.ceil(sortedSipnapRecords.length / PAGE_SIZE))
  );
  let paginatedSipnapRecords = $derived(
    sortedSipnapRecords.slice((sipnapPage - 1) * PAGE_SIZE, sipnapPage * PAGE_SIZE)
  );

  // Tab 3: Pareto Sorting
  let paretoSortKey = $state<string>("totalRevenue");
  let paretoSortDirection = $state<SortDirection>("desc");

  function handleParetoSort(state: SortState) {
    paretoSortKey = state.key;
    paretoSortDirection = state.direction;
    paretoPage = 1;
  }

  let sortedParetoRecords = $derived.by(() => {
    if (!paretoSortKey || !paretoSortDirection) return filteredParetoRecords;
    const copy = [...filteredParetoRecords];
    return copy.sort((a, b) => {
      let valA: any;
      let valB: any;
      let type: "string" | "number" = "string";

      switch (paretoSortKey) {
        case "name":
          valA = a.name;
          valB = b.name;
          break;
        case "category":
          valA = a.category;
          valB = b.category;
          break;
        case "unitsSold":
          valA = Number(a.unitsSold || 0);
          valB = Number(b.unitsSold || 0);
          type = "number";
          break;
        case "totalRevenue":
          valA = Number(a.totalRevenue || 0);
          valB = Number(b.totalRevenue || 0);
          type = "number";
          break;
        case "cumulativeShare":
          valA = Number(a.cumulativeShare || 0);
          valB = Number(b.cumulativeShare || 0);
          type = "number";
          break;
        case "grossMarginPercent":
          valA = Number(a.grossMarginPercent || 0);
          valB = Number(b.grossMarginPercent || 0);
          type = "number";
          break;
        default:
          valA = (a as Record<string, any>)[paretoSortKey];
          valB = (b as Record<string, any>)[paretoSortKey];
      }
      return compareTableValues(valA, valB, paretoSortDirection, type);
    });
  });

  let paretoTotalPages = $derived(
    Math.max(1, Math.ceil(sortedParetoRecords.length / PAGE_SIZE))
  );
  let paginatedParetoRecords = $derived(
    sortedParetoRecords.slice((paretoPage - 1) * PAGE_SIZE, paretoPage * PAGE_SIZE)
  );

  // Reactive Summary Metrics
  let totalGrossSales = $derived(
    branchSalesRecords.reduce((a, b) => a + b.grossSales, 0)
  );
  let totalGrossProfit = $derived(
    branchSalesRecords.reduce((a, b) => a + b.grossProfit, 0)
  );
  let averageMarginPercent = $derived(
    calculateGrossMarginPercent(totalGrossSales, totalGrossProfit).toFixed(1)
  );

  let totalCashSales = $derived(
    branchSalesRecords
      .filter((r) => r.paymentChannel === "CASH")
      .reduce((a, b) => a + b.grossSales, 0)
  );
  let totalNonCashSales = $derived(
    branchSalesRecords
      .filter((r) => r.paymentChannel === "NON_CASH")
      .reduce((a, b) => a + b.grossSales, 0)
  );
  let totalPrescriptionSales = $derived(
    branchSalesRecords
      .filter((r) => r.paymentChannel === "RESEP")
      .reduce((a, b) => a + b.grossSales, 0)
  );

  let classAItems = $derived(
    branchParetoRecords.filter((p) => p.category === "A")
  );
  let classAShareSum = $derived(
    classAItems.reduce((a, b) => a + b.revenueShare, 0).toFixed(1)
  );

  let selectedPeriodLabel = $derived(
    periodOptions.find((p) => p.value === selectedPeriod)?.label || selectedPeriod
  );

  function exportActiveReportCsv() {
    if (activeTab === "penjualan" && !canSalesReport) {
      alertStore.danger("Akses Ditolak", "Anda tidak memiliki wewenang mengekspor laporan omzet penjualan (reports:sales:view).");
      return;
    }
    if (activeTab === "pembelian" && !canPurchaseReport) {
      alertStore.danger("Akses Ditolak", "Anda tidak memiliki wewenang mengekspor laporan pembelian.");
      return;
    }
    if (activeTab === "sipnap" && !canSipnapExport) {
      alertStore.danger("Akses Ditolak", "Anda tidak memiliki wewenang mengekspor laporan resmi SIPNAP (reports:sipnap:export).");
      return;
    }
    if (activeTab === "pareto" && !canInventoryReport) {
      alertStore.danger("Akses Ditolak", "Anda tidak memiliki wewenang mengekspor laporan analitik persediaan (reports:inventory:view).");
      return;
    }

    let csvContent = "";
    let filename = `laporan-${activeTab}-${selectedPeriod}.csv`;

    if (activeTab === "penjualan") {
      if (salesViewMode === "detail") {
        const header = "No Faktur,Waktu Transaksi,Cabang,Kasir / Petugas Input,Pelanggan,Jenis,Metode,Status,Nilai Transaksi\n";
        csvContent =
          header +
          filteredDetailSales
            .map((trx) =>
              `"${trx.invoiceNo}","${trx.createdAt}","${trx.branchName}","${trx.cashierName || 'Kasir'}","${trx.customerName || 'Pelanggan Umum'}","${trx.transactionType}","${trx.paymentMethod}","${trx.paymentStatus}",${trx.grandTotal}`
            )
            .join("\n");
      } else {
        const header = canFinancialReport
          ? "Tanggal,Cabang,Shift,Kasir,Kanal,Jml Transaksi,Omzet Bruto,HPP,Laba Kotor\n"
          : "Tanggal,Cabang,Shift,Kasir,Kanal,Jml Transaksi,Omzet Bruto\n";
        csvContent =
          header +
          filteredSalesRecords
            .map((r) =>
              canFinancialReport
                ? `${r.date},"${r.branchName}","${r.shiftName}","${r.cashierName}",${r.paymentChannel},${r.trxCount},${r.grossSales},${r.cogsHpp},${r.grossProfit}`
                : `${r.date},"${r.branchName}","${r.shiftName}","${r.cashierName}",${r.paymentChannel},${r.trxCount},${r.grossSales}`
            )
            .join("\n");
      }
    } else if (activeTab === "pembelian") {
      const header = "No Faktur,Distributor PBF,Cabang,Tanggal Terima,Jatuh Tempo,Petugas Penerima / Input,Status,Total Nilai,Sisa Hutang\n";
      csvContent =
        header +
        filteredPurchaseRecords
          .map((p) => {
            const total = Number(p.totalAmount || p.grandTotal || 0);
            const remaining = Math.max(0, total - Number(p.paidAmount || 0));
            const statusLabel = p.isPaidOff ? "LUNAS" : "HUTANG";
            return `"${p.invoiceNumber}","${p.supplierName}","${p.branchName}","${p.receiveDate || p.invoiceDate}","${p.dueDate}","${p.receivedByName || 'Petugas Gudang'}","${statusLabel}",${total},${remaining}`;
          })
          .join("\n");
    } else if (activeTab === "sipnap") {
      csvContent =
        "Periode,Nama Obat,Golongan,Saldo Awal,Masuk PBF,Distributor,No SP,Keluar Resep,Jml Resep,Saldo Akhir,Satuan\n" +
        filteredSipnapRecords
          .map(
            (r) =>
              `${r.period},"${r.drugName}",${r.group},${r.initialStock},${r.receivedQty},"${r.supplier}",${r.spRef},${r.dispensedQty},${r.recipeCount},${r.finalStock},${r.unit}`
          )
          .join("\n");
    } else {
      csvContent =
        "SKU,Nama Produk,Kelas Pareto,Qty Terjual,Satuan,Omzet,Porsi Omzet (%),Kumulatif (%),Margin (%)\n" +
        filteredParetoRecords
          .map(
            (p) =>
              `${p.sku},"${p.name}",${p.category},${p.unitsSold},${p.unit},${p.totalRevenue},${p.revenueShare},${p.cumulativeShare},${p.grossMarginPercent}`
          )
          .join("\n");
    }

    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.setAttribute("download", filename);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }
</script>

<svelte:head>
  <title>Laporan &bull; {tenantStore.current.name || "Hafidz Farma"}</title>
  {#if isPrintModalOpen}
    <style>
      @media print {
        @page {
          size: A4 landscape;
          margin: 10mm;
        }
      }
    </style>
  {/if}
</svelte:head>

<div class="space-y-6">
  <!-- PAGE HEADER -->
  <PageHeader
    title="Laporan Farmasi"
    subtitle="Penjualan, analitik, audit SIPNAP Kemenkes"
    icon={BarChart3}
    breadcrumbs={[{ label: "Laporan" }]}
  >
    {#snippet actions()}
      <div class="grid grid-rows-2 sm:justify-items-end gap-2">
        <div class="hidden sm:flex sm:justify-end gap-2">
          <button
            type="button"
            onclick={exportActiveReportCsv}
            class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold transition-all shadow-xs"
          >
            <FileSpreadsheet class="w-4 h-4 text-emerald-600" />
            <span class="hidden sm:inline">Export </span>CSV
          </button>

          <button
            type="button"
            onclick={() => {
              if (activeTab === "penjualan" && !canSalesReport) {
                alertStore.danger("Akses Ditolak", "Anda tidak memiliki wewenang mencetak laporan omzet penjualan (reports:sales:view).");
                return;
              }
              if (activeTab === "sipnap" && !canSipnapExport) {
                alertStore.danger("Akses Ditolak", "Anda tidak memiliki wewenang mencetak laporan audit SIPNAP (reports:sipnap:export).");
                return;
              }
              if (activeTab === "pareto" && !canInventoryReport) {
                alertStore.danger("Akses Ditolak", "Anda tidak memiliki wewenang mencetak analitik persediaan (reports:inventory:view).");
                return;
              }
              isPrintModalOpen = true;
            }}
            class="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-brand-red-600 to-brand-blue-700 hover:from-brand-red-700 hover:to-brand-blue-800 text-white text-xs font-bold transition-all shadow-sm"
          >
            <Printer class="w-4 h-4" />
            <span>Cetak Laporan PDF</span>
          </button>
        </div>
        
        <div class="flex sm:justify-end gap-2">
          <!-- Period Selector -->
          <div class="md:w-32">
            <Select
              value={selectedPeriod}
              onchange={(val) => (selectedPeriod = val)}
              options={periodOptions}
            />
          </div>
          
          <!-- Branch selector (for Multi-branch User) or locked badge (for Single Branch Staff) -->
          {#if authStore.canSelectBranch}
            <div class="md:w-52">
              <Select
                value={selectedBranchId}
                onchange={(val) => {
                  selectedBranchId = val;
                  const br = branches.find((b) => b.id === val);
                  authStore.setPreferredBranch(val, br?.name);
                }}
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
      </div>
    {/snippet}
  </PageHeader>

  <!-- METRIC CARDS -->
  <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
    <MetricCard
      title="Omzet Terpilih"
      value={canSalesReport ? formatRupiah(totalGrossSales, false) : "—"}
      subtext={canFinancialReport ? `Laba Kotor: ${formatRupiah(totalGrossProfit)}` : "Omzet Bruto Periode"}
      icon={BarChart3}
      variant="brand"
    />
    <MetricCard
      title="Kepatuhan SIPNAP"
      value={canSipnapExport ? `${branchSipnapRecords.length} Obat Klop` : "Terkunci"}
      subtext={canSipnapExport ? "Saldo buku = fisik narkotika" : "Wewenang khusus Apoteker"}
      icon={ShieldAlert}
      variant="success"
    />
    <MetricCard
      title="Produk Kategori A"
      value={canInventoryReport ? `${classAItems.length} Item (${classAShareSum}%)` : "—"}
      subtext={canInventoryReport ? "Penyumbang utama omzet" : "Analisis Pareto ABC"}
      icon={PieChart}
      variant="default"
    />
    <MetricCard
      title="Margin Rata-rata"
      value={canFinancialReport ? `${averageMarginPercent}%` : "—"}
      subtext={canFinancialReport ? "Rasio laba kotor terhadap HPP" : "Privat Keuangan & Owner"}
      icon={TrendingUp}
      variant="warning"
    />
  </div>

  <!-- TAB NAVIGATION -->
  <div class="flex items-center gap-2 border-b border-slate-200 text-xs font-bold overflow-x-auto no-scrollbar">
    {#if canSalesReport}
      <button
        type="button"
        onclick={() => (activeTab = "penjualan")}
        class="pb-3 px-3 transition-colors relative whitespace-nowrap {activeTab === 'penjualan' ? 'text-brand-blue-700' : 'text-slate-500 hover:text-slate-800'}"
      >
        <div class="flex items-center gap-1.5">
          <ShoppingCart class="w-4 h-4" />
          <span>Penjualan ({salesViewMode === 'detail' ? filteredDetailSales.length : branchSalesRecords.length})</span>
        </div>
        {#if activeTab === "penjualan"}
          <div class="absolute bottom-0 left-0 right-0 h-0.5 bg-brand-blue-700 rounded-full"></div>
        {/if}
      </button>
    {/if}

    {#if canPurchaseReport}
      <button
        type="button"
        onclick={() => (activeTab = "pembelian")}
        class="pb-3 px-3 transition-colors relative whitespace-nowrap {activeTab === 'pembelian' ? 'text-brand-blue-700' : 'text-slate-500 hover:text-slate-800'}"
      >
        <div class="flex items-center gap-1.5">
          <ShoppingBag class="w-4 h-4 text-emerald-600" />
          <span>Pembelian ({branchPurchaseRecords.length})</span>
        </div>
        {#if activeTab === "pembelian"}
          <div class="absolute bottom-0 left-0 right-0 h-0.5 bg-brand-blue-700 rounded-full"></div>
        {/if}
      </button>
    {/if}

    {#if canSipnapExport}
      <button
        type="button"
        onclick={() => (activeTab = "sipnap")}
        class="pb-3 px-3 transition-colors relative whitespace-nowrap {activeTab === 'sipnap' ? 'text-brand-blue-700' : 'text-slate-500 hover:text-slate-800'}"
      >
        <div class="flex items-center gap-1.5">
          <ShieldAlert class="w-4 h-4 text-rose-600" />
          <span>SIPNAP ({branchSipnapRecords.length})</span>
        </div>
        {#if activeTab === "sipnap"}
          <div class="absolute bottom-0 left-0 right-0 h-0.5 bg-brand-blue-700 rounded-full"></div>
        {/if}
      </button>
    {/if}

    {#if canInventoryReport}
      <button
        type="button"
        onclick={() => (activeTab = "pareto")}
        class="pb-3 px-3 transition-colors relative whitespace-nowrap {activeTab === 'pareto' ? 'text-brand-blue-700' : 'text-slate-500 hover:text-slate-800'}"
      >
        <div class="flex items-center gap-1.5">
          <PieChart class="w-4 h-4 text-amber-500" />
          <span>Pareto ABC ({branchParetoRecords.length})</span>
        </div>
        {#if activeTab === "pareto"}
          <div class="absolute bottom-0 left-0 right-0 h-0.5 bg-brand-blue-700 rounded-full"></div>
        {/if}
      </button>
    {/if}
  </div>

  <!-- TAB 1: PENJUALAN & SHIFT KASIR -->
  {#if activeTab === "penjualan"}
    <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
      <div class="p-4 rounded-2xl bg-white border border-slate-200 shadow-xs">
        <div class="text-xs font-bold text-slate-500">Penjualan Tunai (Cash)</div>
        <div class="text-xl font-black text-brand-blue mt-1 font-mono">{formatRupiah(totalCashSales)}</div>
        <div class="text-[11px] text-slate-400 mt-1">Setoran laci kasir fisik</div>
      </div>
      <div class="p-4 rounded-2xl bg-white border border-slate-200 shadow-xs">
        <div class="text-xs font-bold text-slate-500">Non-Tunai (QRIS & Tempo)</div>
        <div class="text-xl font-black text-emerald-600 mt-1 font-mono">{formatRupiah(totalNonCashSales)}</div>
        <div class="text-[11px] text-slate-400 mt-1">Settlement bank / piutang pelanggan</div>
      </div>
      <div class="p-4 rounded-2xl bg-white border border-slate-200 shadow-xs">
        <div class="text-xs font-bold text-slate-500">Pelayanan Resep Dokter</div>
        <div class="text-xl font-black text-purple-700 mt-1 font-mono">{formatRupiah(totalPrescriptionSales)}</div>
        <div class="text-[11px] text-slate-400 mt-1">Termasuk jasa Tuslah & Embalase</div>
      </div>
    </div>

    <DataTable
      title={salesViewMode === "detail" ? "Rincian Transaksi Penjualan per Nota Kasir" : "Omzet, HPP, & Laba Kotor per Shift Kasir"}
      subtitle={salesViewMode === "detail" ? "Daftar transaksi penjualan kasir POS, resep klinik, dan petugas input" : "Kalkulasi performa penjualan harian, modal barang, dan laba kotor per kasir"}
      searchPlaceholder={salesViewMode === "detail" ? "Cari nomor nota, kasir, pelanggan..." : "Cari nama kasir, shift, atau cabang..."}
      bind:searchValue={salesSearchQuery}
      totalCount={salesViewMode === "detail" ? sortedDetailSales.length : sortedSalesRecords.length}
      currentPage={salesViewMode === "detail" ? detailSalesPage : salesPage}
      totalPages={salesViewMode === "detail" ? detailSalesTotalPages : salesTotalPages}
      pageSize={PAGE_SIZE}
      onPageChange={(p) => { if (salesViewMode === "detail") detailSalesPage = p; else salesPage = p; }}
      isLoading={isLoading}
      emptyText={salesViewMode === "detail" ? "Belum ada transaksi nota penjualan pada periode ini." : "Belum ada data transaksi shift kasir pada periode ini."}
      emptyIcon={salesViewMode === "detail" ? Receipt : BarChart3}
    >
      {#snippet titleContent()}
        <div class="flex items-center gap-2.5">
          <div class="w-9 h-9 rounded-xl bg-blue-50 text-[#1d63d8] flex items-center justify-center font-bold">
            {#if salesViewMode === "detail"}
              <Receipt class="w-5 h-5" />
            {:else}
              <BarChart3 class="w-5 h-5" />
            {/if}
          </div>
          <div>
            <h3 class="text-sm sm:text-base font-bold text-slate-900 tracking-tight flex items-center gap-2">
              <span>{salesViewMode === "detail" ? "Rincian Transaksi Faktur Kasir" : "Omzet & Shift Kasir"}</span>
              <span class="px-2 py-0.5 rounded-full text-xs font-bold bg-blue-50 text-[#1d63d8] border border-blue-200/60">
                {salesViewMode === "detail" ? `${sortedDetailSales.length} Nota` : `${sortedSalesRecords.length} Shift`}
              </span>
            </h3>
            <p class="text-[11px] text-slate-500 font-medium">{salesViewMode === "detail" ? "Nota penjualan beserta petugas kasir" : "Performa penjualan, modal, dan laba kotor"}</p>
          </div>
        </div>
      {/snippet}

      {#snippet filters()}
        <div class="flex items-center gap-2">
          <div class="inline-flex items-center rounded-xl bg-slate-100 p-0.5 border border-slate-200">
            <button
              type="button"
              onclick={() => {
                salesViewMode = "shift";
                salesPage = 1;
              }}
              class="px-2.5 py-1 text-xs font-bold rounded-lg transition-colors {salesViewMode === 'shift' ? 'bg-white text-brand-blue-700 shadow-xs' : 'text-slate-500 hover:text-slate-800'}"
            >
              Shift
            </button>
            <button
              type="button"
              onclick={() => {
                salesViewMode = "detail";
                detailSalesPage = 1;
              }}
              class="px-2.5 py-1 text-xs font-bold rounded-lg transition-colors {salesViewMode === 'detail' ? 'bg-white text-brand-blue-700 shadow-xs' : 'text-slate-500 hover:text-slate-800'}"
            >
              Nota ({filteredDetailSales.length})
            </button>
          </div>

          <div class="w-40 shrink-0">
            <Select
              value={salesChannelFilter}
              onchange={(val) => {
                salesChannelFilter = val as typeof salesChannelFilter;
                salesPage = 1;
                detailSalesPage = 1;
              }}
              options={[
                { value: "ALL", label: "Semua Kanal" },
                { value: "CASH", label: "Tunai (Cash)" },
                { value: "NON_CASH", label: "QRIS & Tempo" },
                { value: "RESEP", label: "Resep Dokter" }
              ]}
            />
          </div>
        </div>
      {/snippet}

      {#snippet header()}
        {#if salesViewMode === "detail"}
          <SortableTh key="invoiceNo" label="No. Faktur" sortKey={detailSalesSortKey} sortDirection={detailSalesSortDirection} onsort={handleDetailSalesSort} />
          <SortableTh key="transactionTime" label="Waktu Transaksi" dataType="date" sortKey={detailSalesSortKey} sortDirection={detailSalesSortDirection} onsort={handleDetailSalesSort} />
          <SortableTh key="cashierName" label="Kasir / Petugas Input" sortKey={detailSalesSortKey} sortDirection={detailSalesSortDirection} onsort={handleDetailSalesSort} />
          <SortableTh key="customerName" label="Pelanggan / Pasien" sortKey={detailSalesSortKey} sortDirection={detailSalesSortDirection} onsort={handleDetailSalesSort} />
          <SortableTh key="paymentMethod" label="Metode" align="center" sortKey={detailSalesSortKey} sortDirection={detailSalesSortDirection} onsort={handleDetailSalesSort} />
          <SortableTh key="status" label="Status" align="center" sortKey={detailSalesSortKey} sortDirection={detailSalesSortDirection} onsort={handleDetailSalesSort} />
          <SortableTh key="grandTotal" label="Nilai Transaksi" align="right" dataType="currency" sortKey={detailSalesSortKey} sortDirection={detailSalesSortDirection} onsort={handleDetailSalesSort} />
        {:else}
          <SortableTh key="date" label="Tanggal & Shift" dataType="date" sortKey={salesSortKey} sortDirection={salesSortDirection} onsort={handleSalesSort} />
          <SortableTh key="cashierName" label="Kasir & Cabang" sortKey={salesSortKey} sortDirection={salesSortDirection} onsort={handleSalesSort} />
          <SortableTh key="paymentChannel" label="Kanal" align="center" sortKey={salesSortKey} sortDirection={salesSortDirection} onsort={handleSalesSort} />
          <SortableTh key="trxCount" label="Trx" align="center" dataType="number" sortKey={salesSortKey} sortDirection={salesSortDirection} onsort={handleSalesSort} />
          <SortableTh key="grossSales" label="Omzet Bruto" align="right" dataType="currency" sortKey={salesSortKey} sortDirection={salesSortDirection} onsort={handleSalesSort} />
          {#if canFinancialReport}
            <SortableTh key="cogsHpp" label="Modal (HPP)" align="right" dataType="currency" sortKey={salesSortKey} sortDirection={salesSortDirection} onsort={handleSalesSort} />
            <SortableTh key="grossProfit" label="Laba Kotor" align="right" dataType="currency" sortKey={salesSortKey} sortDirection={salesSortDirection} onsort={handleSalesSort} />
          {/if}
          <SortableTh key="cashVariance" label="Selisih Kas" align="center" dataType="currency" sortKey={salesSortKey} sortDirection={salesSortDirection} onsort={handleSalesSort} />
        {/if}
      {/snippet}

      {#snippet rows()}
        {#if salesViewMode === "detail"}
          {#if paginatedDetailSales.length === 0}
            <tr>
              <td colspan="7" class="text-center py-10 text-slate-400 text-xs">
                {#if isLoading}
                  Sedang memuat data transaksi nota...
                {:else}
                  Tidak ada transaksi kasir yang cocok dengan filter.
                {/if}
              </td>
            </tr>
          {:else}
            {#each paginatedDetailSales as trx}
              <tr class="hover:bg-blue-50/40 transition-colors">
                <td class="py-3.5 px-4 font-mono font-bold text-slate-900">
                  {trx.invoiceNo}
                  {#if (selectedBranchId === "ALL" || authStore.canSelectBranch) && trx.branchName}
                    <div class="text-[10px] text-brand-blue font-sans font-semibold mt-0.5">{trx.branchName}</div>
                  {/if}
                </td>
                <td class="py-3.5 px-4">
                  <div class="text-xs text-slate-800 font-medium">{trx.createdAt}</div>
                  <div class="text-[10px] text-slate-400">{trx.cashierShift || "Shift Reguler"}</div>
                </td>
                <td class="py-3.5 px-4">
                  <div class="font-bold text-slate-800 flex items-center gap-1.5">
                    <User class="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
                    <span>{trx.cashierName || "Kasir"}</span>
                  </div>
                  {#if trx.voidedByName}
                    <div class="text-[10px] text-brand-red-600 font-semibold">Void: {trx.voidedByName}</div>
                  {/if}
                </td>
                <td class="py-3.5 px-4">
                  <div class="font-bold text-slate-800 text-xs">{trx.customerName}</div>
                  {#if trx.patientName}
                    <div class="text-[10px] text-brand-blue">Pasien: {trx.patientName}</div>
                  {/if}
                </td>
                <td class="py-3.5 px-4 text-center">
                  <span class="px-2 py-0.5 rounded text-[10px] font-bold {trx.paymentMethod === 'CASH' ? 'bg-blue-100 text-blue-700' : 'bg-emerald-100 text-emerald-700'}">
                    {trx.paymentMethod}
                  </span>
                </td>
                <td class="py-3.5 px-4 text-center">
                  <span class="px-2 py-0.5 rounded-full text-[10px] font-bold {trx.status === 'VOID' ? 'bg-red-100 text-red-700' : 'bg-emerald-100 text-emerald-700'}">
                    {trx.status || "COMPLETED"}
                  </span>
                </td>
                <td class="py-3.5 px-4 text-right font-mono font-bold text-slate-900">
                  {formatRupiah(trx.grandTotal)}
                </td>
              </tr>
            {/each}
          {/if}
        {:else}
          {#if paginatedSalesRecords.length === 0}
            <tr>
              <td colspan={canFinancialReport ? 8 : 6} class="text-center py-10 text-slate-400 text-xs">
                {#if isLoading}
                  Sedang memuat data penjualan...
                {:else}
                  Belum ada data transaksi shift kasir pada periode ini.
                {/if}
              </td>
            </tr>
          {:else}
            {#each paginatedSalesRecords as r}
              {@const marginPct = calculateGrossMarginPercent(r.grossSales, r.grossProfit).toFixed(1)}
              <tr class="hover:bg-blue-50/40 transition-colors">
                <td class="py-3.5 px-4">
                  <div class="font-mono font-bold text-slate-900">{r.date}</div>
                  <div class="text-[11px] text-slate-500">{r.shiftName}</div>
                </td>
                <td class="py-3.5 px-4">
                  <div class="font-bold text-slate-800 flex items-center gap-1.5">
                    <User class="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
                    <span>{r.cashierName}</span>
                  </div>
                  <div class="text-[11px] text-slate-400">{r.branchName}</div>
                </td>
                <td class="py-3.5 px-4 text-center">
                  <span class="px-2 py-0.5 rounded text-[10px] font-bold {r.paymentChannel === 'RESEP' ? 'bg-purple-100 text-purple-700' : r.paymentChannel === 'NON_CASH' ? 'bg-emerald-100 text-emerald-700' : 'bg-blue-100 text-blue-700'}">
                    {r.paymentChannel}
                  </span>
                </td>
                <td class="py-3.5 px-4 text-center font-mono font-bold text-slate-700">{r.trxCount}</td>
                <td class="py-3.5 px-4 text-right font-mono font-bold text-slate-900">
                  {formatRupiah(r.grossSales)}
                </td>
                {#if canFinancialReport}
                  <td class="py-3.5 px-4 text-right font-mono text-slate-600">
                    {formatRupiah(r.cogsHpp)}
                  </td>
                  <td class="py-3.5 px-4 text-right font-mono font-black text-emerald-600">
                    {formatRupiah(r.grossProfit)}
                    <div class="text-[10px] font-normal text-slate-400">Margin {marginPct}%</div>
                  </td>
                {/if}
                <td class="py-3.5 px-4 text-center font-mono">
                  {#if r.cashVariance === 0}
                    <Badge type="SUCCESS" label="KLOP" />
                  {:else}
                    <span class="text-brand-red-600 font-bold text-xs">{formatRupiah(r.cashVariance)}</span>
                  {/if}
                </td>
              </tr>
            {/each}
          {/if}
        {/if}
      {/snippet}
    </DataTable>

  <!-- TAB PEMBELIAN PBF -->
  {:else if activeTab === "pembelian"}
    <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
      <div class="p-4 rounded-2xl bg-white border border-slate-200 shadow-xs">
        <div class="text-xs font-bold text-slate-500">Total Nilai Pembelian PBF</div>
        <div class="text-xl font-black text-brand-blue mt-1 font-mono">{formatRupiah(totalPurchasesAmount)}</div>
        <div class="text-[11px] text-slate-400 mt-1">{branchPurchaseRecords.length} Faktur Masuk</div>
      </div>
      <div class="p-4 rounded-2xl bg-white border border-slate-200 shadow-xs">
        <div class="text-xs font-bold text-slate-500">Sudah Dibayar (Lunas)</div>
        <div class="text-xl font-black text-emerald-600 mt-1 font-mono">{formatRupiah(totalPurchasesPaid)}</div>
        <div class="text-[11px] text-slate-400 mt-1">Pembayaran cash & transfer bank</div>
      </div>
      <div class="p-4 rounded-2xl bg-white border border-slate-200 shadow-xs">
        <div class="text-xs font-bold text-slate-500">Sisa Tagihan / Hutang PBF</div>
        <div class="text-xl font-black text-brand-red-600 mt-1 font-mono">{formatRupiah(totalPurchasesDebt)}</div>
        <div class="text-[11px] text-slate-400 mt-1">Hutang dagang jatuh tempo</div>
      </div>
    </div>

    <DataTable
      title="Laporan Pembelian & Faktur PBF"
      subtitle="Daftar faktur pembelian barang masuk dari distributor beserta petugas penerima yang input"
      searchPlaceholder="Cari no faktur, distributor PBF, atau nama petugas..."
      bind:searchValue={purchaseSearchQuery}
      totalCount={sortedPurchaseRecords.length}
      currentPage={purchasePage}
      totalPages={purchaseTotalPages}
      pageSize={PAGE_SIZE}
      onPageChange={(p) => (purchasePage = p)}
      isLoading={isLoading}
      emptyText="Belum ada data faktur pembelian pada periode ini."
      emptyIcon={ShoppingBag}
    >
      {#snippet titleContent()}
        <div class="flex items-center gap-2.5">
          <div class="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center font-bold">
            <ShoppingBag class="w-5 h-5" />
          </div>
          <div>
            <h3 class="text-sm sm:text-base font-bold text-slate-900 tracking-tight flex items-center gap-2">
              <span>Laporan Pembelian</span>
              <span class="px-2 py-0.5 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200/60">
                {sortedPurchaseRecords.length} Faktur
              </span>
            </h3>
            <p class="text-[11px] text-slate-500 font-medium">Monitoring faktur dan petugas penerima barang</p>
          </div>
        </div>
      {/snippet}

      {#snippet filters()}
        <div class="w-44 shrink-0">
          <Select
            value={purchaseStatusFilter}
            onchange={(val) => {
              purchaseStatusFilter = val as typeof purchaseStatusFilter;
              purchasePage = 1;
            }}
            options={[
              { value: "ALL", label: "Semua Status" },
              { value: "PAID", label: "Sudah Lunas" },
              { value: "UNPAID", label: "Hutang / Belum Lunas" }
            ]}
          />
        </div>
      {/snippet}

      {#snippet header()}
        <SortableTh key="invoiceNumber" label="No. Faktur" sortKey={purchaseSortKey} sortDirection={purchaseSortDirection} onsort={handlePurchaseSort} />
        <SortableTh key="supplierName" label="Distributor PBF" sortKey={purchaseSortKey} sortDirection={purchaseSortDirection} onsort={handlePurchaseSort} />
        <SortableTh key="receiveDate" label="Tgl Terima & Tempo" dataType="date" sortKey={purchaseSortKey} sortDirection={purchaseSortDirection} onsort={handlePurchaseSort} />
        <SortableTh key="receivedByName" label="Petugas Penerima / Input" sortKey={purchaseSortKey} sortDirection={purchaseSortDirection} onsort={handlePurchaseSort} />
        <SortableTh key="status" label="Status" align="center" sortKey={purchaseSortKey} sortDirection={purchaseSortDirection} onsort={handlePurchaseSort} />
        <SortableTh key="totalAmount" label="Total Nilai" align="right" dataType="currency" sortKey={purchaseSortKey} sortDirection={purchaseSortDirection} onsort={handlePurchaseSort} />
        <SortableTh key="remainingDebt" label="Sisa Hutang" align="right" dataType="currency" sortKey={purchaseSortKey} sortDirection={purchaseSortDirection} onsort={handlePurchaseSort} />
      {/snippet}

      {#snippet rows()}
        {#if paginatedPurchaseRecords.length === 0}
          <tr>
            <td colspan="7" class="text-center py-10 text-slate-400 text-xs">
              {#if isLoading}
                Sedang memuat data faktur pembelian...
              {:else}
                Tidak ada faktur pembelian yang cocok dengan filter pencarian.
              {/if}
            </td>
          </tr>
        {:else}
          {#each paginatedPurchaseRecords as p}
            {@const total = Number(p.totalAmount || p.grandTotal || 0)}
            {@const remaining = Math.max(0, total - Number(p.paidAmount || 0))}
            <tr class="hover:bg-blue-50/40 transition-colors">
              <td class="py-3.5 px-4 font-mono font-bold text-slate-900">
                {p.invoiceNumber}
                {#if p.poNumber}
                  <div class="text-[10px] text-brand-blue font-sans font-semibold">{p.poNumber}</div>
                {/if}
              </td>
              <td class="py-3.5 px-4">
                <div class="font-bold text-slate-800">{p.supplierName}</div>
                <div class="text-[11px] text-slate-400">{p.branchName} • {p.itemsCount || 1} Item</div>
              </td>
              <td class="py-3.5 px-4 font-mono">
                <div class="font-medium text-slate-800 text-xs">{p.receiveDate || p.invoiceDate}</div>
                <div class="text-[10px] text-slate-400">Tempo: {p.dueDate}</div>
              </td>
              <td class="py-3.5 px-4">
                <div class="font-bold text-slate-800 flex items-center gap-1.5">
                  <User class="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
                  <span>{p.receivedByName || "Petugas Gudang"}</span>
                </div>
              </td>
              <td class="py-3.5 px-4 text-center">
                <span class="px-2 py-0.5 rounded-full text-[10px] font-bold {p.isPaidOff ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'}">
                  {p.isPaidOff ? "LUNAS" : "HUTANG"}
                </span>
              </td>
              <td class="py-3.5 px-4 text-right font-mono font-bold text-slate-900">
                {formatRupiah(total)}
              </td>
              <td class="py-3.5 px-4 text-right font-mono font-black {remaining > 0 ? 'text-brand-red-600' : 'text-emerald-600'}">
                {formatRupiah(remaining)}
              </td>
            </tr>
          {/each}
        {/if}
      {/snippet}
    </DataTable>

  <!-- TAB 2: SIPNAP KEMENKES -->
  {:else if activeTab === "sipnap"}
    <DataTable
      title="Mutasi Narkotika, Psikotropika, & Prekursor"
      subtitle="Kartu stok dan mutasi regulasi obat terkontrol pelaporan SIPNAP Kemenkes RI"
      searchPlaceholder="Cari nama obat, distributor PBF, atau nomor SP..."
      bind:searchValue={sipnapSearchQuery}
      totalCount={sortedSipnapRecords.length}
      currentPage={sipnapPage}
      totalPages={sipnapTotalPages}
      pageSize={PAGE_SIZE}
      onPageChange={(p) => (sipnapPage = p)}
      isLoading={isLoading}
      emptyText="Tidak ada data obat terkontrol (Narkotika/Psikotropika/Prekursor) pada periode ini."
      emptyIcon={ShieldAlert}
    >
      {#snippet titleContent()}
        <div class="flex items-center gap-2.5">
          <div class="w-9 h-9 rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center font-bold">
            <ShieldAlert class="w-5 h-5" />
          </div>
          <div>
            <h3 class="text-sm sm:text-base font-bold text-slate-900 tracking-tight flex items-center gap-2">
              <span>Mutasi SIPNAP</span>
              <span class="px-2 py-0.5 rounded-full text-xs font-bold bg-purple-50 text-purple-700 border border-purple-200/60">
                {sortedSipnapRecords.length} Obat
              </span>
            </h3>
            <p class="text-[11px] text-slate-500 font-medium">Kartu stok Narkotika, Psikotropika, & Prekursor</p>
          </div>
        </div>
      {/snippet}

      {#snippet filters()}
        <div class="w-44 shrink-0">
          <Select
            value={sipnapGroupFilter}
            onchange={(val) => {
              sipnapGroupFilter = val as typeof sipnapGroupFilter;
              sipnapPage = 1;
            }}
            options={[
              { value: "ALL", label: "Semua Golongan" },
              { value: "NARKOTIKA", label: "Narkotika" },
              { value: "PSIKOTROPIKA", label: "Psikotropika" },
              { value: "PREKURSOR", label: "Prekursor" }
            ]}
          />
        </div>
      {/snippet}

      {#snippet header()}
        <SortableTh key="drugName" label="Nama Obat" sortKey={sipnapSortKey} sortDirection={sipnapSortDirection} onsort={handleSipnapSort} />
        <SortableTh key="group" label="Golongan" sortKey={sipnapSortKey} sortDirection={sipnapSortDirection} onsort={handleSipnapSort} />
        <SortableTh key="initialStock" label="Awal" align="right" dataType="number" sortKey={sipnapSortKey} sortDirection={sipnapSortDirection} onsort={handleSipnapSort} />
        <SortableTh key="receivedQty" label="Masuk" align="right" dataType="number" sortKey={sipnapSortKey} sortDirection={sipnapSortDirection} onsort={handleSipnapSort} />
        <SortableTh key="supplier" label="Distributor" sortKey={sipnapSortKey} sortDirection={sipnapSortDirection} onsort={handleSipnapSort} />
        <SortableTh key="dispensedQty" label="Keluar" align="right" dataType="number" sortKey={sipnapSortKey} sortDirection={sipnapSortDirection} onsort={handleSipnapSort} />
        <SortableTh key="finalStock" label="Saldo" align="right" dataType="number" sortKey={sipnapSortKey} sortDirection={sipnapSortDirection} onsort={handleSipnapSort} />
        <SortableTh key="physicalStock" label="Fisik" align="center" dataType="number" sortKey={sipnapSortKey} sortDirection={sipnapSortDirection} onsort={handleSipnapSort} />
        <th class="py-3 px-4 text-center">Aksi</th>
      {/snippet}

      {#snippet rows()}
        {#if paginatedSipnapRecords.length === 0}
          <tr>
            <td colspan="9" class="text-center py-10 text-slate-400 text-xs">
              {#if isLoading}
                Sedang memuat data SIPNAP...
              {:else}
                Tidak ada data obat terkontrol (Narkotika/Psikotropika/Prekursor) pada periode ini.
              {/if}
            </td>
          </tr>
        {:else}
          {#each paginatedSipnapRecords as rec}
            {@const isBalanced =
              rec.initialStock + rec.receivedQty - rec.dispensedQty - rec.expiredOrDestroyedQty ===
                rec.finalStock && rec.finalStock === rec.physicalStock}
            <tr class="hover:bg-blue-50/40 transition-colors">
              <td class="py-3.5 px-4 font-bold text-slate-900">{rec.drugName}</td>
              <td class="py-3.5 px-4">
                <Badge
                  type={rec.group === "NARKOTIKA"
                    ? "NARKOTIKA"
                    : rec.group === "PSIKOTROPIKA"
                      ? "PSIKOTROPIKA"
                      : "WARNING"}
                  label={rec.group}
                />
              </td>
              <td class="py-3.5 px-4 text-right font-mono font-semibold">{rec.initialStock}</td>
              <td class="py-3.5 px-4 text-right font-mono font-bold text-emerald-600">
                +{rec.receivedQty}
              </td>
              <td class="py-3.5 px-4">
                <div class="font-bold text-slate-700 text-xs">{rec.supplier}</div>
                <div class="font-mono text-[10px] text-brand-blue">{rec.spRef}</div>
              </td>
              <td class="py-3.5 px-4 text-right font-mono font-bold text-brand-red-600">
                -{rec.dispensedQty}
                <div class="text-[10px] font-sans font-normal text-slate-400">
                  {rec.recipeCount} Lembar Resep
                </div>
              </td>
              <td class="py-3.5 px-4 text-right font-mono font-black text-brand-blue">
                {rec.finalStock} {rec.unit}
              </td>
              <td class="py-3.5 px-4 text-center">
                {#if isBalanced}
                  <Badge type="SUCCESS" label="KLOP" />
                {:else}
                  <Badge type="DANGER" label="SELISIH" />
                {/if}
              </td>
              <td class="py-3.5 px-4 text-center">
                <button
                  type="button"
                  onclick={() => {
                    selectedSipnapRow = rec;
                    isSipnapDetailModalOpen = true;
                  }}
                  class="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-600 hover:text-brand-blue"
                  title="Detail Audit Kartu Stok SIPNAP"
                >
                  <Eye class="w-3.5 h-3.5" />
                </button>
              </td>
            </tr>
          {/each}
        {/if}
      {/snippet}
    </DataTable>

  <!-- TAB 3: PARETO ABC -->
  {:else if activeTab === "pareto"}
    <DataTable
      title="Analisis Pareto (Investasi & Perputaran Stok)"
      subtitle="Kontribusi produk terhadap omzet (Kelas A 80%, B 15%, C 5%)"
      searchPlaceholder="Cari nama produk atau SKU..."
      bind:searchValue={paretoSearchQuery}
      totalCount={sortedParetoRecords.length}
      currentPage={paretoPage}
      totalPages={paretoTotalPages}
      pageSize={PAGE_SIZE}
      onPageChange={(p) => (paretoPage = p)}
      isLoading={isLoading}
      emptyText="Belum ada data perputaran produk untuk analisis Pareto pada periode ini."
      emptyIcon={PieChart}
    >
      {#snippet titleContent()}
        <div class="flex items-center gap-2.5">
          <div class="w-9 h-9 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center font-bold">
            <PieChart class="w-5 h-5" />
          </div>
          <div>
            <h3 class="text-sm sm:text-base font-bold text-slate-900 tracking-tight flex items-center gap-2">
              <span>Analisis Pareto (ABC)</span>
              <span class="px-2 py-0.5 rounded-full text-xs font-bold bg-amber-50 text-amber-700 border border-amber-200/60">
                {sortedParetoRecords.length} Item SKU
              </span>
            </h3>
            <p class="text-[11px] text-slate-500 font-medium">Klasifikasi kontribusi produk terhadap omzet</p>
          </div>
        </div>
      {/snippet}

      {#snippet filters()}
        <div class="w-44 shrink-0">
          <Select
            value={paretoClassFilter}
            onchange={(val) => {
              paretoClassFilter = val as typeof paretoClassFilter;
              paretoPage = 1;
            }}
            options={[
              { value: "ALL", label: "Semua Kelas" },
              { value: "A", label: "Kelas A (80% Omzet)" },
              { value: "B", label: "Kelas B (15% Omzet)" },
              { value: "C", label: "Kelas C (5% Omzet)" }
            ]}
          />
        </div>
      {/snippet}

      {#snippet header()}
        <SortableTh key="name" label="Produk" sortKey={paretoSortKey} sortDirection={paretoSortDirection} onsort={handleParetoSort} />
        <SortableTh key="category" label="Kelas" align="center" sortKey={paretoSortKey} sortDirection={paretoSortDirection} onsort={handleParetoSort} />
        <SortableTh key="unitsSold" label="Terjual" align="center" dataType="number" sortKey={paretoSortKey} sortDirection={paretoSortDirection} onsort={handleParetoSort} />
        <SortableTh key="totalRevenue" label="Omzet" align="right" dataType="currency" sortKey={paretoSortKey} sortDirection={paretoSortDirection} onsort={handleParetoSort} />
        <SortableTh key="cumulativeShare" label="Kumulatif" align="right" dataType="number" sortKey={paretoSortKey} sortDirection={paretoSortDirection} onsort={handleParetoSort} />
        <SortableTh key="grossMarginPercent" label="Margin" align="center" dataType="number" sortKey={paretoSortKey} sortDirection={paretoSortDirection} onsort={handleParetoSort} />
        <th class="py-3 px-4">Rekomendasi</th>
      {/snippet}

      {#snippet rows()}
        {#if paginatedParetoRecords.length === 0}
          <tr>
            <td colspan="7" class="text-center py-10 text-slate-400 text-xs">
              {#if isLoading}
                Sedang memuat data analisis Pareto...
              {:else}
                Belum ada data perputaran produk untuk analisis Pareto pada periode ini.
              {/if}
            </td>
          </tr>
        {:else}
          {#each paginatedParetoRecords as p}
            <tr class="hover:bg-blue-50/40 transition-colors">
              <td class="py-3.5 px-4 max-w-[200px]">
                <div class="font-bold text-slate-900">{p.name}</div>
                <div class="font-mono text-[10px] text-slate-400">SKU: {p.sku} • Sisa Stok: {p.currentStock}</div>
              </td>
              <td class="py-3.5 px-4 text-center">
                <span class="px-3 py-1 rounded-full text-xs font-black {p.category === 'A' ? 'bg-red-100 text-brand-red-700' : p.category === 'B' ? 'bg-amber-100 text-amber-700' : 'bg-slate-100 text-slate-600'}">
                  Kelas {p.category}
                </span>
              </td>
              <td class="py-3.5 px-4 text-center font-bold font-mono">
                {p.unitsSold} {p.unit}
              </td>
              <td class="py-3.5 px-4 text-right font-mono font-bold text-slate-900">
                {formatRupiah(p.totalRevenue)}
              </td>
              <td class="py-3.5 px-4 text-right font-mono">
                <div class="font-bold text-brand-blue">{p.revenueShare}%</div>
                <div class="text-[10px] text-slate-400">Kumulatif: {p.cumulativeShare}%</div>
              </td>
              <td class="py-3.5 px-4 text-center font-mono font-bold text-emerald-600">
                {p.grossMarginPercent}%
              </td>
              <td class="py-3.5 px-4 text-xs">
                {#if p.category === "A"}
                  <span class="text-brand-red-600 font-semibold">Wajib Buffer Stock Tinggi (Zero Stock-Out)</span>
                {:else if p.category === "B"}
                  <span class="text-amber-700 font-semibold">Order Berkala sesuai Reorder Point (ROP)</span>
                {:else}
                  <span class="text-slate-500">Order Just-In-Time (Cegah Dead Stock)</span>
                {/if}
              </td>
            </tr>
          {/each}
        {/if}
      {/snippet}
    </DataTable>
  {/if}
</div>

<!-- MODAL DETAIL AUDIT SIPNAP -->
{#if isSipnapDetailModalOpen && selectedSipnapRow}
  <div
    use:portal
    data-modal-overlay
    class="modal-overlay fixed inset-0 top-0 left-0 right-0 bottom-0 !m-0 !mt-0 !p-4 bg-[#0a192f]/50 backdrop-blur-md z-[100] flex items-center justify-center overflow-y-auto w-screen h-screen"
    onclick={(e) => {
      if (e.target === e.currentTarget) isSipnapDetailModalOpen = false;
    }}
    role="presentation"
  >
    <div class="bg-white/95 backdrop-blur-xl rounded-2xl max-w-md w-full p-6 shadow-2xl border border-white/80 space-y-4 animate-in fade-in zoom-in-95 duration-150 my-auto text-xs">
      <div class="flex items-center justify-between border-b border-slate-100 pb-3">
        <div>
          <div class="font-bold text-rose-600 text-[11px]">{selectedSipnapRow.group} • Periode {selectedSipnapRow.period}</div>
          <div class="font-bold text-slate-900 text-sm">{selectedSipnapRow.drugName}</div>
        </div>
        <button
          onclick={() => (isSipnapDetailModalOpen = false)}
          class="p-1 text-slate-400 hover:text-slate-600 rounded-lg"
          aria-label="Tutup"
        >
          <X class="w-5 h-5" />
        </button>
      </div>

      <div class="bg-slate-50 p-3.5 rounded-xl border border-slate-200 space-y-2">
        <div class="flex justify-between">
          <span class="text-slate-500">Saldo Awal Bulan:</span>
          <strong class="font-mono">{selectedSipnapRow.initialStock} {selectedSipnapRow.unit}</strong>
        </div>
        <div class="flex justify-between text-emerald-700">
          <span>Pemasukan PBF ({selectedSipnapRow.spRef}):</span>
          <strong class="font-mono">+{selectedSipnapRow.receivedQty} {selectedSipnapRow.unit}</strong>
        </div>
        <div class="flex justify-between text-brand-red-600">
          <span>Penyerahan Resep ({selectedSipnapRow.recipeCount} Resep):</span>
          <strong class="font-mono">-{selectedSipnapRow.dispensedQty} {selectedSipnapRow.unit}</strong>
        </div>
        <div class="flex justify-between">
          <span class="text-slate-500">Pemusnahan / Kadaluarsa (BAP):</span>
          <strong class="font-mono">{selectedSipnapRow.expiredOrDestroyedQty} {selectedSipnapRow.unit}</strong>
        </div>
        <div class="pt-2 border-t border-slate-200 flex justify-between font-bold text-sm">
          <span>Saldo Akhir Buku = Fisik Lemari:</span>
          <span class="font-mono text-brand-blue">{selectedSipnapRow.finalStock} {selectedSipnapRow.unit}</span>
        </div>
      </div>

      <div class="text-[11px] text-slate-500">
        Diverifikasi oleh Apoteker PJ: <strong>{selectedSipnapRow.verifiedBy}</strong>
      </div>

      <div class="border-t border-slate-100 pt-3 flex justify-end">
        <button
          type="button"
          onclick={() => (isSipnapDetailModalOpen = false)}
          class="px-4 py-1.5 rounded-xl bg-brand-blue-700 text-white font-bold"
        >
          Tutup
        </button>
      </div>
    </div>
  </div>
{/if}

<!-- MODAL PRATINJAU CETAK LAPORAN RESMI (FULL A4 LANDSCAPE) -->
{#if isPrintModalOpen}
  <div
    use:portal
    data-modal-overlay
    class="modal-overlay print-active-sheet fixed inset-0 top-0 left-0 right-0 bottom-0 !m-0 !mt-0 !p-4 sm:!p-6 bg-[#0a192f]/50 backdrop-blur-md z-[100] flex items-center justify-center overflow-y-auto w-screen h-screen"
    onclick={(e) => {
      if (e.target === e.currentTarget) isPrintModalOpen = false;
    }}
    role="presentation"
  >
    <div class="bg-white rounded-2xl max-w-5xl w-full p-6 sm:p-8 shadow-2xl border border-slate-200 space-y-4 my-auto text-xs max-h-[92vh] overflow-y-auto scrollbar-minimalist print-sheet-card">
      <!-- KOP APOTEK RESMI (DINAMIS PER CABANG) -->
      <div class="border-b-2 border-slate-900 pb-3 text-center space-y-0.5">
        <div class="font-black text-base uppercase tracking-wider text-slate-900">
          {selectedBranchId !== "ALL" && activeReportBranch?.name ? activeReportBranch.name : tenantStore.current.name}
        </div>
        <div class="text-[11px] text-slate-600">
          SIA: {activeReportBranch?.siaNumber || activeReportBranch?.sia || tenantStore.current.siaNumber || "-"}
          &bull; {activeReportBranch?.address || (tenantStore.current.city ? `${tenantStore.current.address}, ${tenantStore.current.city}` : tenantStore.current.address)}
          &bull; Telp: {activeReportBranch?.phone || tenantStore.current.phone || "-"}
        </div>
        <div class="text-[10px] text-slate-500 font-mono">
          {#if activeReportBranch?.npwp}NPWP: {activeReportBranch.npwp} &bull; {/if}Email: {tenantStore.current.email} &bull; Sistem Informasi Manajemen Farmasi Terpadu
        </div>
      </div>

      <!-- JUDUL LAPORAN & METADATA -->
      <div class="flex flex-col sm:flex-row sm:items-end justify-between border-b border-slate-200 pb-2 gap-2">
        <div>
          <div class="text-[10px] font-bold tracking-widest uppercase text-brand-blue">DOKUMEN LAPORAN RESMI</div>
          <h2 class="text-sm sm:text-base font-black text-slate-900 uppercase">
            {#if activeTab === "sipnap"}
              Laporan Mutasi Narkotika, Psikotropika, & Prekursor (SIPNAP Kemenkes)
            {:else if activeTab === "pareto"}
              Laporan Analisis Pareto Inventori ABC (Evaluasi Nilai Omzet & Stok)
            {:else if activeTab === "pembelian"}
              Laporan Pengadaan & Pembelian Faktur Distributor PBF
            {:else if salesViewMode === "detail"}
              Laporan Rincian Faktur Penjualan Per Petugas Kasir
            {:else}
              Laporan Rekapitulasi Penjualan, HPP, & Laba Kotor Shift Kasir
            {/if}
          </h2>
        </div>
        <div class="text-left sm:text-right text-[11px] text-slate-600 shrink-0 font-medium">
          <div><span class="text-slate-400">Periode:</span> <strong class="text-slate-900">{selectedPeriodLabel}</strong></div>
          <div><span class="text-slate-400">Cabang:</span> <strong class="text-slate-900">{selectedBranchId === "ALL" ? "Semua Cabang (Konsolidasi)" : (branches.find((b) => b.id === selectedBranchId)?.name || "Cabang Terpilih")}</strong></div>
          <div class="text-[10px] text-slate-400">Dicetak: {new Date().toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" })}</div>
        </div>
      </div>

      <!-- RINGKASAN EKSEKUTIF -->
      {#if activeTab === "pembelian"}
        <div class="grid grid-cols-2 sm:grid-cols-4 gap-2 bg-slate-50 p-3 rounded-xl border border-slate-200 text-[11px]">
          <div>
            <span class="text-slate-500 block text-[10px]">Total Nilai Pembelian</span>
            <strong class="font-mono text-slate-900 text-xs">{formatRupiah(totalPurchasesAmount)}</strong>
          </div>
          <div>
            <span class="text-slate-500 block text-[10px]">Sudah Dibayar</span>
            <strong class="font-mono text-emerald-700 text-xs">{formatRupiah(totalPurchasesPaid)}</strong>
          </div>
          <div>
            <span class="text-slate-500 block text-[10px]">Sisa Hutang PBF</span>
            <strong class="font-mono text-rose-700 text-xs">{formatRupiah(totalPurchasesDebt)}</strong>
          </div>
          <div>
            <span class="text-slate-500 block text-[10px]">Total Faktur PBF</span>
            <strong class="font-mono text-slate-900 text-xs">{filteredPurchaseRecords.length} Faktur</strong>
          </div>
        </div>
      {:else}
        <div class="grid grid-cols-2 sm:grid-cols-4 gap-2 bg-slate-50 p-3 rounded-xl border border-slate-200 text-[11px]">
          <div>
            <span class="text-slate-500 block text-[10px]">Total Omzet Bruto</span>
            <strong class="font-mono text-slate-900 text-xs">
              {salesViewMode === "detail" && activeTab === "penjualan"
                ? formatRupiah(filteredDetailSales.reduce((sum, t) => sum + Number(t.grandTotal || 0), 0))
                : formatRupiah(totalGrossSales)}
            </strong>
          </div>
          {#if canFinancialReport}
            <div>
              <span class="text-slate-500 block text-[10px]">Total HPP / Modal</span>
              <strong class="font-mono text-slate-700 text-xs">{formatRupiah(totalGrossSales - totalGrossProfit)}</strong>
            </div>
            <div>
              <span class="text-slate-500 block text-[10px]">Laba Kotor (Margin)</span>
              <strong class="font-mono text-emerald-700 text-xs">{formatRupiah(totalGrossProfit)} ({averageMarginPercent}%)</strong>
            </div>
          {:else}
            <div>
              <span class="text-slate-500 block text-[10px]">Modal & Laba Kotor</span>
              <strong class="font-mono text-slate-400 text-xs">Akses Terbatas</strong>
            </div>
            <div>
              <span class="text-slate-500 block text-[10px]">Margin Finansial</span>
              <strong class="font-mono text-slate-400 text-xs">Khusus Owner/Finance</strong>
            </div>
          {/if}
          <div>
            <span class="text-slate-500 block text-[10px]">Total Data Terfilter</span>
            <strong class="font-mono text-slate-900 text-xs">
              {#if activeTab === "sipnap"}
                {filteredSipnapRecords.length} Item SIPNAP
              {:else if activeTab === "pareto"}
                {filteredParetoRecords.length} SKU Analisis
              {:else if salesViewMode === "detail"}
                {filteredDetailSales.length} Nota Transaksi
              {:else}
                {filteredSalesRecords.length} Record Shift ({filteredSalesRecords.reduce((a, b) => a + b.trxCount, 0)} Trx)
              {/if}
            </strong>
          </div>
        </div>
      {/if}

      <!-- TABEL DATA LENGKAP LAPORAN (PRINTABLE FULL TABLE) -->
      <div class="border border-slate-200 rounded-xl overflow-hidden">
        <table class="w-full text-left border-collapse text-[11px]">
          {#if activeTab === "penjualan"}
            {#if salesViewMode === "detail"}
              <thead class="bg-slate-100 border-b border-slate-200 text-slate-700 font-bold">
                <tr>
                  <th class="py-2 px-2.5 text-center w-8">No</th>
                  <th class="py-2 px-2.5">No. Faktur</th>
                  <th class="py-2 px-2.5">Waktu Transaksi</th>
                  <th class="py-2 px-2.5">Kasir / Petugas Input</th>
                  <th class="py-2 px-2.5">Pelanggan / Pasien</th>
                  <th class="py-2 px-2.5 text-center">Metode</th>
                  <th class="py-2 px-2.5 text-center">Status</th>
                  <th class="py-2 px-2.5 text-right">Nilai Transaksi</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-100">
                {#if filteredDetailSales.length === 0}
                  <tr>
                    <td colspan="8" class="text-center py-6 text-slate-400">Tidak ada rincian transaksi penjualan untuk filter ini.</td>
                  </tr>
                {:else}
                  {#each filteredDetailSales as trx, idx}
                    <tr class="hover:bg-slate-50/50">
                      <td class="py-1.5 px-2.5 text-center text-slate-400 font-mono">{idx + 1}</td>
                      <td class="py-1.5 px-2.5 font-mono font-bold text-slate-900">{trx.invoiceNo}</td>
                      <td class="py-1.5 px-2.5 font-mono text-[10px]">
                        <div>{trx.createdAt ? new Date(trx.createdAt).toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' }) : '-'}</div>
                        <div class="text-slate-400">{trx.createdAt ? new Date(trx.createdAt).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) : ''}</div>
                      </td>
                      <td class="py-1.5 px-2.5">
                        <div class="font-bold text-slate-800 flex items-center gap-1.5">
                          <User class="w-3 h-3 text-slate-400 flex-shrink-0" />
                          <span>{trx.cashierName || 'Kasir'}</span>
                        </div>
                        <div class="text-[10px] text-slate-400">{trx.branchName}</div>
                      </td>
                      <td class="py-1.5 px-2.5">
                        <div class="font-bold text-slate-800">{trx.customerName || 'Pelanggan Umum'}</div>
                        <div class="text-[10px] text-slate-400">{trx.isPrescription ? 'Resep Dokter' : 'Non-Resep / OTC'}</div>
                      </td>
                      <td class="py-1.5 px-2.5 text-center">
                        <span class="px-1.5 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-700">
                          {trx.paymentMethod || 'TUNAI'}
                        </span>
                      </td>
                      <td class="py-1.5 px-2.5 text-center">
                        <span class="px-1.5 py-0.5 rounded text-[10px] font-bold {trx.status === 'COMPLETED' ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'}">
                          {trx.status || 'COMPLETED'}
                        </span>
                      </td>
                      <td class="py-1.5 px-2.5 text-right font-mono font-bold text-slate-900">
                        {formatRupiah(trx.grandTotal)}
                      </td>
                    </tr>
                  {/each}
                {/if}
              </tbody>
              <tfoot class="bg-slate-100 font-bold border-t-2 border-slate-300 text-slate-900">
                <tr>
                  <td colspan="4" class="py-2 px-2.5 text-right">TOTAL KESELURUHAN:</td>
                  <td colspan="3" class="py-2 px-2.5 text-left font-mono">{filteredDetailSales.length} Transaksi Penjualan</td>
                  <td class="py-2 px-2.5 text-right font-mono text-brand-blue">
                    {formatRupiah(filteredDetailSales.reduce((sum, t) => sum + Number(t.grandTotal || 0), 0))}
                  </td>
                </tr>
              </tfoot>
            {:else}
              <thead class="bg-slate-100 border-b border-slate-200 text-slate-700 font-bold">
                <tr>
                  <th class="py-2 px-2.5 text-center w-8">No</th>
                  <th class="py-2 px-2.5">Tanggal & Shift</th>
                  <th class="py-2 px-2.5">Kasir & Cabang</th>
                  <th class="py-2 px-2.5 text-center">Metode</th>
                  <th class="py-2 px-2.5 text-center">Trx</th>
                  <th class="py-2 px-2.5 text-right">Omzet Bruto</th>
                  {#if canFinancialReport}
                    <th class="py-2 px-2.5 text-right">HPP (Modal)</th>
                    <th class="py-2 px-2.5 text-right">Laba Kotor</th>
                  {/if}
                  <th class="py-2 px-2.5 text-center">Selisih Kas</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-100">
                {#if filteredSalesRecords.length === 0}
                  <tr>
                    <td colspan={canFinancialReport ? 9 : 7} class="text-center py-6 text-slate-400">Tidak ada data shift kasir untuk filter ini.</td>
                  </tr>
                {:else}
                  {#each filteredSalesRecords as r, idx}
                    {@const marginPct = calculateGrossMarginPercent(r.grossSales, r.grossProfit).toFixed(1)}
                    <tr class="hover:bg-slate-50/50">
                      <td class="py-1.5 px-2.5 text-center text-slate-400 font-mono">{idx + 1}</td>
                      <td class="py-1.5 px-2.5">
                        <div class="font-mono font-bold text-slate-900">{r.date}</div>
                        <div class="text-[10px] text-slate-500">{r.shiftName}</div>
                      </td>
                      <td class="py-1.5 px-2.5">
                        <div class="font-bold text-slate-800 flex items-center gap-1.5">
                          <User class="w-3 h-3 text-slate-400 flex-shrink-0" />
                          <span>{r.cashierName}</span>
                        </div>
                        <div class="text-[10px] text-slate-400">{r.branchName}</div>
                      </td>
                      <td class="py-1.5 px-2.5 text-center font-bold text-[10px]">
                        <span class="px-1.5 py-0.5 rounded {r.paymentChannel === 'RESEP' ? 'bg-purple-100 text-purple-800' : r.paymentChannel === 'NON_CASH' ? 'bg-emerald-100 text-emerald-800' : 'bg-blue-100 text-blue-800'}">
                          {r.paymentChannel}
                        </span>
                      </td>
                      <td class="py-1.5 px-2.5 text-center font-mono font-bold">{r.trxCount}</td>
                      <td class="py-1.5 px-2.5 text-right font-mono font-bold text-slate-900">{formatRupiah(r.grossSales)}</td>
                      {#if canFinancialReport}
                        <td class="py-1.5 px-2.5 text-right font-mono text-slate-600">{formatRupiah(r.cogsHpp)}</td>
                        <td class="py-1.5 px-2.5 text-right font-mono font-bold text-emerald-700">
                          {formatRupiah(r.grossProfit)}
                          <span class="text-[9px] font-normal text-slate-400 block">({marginPct}%)</span>
                        </td>
                      {/if}
                      <td class="py-1.5 px-2.5 text-center font-mono">
                        {#if r.cashVariance === 0}
                          <span class="text-emerald-600 font-bold text-[10px]">KLOP</span>
                        {:else}
                          <span class="text-rose-600 font-bold text-[10px]">{formatRupiah(r.cashVariance)}</span>
                        {/if}
                      </td>
                    </tr>
                  {/each}
                {/if}
              </tbody>
              <tfoot class="bg-slate-100 font-bold border-t-2 border-slate-300 text-slate-900">
                <tr>
                  <td colspan="4" class="py-2 px-2.5 text-right">TOTAL KESELURUHAN:</td>
                  <td class="py-2 px-2.5 text-center font-mono">{filteredSalesRecords.reduce((a, b) => a + b.trxCount, 0)}</td>
                  <td class="py-2 px-2.5 text-right font-mono">{formatRupiah(totalGrossSales)}</td>
                  {#if canFinancialReport}
                    <td class="py-2 px-2.5 text-right font-mono text-slate-700">{formatRupiah(totalGrossSales - totalGrossProfit)}</td>
                    <td class="py-2 px-2.5 text-right font-mono text-emerald-700">{formatRupiah(totalGrossProfit)}</td>
                  {/if}
                  <td class="py-2 px-2.5 text-center font-mono text-[10px] text-slate-600">Audit Klop</td>
                </tr>
              </tfoot>
            {/if}
          {:else if activeTab === "pembelian"}
            <thead class="bg-slate-100 border-b border-slate-200 text-slate-700 font-bold">
              <tr>
                <th class="py-2 px-2.5 text-center w-8">No</th>
                <th class="py-2 px-2.5">No. Faktur & PO</th>
                <th class="py-2 px-2.5">Distributor PBF & Cabang</th>
                <th class="py-2 px-2.5">Tgl Terima & Tempo</th>
                <th class="py-2 px-2.5">Petugas Penerima / Input</th>
                <th class="py-2 px-2.5 text-center">Status</th>
                <th class="py-2 px-2.5 text-right">Total Nilai</th>
                <th class="py-2 px-2.5 text-right">Sisa Hutang</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100">
              {#if filteredPurchaseRecords.length === 0}
                <tr>
                  <td colspan="8" class="text-center py-6 text-slate-400">Tidak ada data faktur pembelian untuk filter ini.</td>
                </tr>
              {:else}
                {#each filteredPurchaseRecords as p, idx}
                  {@const total = Number(p.totalAmount || p.grandTotal || 0)}
                  {@const remaining = Math.max(0, total - Number(p.paidAmount || 0))}
                  <tr class="hover:bg-slate-50/50">
                    <td class="py-1.5 px-2.5 text-center text-slate-400 font-mono">{idx + 1}</td>
                    <td class="py-1.5 px-2.5 font-mono font-bold text-slate-900">
                      {p.invoiceNumber}
                      {#if p.poNumber}
                        <div class="text-[10px] text-brand-blue font-sans font-semibold">{p.poNumber}</div>
                      {/if}
                    </td>
                    <td class="py-1.5 px-2.5">
                      <div class="font-bold text-slate-800">{p.supplierName}</div>
                      <div class="text-[10px] text-slate-400">{p.branchName} • {p.itemsCount || 1} Item</div>
                    </td>
                    <td class="py-1.5 px-2.5 font-mono text-[10px]">
                      <div class="font-medium text-slate-800">{p.receiveDate || p.invoiceDate}</div>
                      <div class="text-slate-400">Tempo: {p.dueDate}</div>
                    </td>
                    <td class="py-1.5 px-2.5">
                      <div class="font-bold text-slate-800 flex items-center gap-1.5">
                        <User class="w-3 h-3 text-slate-400 flex-shrink-0" />
                        <span>{p.receivedByName || "Petugas Gudang"}</span>
                      </div>
                    </td>
                    <td class="py-1.5 px-2.5 text-center">
                      <span class="px-1.5 py-0.5 rounded text-[10px] font-bold {p.isPaidOff ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'}">
                        {p.isPaidOff ? "LUNAS" : "HUTANG"}
                      </span>
                    </td>
                    <td class="py-1.5 px-2.5 text-right font-mono font-bold text-slate-900">
                      {formatRupiah(total)}
                    </td>
                    <td class="py-1.5 px-2.5 text-right font-mono font-bold {remaining > 0 ? 'text-rose-600' : 'text-emerald-600'}">
                      {formatRupiah(remaining)}
                    </td>
                  </tr>
                {/each}
              {/if}
            </tbody>
            <tfoot class="bg-slate-100 font-bold border-t-2 border-slate-300 text-slate-900">
              <tr>
                <td colspan="4" class="py-2 px-2.5 text-right">TOTAL PEMBELIAN:</td>
                <td colspan="2" class="py-2 px-2.5 text-left font-mono">{filteredPurchaseRecords.length} Faktur PBF</td>
                <td class="py-2 px-2.5 text-right font-mono text-brand-blue">{formatRupiah(totalPurchasesAmount)}</td>
                <td class="py-2 px-2.5 text-right font-mono text-rose-600">{formatRupiah(totalPurchasesDebt)}</td>
              </tr>
            </tfoot>
          {:else if activeTab === "sipnap"}
            <thead class="bg-slate-100 border-b border-slate-200 text-slate-700 font-bold">
              <tr>
                <th class="py-2 px-2.5 text-center w-8">No</th>
                <th class="py-2 px-2.5">Nama Obat & Sediaan</th>
                <th class="py-2 px-2.5 text-center">Golongan</th>
                <th class="py-2 px-2.5 text-right">Saldo Awal</th>
                <th class="py-2 px-2.5 text-right">Pemasukan PBF</th>
                <th class="py-2 px-2.5">Distributor & No. SP</th>
                <th class="py-2 px-2.5 text-right">Pengeluaran Resep</th>
                <th class="py-2 px-2.5 text-right">Saldo Akhir</th>
                <th class="py-2 px-2.5 text-center">Audit Fisik</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100">
              {#if filteredSipnapRecords.length === 0}
                <tr>
                  <td colspan="9" class="text-center py-6 text-slate-400">Tidak ada data SIPNAP untuk filter ini.</td>
                </tr>
              {:else}
                {#each filteredSipnapRecords as r, idx}
                  <tr class="hover:bg-slate-50/50">
                    <td class="py-1.5 px-2.5 text-center text-slate-400 font-mono">{idx + 1}</td>
                    <td class="py-1.5 px-2.5 font-bold text-slate-900">{r.drugName}</td>
                    <td class="py-1.5 px-2.5 text-center">
                      <span class="px-1.5 py-0.5 rounded text-[10px] font-bold {r.group === 'NARKOTIKA' ? 'bg-red-100 text-red-700' : r.group === 'PSIKOTROPIKA' ? 'bg-purple-100 text-purple-700' : 'bg-amber-100 text-amber-700'}">
                        {r.group}
                      </span>
                    </td>
                    <td class="py-1.5 px-2.5 text-right font-mono">{r.initialStock} {r.unit}</td>
                    <td class="py-1.5 px-2.5 text-right font-mono font-bold text-blue-700">+{r.receivedQty} {r.unit}</td>
                    <td class="py-1.5 px-2.5 text-[10px]">
                      <div class="font-bold text-slate-800">{r.supplier}</div>
                      <div class="text-slate-500 font-mono">{r.spRef}</div>
                    </td>
                    <td class="py-1.5 px-2.5 text-right font-mono font-bold text-rose-700">-{r.dispensedQty} {r.unit}</td>
                    <td class="py-1.5 px-2.5 text-right font-mono font-bold text-slate-900">{r.finalStock} {r.unit}</td>
                    <td class="py-1.5 px-2.5 text-center font-bold text-[10px]">
                      {#if r.physicalStock === r.finalStock}
                        <span class="text-emerald-700">SESUAI ({r.physicalStock})</span>
                      {:else}
                        <span class="text-rose-700">SELISIH ({r.physicalStock - r.finalStock})</span>
                      {/if}
                    </td>
                  </tr>
                {/each}
              {/if}
            </tbody>
            <tfoot class="bg-slate-100 font-bold border-t-2 border-slate-300 text-slate-900">
              <tr>
                <td colspan="7" class="py-2 px-2.5 text-right">TOTAL REGISTER SIPNAP TERAUDIT:</td>
                <td colspan="2" class="py-2 px-2.5 font-mono text-brand-blue">{filteredSipnapRecords.length} Item Obat Terverifikasi</td>
              </tr>
            </tfoot>
          {:else if activeTab === "pareto"}
            <thead class="bg-slate-100 border-b border-slate-200 text-slate-700 font-bold">
              <tr>
                <th class="py-2 px-2.5 text-center w-12">Rank</th>
                <th class="py-2 px-2.5">Nama Produk & SKU</th>
                <th class="py-2 px-2.5 text-center">Kelas ABC</th>
                <th class="py-2 px-2.5 text-right">Qty Terjual</th>
                <th class="py-2 px-2.5 text-right">Nilai Omzet (Revenue)</th>
                <th class="py-2 px-2.5 text-right">Kontribusi</th>
                <th class="py-2 px-2.5 text-right">Kumulatif %</th>
                <th class="py-2 px-2.5 text-right">Stok Saat Ini</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100">
              {#if filteredParetoRecords.length === 0}
                <tr>
                  <td colspan="8" class="text-center py-6 text-slate-400">Tidak ada data analisis Pareto untuk filter ini.</td>
                </tr>
              {:else}
                {#each filteredParetoRecords as r, idx}
                  <tr class="hover:bg-slate-50/50">
                    <td class="py-1.5 px-2.5 text-center font-mono font-bold text-slate-600">#{idx + 1}</td>
                    <td class="py-1.5 px-2.5">
                      <div class="font-bold text-slate-900">{r.name}</div>
                      <div class="text-[10px] text-slate-400 font-mono">SKU: {r.sku}</div>
                    </td>
                    <td class="py-1.5 px-2.5 text-center">
                      <span class="px-2 py-0.5 rounded text-[10px] font-black {r.category === 'A' ? 'bg-red-100 text-red-700 border border-red-200' : r.category === 'B' ? 'bg-amber-100 text-amber-700 border border-amber-200' : 'bg-slate-100 text-slate-700 border border-slate-200'}">
                        KELAS {r.category}
                      </span>
                    </td>
                    <td class="py-1.5 px-2.5 text-right font-mono">{r.unitsSold} {r.unit}</td>
                    <td class="py-1.5 px-2.5 text-right font-mono font-bold text-slate-900">{formatRupiah(r.totalRevenue)}</td>
                    <td class="py-1.5 px-2.5 text-right font-mono">{r.revenueShare.toFixed(1)}%</td>
                    <td class="py-1.5 px-2.5 text-right font-mono font-bold text-blue-700">{r.cumulativeShare.toFixed(1)}%</td>
                    <td class="py-1.5 px-2.5 text-right font-mono font-bold">{r.currentStock} {r.unit}</td>
                  </tr>
                {/each}
              {/if}
            </tbody>
            <tfoot class="bg-slate-100 font-bold border-t-2 border-slate-300 text-slate-900">
              <tr>
                <td colspan="4" class="py-2 px-2.5 text-right">TOTAL NILAI OMZET ANALISIS:</td>
                <td class="py-2 px-2.5 text-right font-mono text-brand-blue">{formatRupiah(filteredParetoRecords.reduce((a, b) => a + b.totalRevenue, 0))}</td>
                <td colspan="3" class="py-2 px-2.5 text-right text-[10px] text-slate-500 font-normal">Kaidah 80/20: Kelas A penyumbang omzet vital</td>
              </tr>
            </tfoot>
          {/if}
        </table>
      </div>

      <!-- KETERANGAN KEPATUHAN & TANDA TANGAN APOTEKER -->
      <div class="grid grid-cols-2 gap-4 items-end pt-3 text-[11px] text-slate-600 print-avoid-break">
        <div class="space-y-1 border-l-2 border-slate-300 pl-3">
          <div class="font-bold text-slate-800">Catatan Pelaporan & Kepatuhan Farmasi:</div>
          <div class="text-[10px] text-slate-500 leading-relaxed">
            1. Dokumen ini sah dan diterbitkan secara digital oleh Sistem ERP & POS {tenantStore.current.name}.<br />
            2. Pelaporan Narkotika/Psikotropika mengacu pada Permenkes No. 3/2015 dan terintegrasi SIPNAP Kemenkes.<br />
            3. Berita acara fisik dan kartu stok manual tersimpan di lemari khusus berpintu ganda.
          </div>
        </div>
        <div class="text-right space-y-1">
          <div>{tenantStore.current.city}, {new Date().toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" })}</div>
          <div class="text-slate-500 text-[10px]">Apoteker Pengelola Apotek (APA),</div>
          <div class="h-14 flex items-center justify-end relative">
            {#if activeReportBranch?.signatureUrl || tenantStore.current.signatureUrl}
              <img src={activeReportBranch?.signatureUrl || tenantStore.current.signatureUrl} alt="TTD APA" class="h-12 w-auto object-contain" />
            {/if}
            {#if activeReportBranch?.stampUrl || tenantStore.current.stampUrl}
              <img src={activeReportBranch?.stampUrl || tenantStore.current.stampUrl} alt="Stempel Apotek" class="h-12 w-auto object-contain -ml-6 opacity-85" />
            {/if}
            {#if !(activeReportBranch?.signatureUrl || tenantStore.current.signatureUrl) && !(activeReportBranch?.stampUrl || tenantStore.current.stampUrl)}
              <span class="text-[9px] text-slate-400 italic">(Tanda Tangan & Cap Apotek)</span>
            {/if}
          </div>
          <div class="font-bold text-slate-900 underline">{reportBranchPharmacist}</div>
          <div class="text-[10px] text-slate-500 font-mono">SIPA: {reportBranchSipa}</div>
        </div>
      </div>

      <!-- TOMBOL AKSI MODAL (DISEMBUNYIKAN SAAT CETAK) -->
      <div class="border-t border-slate-100 pt-3 flex justify-end gap-2 no-print">
        <button
          type="button"
          onclick={() => (isPrintModalOpen = false)}
          class="px-3.5 py-1.5 rounded-xl border border-slate-200 text-slate-600 font-bold hover:bg-slate-50 text-xs transition-colors"
        >
          Tutup
        </button>
        <button
          type="button"
          onclick={() => {
            window.print();
          }}
          class="px-4 py-1.5 rounded-xl bg-brand-blue-700 hover:bg-brand-blue-800 text-white font-bold inline-flex items-center gap-1.5 text-xs shadow-sm transition-colors"
        >
          <Printer class="w-3.5 h-3.5" />
          <span>Cetak Dokumen Resmi (A4 Landscape)</span>
        </button>
      </div>
    </div>
  </div>
{/if}
