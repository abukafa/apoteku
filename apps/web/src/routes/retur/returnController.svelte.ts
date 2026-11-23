import { api } from "$lib/services/api";
import { authStore } from "$lib/stores/authStore.svelte";
import { alertStore } from "$lib/stores/alertStore.svelte";
import type { SortDirection, SortState } from "$lib/components/ui/DataTable.types";
import type { CustomerReturnRecord, SupplierReturnRecord } from "./types";
import { filterCustomerReturns, filterSupplierReturns } from "./returnHelpers";
import { sortCustomerReturns, sortSupplierReturns } from "./returnSorting";
import { fetchInitialReturnData, fetchReturnsForBranch } from "./returnActions";
import { ReturnFormState } from "./returnFormController.svelte";

export class ReturnState {
  // Permissions & Role Checks
  canSelectBranch = $derived(authStore.canSelectBranch);
  canCustomerReturn = $derived(authStore.can("returns:customer:process"));
  canSupplierReturn = $derived(authStore.can("returns:supplier:process"));
  canProcessAnyReturn = $derived(this.canCustomerReturn || this.canSupplierReturn);
  isCashier = $derived(authStore.user?.role === "CASHIER");

  // Master Data & Branch Selection
  branches = $state<any[]>([]);
  products = $state<any[]>([]);
  masterProducts = $state<any[]>([]);
  suppliers = $state<any[]>([]);
  customers = $state<any[]>([]);
  purchaseInvoices = $state<any[]>([]);
  salesInvoices = $state<any[]>([]);

  selectedBranchId = $state(authStore.isAllBranches ? "ALL" : (authStore.user?.branchId || "1"));
  activeTab = $state<"penjualan" | "pembelian">("penjualan");

  // Shift Kasir State
  activeShift = $state<any | null>(null);
  isCheckingShift = $state(false);

  // Filters & Search
  salesReturnStatusFilter = $state<"ALL" | "PENDING" | "APPROVED">("ALL");
  purchaseReturnStatusFilter = $state<"ALL" | "QUARANTINED" | "SENT_TO_SUPPLIER" | "RESOLVED">("ALL");
  searchQuery = $state("");
  pbfSearchQuery = $state("");

  // Retur Records
  customerReturns = $state<CustomerReturnRecord[]>([]);
  supplierReturns = $state<SupplierReturnRecord[]>([]);

  // Modals & Selections
  isCustomerExchangeModalOpen = $state(false);
  isDetailModalOpen = $state(false);
  selectedDetailType = $state<"PENJUALAN" | "PEMBELIAN">("PENJUALAN");
  selectedCustomerReturn = $state<CustomerReturnRecord | null>(null);
  selectedSupplierReturn = $state<SupplierReturnRecord | null>(null);

  isResolvePbfModalOpen = $state(false);
  resolveCreditNoteNo = $state("");
  resolveSettlementType = $state<"NOTA_KREDIT" | "TUKAR_BATCH">("NOTA_KREDIT");

  // Form Subcontroller
  form: ReturnFormState;

  // Pagination & Sorting State
  readonly pageSize = 25;
  salesReturnPage = $state(1);
  purchaseReturnPage = $state(1);

  salesReturnSortKey = $state<string>("date");
  salesReturnSortDirection = $state<SortDirection>("desc");

  purchaseReturnSortKey = $state<string>("date");
  purchaseReturnSortDirection = $state<SortDirection>("desc");

  constructor() {
    this.form = new ReturnFormState({
      getBranches: () => this.branches,
      getSalesInvoices: () => this.salesInvoices,
      getPurchaseInvoices: () => this.purchaseInvoices,
      getCustomers: () => this.customers,
      getSuppliers: () => this.suppliers,
      getProducts: () => this.products,
      getMasterProducts: () => this.masterProducts,
      onReturnSaved: (record, category) => {
        if (category === "PENJUALAN") {
          this.customerReturns = [record as CustomerReturnRecord, ...this.customerReturns];
          this.activeTab = "penjualan";
        } else {
          this.supplierReturns = [record as SupplierReturnRecord, ...this.supplierReturns];
          this.activeTab = "pembelian";
        }
      },
      loadProductsForBranch: (bId) => this.loadProductsForBranch(bId)
    });
  }

