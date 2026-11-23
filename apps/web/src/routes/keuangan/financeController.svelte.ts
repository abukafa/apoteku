import { api } from "$lib/services/api";
import { authStore } from "$lib/stores/authStore.svelte";
import { alertStore } from "$lib/stores/alertStore.svelte";
import { compareTableValues, type SortDirection, type SortState } from "$lib/components/ui/DataTable.types";
import {
  formatRupiah,
  calculateCashierShiftReconciliation,
  formatDenominationNotes,
  type DenominationCounts
} from "@apoteku/core";
import type { CashLedgerEntry, CashierShiftRecord, ExpenseFormData } from "./types";

export class FinanceState {
  // Master Data & Branch Filters
  canSelectBranch = $derived(authStore.canSelectBranch);
  canManageCashflow = $derived(authStore.can("finance:cashflow:manage"));
  branches = $state<any[]>([]);
  selectedBranchId = $state<string>(authStore.isAllBranches ? "ALL" : (authStore.user?.branchId || "1"));
  activeTab = $state<"buku_kas" | "rekonsiliasi_shift">("buku_kas");

  ledgerTypeFilter = $state<"ALL" | "IN" | "OUT">("ALL");
  shiftStatusFilter = $state<"ALL" | "OPEN" | "CLOSED">("ALL");
  searchQuery = $state("");
  shiftSearchQuery = $state("");
  isLoading = $state(false);

  // Financial Balances from Backend
  qrisBalance = $state(0);
  totalKasBank = $state(0);
  kasLaci = $state(0);
  kasBrankas = $state(0);
  bankBalance = $state(0);
  totalDebt = $state(0);

  // Cash Ledger & Shift Records
  cashEntries = $state<CashLedgerEntry[]>([]);
  shiftRecords = $state<CashierShiftRecord[]>([]);

  // Modals & Forms State
  isAddExpenseModalOpen = $state(false);
  expenseForm = $state<ExpenseFormData>({
    branchId: authStore.user?.branchId || "1",
    type: "OUT",
    category: "Perlengkapan",
    account: "KAS_LACI",
    amount: 50000,
    operator: authStore.user?.fullName || "Staf Keuangan",
    description: ""
  });
  isSubmittingExpense = $state(false);

  isPayoutModalOpen = $state(false);
  payoutSuccess = $state("");
  payoutAmount = $state(0);
  isSubmittingPayout = $state(false);

  isCloseShiftModalOpen = $state(false);
  selectedShiftForClose = $state<CashierShiftRecord | null>(null);
  actualCountedCashInput = $state(0);
  closeShiftMode = $state<"DENOMINATION" | "DIRECT">("DIRECT");
  closeShiftDenomCounts = $state<DenominationCounts>({});
  closeShiftNotes = $state("");
  isClosingShift = $state(false);

  deletingEntryId = $state<string | null>(null);

  // Pagination & Sorting State
  readonly pageSize = 25;
  cashPage = $state(1);
  shiftPage = $state(1);

  cashSortKey = $state<string>("time");
  cashSortDirection = $state<SortDirection>("desc");

  shiftSortKey = $state<string>("shiftCode");
  shiftSortDirection = $state<SortDirection>("desc");

  // Derived: Shift Reconciliation Calculation
  closeShiftRecon = $derived.by(() => {
    if (!this.selectedShiftForClose) return null;
    return calculateCashierShiftReconciliation({
      initialCash: this.selectedShiftForClose.initialCash,
      cashSales: this.selectedShiftForClose.expectedCash - this.selectedShiftForClose.initialCash,
      actualCash: Number(this.actualCountedCashInput),
      cashRefunds: 0,
      pettyCashIn: 0,
      pettyCashOut: 0
    });
  });

  // Derived: Branch Filtered Arrays
  branchCashEntries = $derived(
    this.cashEntries.filter(
      (e) => this.selectedBranchId === "ALL" || e.branchId === this.selectedBranchId
    )
  );

  branchShiftRecords = $derived(
    this.shiftRecords.filter(
      (s) => this.selectedBranchId === "ALL" || s.branchId === this.selectedBranchId
    )
  );

  // Derived: Filtered Arrays
  filteredCashEntries = $derived(
    this.branchCashEntries.filter((e) => {
      const matchType =
        this.ledgerTypeFilter === "ALL" || e.type === this.ledgerTypeFilter;
      const q = this.searchQuery.toLowerCase();
      const matchSearch =
        e.refNumber.toLowerCase().includes(q) ||
        e.category.toLowerCase().includes(q) ||
        e.description.toLowerCase().includes(q) ||
        e.operator.toLowerCase().includes(q);
      return matchType && matchSearch;
    })
  );

