<script lang="ts">
  import { ShoppingCart, ShoppingBag } from "lucide-svelte";
  import type { ReturnState } from "../returnController.svelte";

  let { ctrl }: { ctrl: ReturnState } = $props();
</script>

<div class="flex items-center gap-2 border-b border-slate-200 text-xs font-bold overflow-x-auto no-scrollbar">
  <button
    type="button"
    onclick={() => (ctrl.activeTab = "penjualan")}
    class="pb-3 px-3 transition-colors relative whitespace-nowrap {ctrl.activeTab === 'penjualan' ? 'text-brand-blue-700' : 'text-slate-500 hover:text-slate-800'}"
  >
    <div class="flex items-center gap-2">
      <ShoppingCart class="w-4 h-4" />
      <span>Retur Penjualan (Dari Pelanggan)</span>
      <span
        class="px-2 py-0.5 rounded-full text-[10px] {ctrl.activeTab === 'penjualan'
          ? 'bg-brand-blue-50 text-brand-blue-700'
          : 'bg-slate-100 text-slate-600'}"
      >
        {ctrl.branchCustomerReturns.length}
      </span>
    </div>
    {#if ctrl.activeTab === "penjualan"}
      <div class="absolute bottom-0 left-0 right-0 h-0.5 bg-brand-blue-700 rounded-full"></div>
    {/if}
  </button>

  <button
    type="button"
    onclick={() => (ctrl.activeTab = "pembelian")}
    class="pb-3 px-3 transition-colors relative whitespace-nowrap {ctrl.activeTab === 'pembelian' ? 'text-brand-blue-700' : 'text-slate-500 hover:text-slate-800'}"
  >
    <div class="flex items-center gap-2">
      <ShoppingBag class="w-4 h-4" />
      <span>Retur Pembelian (Ke Distributor PBF)</span>
      <span
        class="px-2 py-0.5 rounded-full text-[10px] {ctrl.activeTab === 'pembelian'
          ? 'bg-brand-blue-50 text-brand-blue-700'
          : 'bg-slate-100 text-slate-600'}"
      >
        {ctrl.branchSupplierReturns.length}
      </span>
    </div>
    {#if ctrl.activeTab === "pembelian"}
      <div class="absolute bottom-0 left-0 right-0 h-0.5 bg-brand-blue-700 rounded-full"></div>
    {/if}
  </button>
</div>
