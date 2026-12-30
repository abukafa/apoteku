import { api } from "$lib/services/api";
import { alertStore } from "$lib/stores/alertStore.svelte";
import { authStore } from "$lib/stores/authStore.svelte";
import { tenantStore } from "$lib/stores/tenantStore.svelte";
import { getBankPaymentSubOptions } from "$lib/utils/cashSource";
import {
  formatRupiah,
  validateDirectPurchaseCashSource,
  type DirectPurchaseAccount
} from "@apoteku/core";
import type { CashSourceDrawerInfo } from "$lib/components/ui/CashSourcePicker.svelte";
import type { SortDirection, SortState } from "$lib/components/ui/DataTable.types";
import type { SupplierRecord, SupplierFormData, PbfDebtRecord, DebtPaymentRecord } from "./types";
import { sortSuppliers, sortPbfDebts, sortDebtPayments } from "./supplierSorting";

export class SupplierState {
  // Permissions
  canManageSupplier = $derived(authStore.can("supplier:manage"));

  // State
  suppliers = $state<SupplierRecord[]>([]);
  pbfDebts = $state<PbfDebtRecord[]>([]);
  debtPayments = $state<DebtPaymentRecord[]>([]);
  activeTab = $state<"semua" | "hutang" | "riwayat">("semua");
  searchQuery = $state("");
  supplierTypeFilter = $state<"ALL" | "REGULAR" | "CONSIGNMENT">("ALL");
  supplierFeedback = $state<{ type: "success" | "error"; message: string } | null>(null);

  // Pagination & Sorting State
  readonly pageSize = 25;
  supplierPage = $state(1);
  debtPage = $state(1);
  paymentPage = $state(1);

  supplierSortKey = $state<string>("name");
  supplierSortDirection = $state<SortDirection>("asc");

  debtSortKey = $state<string>("dueDate");
  debtSortDirection = $state<SortDirection>("asc");

  paymentSortKey = $state<string>("paymentDate");
  paymentSortDirection = $state<SortDirection>("desc");

  // Supplier Form Modal
  isSupplierModalOpen = $state(false);
  editingSupplierId = $state<string | null>(null);
  isSavingSupplier = $state(false);

  supplierForm = $state<SupplierFormData>({
    code: "",
    name: "",
    phone: "",
    email: "",
    address: "",
    contactPerson: "",
    paymentTermDays: 30,
    isConsignment: false,
    isActive: true
  });

  // Debt Payment Modal
  isPayPbfDebtModalOpen = $state(false);
  selectedPbfDebt = $state<PbfDebtRecord | null>(null);
  pbfPaymentAmount = $state(0);
  pbfPaymentAccount = $state<DirectPurchaseAccount>("BANK_TRANSFER");
  pbfPaymentMethod = $state("TRANSFER_BRI (Rekening BRI Apotek)");
  pbfPaymentRef = $state("");
  isSavingPayment = $state(false);
  isDeletingPaymentId = $state<string | null>(null);
  pbfDrawerInfo = $state<CashSourceDrawerInfo | null>(null);
  isLoadingPbfDrawer = $state(false);
  pbfDrawerError = $state("");

  pbfCashValidation = $derived(
    validateDirectPurchaseCashSource({
      paymentAccount: this.pbfPaymentAccount,
      grandTotal: Number(this.pbfPaymentAmount || 0),
      isShiftOpen: Boolean(this.pbfDrawerInfo?.isShiftOpen),
      drawerExpectedCash: Number(this.pbfDrawerInfo?.expectedCash || 0),
      actionLabel: "Pembayaran Hutang"
    })
  );

  isPbfDrawerBlocked = $derived(
    this.pbfPaymentAccount === "KAS_LACI" &&
      (this.isLoadingPbfDrawer || Boolean(this.pbfDrawerError) || !this.pbfCashValidation.allowed)
  );

