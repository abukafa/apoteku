<script lang="ts">
  import { onMount } from "svelte";
  import { tenantStore } from "$lib/stores/tenantStore.svelte";
  import { bindUrlTab } from "$lib/utils/useUrlTab.svelte";
  import { FinanceState } from "./financeController.svelte";
  import FinanceHeader from "./components/FinanceHeader.svelte";
  import FinanceMetricCards from "./components/FinanceMetricCards.svelte";
  import FinanceQrisBanner from "./components/FinanceQrisBanner.svelte";
  import FinanceTabs from "./components/FinanceTabs.svelte";
  import FinanceCashLedgerTable from "./components/FinanceCashLedgerTable.svelte";
  import FinanceShiftTable from "./components/FinanceShiftTable.svelte";
  import ModalAddExpense from "./modals/ModalAddExpense.svelte";
  import ModalCloseShift from "./modals/ModalCloseShift.svelte";
  import ModalQrisPayout from "./modals/ModalQrisPayout.svelte";

  const finance = new FinanceState();

  bindUrlTab<"buku_kas" | "rekonsiliasi_shift">({
    allowedTabs: ["buku_kas", "rekonsiliasi_shift"],
    defaultTab: "buku_kas",
    slugs: {
      buku_kas: "kas",
      rekonsiliasi_shift: "rekonsiliasi"
    },
    getTab: () => finance.activeTab,
    setTab: (tab) => {
      finance.activeTab = tab;
    }
  });

  onMount(() => {
    finance.init();
  });
</script>

<svelte:head>
  <title>Keuangan &bull; {tenantStore.current.name || "Hafidz Farma"}</title>
</svelte:head>

<div class="space-y-6">
  <!-- PAGE HEADER -->
  <FinanceHeader {finance} />

  <!-- METRIC CARDS -->
  <FinanceMetricCards {finance} />

  <!-- QRIS SETTLEMENT BANNER -->
  <FinanceQrisBanner {finance} />

  <!-- TAB NAVIGATION -->
  <FinanceTabs {finance} />

  <!-- TAB DATA TABLES -->
  {#if finance.activeTab === "buku_kas"}
    <FinanceCashLedgerTable {finance} />
  {:else if finance.activeTab === "rekonsiliasi_shift"}
    <FinanceShiftTable {finance} />
  {/if}
</div>

<!-- MODALS -->
<ModalAddExpense {finance} />
<ModalCloseShift {finance} />
<ModalQrisPayout {finance} />
