<script lang="ts">
  import {
    IDR_DENOMINATIONS,
    calculateDenominationTotal,
    type DenominationCounts,
    type DenominationSummary
  } from "@apoteku/core";
  import { RefreshCw, Coins, Banknote, Sparkles } from "lucide-svelte";

  let {
    counts = $bindable<DenominationCounts>({}),
    expectedCash = undefined,
    onTotalChange = undefined,
    disabled = false
  }: {
    counts?: DenominationCounts;
    expectedCash?: number;
    onTotalChange?: (total: number, summary: DenominationSummary) => void;
    disabled?: boolean;
  } = $props();

  const banknotes = IDR_DENOMINATIONS.filter((d) => d.type === "BANKNOTE");
  const coins = IDR_DENOMINATIONS.filter((d) => d.type === "COIN");

  const summary = $derived(calculateDenominationTotal(counts));

  $effect(() => {
    if (onTotalChange) {
      onTotalChange(summary.totalAmount, summary);
    }
  });

  const discrepancy = $derived(
    expectedCash !== undefined ? Math.round(summary.totalAmount - expectedCash) : null
  );

  function handleInput(val: number, countStr: string) {
    const num = Math.max(0, Math.floor(Number(countStr) || 0));
    counts = {
      ...counts,
      [val]: num
    };
  }

  function handleReset() {
    const empty: DenominationCounts = {};
    for (const d of IDR_DENOMINATIONS) {
      empty[d.value] = 0;
    }
    counts = empty;
  }

  function applyPresetFloat200k() {
    counts = {
      ...counts,
      50000: (counts[50000] || 0) + 2, // 100k
      20000: (counts[20000] || 0) + 3, // 60k
      10000: (counts[10000] || 0) + 3, // 30k
      5000: (counts[5000] || 0) + 2    // 10k
      // Total 200k
    };
  }

  function handleKeydown(e: KeyboardEvent, index: number, totalInputs: number) {
    if (e.key === "Enter" || e.key === "ArrowDown") {
      e.preventDefault();
      const nextIdx = (index + 1) % totalInputs;
      const inputs = document.querySelectorAll<HTMLInputElement>(".denom-input");
      inputs[nextIdx]?.focus();
      inputs[nextIdx]?.select();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      const prevIdx = (index - 1 + totalInputs) % totalInputs;
      const inputs = document.querySelectorAll<HTMLInputElement>(".denom-input");
      inputs[prevIdx]?.focus();
      inputs[prevIdx]?.select();
    }
  }
</script>

