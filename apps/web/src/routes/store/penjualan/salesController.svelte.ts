import { goto } from "$app/navigation";
import { api } from "$lib/services/api";
import { alertStore } from "$lib/stores/alertStore.svelte";
import { authStore } from "$lib/stores/authStore.svelte";
import { networkStore } from "$lib/stores/networkStore.svelte";
import { loadReadSnapshot, saveReadSnapshot } from "$lib/stores/readSnapshotCache";
import { compareTableValues, type SortDirection, type SortState } from "$lib/components/ui/DataTable.types";
import {
  mapSaleToThermalReceipt,
  triggerThermalPrint,
  type ThermalReceiptData
} from "$lib/components/ui/ThermalReceiptSheet.svelte";
import type { SalesTabType, UnifiedHeldCart, VoidedItemAuditRecord, SalesSummary } from "./types";
import { buildUnifiedHeldList, buildVoidedItems, mapPendingSaleToSalesRow } from "./auditHelpers";

function parseDateSafe(value?: string | Date | null): Date | null {
  if (!value) return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  const trimmed = String(value).trim();
  if (!trimmed) return null;
  const ymdMatch = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?$/);
  if (ymdMatch) {
    const [, y, m, d, hh = "0", mm = "0", ss = "0"] = ymdMatch;
    return new Date(Number(y), Number(m) - 1, Number(d), Number(hh), Number(mm), Number(ss));
  }
  const parsed = new Date(trimmed);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function isSameLocalDay(date: Date | null, ref: Date): boolean {
  if (!date) return false;
  return (
    date.getFullYear() === ref.getFullYear() &&
    date.getMonth() === ref.getMonth() &&
    date.getDate() === ref.getDate()
  );
}

function isSameLocalMonth(date: Date | null, ref: Date): boolean {
  if (!date) return false;
  return (
    date.getFullYear() === ref.getFullYear() &&
    date.getMonth() === ref.getMonth()
  );
}

export class SalesState {
  // Branch & Access
  canSelectBranch = $derived(authStore.canSelectBranch);
  canVoidSale = $derived(authStore.can("sales:void"));
  canRefund = $derived(authStore.can("sales:refund") || authStore.can("returns:customer:process"));
  isCashier = $derived(authStore.user?.role === "CASHIER");

  branches = $state<any[]>([]);
  selectedBranchId = $state<string>(authStore.getInitialBranchId({ allowAll: true, fallback: "ALL" }));

  // Core Data
  sales = $state<any[]>([]);
  isLoading = $state(false);
  summary = $state<SalesSummary>({
    totalSalesToday: 0,
    transactionsToday: 0,
    totalPrescriptions: 0,
    unpaidReceivables: 0,
    totalSalesMonth: 0,
    averageBasketSize: 0,
    cashInDrawer: 0
  });

  // Filter & Navigation
  activeTab = $state<SalesTabType>("SEMUA");
  selectedTypeFilter = $state<string>("ALL");
  selectedPaymentFilter = $state<string>("ALL");
  searchQuery = $state("");

  // Pagination & Sorting
  currentPage = $state(1);
  pageSize = $state(15);
  sortKey = $state<string>("createdAt");
  sortDirection = $state<SortDirection>("desc");

  // Local Offline & Pending Sales
  localHeldCarts = $state<any[]>([]);
  localPendingSalesList = $state<any[]>([]);
  lastSnapshotAt = $state<string | null>(null);

  // Modals & Reprints
  selectedTransaction = $state<any | null>(null);
  isDetailModalOpen = $state(false);

  selectedHeldCart = $state<UnifiedHeldCart | null>(null);
  isHeldModalOpen = $state(false);

  isVoidModalOpen = $state(false);
  transactionToVoid = $state<any | null>(null);
  voidReason = $state("");
  isSubmittingVoid = $state(false);

  activeReprintReceipt = $state<ThermalReceiptData | null>(null);
  cleanupPrintListener: (() => void) | null = null;

  // Derived: Unified Held Carts & Voided Items
  unifiedHeldList = $derived(
    buildUnifiedHeldList(this.localHeldCarts, this.sales, this.selectedBranchId)
  );

  allVoidedItems = $derived(
    buildVoidedItems(this.sales, this.localPendingSalesList, this.localHeldCarts, this.selectedBranchId)
  );

