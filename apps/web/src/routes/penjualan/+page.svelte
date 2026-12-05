<script lang="ts">
  import { onMount, onDestroy } from "svelte";
  import { tenantStore } from "$lib/stores/tenantStore.svelte";
  import ThermalReceiptSheet from "$lib/components/ui/ThermalReceiptSheet.svelte";
  import { SalesState } from "./salesController.svelte";
  import SalesHeader from "./components/SalesHeader.svelte";
  import SalesMetricCards from "./components/SalesMetricCards.svelte";
  import SalesTabs from "./components/SalesTabs.svelte";
  import SalesTable from "./components/SalesTable.svelte";
  import SalesHeldTable from "./components/SalesHeldTable.svelte";
  import SalesVoidedItemsTable from "./components/SalesVoidedItemsTable.svelte";
  import ModalSalesDetail from "./modals/ModalSalesDetail.svelte";
  import ModalSalesVoid from "./modals/ModalSalesVoid.svelte";
  import ModalSalesHeldDetail from "./modals/ModalSalesHeldDetail.svelte";

  const sales = new SalesState();

  onMount(() => {
    sales.init();
  });

  onDestroy(() => {
    sales.destroy();
  });
</script>

<svelte:head>
  <title>Penjualan &bull; {tenantStore.current.name || "Hafidz Farma"}</title>
</svelte:head>

<div class="space-y-6">
  <!-- PAGE HEADER -->
  <SalesHeader {sales} />

  <!-- METRIC CARDS -->
  <SalesMetricCards {sales} />

  <!-- TAB NAVIGASI UTAMA -->
  <SalesTabs {sales} />

  <!-- TAB CONTENT -->
  {#if sales.activeTab === "VOID_ITEMS"}
    <SalesVoidedItemsTable {sales} />
  {:else if sales.activeTab === "HOLD"}
    <SalesHeldTable {sales} />
  {:else}
    <SalesTable {sales} />
  {/if}
</div>

<!-- MODALS -->
<ModalSalesDetail {sales} />
<ModalSalesVoid {sales} />
<ModalSalesHeldDetail {sales} />

<!-- THERMAL RECEIPT REPRINT -->
<ThermalReceiptSheet receipt={sales.activeReprintReceipt} />