  // Derived: Filtered & Sorted Suppliers
  filteredSuppliers = $derived(
    this.suppliers.filter((s) => {
      const matchSearch =
        s.name.toLowerCase().includes(this.searchQuery.toLowerCase()) ||
        s.code.toLowerCase().includes(this.searchQuery.toLowerCase()) ||
        (s.phone || "").includes(this.searchQuery);
      const matchType =
        this.supplierTypeFilter === "ALL" ||
        (this.supplierTypeFilter === "CONSIGNMENT" && Boolean(s.isConsignment)) ||
        (this.supplierTypeFilter === "REGULAR" && !s.isConsignment);
      return matchSearch && matchType;
    })
  );

  sortedSuppliers = $derived(
    sortSuppliers(this.filteredSuppliers, this.supplierSortKey, this.supplierSortDirection)
  );

  supplierTotalPages = $derived(
    Math.max(1, Math.ceil(this.sortedSuppliers.length / this.pageSize))
  );

  paginatedSuppliers = $derived(
    this.sortedSuppliers.slice((this.supplierPage - 1) * this.pageSize, this.supplierPage * this.pageSize)
  );

  // Derived: Filtered & Sorted Pbf Debts
  filteredPbfDebts = $derived(
    this.pbfDebts.filter(
      (d) =>
        d.supplierName.toLowerCase().includes(this.searchQuery.toLowerCase()) ||
        d.invoiceRef.toLowerCase().includes(this.searchQuery.toLowerCase())
    )
  );

  sortedPbfDebts = $derived(
    sortPbfDebts(this.filteredPbfDebts, this.debtSortKey, this.debtSortDirection)
  );

  debtTotalPages = $derived(
    Math.max(1, Math.ceil(this.sortedPbfDebts.length / this.pageSize))
  );

  paginatedPbfDebts = $derived(
    this.sortedPbfDebts.slice((this.debtPage - 1) * this.pageSize, this.debtPage * this.pageSize)
  );

  // Derived: Filtered & Sorted Payments
  filteredDebtPayments = $derived(
    this.debtPayments.filter(
      (p) =>
        (p.paymentNumber || "").toLowerCase().includes(this.searchQuery.toLowerCase()) ||
        (p.supplierName || "").toLowerCase().includes(this.searchQuery.toLowerCase()) ||
        (p.invoiceNumber || "").toLowerCase().includes(this.searchQuery.toLowerCase()) ||
        (p.paymentMethod || "").toLowerCase().includes(this.searchQuery.toLowerCase())
    )
  );

  sortedDebtPayments = $derived(
    sortDebtPayments(this.filteredDebtPayments, this.paymentSortKey, this.paymentSortDirection)
  );

  paymentTotalPages = $derived(
    Math.max(1, Math.ceil(this.sortedDebtPayments.length / this.pageSize))
  );

  paginatedDebtPayments = $derived(
    this.sortedDebtPayments.slice((this.paymentPage - 1) * this.pageSize, this.paymentPage * this.pageSize)
  );

  // Derived: Metrics
  totalPayables = $derived(this.pbfDebts.reduce((a, b) => a + Number(b.totalDebt || 0), 0));
  overdueOrDueSoonDebts = $derived(
    this.pbfDebts.filter((d) => d.status === "OVERDUE" || d.status === "DUE_SOON")
  );

  // Sorting Handlers
  handleSupplierSort = (state: SortState) => {
    this.supplierSortKey = state.key;
    this.supplierSortDirection = state.direction;
    this.supplierPage = 1;
  };

  handleDebtSort = (state: SortState) => {
    this.debtSortKey = state.key;
    this.debtSortDirection = state.direction;
    this.debtPage = 1;
  };

  handlePaymentSort = (state: SortState) => {
    this.paymentSortKey = state.key;
    this.paymentSortDirection = state.direction;
    this.paymentPage = 1;
  };