  // Tab Counts
  activeSalesCount = $derived(
    this.sales.filter((s) => {
      if (this.selectedBranchId !== "ALL" && s.branchId && s.branchId !== this.selectedBranchId) return false;
      return s.status !== "VOID" && s.status !== "HOLD";
    }).length
  );

  voidedSalesCount = $derived(
    this.sales.filter((s) => {
      if (this.selectedBranchId !== "ALL" && s.branchId && s.branchId !== this.selectedBranchId) return false;
      return s.status === "VOID";
    }).length
  );

  // Derived: Filtered & Sorted Sales
  filteredSales = $derived(
    this.sales.filter((item) => {
      if (this.selectedBranchId !== "ALL" && item.branchId && item.branchId !== this.selectedBranchId) {
        return false;
      }
      if (this.activeTab === "VOID") {
        if (item.status !== "VOID") return false;
      } else if (this.activeTab === "HOLD" || this.activeTab === "VOID_ITEMS") {
        return false;
      } else {
        if (item.status === "HOLD") return false;
      }
      if (this.selectedTypeFilter !== "ALL" && item.transactionType !== this.selectedTypeFilter) {
        return false;
      }
      if (this.selectedPaymentFilter !== "ALL" && item.paymentMethod !== this.selectedPaymentFilter) {
        return false;
      }
      if (this.searchQuery.trim() !== "") {
        const query = this.searchQuery.toLowerCase();
        const matchesInvoice = (item.invoiceNo || item.invoiceNumber || "").toLowerCase().includes(query);
        const matchesCustomer = (item.customerName || "").toLowerCase().includes(query);
        const matchesPatient = item.patientName?.toLowerCase().includes(query) ?? false;
        const matchesCashier = (item.cashierName || "").toLowerCase().includes(query);
        const matchesBranch = (item.branchName || "").toLowerCase().includes(query);
        const matchesVoid = (item.voidReason || "").toLowerCase().includes(query);
        return matchesInvoice || matchesCustomer || matchesPatient || matchesCashier || matchesBranch || matchesVoid;
      }
      return true;
    })
  );

  sortedSales = $derived.by(() => {
    if (!this.sortKey || !this.sortDirection) return this.filteredSales;
    const copy = [...this.filteredSales];
    return copy.sort((a, b) => {
      let valA: any;
      let valB: any;
      let type: "string" | "number" | "date" = "string";

      switch (this.sortKey) {
        case "invoiceNo":
          valA = a.invoiceNo || a.invoiceNumber;
          valB = b.invoiceNo || b.invoiceNumber;
          break;
        case "createdAt":
          valA = a.createdAt;
          valB = b.createdAt;
          type = "date";
          break;
        case "customerName":
          valA = a.customerName;
          valB = b.customerName;
          break;
        case "transactionType":
          valA = a.transactionType;
          valB = b.transactionType;
          break;
        case "grandTotal":
          valA = Number(a.grandTotal || 0);
          valB = Number(b.grandTotal || 0);
          type = "number";
          break;
        case "paymentStatus":
          valA = a.paymentStatus;
          valB = b.paymentStatus;
          break;
        default:
          valA = a[this.sortKey];
          valB = b[this.sortKey];
      }
      return compareTableValues(valA, valB, this.sortDirection, type);
    });
  });

  totalPages = $derived(Math.max(1, Math.ceil(this.sortedSales.length / this.pageSize)));
  paginatedSales = $derived(
    this.sortedSales.slice((this.currentPage - 1) * this.pageSize, this.currentPage * this.pageSize)
  );
  totalFilteredNominal = $derived(
    this.filteredSales.reduce((acc, curr) => acc + (Number(curr.grandTotal) || 0), 0)
  );

  // Derived: Filtered & Paginated Voided Items
  filteredVoidedItems = $derived(
    this.allVoidedItems.filter((rec) => {
      if (this.searchQuery.trim() !== "") {
        const q = this.searchQuery.toLowerCase();
        return (
          rec.invoiceNo.toLowerCase().includes(q) ||
          rec.productName.toLowerCase().includes(q) ||
          rec.cashierName.toLowerCase().includes(q) ||
          rec.voidReason.toLowerCase().includes(q) ||
          rec.customerName.toLowerCase().includes(q)
        );
      }
      return true;
    })
  );
  totalVoidedItemsPages = $derived(Math.max(1, Math.ceil(this.filteredVoidedItems.length / this.pageSize)));
  paginatedVoidedItems = $derived(
    this.filteredVoidedItems.slice((this.currentPage - 1) * this.pageSize, this.currentPage * this.pageSize)
  );
  totalVoidedItemsLost = $derived(
    this.filteredVoidedItems.reduce((acc, c) => acc + c.lostSubtotal, 0)
  );

