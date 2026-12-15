<script lang="ts">
  import { onMount, onDestroy } from "svelte";
  import { WifiOff } from "lucide-svelte";
  import { getOfflineRoutePolicy, isOfflineTabAllowed } from "@apoteku/core";
  import { tenantStore } from "$lib/stores/tenantStore.svelte";
  import { networkStore } from "$lib/stores/networkStore.svelte";
  import { bindUrlTab } from "$lib/utils/useUrlTab.svelte";
  import OfflineRestrictedScreen from "$lib/components/ui/OfflineRestrictedScreen.svelte";
  import OfflineSnapshotBanner from "$lib/components/ui/OfflineSnapshotBanner.svelte";
  import ThermalReceiptSheet from "$lib/components/ui/ThermalReceiptSheet.svelte";
  import { SalesState } from "./salesController.svelte";
  import type { SalesTabType } from "./types";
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

  bindUrlTab<SalesTabType>({
    allowedTabs: ["SEMUA", "VOID", "HOLD", "VOID_ITEMS"],
    defaultTab: "SEMUA",
    slugs: {
      VOID_ITEMS: "nol"
    },
    getTab: () => sales.activeTab,
    setTab: (tab) => {
      sales.handleTabChange(tab);
    }
  });

  onMount(() => {
    sales.init();
  });

  onDestroy(() => {
    sales.destroy();
  });

  const salesOfflinePolicy = getOfflineRoutePolicy("/store/penjualan");
  let isActiveTabAllowedOffline = $derived(
    isOfflineTabAllowed("/store/penjualan", sales.activeTab, networkStore.effectiveOnline)
  );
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
  {#if !isActiveTabAllowedOffline}
    <OfflineRestrictedScreen
      isTabOnly={true}
      title="Tab Audit Membutuhkan Koneksi Internet"
      reason={salesOfflinePolicy.offlineNoticeReason}
    />
  {:else if sales.activeTab === "VOID_ITEMS"}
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
