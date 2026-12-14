<script lang="ts">
  import { onMount } from "svelte";
  import { bindUrlTab } from "$lib/utils/useUrlTab.svelte";
  import { SupplierState } from "./supplierController.svelte";
  import SupplierHeader from "./components/SupplierHeader.svelte";
  import SupplierMetricCards from "./components/SupplierMetricCards.svelte";
  import SupplierTabs from "./components/SupplierTabs.svelte";
  import SupplierDirectoryTable from "./components/SupplierDirectoryTable.svelte";
  import SupplierDebtTable from "./components/SupplierDebtTable.svelte";
  import SupplierPaymentHistoryTable from "./components/SupplierPaymentHistoryTable.svelte";
  import ModalSupplierForm from "./modals/ModalSupplierForm.svelte";
  import ModalPayPbfDebt from "./modals/ModalPayPbfDebt.svelte";

  const ctrl = new SupplierState();

  bindUrlTab<"semua" | "hutang" | "riwayat">({
    allowedTabs: ["semua", "hutang", "riwayat"],
    defaultTab: "semua",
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
  <title>Supplier & Distributor PBF | Apoteku.com</title>
</svelte:head>

<div class="space-y-6">
  <!-- PAGE HEADER -->
  <SupplierHeader {ctrl} />

  <!-- METRIC CARDS -->
  <SupplierMetricCards {ctrl} />

  <!-- TAB NAVIGATION -->
  <SupplierTabs {ctrl} />

  <!-- TAB TABLES -->
  {#if ctrl.activeTab === "semua"}
    <SupplierDirectoryTable {ctrl} />
  {:else if ctrl.activeTab === "hutang"}
    <SupplierDebtTable {ctrl} />
  {:else if ctrl.activeTab === "riwayat"}
    <SupplierPaymentHistoryTable {ctrl} />
  {/if}
</div>

<!-- MODAL TAMBAH / EDIT PBF -->
<ModalSupplierForm {ctrl} />

<!-- MODAL PELUNASAN HUTANG PBF -->
<ModalPayPbfDebt {ctrl} />
