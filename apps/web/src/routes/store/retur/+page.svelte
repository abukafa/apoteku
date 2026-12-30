<script lang="ts">
  import { onMount } from "svelte";
  import CustomerReturnExchangeModal from "$lib/components/retur/CustomerReturnExchangeModal.svelte";
  import { bindUrlTab } from "$lib/utils/useUrlTab.svelte";
  import { ReturnState } from "./returnController.svelte";
  import ReturnHeader from "./components/ReturnHeader.svelte";
  import ReturnMetricCards from "./components/ReturnMetricCards.svelte";
  import ReturnTabs from "./components/ReturnTabs.svelte";
  import ReturnCustomerTable from "./components/ReturnCustomerTable.svelte";
  import ReturnSupplierTable from "./components/ReturnSupplierTable.svelte";
  import ModalAddReturn from "./modals/ModalAddReturn.svelte";
  import ModalResolvePbfReturn from "./modals/ModalResolvePbfReturn.svelte";
  import ModalReturnDetailPrint from "./modals/ModalReturnDetailPrint.svelte";

  const ctrl = new ReturnState();

  bindUrlTab<"penjualan" | "pembelian">({
    allowedTabs: ["penjualan", "pembelian"],
    defaultTab: "penjualan",
    getTab: () => ctrl.activeTab,
    setTab: (tab) => {
      ctrl.activeTab = tab;
    }
  });

  $effect(() => {
    if (!ctrl.canCustomerReturn && ctrl.canSupplierReturn && ctrl.activeTab === "penjualan") {
      ctrl.activeTab = "pembelian";
    }
  });

  onMount(() => {
    ctrl.init();
  });
</script>

<svelte:head>
  <title>Retur Transaksi - Apotek Hafidz</title>
</svelte:head>

<div class="space-y-6">
  <!-- PAGE HEADER -->
  <ReturnHeader {ctrl} />

  <!-- METRIC CARDS -->
  <ReturnMetricCards {ctrl} />

  <!-- TABS NAVIGATION -->
  <ReturnTabs {ctrl} />

  <!-- TAB TABLES -->
  {#if ctrl.activeTab === "penjualan"}
    <ReturnCustomerTable {ctrl} />
  {:else if ctrl.activeTab === "pembelian"}
    <ReturnSupplierTable {ctrl} />
  {/if}
</div>

<!-- MODAL INPUT RETUR BARU -->
<ModalAddReturn {ctrl} />

<!-- MODAL REKONSILIASI NOTA KREDIT (CN) PBF -->
<ModalResolvePbfReturn {ctrl} />

<!-- MODAL DETAIL & CETAK NOTA RETUR RESMI (A5 PORTRAIT / A4) -->
<ModalReturnDetailPrint {ctrl} />

<!-- MODAL FAKTORISASI: RETUR PENJUALAN & TUKAR BARANG MULTI-ITEM -->
<CustomerReturnExchangeModal
  bind:isOpen={ctrl.isCustomerExchangeModalOpen}
  branchId={ctrl.selectedBranchId !== "ALL" ? ctrl.selectedBranchId : undefined}
  onsuccess={() => ctrl.loadReturnsData(ctrl.selectedBranchId)}
  onclose={() => (ctrl.isCustomerExchangeModalOpen = false)}
/>