  // Form Aliases for backward compatibility with modal template
  get isAddReturModalOpen() {
    return this.form.isOpen;
  }
  set isAddReturModalOpen(val: boolean) {
    this.form.isOpen = val;
  }
  get newReturForm() {
    return this.form.newReturForm;
  }
  get isSubmitting() {
    return this.form.isSubmitting;
  }
  get eligibleProducts() {
    return this.form.eligibleProducts;
  }
  get maxAllowedQty() {
    return this.form.maxAllowedQty;
  }
  get availableUnits() {
    return this.form.availableUnits;
  }
  get newReturCalculatedTotal() {
    return this.form.newReturCalculatedTotal;
  }
  get branchSalesInvoices() {
    return this.form.branchSalesInvoices;
  }
  get branchPurchaseInvoices() {
    return this.form.branchPurchaseInvoices;
  }
  get selectedSaleInvoice() {
    return this.form.selectedSaleInvoice;
  }
  get selectedPurchaseInvoice() {
    return this.form.selectedPurchaseInvoice;
  }

  handleProductSelect = (name: string) => this.form.handleProductSelect(name);
  handleUnitChange = (unit: string) => this.form.handleUnitChange(unit);
  handleSaleInvoiceChange = (inv: string) => this.form.handleSaleInvoiceChange(inv);
  handlePurchaseInvoiceChange = (inv: string) => this.form.handlePurchaseInvoiceChange(inv);
  handleSaveNewRetur = () => this.form.handleSaveNewRetur(this.canCustomerReturn, this.canSupplierReturn);

  // Derived: Branch Filtered
  branchCustomerReturns = $derived(
    this.customerReturns.filter(
      (r) => this.selectedBranchId === "ALL" || r.branchId === this.selectedBranchId
    )
  );

  branchSupplierReturns = $derived(
    this.supplierReturns.filter(
      (r) => this.selectedBranchId === "ALL" || r.branchId === this.selectedBranchId
    )
  );

  // Derived: Filtered Lists
  filteredCustomerReturns = $derived(
    filterCustomerReturns(
      this.branchCustomerReturns,
      this.searchQuery,
      this.salesReturnStatusFilter
    )
  );

  filteredSupplierReturns = $derived(
    filterSupplierReturns(
      this.branchSupplierReturns,
      this.pbfSearchQuery,
      this.purchaseReturnStatusFilter
    )
  );

  // Derived: Sorted & Paginated
  sortedCustomerReturns = $derived(
    sortCustomerReturns(
      this.filteredCustomerReturns,
      this.salesReturnSortKey,
      this.salesReturnSortDirection
    )
  );

  salesReturnTotalPages = $derived(
    Math.max(1, Math.ceil(this.sortedCustomerReturns.length / this.pageSize))
  );

  paginatedCustomerReturns = $derived(
    this.sortedCustomerReturns.slice(
      (this.salesReturnPage - 1) * this.pageSize,
      this.salesReturnPage * this.pageSize
    )
  );

  sortedSupplierReturns = $derived(
    sortSupplierReturns(
      this.filteredSupplierReturns,
      this.purchaseReturnSortKey,
      this.purchaseReturnSortDirection
    )
  );

  purchaseReturnTotalPages = $derived(
    Math.max(1, Math.ceil(this.sortedSupplierReturns.length / this.pageSize))
  );

  paginatedSupplierReturns = $derived(
    this.sortedSupplierReturns.slice(
      (this.purchaseReturnPage - 1) * this.pageSize,
      this.purchaseReturnPage * this.pageSize
    )
  );

  // Derived: Metrics
  totalCustomerRefunds = $derived(
    this.branchCustomerReturns.reduce((a, b) => a + Number(b.refundAmount || 0), 0)
  );
  totalSupplierCredit = $derived(
    this.branchSupplierReturns.reduce((a, b) => a + Number(b.totalValue || 0), 0)
  );
  activePbfClaimsCount = $derived(
    this.branchSupplierReturns.filter((r) => r.status !== "RESOLVED").length
  );
  quarantinedItemsCount = $derived(
    this.branchCustomerReturns.filter((r) => r.stockDisposition === "KARANTINA").length +
      this.branchSupplierReturns.filter((r) => r.status !== "RESOLVED").length
  );