  filteredShiftRecords = $derived(
    this.branchShiftRecords.filter((s) => {
      const matchStatus =
        this.shiftStatusFilter === "ALL" ||
        (this.shiftStatusFilter === "OPEN" ? s.isOpen : !s.isOpen);
      const q = this.shiftSearchQuery.toLowerCase();
      const matchSearch =
        s.shiftCode.toLowerCase().includes(q) ||
        s.cashierName.toLowerCase().includes(q) ||
        s.shiftLabel.toLowerCase().includes(q);
      return matchStatus && matchSearch;
    })
  );

  // Derived: Financial Metrics
  totalCashIn = $derived(
    this.branchCashEntries
      .filter((e) => e.type === "IN")
      .reduce((a, b) => a + b.amount, 0)
  );
  totalCashOut = $derived(
    this.branchCashEntries
      .filter((e) => e.type === "OUT")
      .reduce((a, b) => a + b.amount, 0)
  );
  currentBalance = $derived(this.kasLaci + this.bankBalance);

  // Derived: Sorted & Paginated Cash Entries
  sortedCashEntries = $derived.by(() => {
    if (!this.cashSortKey || !this.cashSortDirection) return this.filteredCashEntries;
    const copy = [...this.filteredCashEntries];
    return copy.sort((a, b) => {
      let valA: any;
      let valB: any;
      let type: "string" | "number" | "date" = "string";

      switch (this.cashSortKey) {
        case "time":
          valA = a.time;
          valB = b.time;
          type = "date";
          break;
        case "refNumber":
          valA = a.refNumber;
          valB = b.refNumber;
          break;
        case "account":
          valA = a.account;
          valB = b.account;
          break;
        case "description":
          valA = a.description;
          valB = b.description;
          break;
        case "in":
          valA = a.type === "IN" ? a.amount : 0;
          valB = b.type === "IN" ? b.amount : 0;
          type = "number";
          break;
        case "out":
          valA = a.type === "OUT" ? a.amount : 0;
          valB = b.type === "OUT" ? b.amount : 0;
          type = "number";
          break;
        case "operator":
          valA = a.operator;
          valB = b.operator;
          break;
        default:
          valA = (a as Record<string, any>)[this.cashSortKey];
          valB = (b as Record<string, any>)[this.cashSortKey];
      }
      return compareTableValues(valA, valB, this.cashSortDirection, type);
    });
  });

  cashTotalPages = $derived(
    Math.max(1, Math.ceil(this.sortedCashEntries.length / this.pageSize))
  );
  paginatedCashEntries = $derived(
    this.sortedCashEntries.slice((this.cashPage - 1) * this.pageSize, this.cashPage * this.pageSize)
  );

  // Derived: Sorted & Paginated Shift Records
  sortedShiftRecords = $derived.by(() => {
    if (!this.shiftSortKey || !this.shiftSortDirection) return this.filteredShiftRecords;
    const copy = [...this.filteredShiftRecords];
    return copy.sort((a, b) => {
      let valA: any;
      let valB: any;
      let type: "string" | "number" | "boolean" = "string";

      switch (this.shiftSortKey) {
        case "shiftCode":
          valA = a.shiftCode;
          valB = b.shiftCode;
          break;
        case "cashierName":
          valA = a.cashierName;
          valB = b.cashierName;
          break;
        case "initialCash":
          valA = a.initialCash;
          valB = b.initialCash;
          type = "number";
          break;
        case "expectedCash":
          valA = a.expectedCash;
          valB = b.expectedCash;
          type = "number";
          break;
        case "actualCash":
          valA = a.actualCash;
          valB = b.actualCash;
          type = "number";
          break;
        case "totalNonCash":
          valA = a.totalNonCash;
          valB = b.totalNonCash;
          type = "number";
          break;
        case "cashDifference":
          valA = a.cashDifference;
          valB = b.cashDifference;
          type = "number";
          break;
        case "isOpen":
          valA = a.isOpen;
          valB = b.isOpen;
          type = "boolean";
          break;
        default:
          valA = (a as Record<string, any>)[this.shiftSortKey];
          valB = (b as Record<string, any>)[this.shiftSortKey];
      }
      return compareTableValues(valA, valB, this.shiftSortDirection, type);
    });
  });

  shiftTotalPages = $derived(
    Math.max(1, Math.ceil(this.sortedShiftRecords.length / this.pageSize))
  );
  paginatedShiftRecords = $derived(
    this.sortedShiftRecords.slice((this.shiftPage - 1) * this.pageSize, this.shiftPage * this.pageSize)
  );

