<script lang="ts">
  import { onMount } from "svelte";
  import { FileText, Printer, Truck } from "lucide-svelte";
  import { api } from "$lib/services/api";
  import { tenantStore } from "$lib/stores/tenantStore.svelte";
  import { PembelianState } from "./pembelianController.svelte";
  import PembelianHeader from "./components/PembelianHeader.svelte";
  import PembelianMetricCards from "./components/PembelianMetricCards.svelte";
  import PembelianModals from "./components/PembelianModals.svelte";
  import TabFakturPembelian from "./tabs/TabFakturPembelian.svelte";
  import TabSuratPesanan from "./tabs/TabSuratPesanan.svelte";
  import TabKonsinyasi from "./tabs/TabKonsinyasi.svelte";

  const ctrl = new PembelianState();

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
    onOpenInputInvoice={() => {
      ctrl.prefillSpForInvoice = null;
      ctrl.isAddInvoiceModalOpen = true;
    }}
  />

  <!-- METRIC CARDS -->
  <PembelianMetricCards
    totalPurchases={ctrl.totalPurchases}
    purchasesCount={ctrl.branchInvoices.length}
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
      class="pb-3 px-3 transition-colors relative whitespace-nowrap {ctrl.activeTab === 'faktur' ? 'text-brand-blue-700' : 'text-slate-500 hover:text-slate-800'}"
    >
      <div class="flex items-center gap-2">
        <FileText class="w-4 h-4" />
        <span>Faktur Pembelian Reguler</span>
        <span class="px-2 py-0.5 rounded-full text-[10px] {ctrl.activeTab === 'faktur' ? 'bg-brand-blue-50 text-brand-blue-700' : 'bg-slate-100 text-slate-600'}">
          {ctrl.branchInvoices.length}
        </span>
      </div>
      {#if ctrl.activeTab === "faktur"}
        <div class="absolute bottom-0 left-0 right-0 h-0.5 bg-brand-blue-700 rounded-full"></div>
      {/if}
    </button>

    <button
      type="button"
      onclick={() => (ctrl.activeTab = "sp")}
      class="pb-3 px-3 transition-colors relative whitespace-nowrap {ctrl.activeTab === 'sp' ? 'text-brand-blue-700' : 'text-slate-500 hover:text-slate-800'}"
    >
      <div class="flex items-center gap-2">
        <Printer class="w-4 h-4" />
        <span>Surat Pesanan (SP) Resmi</span>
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
        <span>Titipan Konsinyasi PBF</span>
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
      invoices={ctrl.branchInvoices}
      canPayDebt={ctrl.canPayDebt}
      canReceiveInvoice={ctrl.canReceiveInvoice}
      onViewDetail={(inv) => ctrl.openInvoiceDetail(inv)}
      onPayDebt={(inv) => ctrl.openDebtPayment(inv)}
      onDeleteInvoice={(inv) => ctrl.handleDeleteInvoice(inv)}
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
    await Promise.all([ctrl.reloadInvoices(), ctrl.reloadPurchaseOrders()]);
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
