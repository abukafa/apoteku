import { api } from "$lib/services/api";
import { mockApi } from "$lib/services/mock-api";
import { alertStore } from "$lib/stores/alertStore.svelte";
import { authStore } from "$lib/stores/authStore.svelte";
import { tenantStore } from "$lib/stores/tenantStore.svelte";
import type {
  PurchaseInvoiceRecord,
  PurchaseOrderRecord,
  ConsignmentRecord,
  ConsignmentSettlementRecord
} from "./types";
import { mapPurchaseRecord, fetchInvoiceDetail, fetchSpForPrint } from "./utils";

export class PembelianState {
  // Master Data & State
  invoices = $state<PurchaseInvoiceRecord[]>([]);
  purchaseOrders = $state<PurchaseOrderRecord[]>([]);
  consignments = $state<ConsignmentRecord[]>([]);
  consignmentSettlements = $state<ConsignmentSettlementRecord[]>([]);
  suppliers = $state<any[]>([]);
  products = $state<any[]>([]);
  branches = $state<any[]>([]);

  // Navigation & Filters
  selectedBranchId = $state(authStore.getInitialBranchId({ allowAll: true, fallback: "ALL" }));
  canCreatePO = $derived(authStore.can("purchase:order:create"));
  canReceiveInvoice = $derived(authStore.can("purchase:invoice:receive"));
  canPayDebt = $derived(authStore.can("finance:debt:pay"));
  activeTab = $state<"faktur" | "langsung" | "sp" | "konsinyasi">("faktur");

  // Modals State
  isAddInvoiceModalOpen = $state(false);
  isAddDirectPurchaseModalOpen = $state(false);
  prefillSpForInvoice = $state<PurchaseOrderRecord | null>(null);

  isInvoiceDetailModalOpen = $state(false);
  selectedInvoiceDetail = $state<PurchaseInvoiceRecord | null>(null);

  isAddSpModalOpen = $state(false);
  isPrintSpModalOpen = $state(false);
  selectedSpForPrint = $state<PurchaseOrderRecord | null>(null);

  isPayDebtModalOpen = $state(false);
  selectedInvoiceForPayment = $state<PurchaseInvoiceRecord | null>(null);

  isSettleKsnModalOpen = $state(false);
  selectedKsnForSettle = $state<ConsignmentRecord | null>(null);

  isAddKsnModalOpen = $state(false);

  // Branch-Filtered Collections
  branchInvoices = $derived(
    this.invoices.filter(
      (inv) => this.selectedBranchId === "ALL" || inv.branchId === this.selectedBranchId
    )
  );

  branchCreditInvoices = $derived(
    this.branchInvoices.filter((inv) => inv.isCredit !== false)
  );

  branchDirectPurchases = $derived(
    this.branchInvoices.filter((inv) => inv.isCredit === false)
  );

  branchPurchaseOrders = $derived(
    this.purchaseOrders.filter(
      (sp) => this.selectedBranchId === "ALL" || sp.branchId === this.selectedBranchId
    )
  );

  pendingPurchaseOrders = $derived(
    this.branchPurchaseOrders.filter((sp) => sp.status !== "RECEIVED" && sp.orderType !== "KONSINYASI")
  );

  pendingConsignmentPurchaseOrders = $derived(
    this.branchPurchaseOrders.filter((sp) => sp.status !== "RECEIVED" && sp.orderType === "KONSINYASI")
  );

  branchConsignments = $derived(
    this.consignments.filter(
      (c) =>
        this.selectedBranchId === "ALL" ||
        c.branchId === this.selectedBranchId ||
        (this.selectedBranchId === "1" && this.branches[0]?.id && c.branchId === this.branches[0].id)
    )
  );

  branchSettlements = $derived(
    this.consignmentSettlements.filter(
      (s) =>
        this.selectedBranchId === "ALL" ||
        s.branchId === this.selectedBranchId ||
        (this.selectedBranchId === "1" && this.branches[0]?.id && s.branchId === this.branches[0].id)
    )
  );

  // Reactive Metrics
  totalPurchases = $derived(
    this.branchInvoices.reduce((a, b) => a + b.totalAmount, 0)
  );
  totalDirectPurchases = $derived(
    this.branchDirectPurchases.reduce((a, b) => a + b.totalAmount, 0)
  );
  totalUnpaidDebt = $derived(
    this.branchCreditInvoices.reduce((a, b) => a + Math.max(0, b.totalAmount - b.paidAmount), 0)
  );
  unpaidInvoicesCount = $derived(
    this.branchCreditInvoices.filter((inv) => inv.totalAmount > inv.paidAmount).length
  );
  overdueOrDueInvoices = $derived(
    this.branchCreditInvoices.filter((inv) => inv.status === "OVERDUE" || inv.status === "UNPAID")
  );
  totalConsignmentUnsettled = $derived(
    this.branchConsignments.reduce((a, b) => a + b.unsettledAmount, 0)
  );