  // Sorting Handlers
  handleSalesReturnSort = (state: SortState) => {
    this.salesReturnSortKey = state.key;
    this.salesReturnSortDirection = state.direction;
    this.salesReturnPage = 1;
  };

  handlePurchaseReturnSort = (state: SortState) => {
    this.purchaseReturnSortKey = state.key;
    this.purchaseReturnSortDirection = state.direction;
    this.purchaseReturnPage = 1;
  };

  // Branch & Shifts
  async loadProductsForBranch(branchId: string) {
    if (!branchId || branchId === "ALL") return;
    try {
      const res = await api.transfer.getBranchProducts(branchId);
      if (res?.success && Array.isArray(res.data)) {
        this.products = res.data;
      }
    } catch (e) {
      console.warn("Gagal memuat produk cabang:", e);
    }
  }

  async checkBranchShift(branchId: string) {
    if (!branchId || branchId === "ALL") {
      this.activeShift = null;
      return;
    }
    this.isCheckingShift = true;
    try {
      const res = await api.shift.getCurrent(branchId);
      this.activeShift = res?.success && res.data ? res.data : null;
    } catch (e) {
      this.activeShift = null;
    } finally {
      this.isCheckingShift = false;
    }
  }

  async loadReturnsData(branchId?: string) {
    try {
      const targetBranch =
        branchId ?? this.selectedBranchId ?? (authStore.isAllBranches ? "ALL" : authStore.user?.branchId);
      const data = await fetchReturnsForBranch(
        targetBranch,
        this.canCustomerReturn || authStore.can("returns:read"),
        this.canSupplierReturn || authStore.can("returns:read")
      );
      this.customerReturns = data.customerReturns;
      this.supplierReturns = data.supplierReturns;
    } catch (e) {
      console.warn("Gagal mengambil daftar retur:", e);
    }
  }

  async handleBranchChange(newBranchId: string) {
    this.selectedBranchId = newBranchId;
    this.salesReturnPage = 1;
    this.purchaseReturnPage = 1;
    if (newBranchId !== "ALL") {
      this.newReturForm.branchId = newBranchId;
      await Promise.all([
        this.loadReturnsData(newBranchId).catch((e) => console.warn(e)),
        this.loadProductsForBranch(newBranchId).catch((e) => console.warn(e)),
        this.checkBranchShift(newBranchId).catch((e) => console.warn(e))
      ]);
    } else {
      const fallbackBranch = this.branches[0]?.id || "";
      this.newReturForm.branchId = fallbackBranch;
      await Promise.all([
        this.loadReturnsData("ALL").catch((e) => console.warn(e)),
        fallbackBranch ? this.loadProductsForBranch(fallbackBranch).catch((e) => console.warn(e)) : Promise.resolve(),
        this.checkBranchShift("").catch((e) => console.warn(e))
      ]);
    }
  }

  async init() {
    try {
      const data = await fetchInitialReturnData(this.canSupplierReturn);
      if (data.branches.length > 0) {
        this.branches = data.branches;
        if (authStore.isAllBranches) {
          this.selectedBranchId = "ALL";
        } else if (!this.selectedBranchId || this.selectedBranchId === "ALL") {
          this.selectedBranchId = authStore.user?.branchId || data.branches[0].id;
        }

        const exists = this.selectedBranchId === "ALL" || data.branches.some((b: any) => b.id === this.selectedBranchId);
        if (!exists) {
          this.selectedBranchId = authStore.isAllBranches ? "ALL" : data.branches[0].id;
        }
        this.newReturForm.branchId = this.selectedBranchId === "ALL" ? data.branches[0].id : this.selectedBranchId;
      }

      this.suppliers = data.suppliers;
      this.customers = data.customers;
      this.purchaseInvoices = data.purchaseInvoices;
      this.salesInvoices = data.salesInvoices;

      const activeBranch = this.selectedBranchId !== "ALL" ? this.selectedBranchId : (this.branches[0]?.id || "");
      await Promise.all([
        this.loadReturnsData(this.selectedBranchId).catch((e) => console.warn("loadReturnsData error:", e)),
        activeBranch ? this.loadProductsForBranch(activeBranch).catch((e) => console.warn("loadProductsForBranch error:", e)) : Promise.resolve(),
        activeBranch && this.selectedBranchId !== "ALL" ? this.checkBranchShift(activeBranch).catch((e) => console.warn("checkBranchShift error:", e)) : Promise.resolve()
      ]);
    } catch (e) {
      console.warn("Retur onMount API error:", e);
      await this.loadReturnsData(this.selectedBranchId).catch(() => {});
    }
  }