  // Operations
  async loadDebts() {
    try {
      const [purchasesRes, payRes] = await Promise.all([
        api.erp.getPurchases(200).catch(() => null),
        api.finance.getDebtPayments({ limit: 100 }).catch(() => null)
      ]);

      if (purchasesRes?.success && Array.isArray(purchasesRes.data)) {
        const now = Date.now();
        this.pbfDebts = purchasesRes.data
          .filter((inv: any) => !inv.isPaidOff && (Number(inv.grandTotal || 0) - Number(inv.paidAmount || 0)) > 0)
          .map((inv: any) => {
            const dueStr = inv.dueDate
              ? String(inv.dueDate).slice(0, 10)
              : String(inv.receiveDate || inv.invoiceDate || "").slice(0, 10);
            const dueMs = dueStr ? new Date(dueStr).getTime() : now;
            const daysLeft = Math.ceil((dueMs - now) / (1000 * 60 * 60 * 24));
            const status =
              daysLeft < 0 ? "OVERDUE" : daysLeft <= 7 ? "DUE_SOON" : "CURRENT";
            const totalRemaining = Math.max(0, Number(inv.grandTotal || 0) - Number(inv.paidAmount || 0));
            return {
              id: inv.id,
              branchId: inv.branchId,
              supplierName: inv.supplierName || "PBF Terdaftar",
              code: inv.supplierId || "-",
              invoiceRef: inv.invoiceNumber || inv.invoiceNo || "-",
              totalDebt: totalRemaining,
              grandTotal: Number(inv.grandTotal || 0),
              paidAmount: Number(inv.paidAmount || 0),
              dueDate: dueStr || "-",
              status,
              daysLeft
            };
          });
      }

      if (payRes?.success && Array.isArray(payRes.data)) {
        this.debtPayments = payRes.data;
      }
    } catch (_) {}
  }

  async init() {
    try {
      const [liveSuppliersRes] = await Promise.all([
        api.suppliers.list().catch(() => null),
        this.loadDebts()
      ]);
      if (liveSuppliersRes?.success && Array.isArray(liveSuppliersRes.data)) {
        this.suppliers = liveSuppliersRes.data;
      }
    } catch (_) {}
  }

  openAddSupplierModal() {
    if (!this.canManageSupplier) {
      alertStore.danger("Akses Ditolak", "Anda tidak memiliki hak akses untuk menambah distributor PBF (supplier:manage).");
      return;
    }
    this.editingSupplierId = null;
    this.supplierForm = {
      code: `PBF-${Date.now().toString().slice(-4)}`,
      name: "",
      phone: "",
      email: "",
      address: "",
      contactPerson: "",
      paymentTermDays: 30,
      isConsignment: false,
      isActive: true
    };
    this.isSupplierModalOpen = true;
  }

  openEditSupplierModal(s: SupplierRecord) {
    if (!this.canManageSupplier) {
      alertStore.danger("Akses Ditolak", "Anda tidak memiliki hak akses untuk mengedit distributor PBF (supplier:manage).");
      return;
    }
    this.editingSupplierId = s.id;
    this.supplierForm = {
      code: s.code || "",
      name: s.name || "",
      phone: s.phone || "",
      email: s.email || "",
      address: s.address || "",
      contactPerson: s.contactPerson || "",
      paymentTermDays: Number(s.paymentTermDays ?? 30),
      isConsignment: Boolean(s.isConsignment),
      isActive: s.isActive ?? true
    };
    this.isSupplierModalOpen = true;
  }

  async handleSaveSupplier() {
    if (!this.canManageSupplier) {
      alertStore.danger("Akses Ditolak", "Anda tidak memiliki hak akses untuk menyimpan distributor PBF (supplier:manage).");
      return;
    }
    if (!this.supplierForm.name.trim()) {
      alertStore.warning("Validasi Distributor", "Nama distributor / PBF wajib diisi.");
      return;
    }
    this.isSavingSupplier = true;
    try {
      if (this.editingSupplierId) {
        const res = await api.suppliers.update(this.editingSupplierId, this.supplierForm);
        if (res?.success) {
          const idx = this.suppliers.findIndex((x) => x.id === this.editingSupplierId);
          if (idx !== -1) {
            this.suppliers[idx] = { ...this.suppliers[idx], ...res.data };
          }
          alertStore.toast(`Distributor "${res.data.name}" berhasil diperbarui!`, "success");
        } else {
          alertStore.danger("Gagal Memperbarui Distributor", res?.error || "Gagal memperbarui distributor");
        }
      } else {
        const res = await api.suppliers.create(this.supplierForm);
        if (res?.success) {
          this.suppliers = [res.data, ...this.suppliers];
          alertStore.toast(`Distributor "${res.data.name}" berhasil ditambahkan!`, "success");
        } else {
          alertStore.danger("Gagal Menambahkan Distributor", res?.error || "Gagal menambahkan distributor");
        }
      }
      this.isSupplierModalOpen = false;
    } catch (err: any) {
      alertStore.danger("Terjadi Kesalahan", err?.message || "Terjadi kesalahan saat menyimpan distributor");
    } finally {
      this.isSavingSupplier = false;
    }
  }

