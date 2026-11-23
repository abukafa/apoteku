<script lang="ts">
  import { ArrowRightLeft, CheckCircle2 } from "lucide-svelte";
  import { formatRupiah } from "@apoteku/core";
  import type { PurchaseOrderRecord } from "../types";

  let {
    pendingPurchaseOrders = [],
    selectedPoNumber = "NONE",
    loadedItemsCount = 0,
    fulfilledSpItemsCount = 0,
    showAllSpItems = false,
    rawItemsCount = 0,
    onSelectSp,
    onToggleShowAll,
    onResetDirect
  }: {
    pendingPurchaseOrders: PurchaseOrderRecord[];
    selectedPoNumber: string;
    loadedItemsCount: number;
    fulfilledSpItemsCount: number;
    showAllSpItems: boolean;
    rawItemsCount: number;
    onSelectSp: (sp: PurchaseOrderRecord) => void;
    onToggleShowAll: () => void;
    onResetDirect: () => void;
  } = $props();
</script>

<div class="bg-blue-50/70 p-3.5 rounded-xl border border-blue-200/90 space-y-2.5">
  <div class="flex items-center justify-between">
    <div class="flex items-center gap-2 font-bold text-slate-800">
      <ArrowRightLeft class="w-4 h-4 text-brand-blue" />
      <span>Surat Pesanan (SP) Menunggu Penerimaan Barang</span>
    </div>
    <span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-brand-blue/10 text-brand-blue">
      {pendingPurchaseOrders.length} SP Menunggu
    </span>
  </div>

  {#if pendingPurchaseOrders.length === 0}
    <div class="text-slate-500 text-[11px] italic py-1">
      Tidak ada Surat Pesanan tertunda. Anda dapat langsung menginput Faktur Bebas (Non-SP) pada form di bawah.
    </div>
  {:else}
    <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
      {#each pendingPurchaseOrders as sp}
        <button
          type="button"
          onclick={() => onSelectSp(sp)}
          class="p-2.5 rounded-xl border text-left transition-all flex flex-col justify-between cursor-pointer {selectedPoNumber === sp.orderNumber ? 'bg-brand-blue-700 text-white border-brand-blue shadow-sm ring-2 ring-brand-blue/30' : 'bg-white hover:bg-blue-50 border-slate-200 text-slate-800'}"
        >
          <div class="flex items-center justify-between w-full mb-1">
            <span class="font-mono font-bold text-xs">{sp.orderNumber}</span>
            <span class="px-1.5 py-0.5 rounded text-[9px] font-bold {selectedPoNumber === sp.orderNumber ? 'bg-white/20 text-white' : 'bg-blue-100 text-brand-blue'}">
              {sp.orderType}
            </span>
          </div>
          <div class="text-[11px] font-semibold truncate {selectedPoNumber === sp.orderNumber ? 'text-white' : 'text-slate-700'}">
            {sp.supplierName}
          </div>
          <div class="flex items-center justify-between mt-2 pt-1 border-t {selectedPoNumber === sp.orderNumber ? 'border-white/20 text-blue-100' : 'border-slate-100 text-slate-500'} text-[10px]">
            <span>{sp.totalItems} Obat Dipesan</span>
            <span class="font-mono font-bold {selectedPoNumber === sp.orderNumber ? 'text-white' : 'text-slate-800'}">
              {formatRupiah(sp.estimatedAmount)}
            </span>
          </div>
        </button>
      {/each}
    </div>
  {/if}

  {#if selectedPoNumber !== "NONE"}
    <div class="flex flex-col sm:flex-row sm:items-center justify-between pt-1 border-t border-blue-200/50 text-[11px] gap-2">
      <div class="flex items-center gap-1.5 text-emerald-700 font-bold flex-wrap">
        <CheckCircle2 class="w-4 h-4 text-emerald-600 flex-shrink-0" />
        <span>Memuat {loadedItemsCount} item {fulfilledSpItemsCount > 0 && !showAllSpItems ? 'sisa pesanan' : 'obat'} dari {selectedPoNumber}</span>
        {#if fulfilledSpItemsCount > 0}
          <span class="text-slate-500 font-normal">({fulfilledSpItemsCount} item sudah selesai diterima di faktur sebelumnya)</span>
          <button
            type="button"
            onclick={onToggleShowAll}
            class="text-brand-blue hover:text-brand-blue-800 hover:underline font-bold text-[10px] ml-1 cursor-pointer"
          >
            {showAllSpItems ? 'Sembunyikan yang sudah selesai' : `Tampilkan semua (${rawItemsCount} item)`}
          </button>
        {/if}
      </div>
      <button
        type="button"
        onclick={onResetDirect}
        class="text-brand-red-600 hover:text-brand-red-700 hover:underline font-bold text-left sm:text-right shrink-0 cursor-pointer"
      >
        Batalkan Pilihan SP (Input Faktur Bebas)
      </button>
    </div>
  {/if}
</div>