  async openAddReturModal(category?: "PENJUALAN" | "PEMBELIAN") {
    if (!this.canProcessAnyReturn) {
      alertStore.danger("Akses Ditolak", "Anda tidak memiliki hak akses untuk memproses retur barang.");
      return;
    }

    let resolvedCategory = category || (this.activeTab === "pembelian" ? "PEMBELIAN" : "PENJUALAN");
    if (resolvedCategory === "PENJUALAN" && !this.canCustomerReturn) {
      resolvedCategory = "PEMBELIAN";
    } else if (resolvedCategory === "PEMBELIAN" && !this.canSupplierReturn) {
      resolvedCategory = "PENJUALAN";
    }

    const defaultBranch =
      this.selectedBranchId !== "ALL"
        ? this.selectedBranchId
        : (authStore.user?.branchId || this.branches[0]?.id || "1");

    await this.form.openModal(resolvedCategory, defaultBranch, () => {
      if (this.masterProducts.length === 0) {
        api.erp.getProducts().then((res) => {
          if (res?.success && Array.isArray(res.data)) this.masterProducts = res.data;
        }).catch((e) => console.warn("api.erp.getProducts:", e));
      }
    });
  }

  async approveCustomerReturn(id: string) {
    if (!this.canCustomerReturn) {
      alertStore.danger("Akses Ditolak", "Anda tidak memiliki wewenang menyetujui retur pelanggan (returns:customer:process).");
      return;
    }
    try {
      await api.returns.approveCustomerReturn(id);
      this.customerReturns = this.customerReturns.map((r) =>
        r.id === id ? { ...r, status: "APPROVED" } : r
      );
      alertStore.toast("Retur pelanggan berhasil disetujui.", "success");
    } catch (err: any) {
      alertStore.danger("Gagal Menyetujui", err?.message || "Gagal menyetujui retur pelanggan");
    }
  }

  openResolveSupplierReturn(r: SupplierReturnRecord) {
    if (!this.canSupplierReturn) {
      alertStore.danger("Akses Ditolak", "Anda tidak memiliki wewenang menyelesaikan klaim retur PBF (returns:supplier:process).");
      return;
    }
    this.selectedSupplierReturn = r;
    this.resolveSettlementType = r.settlementType;
    this.resolveCreditNoteNo = r.creditNoteNo || "";
    this.isResolvePbfModalOpen = true;
  }

  async handleConfirmResolvePbf() {
    if (!this.selectedSupplierReturn) return;
    try {
      const res = await api.returns.resolveSupplierReturn(this.selectedSupplierReturn.id, {
        settlementType: this.resolveSettlementType,
        creditNoteNo: this.resolveCreditNoteNo
      });
      if (res?.success) {
        this.supplierReturns = this.supplierReturns.map((r) =>
          r.id === this.selectedSupplierReturn?.id
            ? {
                ...r,
                status: "RESOLVED",
                settlementType: this.resolveSettlementType,
                creditNoteNo: this.resolveCreditNoteNo
              }
            : r
        );
        alertStore.toast("Klaim retur PBF berhasil diselesaikan.", "success");
      } else {
        throw new Error(res?.error || "Gagal menyelesaikan klaim PBF");
      }
    } catch (err: any) {
      alertStore.danger("Gagal", err?.message || "Terjadi kesalahan");
    } finally {
      this.isResolvePbfModalOpen = false;
      this.selectedSupplierReturn = null;
    }
  }
}
