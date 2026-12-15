<script lang="ts">
  import { ShoppingCart, Ban, PauseCircle, ShieldAlert, Lock } from "lucide-svelte";
  import { isOfflineTabAllowed } from "@apoteku/core";
  import { networkStore } from "$lib/stores/networkStore.svelte";
  import type { SalesState } from "../salesController.svelte";

  let { sales }: { sales: SalesState } = $props();
</script>

<div class="flex items-center gap-2 border-b border-slate-200 text-xs font-bold overflow-x-auto pb-1 no-scrollbar">
  <!-- TAB 1: BUKU CATATAN PENJUALAN -->
  <button
    type="button"
    onclick={() => sales.handleTabChange("SEMUA")}
    class="pb-3 px-3 transition-colors relative whitespace-nowrap cursor-pointer {sales.activeTab === 'SEMUA' ? 'text-brand-blue-700' : 'text-slate-500 hover:text-slate-800'}"
  >
    <div class="flex items-center gap-2">
      <ShoppingCart class="w-4 h-4" />
      <span>Penjualan</span>
      <span class="px-2 py-0.5 rounded-full text-[10px] {sales.activeTab === 'SEMUA' ? 'bg-brand-blue-50 text-brand-blue-700 font-bold' : 'bg-slate-100 text-slate-500'}">
        {sales.activeSalesCount}
      </span>
    </div>
    {#if sales.activeTab === "SEMUA"}
      <div class="absolute bottom-0 left-0 right-0 h-0.5 bg-brand-blue-700 rounded-full"></div>
    {/if}
  </button>

  <div class="h-5 w-px bg-slate-300 mx-1 shrink-0 self-center"></div>

  <!-- TAB AUDIT: VOID TRANSAKSI -->
  <button
    type="button"
    onclick={() => sales.handleTabChange("VOID")}
    class="pb-3 px-3 transition-colors relative whitespace-nowrap cursor-pointer {sales.activeTab === 'VOID' ? 'text-red-700' : 'text-slate-500 hover:text-slate-800'} {!isOfflineTabAllowed('/store/penjualan', 'VOID', networkStore.effectiveOnline) ? 'opacity-50' : ''}"
  >
    <div class="flex items-center gap-2">
      <Ban class="w-4 h-4 text-red-600" />
      <span>Void (Dibatalkan)</span>
      {#if !isOfflineTabAllowed('/store/penjualan', 'VOID', networkStore.effectiveOnline)}
        <Lock class="w-3 h-3 text-amber-500" />
      {:else}
        <span class="px-2 py-0.5 rounded-full text-[10px] font-bold {sales.activeTab === 'VOID' ? 'bg-red-50 text-red-700 border border-red-200' : 'bg-slate-100 text-slate-500'}">
          {sales.voidedSalesCount}
        </span>
      {/if}
    </div>
    {#if sales.activeTab === "VOID"}
      <div class="absolute bottom-0 left-0 right-0 h-0.5 bg-red-600 rounded-full"></div>
    {/if}
  </button>

  <!-- TAB AUDIT: ANTREAN PENDING (HOLD) -->
  <button
    type="button"
    onclick={() => sales.handleTabChange("HOLD")}
    class="pb-3 px-3 transition-colors relative whitespace-nowrap cursor-pointer {sales.activeTab === 'HOLD' ? 'text-amber-700' : 'text-slate-500 hover:text-slate-800'}"
  >
    <div class="flex items-center gap-2">
      <PauseCircle class="w-4 h-4 text-amber-600" />
      <span>Antrean (Draft)</span>
      <span class="px-2 py-0.5 rounded-full text-[10px] font-bold {sales.activeTab === 'HOLD' ? 'bg-amber-50 text-amber-700 border border-amber-200' : 'bg-slate-100 text-slate-500'}">
        {sales.unifiedHeldList.length}
      </span>
    </div>
    {#if sales.activeTab === "HOLD"}
      <div class="absolute bottom-0 left-0 right-0 h-0.5 bg-amber-600 rounded-full"></div>
    {/if}
  </button>

  <!-- TAB AUDIT: VOID ITEMS (ITEM DINOLKAN DI KASIR) -->
  <button
    type="button"
    onclick={() => sales.handleTabChange("VOID_ITEMS")}
    class="pb-3 px-3 transition-colors relative whitespace-nowrap cursor-pointer {sales.activeTab === 'VOID_ITEMS' ? 'text-purple-700' : 'text-slate-500 hover:text-slate-800'} {!isOfflineTabAllowed('/store/penjualan', 'VOID_ITEMS', networkStore.effectiveOnline) ? 'opacity-50' : ''}"
  >
    <div class="flex items-center gap-2">
      <ShieldAlert class="w-4 h-4 text-purple-600" />
      <span>Item NOL</span>
      {#if !isOfflineTabAllowed('/store/penjualan', 'VOID_ITEMS', networkStore.effectiveOnline)}
        <Lock class="w-3 h-3 text-amber-500" />
      {:else}
        <span class="px-2 py-0.5 rounded-full text-[10px] font-bold {sales.activeTab === 'VOID_ITEMS' ? 'bg-purple-50 text-purple-700 border border-purple-200' : 'bg-slate-100 text-slate-500'}">
          {sales.allVoidedItems.length}
        </span>
      {/if}
    </div>
    {#if sales.activeTab === "VOID_ITEMS"}
      <div class="absolute bottom-0 left-0 right-0 h-0.5 bg-purple-600 rounded-full"></div>
    {/if}
  </button>
</div>
