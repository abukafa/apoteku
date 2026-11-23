import { api } from "$lib/services/api";
import { alertStore } from "$lib/stores/alertStore.svelte";
import { authStore } from "$lib/stores/authStore.svelte";
import type { SortDirection, SortState } from "$lib/components/ui/DataTable.types";
import type { CustomerRecord, CustomerFormData, DebtCustomerRecord } from "./types";
import { sortCustomers, sortDebtCustomers } from "./customerSorting";

export class CustomerState {
  // Permissions
  canManageCustomer = $derived(authStore.can("customer:manage"));
  canCollectReceivable = $derived(authStore.can("finance:receivable:collect"));
  isCashier = $derived(authStore.user?.role === "CASHIER");

  // State
  customers = $state<CustomerRecord[]>([]);
  debtCustomers = $state<DebtCustomerRecord[]>([]);
  activeTab = $state<"semua" | "piutang">("semua");
  searchQuery = $state("");
  successMessage = $state("");

  // Customer Add/Edit Modal
  isCustomerModalOpen = $state(false);
  editingCustomerId = $state<string | null>(null);
  isSavingCustomer = $state(false);
  customerModalError = $state("");

  customerForm = $state<CustomerFormData>({
    name: "",
    code: "",
    phone: "",
    address: "",
    customerType: "UMUM",
    pointBalance: 0,
    isActive: true
  });

  // Debt Payment Modal
  isReceiveDebtPaymentOpen = $state(false);
  selectedDebtCustomer = $state<DebtCustomerRecord | null>(null);
  debtPaymentAmount = $state(0);
  debtPaymentMethod = $state("KAS_TUNAI (Tunai Kasir)");

  // Pagination & Sorting
  readonly pageSize = 25;
  customerPage = $state(1);
  debtPage = $state(1);

  custSortKey = $state<string>("name");
  custSortDirection = $state<SortDirection>("asc");

  debtSortKey = $state<string>("totalDebt");
  debtSortDirection = $state<SortDirection>("desc");

  // Derived: Filtered & Sorted Customers
  filteredCustomers = $derived(
    this.customers.filter(
      (c) =>
        (c.name || "").toLowerCase().includes(this.searchQuery.toLowerCase()) ||
        (c.code || "").toLowerCase().includes(this.searchQuery.toLowerCase()) ||
        (c.phone || "").includes(this.searchQuery)
    )
  );

  sortedCustomers = $derived(
    sortCustomers(this.filteredCustomers, this.custSortKey, this.custSortDirection)
  );

  customerTotalPages = $derived(
    Math.max(1, Math.ceil(this.sortedCustomers.length / this.pageSize))
  );

  paginatedCustomers = $derived(
    this.sortedCustomers.slice((this.customerPage - 1) * this.pageSize, this.customerPage * this.pageSize)
  );

  // Derived: Filtered & Sorted Debt Customers
  filteredDebtCustomers = $derived(
    this.debtCustomers.filter(
      (d) =>
        d.customerName.toLowerCase().includes(this.searchQuery.toLowerCase()) ||
        d.invoiceRef.toLowerCase().includes(this.searchQuery.toLowerCase()) ||
        d.code.toLowerCase().includes(this.searchQuery.toLowerCase())
    )
  );

  sortedDebtCustomers = $derived(
    sortDebtCustomers(this.filteredDebtCustomers, this.debtSortKey, this.debtSortDirection)
  );

  debtTotalPages = $derived(
    Math.max(1, Math.ceil(this.sortedDebtCustomers.length / this.pageSize))
  );

  paginatedDebtCustomers = $derived(
    this.sortedDebtCustomers.slice((this.debtPage - 1) * this.pageSize, this.debtPage * this.pageSize)
  );

  // Derived: Metrics
  activeMembersCount = $derived(
    this.customers.filter((c) => (c.customerType || c.priceTier || "").toLowerCase() === "member").length
  );

  totalReceivables = $derived(
    this.debtCustomers.reduce((a, b) => a + Number(b.totalDebt || 0), 0)
  );

