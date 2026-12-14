<script lang="ts">
  import { Layers, Package, Trash2 } from "lucide-svelte";
  import type { TallyItem } from "../types";

  let {
    sessionTally = [],
    onRemoveItem,
    onResetTally
  }: {
    sessionTally: TallyItem[];
    onRemoveItem: (tempId: string) => void;
    onResetTally: () => void;
  } = $props();
</script>

<div class="space-y-3">
  <div class="flex items-center justify-between px-1">
    <h3 class="text-xs font-black text-slate-300 uppercase tracking-wider flex items-center gap-1.5">
      <Layers class="w-4 h-4 text-emerald-400" />
      <span>Lembar Kerja Sesi Ini ({sessionTally.length} Obat)</span>
    </h3>
    {#if sessionTally.length > 0}
      <button
        type="button"
        onclick={onResetTally}
        class="text-[11px] text-red-400 hover:text-red-300 font-bold cursor-pointer"
      >
        Reset
      </button>
    {/if}
  </div>

  {#if sessionTally.length === 0}
    <div class="bg-slate-800/40 border border-slate-700/50 rounded-2xl p-6 text-center space-y-1">
      <Package class="w-8 h-8 text-slate-600 mx-auto" />
      <p class="text-xs font-semibold text-slate-400">Lembar sesi masih kosong</p>
      <p class="text-[10px] text-slate-500">Scan barcode atau cari nama obat untuk mulai</p>
    </div>
  {:else}
    <div class="space-y-2">
      {#each sessionTally as item}
        <div class="bg-slate-800 border border-slate-700/80 rounded-xl p-3 flex items-center justify-between gap-3 shadow-md">
          <div class="space-y-0.5 flex-1 min-w-0">
            <div class="flex items-center gap-2">
              <h4 class="text-xs font-bold text-white truncate">{item.productName}</h4>
            </div>
            <div class="text-[10px] text-slate-400 font-mono flex items-center gap-2">
              <span>Batch: <strong class="text-slate-300">{item.batchNo || "NON-BATCH"}</strong></span>
              <span>&bull;</span>
              <span>ED: <strong class="text-slate-300">{item.expiredDate && item.expiredDate !== "-" ? item.expiredDate : "-"}</strong></span>
            </div>
            <div class="text-[11px] font-bold text-emerald-400">
              Fisik: {item.inputQty} {item.selectedUnitName}
              {#if item.conversionFactor > 1}
                <span class="text-slate-400 font-normal">({item.baseQty} {item.baseUnit})</span>
              {/if}
            </div>
          </div>

          <div class="flex items-center gap-2">
            <span class="text-[10px] text-slate-500 font-mono">{item.timestamp}</span>
            <button
              type="button"
              onclick={() => onRemoveItem(item.tempId)}
              class="w-8 h-8 rounded-lg bg-slate-700 hover:bg-red-950/60 hover:text-red-400 text-slate-400 flex items-center justify-center transition-colors cursor-pointer"
              title="Hapus baris ini"
            >
              <Trash2 class="w-4 h-4" />
            </button>
          </div>
        </div>
      {/each}
    </div>
  {/if}
</div>