<div class="space-y-3">
  <!-- Grid 2 Kolom: Kertas (Kiri) dan Koin (Kanan) -->
  <div class="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
    <!-- Kolom Uang Kertas -->
    <div class="bg-white rounded-xl border border-slate-200 p-2.5 space-y-1.5 shadow-2xs">
      <div class="flex items-center justify-between pb-1.5 border-b border-slate-100 font-bold text-slate-700">
        <span class="flex items-center gap-1.5 text-[11px]">
          <Banknote class="w-3.5 h-3.5 text-blue-600" />
          <span>Uang Kertas</span>
        </span>
        <span class="text-[10px] text-slate-400 font-normal">Lembar</span>
      </div>

      <div class="space-y-1">
        {#each banknotes as item, bIdx}
          {@const count = counts[item.value] || 0}
          {@const subtotal = count * item.value}
          <div class="flex items-center justify-between gap-1.5 py-0.5">
            <span class="px-1.5 py-0.5 rounded font-mono font-bold text-[11px] border shrink-0 w-24 text-left {item.colorClass}">
              {item.label}
            </span>
            <span class="text-slate-400 text-[10px]">×</span>
            <input
              type="number"
              min="0"
              value={count === 0 ? "" : count}
              placeholder="0"
              {disabled}
              oninput={(e) => handleInput(item.value, e.currentTarget.value)}
              onkeydown={(e) => handleKeydown(e, bIdx, IDR_DENOMINATIONS.length)}
              class="denom-input w-24 px-1.5 py-1 text-center font-mono font-bold text-xs bg-slate-50 border border-slate-200 rounded-md focus:bg-white focus:ring-1 focus:ring-blue-500 focus:border-blue-500 outline-none"
            />
          </div>
        {/each}
      </div>
    </div>

    <!-- Kolom Uang Logam (Koin) -->
    <div class="bg-white rounded-xl border border-slate-200 p-2.5 space-y-1.5 shadow-2xs flex flex-col justify-between">
      <div>
        <div class="flex items-center justify-between pb-1.5 border-b border-slate-100 font-bold text-slate-700">
          <span class="flex items-center gap-1.5 text-[11px]">
            <Coins class="w-3.5 h-3.5 text-amber-600" />
            <span>Uang Logam / Koin</span>
          </span>
          <span class="text-[10px] text-slate-400 font-normal">Keping</span>
        </div>

        <div class="space-y-1 mt-1">
          {#each coins as item, cIdx}
            {@const count = counts[item.value] || 0}
            {@const subtotal = count * item.value}
            <div class="flex items-center justify-between gap-1.5 py-0.5">
              <span class="px-1.5 py-0.5 rounded font-mono font-bold text-[11px] border shrink-0 w-24 text-left {item.colorClass}">
                {item.label}
              </span>
              <span class="text-slate-400 text-[10px]">×</span>
              <input
                type="number"
                min="0"
                value={count === 0 ? "" : count}
                placeholder="0"
                {disabled}
                oninput={(e) => handleInput(item.value, e.currentTarget.value)}
                onkeydown={(e) => handleKeydown(e, banknotes.length + cIdx, IDR_DENOMINATIONS.length)}
                class="denom-input w-24 px-1.5 py-1 text-center font-mono font-bold text-xs bg-slate-50 border border-slate-200 rounded-md focus:bg-white focus:ring-1 focus:ring-blue-500 focus:border-blue-500 outline-none"
              />
            </div>
          {/each}
        </div>
      </div>

      <!-- Tombol Aksi Cepat Preset & Reset -->
      <div class="pt-2 border-t border-slate-100 flex items-center justify-between gap-1 text-[11px]">
        <button
          type="button"
          onclick={handleReset}
          {disabled}
          class="px-2 py-1 rounded bg-slate-100 hover:bg-slate-200 text-slate-600 font-semibold flex items-center gap-1 cursor-pointer transition-colors"
          title="Kosongkan hitungan pecahan"
        >
          <RefreshCw class="w-3 h-3" />
          <span>Reset</span>
        </button>
        <button
          type="button"
          onclick={applyPresetFloat200k}
          {disabled}
          class="px-2 py-1 rounded bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 font-semibold flex items-center gap-1 cursor-pointer transition-colors"
          title="Tambah pecahan uang kembalian standar Rp 200.000"
        >
          <Sparkles class="w-3 h-3 text-amber-600" />
          <span>+ Modal 200rb</span>
        </button>
      </div>
    </div>
  </div>

  <!-- Ringkasan Hasil Hitungan & Komparasi Expected Cash -->
  <div class="bg-blue-50/60 rounded-xl p-3 border border-blue-200 space-y-2">
    <div class="flex items-center justify-between text-xs">
      <span class="font-bold text-slate-700">
        Total Fisik Kas ({summary.totalPieces} lembar/keping):
      </span>
      <span class="font-mono font-black text-blue-900 text-sm">
        Rp {summary.totalAmount.toLocaleString("id-ID")}
      </span>
    </div>

    {#if expectedCash !== undefined && discrepancy !== null}
      <div class="pt-2 border-t border-blue-200/70 flex items-center justify-between text-xs">
        <div class="space-y-0.5">
          <span class="text-slate-500 text-[11px] block">Uang Seharusnya di Laci:</span>
          <div class="font-mono font-bold text-slate-800">
            Rp {expectedCash.toLocaleString("id-ID")}
          </div>
        </div>
        <div class="text-right space-y-0.5">
          <span class="text-slate-500 text-[11px] block">Selisih Kas Fisik:</span>
          <div class="font-mono font-black text-xs px-2 py-0.5 rounded {discrepancy === 0 ? 'bg-emerald-100 text-emerald-800 border border-emerald-300' : discrepancy > 0 ? 'bg-blue-100 text-blue-800 border border-blue-300' : 'bg-red-100 text-red-700 border border-red-300'}">
            {discrepancy === 0 ? "SEIMBANG (Rp 0)" : discrepancy > 0 ? `SURPLUS +Rp ${discrepancy.toLocaleString("id-ID")}` : `DEFISIT -Rp ${Math.abs(discrepancy).toLocaleString("id-ID")}`}
          </div>
        </div>
      </div>
    {/if}
  </div>
</div>
