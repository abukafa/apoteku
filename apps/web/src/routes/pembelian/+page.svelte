<script lang="ts">
  import { onMount } from "svelte";
  import { FileText, Printer, Truck } from "lucide-svelte";
  import { alertStore } from "$lib/stores/alertStore.svelte";
  import { api } from "$lib/services/api";
  import { mockApi } from "$lib/services/mock-api";
  import { authStore } from "$lib/stores/authStore.svelte";
  import { tenantStore } from "$lib/stores/tenantStore.svelte";
  import type {
    PurchaseInvoiceRecord,
    PurchaseOrderRecord,
    ConsignmentRecord,
    ConsignmentSettlementRecord
  } from "./types";
  import { mapPurchaseRecord, fetchInvoiceDetail, fetchSpForPrint } from "./utils";
  import PembelianHeader from "./components/PembelianHeader.svelte";
  import PembelianMetricCards from "./components/PembelianMetricCards.svelte";
  import PembelianModals from "./components/PembelianModals.svelte";
  import TabFakturPembelian from "./tabs/TabFakturPembelian.svelte";
  import TabSuratPesanan from "./tabs/TabSuratPesanan.svelte";
  import TabKonsinyasi from "./tabs/TabKonsinyasi.svelte";

  // Master Data & State
  let invoices = $state<PurchaseInvoiceRecord[]>([]);
  let purchaseOrders = $state<PurchaseOrderRecord[]>([]);
  let consignments = $state<ConsignmentRecord[]>([]);
  let consignmentSettlements = $state<ConsignmentSettlementRecord[]>([]);
  let suppliers = $state<any[]>([]);
  let products = $state<any[]>([]);
  let branches = $state<any[]>([]);

  // Navigation & Filters
  let selectedBranchId = $state(authStore.isAllBranches ? "ALL" : (authStore.user?.branchId || "1"));
  const canCreatePO = $derived(authStore.can("purchase:order:create"));
  const canReceiveInvoice = $derived(authStore.can("purchase:invoice:receive"));
  const canPayDebt = $derived(authStore.can("finance:debt:pay"));
  let activeTab = $state<"faktur" | "sp" | "konsinyasi">("faktur");

  async function reloadInvoices() {
    try {
      const purRes = await api.erp.getPurchases(100);
      if (purRes?.success && Array.isArray(purRes.data)) {
        invoices = purRes.data.map((p: any) => mapPurchaseRecord(p, tenantStore.current.name));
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
    try {
      const [purRes, poRes, suppRes, prodRes, branchRes, ksnRes, stlRes] = await Promise.all([
        api.erp.getPurchases(100),
        api.erp.getPurchaseOrders(100),
        api.erp.getSuppliers(),
        api.erp.getProducts(),
        api.branches.list(),
        api.erp.getConsignments(),
        api.erp.getConsignmentSettlements()
      ]);

      if (branchRes?.success && Array.isArray(branchRes.data)) {
        branches = branchRes.data;
      }

      if (purRes?.success && Array.isArray(purRes.data)) {
        invoices = purRes.data.map((p: any) => mapPurchaseRecord(p, tenantStore.current.name));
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

      if (suppRes?.success && Array.isArray(suppRes.data)) {
        suppliers = suppRes.data;
      }

      if (prodRes?.success && Array.isArray(prodRes.data)) {
        products = prodRes.data;
      }

      if (ksnRes?.success && Array.isArray(ksnRes.data)) {
        consignments = ksnRes.data;
      }

      if (stlRes?.success && Array.isArray(stlRes.data)) {
        consignmentSettlements = stlRes.data;
      }
    } catch (err: any) {
      alertStore.danger("Gagal Memuat Data", err?.message || "Terjadi kesalahan saat memuat master pembelian.");
    }
  });

  // Modals State
  let isAddInvoiceModalOpen = $state(false);
  let prefillSpForInvoice = $state<PurchaseOrderRecord | null>(null);

  let isInvoiceDetailModalOpen = $state(false);
  let selectedInvoiceDetail = $state<PurchaseInvoiceRecord | null>(null);

  let isAddSpModalOpen = $state(false);
  let isPrintSpModalOpen = $state(false);
  let selectedSpForPrint = $state<PurchaseOrderRecord | null>(null);

  let isPayDebtModalOpen = $state(false);
  let selectedInvoiceForPayment = $state<PurchaseInvoiceRecord | null>(null);

  let isSettleKsnModalOpen = $state(false);
  let selectedKsnForSettle = $state<ConsignmentRecord | null>(null);

  let isAddKsnModalOpen = $state(false);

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

  function openReceiveSpIntoInvoice(sp: PurchaseOrderRecord) {
    prefillSpForInvoice = sp;
    isAddInvoiceModalOpen = true;
  }

  async function openInvoiceDetail(inv: PurchaseInvoiceRecord) {
    selectedInvoiceDetail = inv;
    isInvoiceDetailModalOpen = true;
    selectedInvoiceDetail = await fetchInvoiceDetail(inv);
  }

  function openDebtPayment(inv: PurchaseInvoiceRecord) {
    if (!canPayDebt) {
      alertStore.danger("Akses Ditolak", "Anda tidak memiliki hak akses pelunasan hutang (finance:debt:pay).");
      return;
    }
    selectedInvoiceForPayment = inv;
    isPayDebtModalOpen = true;
  }

  function openAddSpModal() {
    isAddSpModalOpen = true;
  }

  function openAddKsnModal(prefillSp?: PurchaseOrderRecord) {
    isAddKsnModalOpen = true;
  }

  function openKsnSettleModal(ksn: ConsignmentRecord) {
    selectedKsnForSettle = ksn;
    isSettleKsnModalOpen = true;
  }

  async function openPrintSpModal(sp: PurchaseOrderRecord) {
    selectedSpForPrint = await fetchSpForPrint(sp, branches, tenantStore.current);
    isPrintSpModalOpen = true;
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
  <PembelianHeader
    {branches}
    bind:selectedBranchId
    {canCreatePO}
    {canReceiveInvoice}
    onOpenAddSp={openAddSpModal}
    onOpenInputInvoice={() => {
      prefillSpForInvoice = null;
      isAddInvoiceModalOpen = true;
    }}
  />

  <!-- METRIC CARDS -->
  <PembelianMetricCards
    {totalPurchases}
    purchasesCount={branchInvoices.length}
    {totalUnpaidDebt}
    {unpaidInvoicesCount}
    {overdueOrDueInvoices}
    {totalConsignmentUnsettled}
    activeConsignmentsCount={branchConsignments.filter((c) => c.status !== "SETTLED").length}
  />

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

  <!-- TAB CONTENT -->
  {#if activeTab === "faktur"}
    <TabFakturPembelian
      invoices={branchInvoices}
      {canPayDebt}
      {canReceiveInvoice}
      onPayDebt={openDebtPayment}
      onViewDetail={openInvoiceDetail}
      onDeleteInvoice={handleDeleteInvoice}
    />
  {:else if activeTab === "sp"}
    <TabSuratPesanan
      purchaseOrders={branchPurchaseOrders}
      {canReceiveInvoice}
      onReceiveSp={openReceiveSpIntoInvoice}
      onReceiveKsn={openAddKsnModal}
      onPrintSp={openPrintSpModal}
    />
  {:else if activeTab === "konsinyasi"}
    <TabKonsinyasi
      consignments={branchConsignments}
      settlements={branchSettlements}
      {canReceiveInvoice}
      onOpenAddKsn={openAddKsnModal}
      onOpenSettleKsn={openKsnSettleModal}
      onDeleteConsignment={handleDeleteConsignment}
    />
  {/if}
</div>

<!-- MODALS -->
<PembelianModals
  bind:isInputInvoiceOpen={isAddInvoiceModalOpen}
  bind:isInvoiceDetailOpen={isInvoiceDetailModalOpen}
  bind:isPayDebtOpen={isPayDebtModalOpen}
  bind:isCreateSpOpen={isAddSpModalOpen}
  bind:isPrintSpOpen={isPrintSpModalOpen}
  bind:isSettleKsnOpen={isSettleKsnModalOpen}
  bind:isAddKsnOpen={isAddKsnModalOpen}
  {prefillSpForInvoice}
  {selectedInvoiceDetail}
  {selectedInvoiceForPayment}
  {selectedSpForPrint}
  {selectedKsnForSettle}
  {branches}
  {suppliers}
  {products}
  {purchaseOrders}
  {pendingPurchaseOrders}
  {pendingConsignmentPurchaseOrders}
  {invoices}
  {selectedBranchId}
  {canReceiveInvoice}
  {canCreatePO}
  {canPayDebt}
  onInvoiceSaved={async () => {
    await Promise.all([reloadInvoices(), reloadPurchaseOrders()]);
  }}
  onPurchaseOrderSaved={async () => {
    await reloadPurchaseOrders();
  }}
  onConsignmentSaved={async () => {
    await reloadConsignments();
  }}
  onReloadProducts={async () => {
    const pRes = await api.erp.getProducts();
    if (pRes?.success && Array.isArray(pRes.data)) products = pRes.data;
  }}
/>
