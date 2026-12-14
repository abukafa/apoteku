<script lang="ts">
  import { onMount } from "svelte";
  import { tenantStore } from "$lib/stores/tenantStore.svelte";
  import { bindUrlTab } from "$lib/utils/useUrlTab.svelte";
  import { CustomerState } from "./customerController.svelte";
  import CustomerHeader from "./components/CustomerHeader.svelte";
  import CustomerMetricCards from "./components/CustomerMetricCards.svelte";
  import CustomerTabs from "./components/CustomerTabs.svelte";
  import CustomerDirectoryTable from "./components/CustomerDirectoryTable.svelte";
  import CustomerReceivableTable from "./components/CustomerReceivableTable.svelte";
  import ModalCustomerForm from "./modals/ModalCustomerForm.svelte";
  import ModalCustomerPayment from "./modals/ModalCustomerPayment.svelte";

  const ctrl = new CustomerState();

  bindUrlTab<"semua" | "piutang">({
    allowedTabs: ["semua", "piutang"],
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
  <title>Pelanggan &bull; {tenantStore.current.name || "Hafidz Farma"}</title>
</svelte:head>

<div class="space-y-6">
  <!-- PAGE HEADER -->
  <CustomerHeader {ctrl} />

  <!-- METRIC CARDS -->
  <CustomerMetricCards {ctrl} />

  <!-- TAB NAVIGATION -->
  <CustomerTabs {ctrl} />

  <!-- TAB TABLES -->
  {#if ctrl.activeTab === "semua"}
    <CustomerDirectoryTable {ctrl} />
  {:else if ctrl.activeTab === "piutang"}
    <CustomerReceivableTable {ctrl} />
  {/if}
</div>

<!-- MODAL TAMBAH / EDIT PELANGGAN -->
<ModalCustomerForm {ctrl} />

<!-- MODAL TERIMA PEMBAYARAN PIUTANG PASIEN -->
<ModalCustomerPayment {ctrl} />
