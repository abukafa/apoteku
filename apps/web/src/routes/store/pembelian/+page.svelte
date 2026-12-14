<script lang="ts">
  import { onMount } from "svelte";
  import { Banknote, FileText, Printer, Truck } from "lucide-svelte";
  import { api } from "$lib/services/api";
  import { tenantStore } from "$lib/stores/tenantStore.svelte";
  import { bindUrlTab } from "$lib/utils/useUrlTab.svelte";
  import { PembelianState } from "./pembelianController.svelte";
  import PembelianHeader from "./components/PembelianHeader.svelte";
  import PembelianMetricCards from "./components/PembelianMetricCards.svelte";
  import PembelianModals from "./components/PembelianModals.svelte";
  import TabFakturPembelian from "./tabs/TabFakturPembelian.svelte";
  import TabPembelianLangsung from "./tabs/TabPembelianLangsung.svelte";
  import TabSuratPesanan from "./tabs/TabSuratPesanan.svelte";
  import TabKonsinyasi from "./tabs/TabKonsinyasi.svelte";

  const ctrl = new PembelianState();

  bindUrlTab<"faktur" | "langsung" | "sp" | "konsinyasi">({
    allowedTabs: ["faktur", "langsung", "sp", "konsinyasi"],
    defaultTab: "faktur",
    getTab: () => ctrl.activeTab,
    setTab: (tab) => {
      ctrl.activeTab = tab;
    }
  });

  onMount(() => {
    ctrl.init();
  });
</script>