  // Data Loading Operations
  async reloadInvoices() {
    try {
      const purRes = await api.erp.getPurchases(100);
      if (purRes?.success && Array.isArray(purRes.data)) {
        this.invoices = purRes.data.map((p: any) => mapPurchaseRecord(p, tenantStore.current.name));
      }
    } catch (_) {}
  }

  async reloadPurchaseOrders() {
    try {
      const poRes = await api.erp.getPurchaseOrders(100);
      if (poRes?.success && Array.isArray(poRes.data)) {
        this.purchaseOrders = poRes.data.map((po: any) => {
          const br = this.branches.find((b: any) => b.id === po.branchId);
          const brPharmacist = Array.isArray(br?.pharmacistName) ? br.pharmacistName[0] : br?.pharmacistName;
          const brSipa = Array.isArray(br?.sipaNumber) ? br.sipaNumber[0] : br?.sipa;
          return {
            ...po,
            branchName: po.branchName || br?.name || tenantStore.current.name,
            branchAddress: po.branchAddress || br?.address || tenantStore.current.address,
            branchPhone: po.branchPhone || br?.phone || tenantStore.current.phone,
            branchSiaNumber: po.branchSiaNumber || br?.siaNumber || br?.sia || tenantStore.current.siaNumber,
            branchSignatureUrl: po.branchSignatureUrl || br?.signatureUrl || tenantStore.current.signatureUrl,
            branchStampUrl: po.branchStampUrl || br?.stampUrl || tenantStore.current.stampUrl,
            pharmacistName: po.pharmacistName || brPharmacist || tenantStore.current.pharmacistName,
            sipa: po.sipa || brSipa || tenantStore.current.sipaNumber
          };
        });
      }
    } catch (_) {}
  }

  async reloadConsignments() {
    try {
      const [ksnRes, stlRes] = await Promise.all([
        api.erp.getConsignments(),
        api.erp.getConsignmentSettlements()
      ]);
      if (ksnRes?.success && Array.isArray(ksnRes.data)) {
        this.consignments = ksnRes.data;
      }
      if (stlRes?.success && Array.isArray(stlRes.data)) {
        this.consignmentSettlements = stlRes.data;
      }
    } catch (_) {}
  }

  async init() {
    try {
      const [purRes, poRes, suppRes, prodRes, branchRes, ksnRes, stlRes] = await Promise.all([
        api.erp.getPurchases(100).catch(() => null),
        api.erp.getPurchaseOrders(100).catch(() => null),
        api.erp.getSuppliers().catch(() => null),
        api.erp.getProducts().catch(() => null),
        api.branches.list().catch(() => null),
        api.erp.getConsignments().catch(() => null),
        api.erp.getConsignmentSettlements().catch(() => null)
      ]);

      if (branchRes?.success && Array.isArray(branchRes.data)) {
        this.branches = branchRes.data;
        const resolved = authStore.resolveBranchSelection(this.branches, {
          allowAll: true,
          currentBranchId: this.selectedBranchId
        });
        this.selectedBranchId = resolved.branchId;
      }

      if (purRes?.success && Array.isArray(purRes.data)) {
        this.invoices = purRes.data.map((p: any) => mapPurchaseRecord(p, tenantStore.current.name));
      }

      if (poRes?.success && Array.isArray(poRes.data)) {
        this.purchaseOrders = poRes.data.map((po: any) => {
          const br = this.branches.find((b: any) => b.id === po.branchId);
          const brPharmacist = Array.isArray(br?.pharmacistName) ? br.pharmacistName[0] : br?.pharmacistName;
          const brSipa = Array.isArray(br?.sipaNumber) ? br.sipaNumber[0] : br?.sipa;
          return {
            ...po,
            branchName: po.branchName || br?.name || tenantStore.current.name,
            branchAddress: po.branchAddress || br?.address || tenantStore.current.address,
            branchPhone: po.branchPhone || br?.phone || tenantStore.current.phone,
            branchSiaNumber: po.branchSiaNumber || br?.siaNumber || br?.sia || tenantStore.current.siaNumber,
            branchSignatureUrl: po.branchSignatureUrl || br?.signatureUrl || tenantStore.current.signatureUrl,
            branchStampUrl: po.branchStampUrl || br?.stampUrl || tenantStore.current.stampUrl,
            pharmacistName: po.pharmacistName || brPharmacist || tenantStore.current.pharmacistName,
            sipa: po.sipa || brSipa || tenantStore.current.sipaNumber
          };
        });
      }

      if (suppRes?.success && Array.isArray(suppRes.data)) {
        this.suppliers = suppRes.data;
      }

      if (prodRes?.success && Array.isArray(prodRes.data)) {
        this.products = prodRes.data;
      }

      if (ksnRes?.success && Array.isArray(ksnRes.data)) {
        this.consignments = ksnRes.data;
      }

      if (stlRes?.success && Array.isArray(stlRes.data)) {
        this.consignmentSettlements = stlRes.data;
      }
    } catch (err: any) {
      alertStore.danger("Gagal Memuat Data", err?.message || "Terjadi kesalahan saat memuat master pembelian.");
    }
  }

