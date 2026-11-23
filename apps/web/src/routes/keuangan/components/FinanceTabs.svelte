<script lang="ts">
  import type { FinanceState } from "../financeController.svelte";

  let { finance }: { finance: FinanceState } = $props();
</script>

<div class="flex items-center gap-2 border-b border-slate-200 text-xs font-bold overflow-x-auto no-scrollbar">
  <button
    type="button"
    onclick={() => (finance.activeTab = "buku_kas")}
    class="pb-3 px-3 transition-colors relative whitespace-nowrap cursor-pointer {finance.activeTab === 'buku_kas' ? 'text-brand-blue-700' : 'text-slate-500 hover:text-slate-800'}"
  >
    <span>Buku Kas & Mutasi Harian ({finance.branchCashEntries.length})</span>
    {#if finance.activeTab === "buku_kas"}
      <div class="absolute bottom-0 left-0 right-0 h-0.5 bg-brand-blue-700 rounded-full"></div>
    {/if}
  </button>

  <button
    type="button"
    onclick={() => (finance.activeTab = "rekonsiliasi_shift")}
    class="pb-3 px-3 transition-colors relative whitespace-nowrap cursor-pointer {finance.activeTab === 'rekonsiliasi_shift' ? 'text-brand-blue-700' : 'text-slate-500 hover:text-slate-800'}"
  >
    <span>Rekonsiliasi & Tutup Shift Kasir ({finance.branchShiftRecords.length})</span>
    {#if finance.activeTab === "rekonsiliasi_shift"}
      <div class="absolute bottom-0 left-0 right-0 h-0.5 bg-brand-blue-700 rounded-full"></div>
    {/if}
  </button>
</div>
