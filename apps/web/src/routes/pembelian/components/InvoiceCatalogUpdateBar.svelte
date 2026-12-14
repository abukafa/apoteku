<script lang="ts">
  import { RefreshCw, TrendingUp } from "lucide-svelte";
  import type { InvoiceItemRow } from "../types";

  let {
    items = $bindable([]),
    updateSalePriceByMargin = $bindable(false)
  }: {
    items: InvoiceItemRow[];
    updateSalePriceByMargin: boolean;
  } = $props();

  const eligibleItems = $derived(
    items.filter((it) => !it.isRejected && (it.qty || 0) > 0)
  );
  const checkedCount = $derived(
    eligibleItems.filter((it) => Boolean(it.updateCatalogHna)).length
  );
  const allChecked = $derived(
    eligibleItems.length > 0 && checkedCount === eligibleItems.length
  );

  $effect(() => {
    if (checkedCount === 0 && updateSalePriceByMargin) {
      updateSalePriceByMargin = false;
    }
  });

  function toggleAllCatalogHna() {
    const nextVal = !allChecked;
    for (const it of items) {
      if (!it.isRejected && (it.qty || 0) > 0) {
        it.updateCatalogHna = nextVal;
        it.updateCatalogHnaTouched = true;
      }
    }
  }
</script>

<div class="rounded-xl border border-indigo-200/80 bg-indigo-50/50 p-3 space-y-2 text-xs">
  <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
    <div class="flex items-center gap-2 text-indigo-900">
      <RefreshCw class="w-4 h-4 text-indigo-600 shrink-0" />
      <div>
        <span class="font-bold">Sinkronisasi HNA &amp; Harga Jual Katalog Obat</span>
        <span class="ml-1.5 px-2 py-0.5 rounded-full text-[10px] font-bold {checkedCount > 0 ? 'bg-indigo-600 text-white' : 'bg-slate-200 text-slate-600'}">
          {checkedCount} / {eligibleItems.length} item dipilih
        </span>
      </div>
    </div>

    {#if eligibleItems.length > 0}
      <button
        type="button"
        onclick={toggleAllCatalogHna}
        class="self-start sm:self-auto px-2.5 py-1 rounded-lg bg-white border border-indigo-200 hover:bg-indigo-600 hover:text-white text-indigo-700 font-bold text-[11px] transition-colors cursor-pointer"
      >
        {allChecked ? "Batal Update" : "Update HNA"}
      </button>
    {/if}
  </div>

  <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1.5 border-t border-indigo-200/60">
    <label
      class="inline-flex items-center gap-2 select-none {checkedCount > 0 ? 'cursor-pointer text-slate-800' : 'cursor-not-allowed text-slate-400'}"
    >
      <input
        type="checkbox"
        bind:checked={updateSalePriceByMargin}
        disabled={checkedCount === 0}
        class="rounded border-indigo-300 text-indigo-600 focus:ring-indigo-500 disabled:opacity-40"
      />
      <span class="font-semibold flex items-center gap-1.5 text-[11px]">
        <TrendingUp class="w-3.5 h-3.5 {checkedCount > 0 ? 'text-indigo-600' : 'text-slate-400'}" />
        <span>Ikut sesuaikan Harga Jual (HJA 5 tier) dengan mempertahankan margin % lama</span>
      </span>
    </label>

    <span class="text-[10px] text-slate-500">
      Grow = HNA Beli Netto (setelah diskon) − HNA Katalog • Katalog diperbarui sesuai HNA Beli Netto
    </span>
  </div>
</div>