  // Operations
  async loadFinanceData(branchId?: string) {
    this.isLoading = true;
    try {
      const targetBranch = branchId ?? this.selectedBranchId ?? (authStore.isAllBranches ? "ALL" : authStore.user?.branchId);
      const [shiftRes, cfRes] = await Promise.all([
        api.shift.list({ branchId: targetBranch }),
        api.finance.getCashflow(targetBranch)
      ]);

      if (shiftRes?.success && Array.isArray(shiftRes.data)) {
        this.shiftRecords = shiftRes.data;
      }

      if (cfRes?.success && cfRes.data) {
        const d = cfRes.data;
        this.qrisBalance = Number(d.qrisBalance || 0);
        this.payoutAmount = this.qrisBalance;
        this.kasLaci = Number(d.kasLaci || 0);
        this.kasBrankas = Number(d.kasBrankas || 0);
        this.bankBalance = Number(d.bankBalance ?? d.bcaBalance ?? 0);
        this.totalKasBank = Number(d.totalKasBank || 0);
        this.totalDebt = Number(d.totalDebt || 0);
        if (Array.isArray(d.entries)) {
          this.cashEntries = d.entries;
        }
      }
    } catch (err) {
      console.error("Gagal memuat data keuangan:", err);
    } finally {
      this.isLoading = false;
    }
  }

  async init() {
    if (authStore.user?.fullName) {
      this.expenseForm.operator = authStore.user.fullName;
    }
    try {
      const bRes = await api.erp.getBranches();
      const bList = bRes?.data || (Array.isArray(bRes) ? bRes : []);
      if (bList.length > 0) {
        this.branches = bList;
        if (authStore.isAllBranches) {
          this.selectedBranchId = "ALL";
        } else if (!this.selectedBranchId || this.selectedBranchId === "ALL") {
          this.selectedBranchId = authStore.user?.branchId || bList[0].id;
        }

        const exists = this.selectedBranchId === "ALL" || bList.some((b: any) => b.id === this.selectedBranchId);
        if (!exists) {
          this.selectedBranchId = authStore.isAllBranches ? "ALL" : bList[0].id;
        }
        this.expenseForm.branchId = this.selectedBranchId === "ALL" ? bList[0].id : this.selectedBranchId;
      }
      await this.loadFinanceData(this.selectedBranchId);
    } catch (err) {
      console.error("Error onMount keuangan:", err);
    }
  }

  handleCashSort(state: SortState) {
    this.cashSortKey = state.key;
    this.cashSortDirection = state.direction;
    this.cashPage = 1;
  }

  handleShiftSort(state: SortState) {
    this.shiftSortKey = state.key;
    this.shiftSortDirection = state.direction;
    this.shiftPage = 1;
  }

  async handleSaveExpense() {
    if (!this.canManageCashflow) {
      alertStore.danger("Akses Ditolak", "Anda tidak memiliki wewenang mengelola arus kas (finance:cashflow:manage).");
      return;
    }
    if (!this.expenseForm.amount || this.expenseForm.amount <= 0) return;
    this.isSubmittingExpense = true;
    try {
      const amt = Number(this.expenseForm.amount);
      const res = await api.finance.recordCashMutation({
        branchId: this.expenseForm.branchId,
        type: this.expenseForm.type,
        category: this.expenseForm.category,
        account: this.expenseForm.account,
        amount: amt,
        description:
          this.expenseForm.description.trim() ||
          `${this.expenseForm.category} (${this.expenseForm.account})`,
        operator: authStore.user?.fullName || this.expenseForm.operator
      });

      if (res?.success) {
        await this.loadFinanceData(this.selectedBranchId);
        this.expenseForm.description = "";
        this.isAddExpenseModalOpen = false;
        alertStore.toast("Mutasi kas berhasil dicatat.", "success");
      } else {
        alertStore.danger("Gagal Menyimpan Mutasi", res?.error || "Gagal menyimpan mutasi kas");
      }
    } catch (err: any) {
      alertStore.danger("Terjadi Kesalahan", err?.message || "Gagal menyimpan mutasi kas");
    } finally {
      this.isSubmittingExpense = false;
    }
  }