  async handleDeleteSupplier(s: SupplierRecord) {
    if (!this.canManageSupplier) {
      alertStore.danger("Akses Ditolak", "Anda tidak memiliki hak akses untuk menghapus distributor PBF (supplier:manage).");
      return;
    }
    const isConfirmed = await alertStore.confirm({
      type: "danger",
      title: "Hapus / Nonaktifkan Distributor",
      message: `Apakah Anda yakin ingin menghapus atau menonaktifkan distributor "${s.name}"?`,
      confirmText: "Ya, Lanjutkan",
      cancelText: "Batal"
    });
    if (!isConfirmed) return;

    try {
      const res = await api.suppliers.delete(s.id);
      if (res?.success) {
        if (res.action === "soft_deleted") {
          const idx = this.suppliers.findIndex((x) => x.id === s.id);
          if (idx !== -1) this.suppliers[idx].isActive = false;
          alertStore.toast(`Distributor "${s.name}" dinonaktifkan (memiliki riwayat transaksi).`, "info");
        } else {
          this.suppliers = this.suppliers.filter((x) => x.id !== s.id);
          alertStore.toast(`Distributor "${s.name}" berhasil dihapus permanen!`, "success");
        }
      } else {
        alertStore.danger("Gagal Menghapus Distributor", res?.error || "Gagal menghapus distributor");
      }
    } catch (err: any) {
      alertStore.danger("Terjadi Kesalahan", err?.message || "Terjadi kesalahan saat menghapus distributor");
    }
  }

  async loadPbfDrawerBalance(branchIdCandidate?: string) {
    const targetBranch =
      branchIdCandidate || authStore.getInitialBranchId({ allowAll: false, fallback: "1" });
    if (!targetBranch || targetBranch === "ALL") {
      this.pbfDrawerInfo = null;
      return;
    }
    this.isLoadingPbfDrawer = true;
    this.pbfDrawerError = "";
    try {
      const res = await api.erp.getPurchaseDrawerBalance(targetBranch);
      if (res?.success && res.data) {
        this.pbfDrawerInfo = res.data;
      } else {
        this.pbfDrawerInfo = null;
        this.pbfDrawerError = res?.error || "Gagal memeriksa saldo Kas Laci.";
      }
    } catch (err: any) {
      this.pbfDrawerInfo = null;
      this.pbfDrawerError = err?.message || "Gagal memuat status shift kasir.";
    } finally {
      this.isLoadingPbfDrawer = false;
    }
  }

  openPayPbfDebt(d: PbfDebtRecord) {
    this.selectedPbfDebt = d;
    this.pbfPaymentAmount = d.totalDebt;
    this.pbfPaymentRef = "";
    this.pbfPaymentAccount = "BANK_TRANSFER";
    this.pbfPaymentMethod = getBankPaymentSubOptions(tenantStore.current)[0];
    this.isPayPbfDebtModalOpen = true;
    this.loadPbfDrawerBalance(d.branchId);
  }