  // Invoice & Consignment Handlers
  async handleDeleteInvoice(inv: PurchaseInvoiceRecord) {
    if (!this.canReceiveInvoice) {
      alertStore.danger("Akses Ditolak", "Anda tidak memiliki wewenang membatalkan pembelian (purchase:invoice:receive).");
      return;
    }
    const isDirect = inv.isCredit === false;
    if (!isDirect && inv.paidAmount > 0) {
      alertStore.warning("Tidak Dapat Dihapus", "Faktur kredit yang sudah memiliki riwayat pembayaran tidak dapat dihapus.");
      return;
    }

    const confirmed = await alertStore.confirm({
      type: "danger",
      title: isDirect ? "Batalkan / Void Pembelian Langsung" : "Batalkan / Void Faktur Pembelian",
      message: isDirect
        ? `Apakah Anda yakin ingin membatalkan Pembelian Langsung ${inv.invoiceNumber}?\n\nStok obat yang masuk akan ditarik kembali dan mutasi kas keluar terkait akan dibatalkan otomatis (khusus Kas Laci hanya bisa dibatalkan selama shift kasir masih terbuka).`
        : `Apakah Anda yakin ingin membatalkan Faktur ${inv.invoiceNumber}?\n\nStok obat yang masuk dari faktur ini akan ditarik kembali dan status Surat Pesanan (SP) terkait akan dipulihkan otomatis.`,
      confirmText: isDirect ? "Ya, Batalkan Pembelian" : "Ya, Batalkan Faktur",
      cancelText: "Kembali"
    });
    if (!confirmed) return;

    try {
      const res = await api.erp.deletePurchase(inv.id);
      if (res?.success) {
        await Promise.all([this.reloadInvoices(), this.reloadPurchaseOrders()]);
        alertStore.success(
          isDirect ? "Pembelian Langsung Dibatalkan" : "Faktur Dibatalkan",
          res.message || `${isDirect ? "Pembelian Langsung" : "Faktur"} ${inv.invoiceNumber} berhasil dibatalkan.`
        );
      } else {
        alertStore.danger("Gagal Membatalkan", res?.error || "Terjadi kesalahan sistem.");
      }
    } catch (err: any) {
      alertStore.danger("Gagal Membatalkan", err?.message || "Terjadi gangguan jaringan.");
    }
  }

  openReceiveSpIntoInvoice(sp: PurchaseOrderRecord) {
    this.prefillSpForInvoice = sp;
    this.isAddInvoiceModalOpen = true;
  }

  async openInvoiceDetail(inv: PurchaseInvoiceRecord) {
    this.selectedInvoiceDetail = inv;
    this.isInvoiceDetailModalOpen = true;
    this.selectedInvoiceDetail = await fetchInvoiceDetail(inv);
  }

  openDebtPayment(inv: PurchaseInvoiceRecord) {
    if (!this.canPayDebt) {
      alertStore.danger("Akses Ditolak", "Anda tidak memiliki hak akses pelunasan hutang (finance:debt:pay).");
      return;
    }
    this.selectedInvoiceForPayment = inv;
    this.isPayDebtModalOpen = true;
  }

  openAddSpModal() {
    this.isAddSpModalOpen = true;
  }

  openAddKsnModal(prefillSp?: PurchaseOrderRecord) {
    this.isAddKsnModalOpen = true;
  }

  openKsnSettleModal(ksn: ConsignmentRecord) {
    this.selectedKsnForSettle = ksn;
    this.isSettleKsnModalOpen = true;
  }

  async openPrintSpModal(sp: PurchaseOrderRecord) {
    this.selectedSpForPrint = await fetchSpForPrint(sp, this.branches, tenantStore.current);
    this.isPrintSpModalOpen = true;
  }

  async handleDeleteConsignment(ksn: ConsignmentRecord) {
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
          this.reloadConsignments(),
          this.reloadPurchaseOrders(),
          api.erp.getProducts().then((pRes) => {
            if (pRes?.success && Array.isArray(pRes.data)) this.products = pRes.data;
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
}