  async handlePayoutSubmit() {
    if (!this.canManageCashflow) {
      alertStore.danger("Akses Ditolak", "Anda tidak memiliki wewenang mengelola arus kas (finance:cashflow:manage).");
      return;
    }
    if (this.payoutAmount <= 0) return;
    this.isSubmittingPayout = true;
    try {
      const targetBranch =
        this.selectedBranchId && this.selectedBranchId !== "ALL"
          ? this.selectedBranchId
          : this.branches[0]?.id;
      const res = await api.finance.recordQrisPayout({
        branchId: targetBranch,
        amount: this.payoutAmount,
        operator: authStore.user?.fullName || "Staf Keuangan"
      });

      if (res?.success) {
        this.payoutSuccess = `Penarikan ${formatRupiah(this.payoutAmount)} berhasil diproses!`;
        await this.loadFinanceData(this.selectedBranchId);
        setTimeout(() => {
          this.payoutSuccess = "";
          this.isPayoutModalOpen = false;
        }, 1500);
      } else {
        alertStore.danger("Gagal Penarikan QRIS", res?.error || "Gagal memproses penarikan QRIS");
      }
    } catch (err: any) {
      alertStore.danger("Terjadi Kesalahan", err?.message || "Gagal memproses penarikan QRIS");
    } finally {
      this.isSubmittingPayout = false;
    }
  }

  openCloseShiftModal(shift: CashierShiftRecord) {
    this.selectedShiftForClose = shift;
    this.actualCountedCashInput = shift.expectedCash;
    this.closeShiftNotes = "Setoran fisik laci kasir sesuai";
    this.closeShiftMode = "DIRECT";
    this.closeShiftDenomCounts = {};
    this.isCloseShiftModalOpen = true;
  }

  async handleConfirmCloseShift() {
    if (!this.selectedShiftForClose) return;
    this.isClosingShift = true;
    try {
      let finalNotes = this.closeShiftNotes;
      if (this.closeShiftMode === "DENOMINATION" && Object.keys(this.closeShiftDenomCounts).length > 0) {
        finalNotes = formatDenominationNotes(this.closeShiftDenomCounts, this.closeShiftNotes);
      }

      const res = await api.shift.close({
        shiftId: this.selectedShiftForClose.id,
        actualCash: Number(this.actualCountedCashInput),
        notes: finalNotes
      });

      if (res?.success) {
        await this.loadFinanceData(this.selectedBranchId);
        this.isCloseShiftModalOpen = false;
        this.selectedShiftForClose = null;
        alertStore.toast("Shift kasir berhasil ditutup.", "success");
      } else {
        alertStore.danger("Gagal Menutup Shift", res?.error || "Gagal menutup shift");
      }
    } catch (err: any) {
      alertStore.danger("Terjadi Kesalahan", err?.message || "Terjadi kesalahan saat menutup shift");
    } finally {
      this.isClosingShift = false;
    }
  }

  async handleDeleteEntry(entry: CashLedgerEntry) {
    if (authStore.user?.role !== "SUPERADMIN" && authStore.user?.role !== "OWNER") {
      alertStore.danger("Akses Ditolak", "Hanya Superuser dan Owner yang berhak menghapus entri buku kas.");
      return;
    }

    const isDebtPayment = entry.id.startsWith("dp-");
    const title = isDebtPayment ? "Batalkan Pembayaran Hutang" : "Hapus Mutasi Kas";
    const message = isDebtPayment
      ? `Yakin ingin membatalkan transaksi pelunasan "${entry.refNumber}" (${entry.description}) senilai ${formatRupiah(entry.amount)}? Saldo sisa tagihan faktur PBF akan dikembalikan secara otomatis.`
      : `Yakin ingin menghapus entri mutasi kas "${entry.refNumber}" (${entry.description || entry.category}) senilai ${formatRupiah(entry.amount)}? Saldo kas akan dihitung ulang secara otomatis.`;

    const isConfirmed = await alertStore.confirm({
      type: "danger",
      title,
      message,
      confirmText: isDebtPayment ? "Ya, Batalkan Pembayaran" : "Ya, Hapus Mutasi",
      cancelText: "Batal"
    });

    if (!isConfirmed) return;

    this.deletingEntryId = entry.id;
    try {
      let res;
      if (isDebtPayment) {
        const debtPaymentId = entry.id.replace("dp-", "");
        res = await api.finance.deleteDebtPayment(debtPaymentId);
      } else {
        res = await api.finance.deleteCashMutation(entry.id);
      }

      if (res?.success) {
        alertStore.toast(
          res.message || `Transaksi ${entry.refNumber} berhasil dihapus.`,
          "success",
          "Berhasil Dihapus"
        );
        await this.loadFinanceData(this.selectedBranchId);
      } else {
        alertStore.danger("Gagal Menghapus Transaksi", res?.error || "Gagal menghapus entri kas");
      }
    } catch (err: any) {
      alertStore.danger("Terjadi Kesalahan", err?.message || "Terjadi kesalahan saat menghapus entri");
    } finally {
      this.deletingEntryId = null;
    }
  }
}