  async handleSavePbfPayment() {
    if (!this.selectedPbfDebt || this.pbfPaymentAmount <= 0) {
      alertStore.warning("Nominal Tidak Valid", "Nominal pembayaran hutang harus lebih besar dari Rp 0.");
      return;
    }
    if (this.pbfPaymentAmount > this.selectedPbfDebt.totalDebt) {
      alertStore.danger(
        "Nominal Melebihi Tagihan",
        `Nominal pembayaran (${formatRupiah(this.pbfPaymentAmount)}) tidak boleh melebihi sisa tagihan faktur (${formatRupiah(this.selectedPbfDebt.totalDebt)}).`
      );
      return;
    }
    if (this.pbfPaymentAccount === "KAS_LACI" && (this.pbfDrawerError || !this.pbfCashValidation.allowed)) {
      alertStore.danger(
        "Kas Laci Tidak Dapat Digunakan",
        this.pbfDrawerError || this.pbfCashValidation.reason || "Periksa status shift & saldo laci."
      );
      return;
    }

    const resolvedMethod =
      this.pbfPaymentAccount === "KAS_LACI"
        ? "KAS_LACI (Kas Laci Kasir)"
        : this.pbfPaymentAccount === "KAS_BRANKAS"
          ? "KAS_BRANKAS (Tunai Kas Brankas)"
          : this.pbfPaymentMethod;

    this.isSavingPayment = true;
    try {
      const res = await api.finance.recordDebtPayment({
        purchaseInvoiceId: this.selectedPbfDebt.id,
        branchId:
          this.selectedPbfDebt.branchId ||
          authStore.getInitialBranchId({ allowAll: false, fallback: "1" }),
        amountPaid: Number(this.pbfPaymentAmount),
        paymentMethod: resolvedMethod,
        paymentAccount: this.pbfPaymentAccount,
        paymentNumber: this.pbfPaymentRef.trim() || undefined,
        paidBy: authStore.user?.id || undefined
      });

      if (res?.success) {
        const paidNum = res.data?.payment?.paymentNumber || "RLH";
        const isLunas = res.data?.invoice?.isPaidOff ?? (this.pbfPaymentAmount >= this.selectedPbfDebt.totalDebt);

        this.selectedPbfDebt.totalDebt = Math.max(0, this.selectedPbfDebt.totalDebt - this.pbfPaymentAmount);
        if (isLunas) {
          this.selectedPbfDebt.status = "PAID";
        }

        alertStore.toast(
          `Pelunasan hutang (${paidNum}) faktur ${this.selectedPbfDebt.invoiceRef} sebesar ${formatRupiah(this.pbfPaymentAmount)} berhasil dicatat! Status: ${isLunas ? "LUNAS (PAID)" : "SEBAGIAN (PARTIAL)"}.`,
          "success",
          "Pembayaran Tercatat",
          5000
        );

        this.isPayPbfDebtModalOpen = false;
        this.selectedPbfDebt = null;

        await this.loadDebts();
      } else {
        alertStore.danger("Gagal Mencatat Pelunasan", res?.error || "Gagal mencatat pelunasan hutang");
      }
    } catch (err: any) {
      alertStore.danger("Terjadi Kesalahan", err?.message || "Terjadi kesalahan saat memproses pembayaran");
    } finally {
      this.isSavingPayment = false;
    }
  }

  async handleDeleteDebtPayment(p: DebtPaymentRecord) {
    const isConfirmed = await alertStore.confirm({
      type: "danger",
      title: "Batalkan Pembayaran Hutang",
      message: `Yakin ingin membatalkan pembayaran ${p.paymentNumber || "ini"} sebesar ${formatRupiah(p.amountPaid)}? Sisa tagihan faktur ${p.invoiceNumber || ""} akan dikembalikan dan status faktur akan dipulihkan.`,
      confirmText: "Ya, Batalkan Pembayaran",
      cancelText: "Kembali"
    });
    if (!isConfirmed) return;

    this.isDeletingPaymentId = p.id;
    try {
      const res = await api.finance.deleteDebtPayment(p.id);
      if (res?.success) {
        alertStore.toast(
          res.message || `Bukti pembayaran ${p.paymentNumber} berhasil dibatalkan. Tagihan faktur dipulihkan.`,
          "success",
          "Pembatalan Berhasil"
        );
        await this.loadDebts();
      } else {
        alertStore.danger("Gagal Membatalkan Pembayaran", res?.error || "Gagal membatalkan pembayaran hutang");
      }
    } catch (err: any) {
      alertStore.danger("Terjadi Kesalahan", err?.message || "Terjadi kesalahan saat membatalkan pembayaran hutang");
    } finally {
      this.isDeletingPaymentId = null;
    }
  }
}