  dueSoonReceivables = $derived(
    this.debtCustomers
      .filter((d) => d.status === "DUE_SOON")
      .reduce((a, b) => a + Number(b.totalDebt || 0), 0)
  );

  // Sorting Handlers
  handleCustSort = (state: SortState) => {
    this.custSortKey = state.key;
    this.custSortDirection = state.direction;
    this.customerPage = 1;
  };

  handleDebtSort = (state: SortState) => {
    this.debtSortKey = state.key;
    this.debtSortDirection = state.direction;
    this.debtPage = 1;
  };

  // Operations
  async loadCustomers() {
    try {
      const res = await api.customers.list();
      if (res?.success && Array.isArray(res.data)) {
        this.customers = res.data;
      }
    } catch (e) {
      console.error("[Pelanggan] Gagal memuat daftar pelanggan dari API:", e);
    }
  }

  async loadReceivables() {
    try {
      const res = await api.customers.getReceivables();
      if (res?.success && Array.isArray(res.data)) {
        this.debtCustomers = res.data;
      } else {
        this.debtCustomers = [];
      }
    } catch (e) {
      console.warn("[Pelanggan] Gagal memuat buku piutang:", e);
      this.debtCustomers = [];
    }
  }

  async init() {
    await Promise.all([this.loadCustomers(), this.loadReceivables()]);
  }

  openAddCustomerModal() {
    if (!this.canManageCustomer) {
      alertStore.danger("Akses Ditolak", "Anda tidak memiliki wewenang untuk menambah pelanggan (customer:manage).");
      return;
    }
    this.editingCustomerId = null;
    this.customerModalError = "";
    this.customerForm = {
      name: "",
      code: "",
      phone: "",
      address: "",
      customerType: "UMUM",
      pointBalance: 0,
      isActive: true
    };
    this.isCustomerModalOpen = true;
  }

  openEditCustomerModal(c: CustomerRecord) {
    if (!this.canManageCustomer) {
      alertStore.danger("Akses Ditolak", "Anda tidak memiliki wewenang untuk mengedit pelanggan (customer:manage).");
      return;
    }
    this.editingCustomerId = c.id;
    this.customerModalError = "";
    const rawType = String(c.customerType || c.priceTier || "UMUM").toUpperCase();
    const customerType =
      rawType === "MEMBER" ? "MEMBER" :
      rawType === "PRESCRIPTION" || rawType === "RESEP" ? "RESEP" :
      rawType === "WHOLESALE" || rawType === "GROSIR" ? "GROSIR" : "UMUM";

    this.customerForm = {
      name: c.name || "",
      code: c.code || "",
      phone: c.phone || "",
      address: c.address || "",
      customerType,
      pointBalance: Number(c.pointBalance ?? c.loyaltyPoints ?? 0),
      isActive: c.isActive !== false
    };
    this.isCustomerModalOpen = true;
  }

