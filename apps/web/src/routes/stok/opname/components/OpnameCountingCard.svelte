<script lang="ts">
  import { X, CheckCircle2 } from "lucide-svelte";
  import type { ScannedProduct, UnitOption, BatchOption } from "../types";

  let {
    activeProduct,
    selectedUnit = $bindable(null),
    selectedBatch = $bindable(null),
    selectedBatchId = $bindable(""),
    isNewBatchMode = $bindable(false),
    newBatchNo = $bindable(""),
    newBatchExp = $bindable(""),
    inputCount = $bindable(1),
    countNotes = $bindable(""),
    countInputEl = $bindable(null),
    onCancel,
    onAddTally
  }: {
    activeProduct: ScannedProduct;
    selectedUnit: UnitOption | null;
    selectedBatch: BatchOption | null;
    selectedBatchId: string;
    isNewBatchMode: boolean;
    newBatchNo: string;
    newBatchExp: string;
    inputCount: number | string;
    countNotes: string;
    countInputEl: HTMLInputElement | null;
    onCancel: () => void;
    onAddTally: () => void;
  } = $props();

  function handleBatchSelectChange(e: Event) {
    const val = (e.target as HTMLSelectElement).value;
    selectedBatchId = val;
    selectedBatch = activeProduct.batches.find((b) => b.id === val) || null;
  }
</script>

<div class="bg-slate-800 border-2 border-emerald-500 rounded-2xl p-4 shadow-xl space-y-3 animate-in fade-in zoom-in-95 duration-100">
  <!-- Header Info Obat -->
  <div class="flex items-start justify-between gap-2 border-b border-slate-700/70 pb-2.5">
    <div class="space-y-0.5 min-w-0 flex-1">
      <div class="flex items-center gap-2">
        <span class="px-1.5 py-0.5 rounded text-[10px] font-black uppercase {activeProduct.drugClass === 'KERAS' ? 'bg-red-500/20 text-red-400 border border-red-500/30' : 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'}">
          {activeProduct.drugClass}
        </span>
        <span class="text-[10px] font-mono text-slate-400 truncate">SKU: {activeProduct.sku}</span>
        {#if activeProduct.rackLocation}
          <span class="text-[10px] text-slate-400">&bull; Rak: <strong class="text-slate-200">{activeProduct.rackLocation}</strong></span>
        {/if}
      </div>
      <h2 class="text-sm font-black text-white leading-snug truncate">
        {activeProduct.name}
      </h2>
    </div>

    <button
      type="button"
      onclick={onCancel}
      class="text-slate-400 hover:text-white p-1 rounded-lg shrink-0 cursor-pointer"
      title="Batal"
    >
      <X class="w-5 h-5" />
    </button>
  </div>

  <!-- 1. PILIH KEMASAN / SATUAN -->
  <div class="space-y-1">
    <span class="text-[11px] font-bold text-slate-300">Satuan:</span>
    <div class="flex flex-wrap gap-1.5">
      {#each activeProduct.units as u}
        <button
          type="button"
          onclick={() => (selectedUnit = u)}
          class="py-1.5 px-3 rounded-lg text-xs font-bold transition-all border cursor-pointer {selectedUnit?.id === u.id ? 'bg-emerald-600 text-white border-emerald-400 shadow-sm' : 'bg-slate-900 text-slate-300 border-slate-700 hover:bg-slate-700'}"
        >
          {u.unitName}
          {#if u.conversionFactor > 1}
            <span class="text-[10px] font-normal opacity-80">(x{u.conversionFactor})</span>
          {/if}
        </button>
      {/each}
    </div>
  </div>

  <!-- 2. PILIH BATCH (SELECT DROPDOWN JIKA ADA DATA) -->
  <div class="space-y-1">
    <div class="flex items-center justify-between text-xs">
      <span class="text-[11px] font-bold text-slate-300">No. Batch:</span>
      <button
        type="button"
        onclick={() => (isNewBatchMode = !isNewBatchMode)}
        class="text-[11px] font-bold text-emerald-400 hover:underline inline-flex items-center gap-0.5 cursor-pointer"
      >
        {isNewBatchMode ? "Pilih Batch Ada" : "+ Batch Baru"}
      </button>
    </div>

    {#if !isNewBatchMode && activeProduct.batches.length > 0}
      <select
        value={selectedBatchId}
        onchange={handleBatchSelectChange}
        class="w-full bg-slate-900 border border-slate-700 focus:border-emerald-500 rounded-xl px-3 py-2 text-xs font-mono text-white outline-none cursor-pointer"
      >
        {#each activeProduct.batches as b}
          <option value={b.id}>
            {b.batchNo} {b.expiredDate ? `(ED: ${b.expiredDate})` : ""}
          </option>
        {/each}
      </select>
    {:else}
      <!-- Form Input Batch Baru -->
      <div class="grid grid-cols-2 gap-2 bg-slate-900 p-2.5 rounded-xl border border-slate-700">
        <div>
          <label for="new-batch-no" class="text-[10px] text-slate-400 block mb-0.5">No. Batch</label>
          <input
            id="new-batch-no"
            type="text"
            bind:value={newBatchNo}
            placeholder="Contoh: B24098"
            class="w-full bg-slate-800 border border-slate-600 rounded-lg px-2.5 py-1.5 text-xs text-white uppercase font-mono outline-none"
          />
        </div>
        <div>
          <label for="new-batch-exp" class="text-[10px] text-slate-400 block mb-0.5">Exp Date</label>
          <input
            id="new-batch-exp"
            type="date"
            bind:value={newBatchExp}
            class="w-full bg-slate-800 border border-slate-600 rounded-lg px-2.5 py-1.5 text-xs text-white font-mono outline-none"
          />
        </div>
      </div>
    {/if}
  </div>

  <!-- 3. INPUT JUMLAH FISIK DI RAK -->
  <div class="space-y-1 pt-1">
    <label for="input-count-qty" class="text-xs font-bold text-slate-300 block">
      Jumlah Fisik ({selectedUnit?.unitName || activeProduct.baseUnit}):
    </label>
    <div class="relative">
      <input
        id="input-count-qty"
        bind:this={countInputEl}
        type="number"
        inputmode="numeric"
        min="0"
        bind:value={inputCount}
        onkeydown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            onAddTally();
          }
        }}
        class="w-full bg-slate-950 border-2 border-emerald-500 focus:border-emerald-400 rounded-xl px-4 py-3 text-3xl font-black text-center text-emerald-400 focus:outline-none focus:ring-2 focus:ring-emerald-400/40 shadow-inner"
        placeholder="0"
      />
      {#if (selectedUnit?.conversionFactor || 1) > 1}
        <span class="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-mono text-slate-400 pointer-events-none">
          = {(Number(inputCount) || 0) * (selectedUnit?.conversionFactor || 1)} {activeProduct.baseUnit}
        </span>
      {/if}
    </div>
  </div>

  <!-- TOMBOL SIMPAN KE LEMBAR KERJA -->
  <button
    type="button"
    onclick={onAddTally}
    class="w-full py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 active:scale-[0.98] text-white font-black text-sm flex items-center justify-center gap-2 shadow-lg shadow-emerald-900/50 transition-all cursor-pointer mt-2"
  >
    <CheckCircle2 class="w-4 h-4" />
    <span>Simpan & Lanjut ({inputCount} {selectedUnit?.unitName || activeProduct.baseUnit})</span>
  </button>
</div>