<svelte:head>
  <title>Pembelian &bull; {tenantStore.current.name || "Hafidz Farma"}</title>
  {#if ctrl.isPrintSpModalOpen}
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
    branches={ctrl.branches}
    bind:selectedBranchId={ctrl.selectedBranchId}
    canCreatePO={ctrl.canCreatePO}
    canReceiveInvoice={ctrl.canReceiveInvoice}
    onOpenAddSp={() => ctrl.openAddSpModal()}
    onOpenDirectPurchase={() => {
      ctrl.isAddDirectPurchaseModalOpen = true;
    }}
    onOpenInputInvoice={() => {
      ctrl.prefillSpForInvoice = null;
      ctrl.isAddInvoiceModalOpen = true;
    }}
  />

  <!-- METRIC CARDS -->
  <PembelianMetricCards
    totalPurchases={ctrl.totalPurchases}
    purchasesCount={ctrl.branchCreditInvoices.length}
    directPurchasesCount={ctrl.branchDirectPurchases.length}
    totalUnpaidDebt={ctrl.totalUnpaidDebt}
    unpaidInvoicesCount={ctrl.unpaidInvoicesCount}
    overdueOrDueInvoices={ctrl.overdueOrDueInvoices}
    totalConsignmentUnsettled={ctrl.totalConsignmentUnsettled}
    activeConsignmentsCount={ctrl.branchConsignments.filter((c) => c.status !== "SETTLED").length}
  />

  <!-- TAB NAVIGATION -->
  <div class="flex items-center gap-2 border-b border-slate-200 text-xs font-bold overflow-x-auto no-scrollbar">
    <button
      type="button"
      onclick={() => (ctrl.activeTab = "faktur")}
      class="pb-3 px-3 transition-colors relative whitespace-nowrap cursor-pointer {ctrl.activeTab === 'faktur' ? 'text-brand-blue-700' : 'text-slate-500 hover:text-slate-800'}"
    >
      <div class="flex items-center gap-2">
        <FileText class="w-4 h-4" />
        <span>Faktur PBF (Tempo)</span>
        <span class="px-2 py-0.5 rounded-full text-[10px] {ctrl.activeTab === 'faktur' ? 'bg-brand-blue-50 text-brand-blue-700' : 'bg-slate-100 text-slate-600'}">
          {ctrl.branchCreditInvoices.length}
        </span>
      </div>
      {#if ctrl.activeTab === "faktur"}
        <div class="absolute bottom-0 left-0 right-0 h-0.5 bg-brand-blue-700 rounded-full"></div>
      {/if}
    </button>

    <button
      type="button"
      onclick={() => (ctrl.activeTab = "langsung")}
      class="pb-3 px-3 transition-colors relative whitespace-nowrap cursor-pointer {ctrl.activeTab === 'langsung' ? 'text-emerald-700' : 'text-slate-500 hover:text-slate-800'}"
    >
      <div class="flex items-center gap-2">
        <Banknote class="w-4 h-4" />
        <span>Pembelian Langsung</span>
        <span class="px-2 py-0.5 rounded-full text-[10px] {ctrl.activeTab === 'langsung' ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'}">
          {ctrl.branchDirectPurchases.length}
        </span>
      </div>
      {#if ctrl.activeTab === "langsung"}
        <div class="absolute bottom-0 left-0 right-0 h-0.5 bg-emerald-600 rounded-full"></div>
      {/if}
    </button>

    <button
      type="button"
      onclick={() => (ctrl.activeTab = "sp")}
      class="pb-3 px-3 transition-colors relative whitespace-nowrap {ctrl.activeTab === 'sp' ? 'text-brand-blue-700' : 'text-slate-500 hover:text-slate-800'}"
    >
      <div class="flex items-center gap-2">
        <Printer class="w-4 h-4" />
        <span>Surat Pesanan (SP)</span>
        <span class="px-2 py-0.5 rounded-full text-[10px] {ctrl.activeTab === 'sp' ? 'bg-brand-blue-50 text-brand-blue-700' : 'bg-slate-100 text-slate-600'}">
          {ctrl.branchPurchaseOrders.length}
        </span>
      </div>
      {#if ctrl.activeTab === "sp"}
        <div class="absolute bottom-0 left-0 right-0 h-0.5 bg-brand-blue-700 rounded-full"></div>
      {/if}
    </button>

    <button
      type="button"
      onclick={() => (ctrl.activeTab = "konsinyasi")}
      class="pb-3 px-3 transition-colors relative whitespace-nowrap {ctrl.activeTab === 'konsinyasi' ? 'text-brand-blue-700' : 'text-slate-500 hover:text-slate-800'}"
    >
      <div class="flex items-center gap-2">
        <Truck class="w-4 h-4" />
        <span>Konsinyasi</span>
        <span class="px-2 py-0.5 rounded-full text-[10px] {ctrl.activeTab === 'konsinyasi' ? 'bg-brand-blue-50 text-brand-blue-700' : 'bg-slate-100 text-slate-600'}">
          {ctrl.branchConsignments.length}
        </span>
      </div>
      {#if ctrl.activeTab === "konsinyasi"}
        <div class="absolute bottom-0 left-0 right-0 h-0.5 bg-brand-blue-700 rounded-full"></div>
      {/if}
    </button>
  </div>

  <!-- TAB TABLES -->
  {#if ctrl.activeTab === "faktur"}
    <TabFakturPembelian
      invoices={ctrl.branchCreditInvoices}
      canPayDebt={ctrl.canPayDebt}
      canReceiveInvoice={ctrl.canReceiveInvoice}
      onViewDetail={(inv) => ctrl.openInvoiceDetail(inv)}
      onPayDebt={(inv) => ctrl.openDebtPayment(inv)}
      onDeleteInvoice={(inv) => ctrl.handleDeleteInvoice(inv)}
    />
  {:else if ctrl.activeTab === "langsung"}
    <TabPembelianLangsung
      purchases={ctrl.branchDirectPurchases}
      canReceiveInvoice={ctrl.canReceiveInvoice}
      onOpenAddDirect={() => (ctrl.isAddDirectPurchaseModalOpen = true)}
      onViewDetail={(inv) => ctrl.openInvoiceDetail(inv)}
      onDeletePurchase={(inv) => ctrl.handleDeleteInvoice(inv)}
    />
  {:else if ctrl.activeTab === "sp"}
    <TabSuratPesanan
      purchaseOrders={ctrl.branchPurchaseOrders}
      canReceiveInvoice={ctrl.canReceiveInvoice}
      onReceiveSp={(sp) => ctrl.openReceiveSpIntoInvoice(sp)}
      onReceiveKsn={(sp) => ctrl.openAddKsnModal(sp)}
      onPrintSp={(sp) => ctrl.openPrintSpModal(sp)}
    />
  {:else if ctrl.activeTab === "konsinyasi"}
    <TabKonsinyasi
      consignments={ctrl.branchConsignments}
      settlements={ctrl.branchSettlements}
      canReceiveInvoice={ctrl.canReceiveInvoice}
      onOpenAddKsn={() => ctrl.openAddKsnModal()}
      onOpenSettleKsn={(ksn) => ctrl.openKsnSettleModal(ksn)}
      onDeleteConsignment={(ksn) => ctrl.handleDeleteConsignment(ksn)}
    />
  {/if}
</div>

<!-- MODALS -->
<PembelianModals
  bind:isInputInvoiceOpen={ctrl.isAddInvoiceModalOpen}
  bind:isDirectPurchaseOpen={ctrl.isAddDirectPurchaseModalOpen}
  bind:isInvoiceDetailOpen={ctrl.isInvoiceDetailModalOpen}
  bind:isPayDebtOpen={ctrl.isPayDebtModalOpen}
  bind:isCreateSpOpen={ctrl.isAddSpModalOpen}
  bind:isPrintSpOpen={ctrl.isPrintSpModalOpen}
  bind:isSettleKsnOpen={ctrl.isSettleKsnModalOpen}
  bind:isAddKsnOpen={ctrl.isAddKsnModalOpen}
  prefillSpForInvoice={ctrl.prefillSpForInvoice}
  selectedInvoiceDetail={ctrl.selectedInvoiceDetail}
  selectedInvoiceForPayment={ctrl.selectedInvoiceForPayment}
  selectedSpForPrint={ctrl.selectedSpForPrint}
  selectedKsnForSettle={ctrl.selectedKsnForSettle}
  suppliers={ctrl.suppliers}
  products={ctrl.products}
  branches={ctrl.branches}
  selectedBranchId={ctrl.selectedBranchId}
  purchaseOrders={ctrl.branchPurchaseOrders}
  invoices={ctrl.branchInvoices}
  pendingPurchaseOrders={ctrl.pendingPurchaseOrders}
  pendingConsignmentPurchaseOrders={ctrl.pendingConsignmentPurchaseOrders}
  canReceiveInvoice={ctrl.canReceiveInvoice}
  canCreatePO={ctrl.canCreatePO}
  canPayDebt={ctrl.canPayDebt}
  onInvoiceSaved={async () => {
    await Promise.all([
      ctrl.reloadInvoices(),
      ctrl.reloadPurchaseOrders(),
      api.erp.getProducts().then((pRes) => {
        if (pRes?.success && Array.isArray(pRes.data)) ctrl.products = pRes.data;
      })
    ]);
  }}
  onPurchaseOrderSaved={async () => {
    await ctrl.reloadPurchaseOrders();
  }}
  onConsignmentSaved={async () => {
    await Promise.all([ctrl.reloadConsignments(), ctrl.reloadPurchaseOrders()]);
  }}
  onReloadProducts={async () => {
    const pRes = await api.erp.getProducts();
    if (pRes?.success && Array.isArray(pRes.data)) ctrl.products = pRes.data;
  }}
/>