  async handleSaveCustomerSubmit() {
    if (!this.canManageCustomer) {
      alertStore.danger("Akses Ditolak", "Anda tidak memiliki wewenang menyimpan data pelanggan (customer:manage).");
      return;
    }
    this.customerModalError = "";
    if (!this.customerForm.name.trim()) {
      this.customerModalError = "Nama pelanggan wajib diisi.";
      return;
    }

    this.isSavingCustomer = true;
    try {
      if (this.editingCustomerId) {
        const res = await api.customers.update(this.editingCustomerId, {
          name: this.customerForm.name.trim(),
          code: this.customerForm.code.trim().toUpperCase() || undefined,
          phone: this.customerForm.phone.trim(),
          address: this.customerForm.address.trim(),
          customerType: this.customerForm.customerType,
          pointBalance: Number(this.customerForm.pointBalance || 0),
          isActive: this.customerForm.isActive
        });
        if (res?.success) {
          this.isCustomerModalOpen = false;
          await this.loadCustomers();
          this.successMessage = `Data pelanggan "${this.customerForm.name}" berhasil diperbarui!`;
          setTimeout(() => (this.successMessage = ""), 3000);
        } else {
          this.customerModalError = res?.error || "Gagal memperbarui data pelanggan.";
        }
      } else {
        const res = await api.customers.create({
          name: this.customerForm.name.trim(),
          code: this.customerForm.code.trim().toUpperCase() || undefined,
          phone: this.customerForm.phone.trim(),
          address: this.customerForm.address.trim(),
          customerType: this.customerForm.customerType,
          pointBalance: Number(this.customerForm.pointBalance || 0),
          isActive: this.customerForm.isActive
        });
        if (res?.success) {
          this.isCustomerModalOpen = false;
          await this.loadCustomers();
          this.successMessage = `Pelanggan baru "${this.customerForm.name}" berhasil didaftarkan!`;
          setTimeout(() => (this.successMessage = ""), 3000);
        } else {
          this.customerModalError = res?.error || "Gagal menambahkan pelanggan baru.";
        }
      }
    } catch (e: any) {
      this.customerModalError = e.message || "Terjadi kesalahan saat menyimpan pelanggan.";
    } finally {
      this.isSavingCustomer = false;
    }
  }

  async handleDeleteCustomer(c: CustomerRecord) {
    if (!this.canManageCustomer) {
      alertStore.danger("Akses Ditolak", "Anda tidak memiliki wewenang menghapus pelanggan (customer:manage).");
      return;
    }
    const isConfirmed = await alertStore.confirm({
      type: "danger",
      title: "Hapus Data Pelanggan",
      message: `Apakah Anda yakin ingin menghapus data pelanggan "${c.name}"? Tindakan ini tidak dapat dibatalkan.`,
      confirmText: "Ya, Hapus",
      cancelText: "Batal"
    });
    if (!isConfirmed) return;

    try {
      const res = await api.customers.delete(c.id);
      if (res?.success) {
        await this.loadCustomers();
        alertStore.toast(res.message || `Pelanggan "${c.name}" berhasil dihapus.`, "success");
      } else {
        alertStore.danger("Gagal Menghapus Pelanggan", res?.error || "Kesalahan server saat menghapus data.");
      }
    } catch (e: any) {
      alertStore.danger("Gagal Menghapus Pelanggan", e.message || "Terjadi kesalahan koneksi.");
    }
  }

  openDebtPayment(debt: DebtCustomerRecord) {
    if (!this.canCollectReceivable) {
      alertStore.danger("Akses Ditolak", "Anda tidak memiliki wewenang menerima pembayaran piutang (finance:receivable:collect).");
      return;
    }
    this.selectedDebtCustomer = debt;
    this.debtPaymentAmount = debt.totalDebt;
    this.isReceiveDebtPaymentOpen = true;
  }

  async handleSaveDebtPayment() {
    if (!this.canCollectReceivable) {
      alertStore.danger("Akses Ditolak", "Anda tidak memiliki wewenang menerima pembayaran piutang (finance:receivable:collect).");
      return;
    }
    if (!this.selectedDebtCustomer || this.debtPaymentAmount <= 0) return;
    try {
      const res = await api.customers.payReceivable({
        transactionId: this.selectedDebtCustomer.transactionId || this.selectedDebtCustomer.id,
        amountPaid: this.debtPaymentAmount,
        paymentMethod: this.debtPaymentMethod,
        operator: "Kasir"
      });
      if (res?.success) {
        this.isReceiveDebtPaymentOpen = false;
        this.selectedDebtCustomer = null;
        await this.loadReceivables();
        alertStore.toast(res.message || "Pembayaran piutang berhasil dicatat.", "success");
      } else {
        alertStore.danger("Gagal Mencatat Pembayaran", res?.error || "Gagal mencatat pembayaran piutang.");
      }
    } catch (err: any) {
      alertStore.danger("Gagal Mencatat Pembayaran", err.message || "Terjadi kesalahan koneksi.");
    }
  }
}