  // Derived: Filtered & Paginated Held List
  filteredHeldList = $derived(
    this.unifiedHeldList.filter((rec) => {
      if (this.searchQuery.trim() !== "") {
        const q = this.searchQuery.toLowerCase();
        return (
          rec.refNo.toLowerCase().includes(q) ||
          rec.patientName.toLowerCase().includes(q) ||
          rec.customerName.toLowerCase().includes(q)
        );
      }
      return true;
    })
  );
  totalHeldPages = $derived(Math.max(1, Math.ceil(this.filteredHeldList.length / this.pageSize)));
  paginatedHeldList = $derived(
    this.filteredHeldList.slice((this.currentPage - 1) * this.pageSize, this.currentPage * this.pageSize)
  );
  totalHeldNominal = $derived(
    this.filteredHeldList.reduce((acc, c) => acc + c.total, 0)
  );

  // Operations
  loadLocalHeldCarts() {
    if (typeof localStorage !== "undefined") {
      try {
        const raw = localStorage.getItem("apoteku_pos_held_carts");
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) {
            const valid = parsed.filter(
              (h: any) =>
                (Array.isArray(h.cart) && h.cart.length > 0) ||
                (Array.isArray(h.items) && h.items.length > 0)
            );
            this.localHeldCarts = valid;
            localStorage.setItem("apoteku_pos_held_carts", JSON.stringify(valid));
          }
        }
      } catch (_) {}
    }
  }

  async loadLocalPendingSales() {
    if (typeof window !== "undefined") {
      try {
        const { localDb } = await import("@apoteku/db/client-indexeddb");
        const list = await localDb.pendingSales.toArray();
        if (Array.isArray(list)) this.localPendingSalesList = list;
      } catch (err) {
        console.warn("[Penjualan] Gagal memuat pendingSales dari IndexedDB:", err);
      }
    }
  }

  async loadSalesData(branchId?: string) {
    this.isLoading = true;
    await this.loadLocalPendingSales().catch(() => {});
    if (!networkStore.effectiveOnline) {
      const targetBranch = branchId ?? this.selectedBranchId ?? (authStore.isAllBranches ? "ALL" : authStore.user?.branchId);
      const [localMappedRaw, snap] = await Promise.all([
        Promise.resolve(
          this.localPendingSalesList.map((s: any) =>
            mapPendingSaleToSalesRow(
              s,
              this.branches,
              authStore.user?.branchName || "Cabang Lokal",
              authStore.user?.fullName || "Kasir",
              targetBranch || ""
            )
          )
        ),
        loadReadSnapshot<any>(authStore.user?.tenantId, targetBranch || "ALL", "sales")
      ]);

      const pendingInvoices = new Set(localMappedRaw.map((x) => x.invoiceNo || x.invoiceNumber));
      const mergedSales = [
        ...localMappedRaw,
        ...snap.data.filter((s: any) => !pendingInvoices.has(s.invoiceNo || s.invoiceNumber))
      ].sort((a, b) =>
        String(b.transactionTime || b.createdAt || "").localeCompare(String(a.transactionTime || a.createdAt || ""))
      );

      this.lastSnapshotAt = snap.syncedAt;
      this.sales = mergedSales;
      const now = new Date();
      const validMerged = mergedSales.filter(
        (s) => s.status !== "VOID" && s.status !== "HOLD" && s.status !== "DRAFT"
      );
      const todaySales = validMerged.filter((s) =>
        isSameLocalDay(parseDateSafe(s.transactionTime || s.createdAt), now)
      );
      const totalToday = todaySales.reduce((acc, c) => acc + (Number(c.grandTotal) || 0), 0);
      this.summary = {
        totalSalesToday: totalToday,
        transactionsToday: todaySales.length,
        totalPrescriptions: todaySales.filter((s) => s.transactionType === "RESEP").length,
        unpaidReceivables: validMerged
          .filter((s) => s.paymentMethod === "TEMPO" || s.paymentStatus !== "PAID")
          .reduce((acc, c) => acc + Math.max(0, (Number(c.grandTotal) || 0) - (Number(c.paidAmount) || 0)), 0),
        totalSalesMonth: validMerged.reduce((acc, c) => acc + (Number(c.grandTotal) || 0), 0),
        averageBasketSize:
          validMerged.length > 0
            ? Math.round(validMerged.reduce((acc, c) => acc + (Number(c.grandTotal) || 0), 0) / validMerged.length)
            : 0,
        cashInDrawer: todaySales
          .filter((s) => s.paymentMethod === "CASH")
          .reduce((acc, c) => acc + Math.max(0, (Number(c.paidAmount) || 0) - (Number(c.changeAmount) || 0)), 0)
      };
      this.isLoading = false;
      return;
    }

    try {
      const targetBranch = branchId ?? this.selectedBranchId ?? (authStore.isAllBranches ? "ALL" : authStore.user?.branchId);
      const [res, cfRes] = await Promise.all([
        api.erp.getSales(250, targetBranch),
        api.finance.getCashflow(targetBranch).catch(() => null)
      ]);
      if (res?.success && Array.isArray(res.data)) {
        void saveReadSnapshot(authStore.user?.tenantId, targetBranch || "ALL", "sales", res.data, 250);
        this.lastSnapshotAt = new Date().toISOString();
      }
      if (res?.success && Array.isArray(res.data) && res.data.length > 0) {
        this.sales = res.data;

        const now = new Date();
        const validSales = this.sales.filter(
          (s) => s.status !== "VOID" && s.status !== "HOLD" && s.status !== "DRAFT"
        );
        const todaySales = validSales.filter((s) =>
          isSameLocalDay(parseDateSafe(s.transactionTime || s.createdAt), now)
        );
        const monthSales = validSales.filter((s) =>
          isSameLocalMonth(parseDateSafe(s.transactionTime || s.createdAt), now)
        );

        const totalRevToday = todaySales.reduce(
          (acc, cur) => acc + (Number(cur.grandTotal) || 0),
          0
        );
        const totalRevMonth = monthSales.reduce(
          (acc, cur) => acc + (Number(cur.grandTotal) || 0),
          0
        );
        const resepTodayCount = todaySales.filter(
          (s) => s.transactionType === "RESEP"
        ).length;
        const unpaidTempo = validSales
          .filter((s) => s.paymentMethod === "TEMPO" || s.paymentStatus !== "PAID")
          .reduce(
            (acc, cur) =>
              acc + Math.max(0, (Number(cur.grandTotal) || 0) - (Number(cur.paidAmount) || 0)),
            0
          );

        const netCashSalesToday = todaySales.reduce((acc, cur) => {
          if (cur.paymentMethod === "QRIS" || cur.paymentMethod === "TRANSFER" || cur.paymentMethod === "DEBIT") {
            return acc;
          }
          const paid = Number(cur.paidAmount) || 0;
          const change = Number(cur.changeAmount) || 0;
          return acc + Math.max(0, paid - change);
        }, 0);

        const realKasLaci =
          cfRes?.success && cfRes.data?.kasLaci !== undefined
            ? Number(cfRes.data.kasLaci)
            : netCashSalesToday;

        this.summary.totalSalesToday = totalRevToday;
        this.summary.transactionsToday = todaySales.length;
        this.summary.totalPrescriptions = resepTodayCount;
        this.summary.unpaidReceivables = unpaidTempo;
        this.summary.totalSalesMonth = totalRevMonth;
        this.summary.averageBasketSize =
          monthSales.length > 0 ? Math.round(totalRevMonth / monthSales.length) : 0;
        this.summary.cashInDrawer = realKasLaci;
      } else {
        this.sales = [];
        this.summary.totalSalesToday = 0;
        this.summary.transactionsToday = 0;
        this.summary.totalPrescriptions = 0;
        this.summary.unpaidReceivables = 0;
        this.summary.totalSalesMonth = 0;
        this.summary.averageBasketSize = 0;
        this.summary.cashInDrawer =
          cfRes?.success && cfRes.data?.kasLaci !== undefined
            ? Number(cfRes.data.kasLaci)
            : 0;
      }
    } catch (e) {
      console.warn("[Penjualan] Gagal memuat data penjualan dari API:", e);
      this.sales = [];
    } finally {
      this.isLoading = false;
    }
  }

  async init() {
    this.loadLocalHeldCarts();
    await this.loadLocalPendingSales();

    if (networkStore.effectiveOnline && networkStore.pendingCount > 0) {
      networkStore.syncPendingSales().then(async () => {
        await this.loadLocalPendingSales();
        await this.loadSalesData(this.selectedBranchId);
      }).catch(() => {});
    }

    if (!networkStore.effectiveOnline) {
      await this.loadSalesData(this.selectedBranchId);
      return;
    }

    try {
      const branchRes = await api.erp.getBranches().catch(() => null);
      const bList = branchRes?.data || (Array.isArray(branchRes) ? branchRes : []);
      if (bList.length > 0) {
        this.branches = bList;
        const resolved = authStore.resolveBranchSelection(bList, {
          allowAll: true,
          currentBranchId: this.selectedBranchId
        });
        this.selectedBranchId = resolved.branchId;
      }
      await this.loadSalesData(this.selectedBranchId);
    } catch (e) {
      console.error("[Penjualan] Error onMount:", e);
      await this.loadSalesData(this.selectedBranchId);
    }
  }

  handleSort(state: SortState) {
    this.sortKey = state.key;
    this.sortDirection = state.direction;
    this.currentPage = 1;
  }

  handleTabChange(tab: SalesTabType) {
    this.activeTab = tab;
    this.currentPage = 1;
  }

  openDetail(trx: any) {
    this.selectedTransaction = trx;
    this.isDetailModalOpen = true;
  }

  openHeldDetail(h: UnifiedHeldCart) {
    this.selectedHeldCart = h;
    this.isHeldModalOpen = true;
  }

  openVoidModal(trx: any) {
    if (!networkStore.effectiveOnline) {
      alertStore.toast("Void transaksi membutuhkan koneksi online", "warning");
      return;
    }
    this.transactionToVoid = trx;
    this.voidReason = "";
    this.isVoidModalOpen = true;
  }

  async handleConfirmVoid() {
    if (!this.transactionToVoid) return;
    if (!this.voidReason.trim()) {
      alertStore.toast("Alasan pembatalan (void) wajib diisi", "danger");
      return;
    }

    this.isSubmittingVoid = true;
    try {
      const res = await api.erp.voidSale(this.transactionToVoid.id, this.voidReason);
      if (res?.success) {
        alertStore.toast(res.message || "Nota penjualan berhasil dibatalkan (VOID)", "success");
        this.isVoidModalOpen = false;
        if (this.selectedTransaction?.id === this.transactionToVoid.id) {
          this.selectedTransaction = {
            ...this.selectedTransaction,
            status: "VOID",
            paymentStatus: "VOID",
            voidReason: this.voidReason,
            voidedAt: new Date().toISOString()
          };
        }
        await this.loadSalesData(this.selectedBranchId);
      } else {
        alertStore.toast(res?.error || "Gagal membatalkan nota", "danger");
      }
    } catch (e: any) {
      alertStore.toast(e.message || "Terjadi kesalahan sistem", "danger");
    } finally {
      this.isSubmittingVoid = false;
    }
  }

  async handleReprintThermal(trx: any) {
    if (!trx) return;
    this.cleanupPrintListener?.();
    const matchedBranch = this.branches.find(
      (b) => b.id === trx.branchId || (trx.branchName && b.name === trx.branchName)
    );
    this.activeReprintReceipt = mapSaleToThermalReceipt(trx, matchedBranch);
    this.cleanupPrintListener = await triggerThermalPrint(() => {
      this.activeReprintReceipt = null;
    });
  }

  handleGoToReturn(trx: any) {
    if (!networkStore.effectiveOnline) {
      alertStore.toast("Retur pembeli membutuhkan koneksi online", "warning");
      return;
    }
    if (typeof window !== "undefined") {
      goto(`/store/retur?invoice=${encodeURIComponent(trx.invoiceNo || trx.invoiceNumber || "")}`);
    }
  }

  destroy() {
    this.cleanupPrintListener?.();
  }
}
