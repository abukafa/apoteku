<script lang="ts">
  import { Layers, Plus, Trash2 } from "lucide-svelte";
  import type { FormProductUnit } from "../types";
  import {
    initUnitMargins,
    handleBuyPriceInput,
    handleMarginInput,
    handlePriceInput
  } from "../utils";
  import NumberInput from "$lib/components/ui/NumberInput.svelte";

  let {
    units = $bindable([]),
    baseUnit = "TABLET"
  }: {
    units: FormProductUnit[];
    baseUnit: string;
  } = $props();

  function addUnitRow() {
    const parentFactor = units.length > 0 ? Number(units[units.length - 1].conversionFactor || 1) : 1;
    const baseBuy = units.length > 0 ? Number(units[0].buyPrice || 0) : 1000;
    const newFactor = units.length === 1 ? 10 : parentFactor * 10;
    const estimatedBuy = Math.round(baseBuy * newFactor);

    const newUnit: FormProductUnit = {
      unitName: units.length === 1 ? "STRIP" : units.length === 2 ? "BOX" : "KARTON",
      conversionFactor: newFactor,
      buyPrice: estimatedBuy,
      salePriceGeneral: Math.round(estimatedBuy * 1.25),
      salePriceResep: Math.round(estimatedBuy * 1.3),
      salePriceMember: Math.round(estimatedBuy * 1.2),
      salePriceGrosir: Math.round(estimatedBuy * 1.15),
      isBaseUnit: false,
      isSellable: true,
      isPurchaseUnit: true
    };
    initUnitMargins(newUnit);
    units = [...units, newUnit];
  }

  function removeUnitRow(idx: number) {
    if (idx <= 0) return;
    units = units.filter((_, i) => i !== idx);
  }
</script>

<div class="col-span-2 border-t border-slate-200/80 pt-4 mt-2 space-y-3">
  <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
    <div>
      <div class="text-xs font-bold text-slate-800 flex items-center gap-1.5">
        <Layers class="w-4 h-4 text-brand-blue" />
        <span>Multi-Satuan, Harga Beli & Jual</span>
      </div>
      <p class="text-[11px] text-slate-500 mt-0.5">
        <strong>margin keuntungan</strong> terhadap HNA Beli (interaktif & sinkron otomatis). <span class="hidden md:inline">Centang <strong>Jual POS</strong> untuk kasir dan <strong>Beli SP</strong> untuk pemesanan PBF.</span>
      </p>
    </div>
    <button
      type="button"
      onclick={addUnitRow}
      class="px-2.5 py-1.5 rounded-xl bg-blue-50 hover:bg-blue-100 text-brand-blue border border-blue-200 text-xs font-bold transition-all flex items-center gap-1 self-start sm:self-auto shadow-2xs cursor-pointer"
    >
      <Plus class="w-3.5 h-3.5" />
      <span>Tambah Satuan</span>
    </button>
  </div>

  <div class="border border-slate-200 rounded-xl overflow-x-auto scrollbar-minimalist bg-white shadow-2xs">
    <table class="w-full text-xs min-w-[980px]">
      <thead class="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold">
        <tr>
          <th class="py-2.5 px-3 text-left">Level</th>
          <th class="py-2.5 px-2 text-left">Satuan</th>
          <th class="py-2.5 px-2 text-center">Konversi</th>
          <th class="py-2.5 px-2 text-right bg-amber-50/60 text-amber-800">HNA Beli (Rp)</th>
          <th class="py-2.5 px-2 text-right">
            <div>Umum</div>
            <div class="text-[9px] font-normal text-slate-400">Margin% | Rp</div>
          </th>
          <th class="py-2.5 px-2 text-right">
            <div class="text-blue-700">Resep</div>
            <div class="text-[9px] font-normal text-blue-400">Margin% | Rp</div>
          </th>
          <th class="py-2.5 px-2 text-right">
            <div class="text-purple-700">Member</div>
            <div class="text-[9px] font-normal text-purple-400">Margin% | Rp</div>
          </th>
          <th class="py-2.5 px-2 text-right">
            <div class="text-slate-600">Grosir</div>
            <div class="text-[9px] font-normal text-slate-400">Margin% | Rp</div>
          </th>
          <th class="py-2.5 px-2 text-center" title="Tampilkan satuan ini sebagai tombol penjualan di kasir POS">Jual POS</th>
          <th class="py-2.5 px-2 text-center" title="Jadikan satuan default pemesanan SP & Faktur Pembelian">Beli SP</th>
          <th class="py-2.5 px-2 text-center w-10">Aksi</th>
        </tr>
      </thead>
      <tbody class="divide-y divide-slate-100 font-medium">
        {#each units as u, uIdx}
          {@const isLowMargin = u.buyPrice > 0 && u.salePriceGeneral > 0 && u.salePriceGeneral <= u.buyPrice}
          <tr class="hover:bg-slate-50/60 transition-colors {isLowMargin ? 'bg-rose-50/40' : uIdx === 0 ? 'bg-blue-50/20' : ''}">
            <td class="py-2.5 px-3 font-semibold text-slate-700 text-center">
              {#if uIdx === 0}
                <span class="bg-blue-50 px-2 py-0.5 rounded-full font-mono font-bold text-brand-blue border border-blue-200">#1</span>
              {:else}
                <span class="text-slate-500 text-[11px]">#{uIdx + 1}</span>
              {/if}
            </td>
            <td class="py-2 px-2">
              <input
                type="text"
                bind:value={u.unitName}
                placeholder={uIdx === 0 ? "TABLET" : "STRIP"}
                class="w-24 bg-slate-50 border border-slate-200 rounded-lg px-2 py-1.5 font-bold uppercase text-slate-800 text-xs"
              />
            </td>
            <td class="py-2 px-2 text-center">
              {#if uIdx === 0}
                <span class="font-mono font-bold text-slate-500 text-xs">1</span>
              {:else}
                <div class="flex items-center justify-center gap-1">
                  <input
                    type="text"
                    min="2"
                    bind:value={u.conversionFactor}
                    class="w-16 bg-slate-50 border border-slate-200 rounded-lg px-2 py-1 text-center font-mono font-bold text-xs"
                  />
                  <span class="text-slate-500 text-[10px]">{units[0]?.unitName || baseUnit}</span>
                </div>
              {/if}
            </td>
            <td class="py-2 px-2 text-right bg-amber-50/30">
              <NumberInput
                min={0}
                thousandSeparator="."
                oninput={(val) => handleBuyPriceInput(u, val)}
                bind:value={u.buyPrice}
                class="w-20 bg-white border border-amber-200 rounded-lg px-2 py-1 text-right font-mono font-bold text-amber-800 text-xs focus:border-amber-500"
              />
            </td>
            <td class="py-2 px-2 text-right">
              <div class="inline-flex items-center gap-1 justify-end">
                <div class="relative flex items-center {isLowMargin ? 'bg-rose-100' : 'bg-slate-100'} border border-slate-200 rounded-lg focus-within:border-brand-blue focus-within:bg-white shadow-2xs">
                  <input
                    type="text"
                    step="0.5"
                    bind:value={u.marginGeneral}
                    oninput={(e) => handleMarginInput(u, 'general', e.currentTarget.value)}
                    placeholder="0"
                    title="Margin Umum (%)"
                    class="w-6 bg-transparent py-1 pl-1.5 pr-0 text-right font-mono text-[11px] font-bold text-slate-700 outline-none"
                  />
                  <span class="text-[9px] text-slate-400 font-bold px-1 select-none pointer-events-none">%</span>
                </div>
                <NumberInput
                  min={0}
                  thousandSeparator="."
                  oninput={(val) => handlePriceInput(u, 'general', val)}
                  bind:value={u.salePriceGeneral}
                  class="w-20 sm:w-22 bg-slate-50 border {isLowMargin ? 'border-rose-400 text-rose-700' : 'border-slate-200 text-slate-800'} rounded-lg px-2 py-1 text-right font-mono font-bold text-xs focus:bg-white focus:border-brand-blue"
                />
              </div>
            </td>
            <td class="py-2 px-2 text-right">
              <div class="inline-flex items-center gap-1 justify-end">
                <div class="relative flex items-center bg-blue-50/70 border border-blue-200/80 rounded-lg focus-within:border-brand-blue focus-within:bg-white shadow-2xs">
                  <input
                    type="text"
                    step="0.5"
                    bind:value={u.marginResep}
                    oninput={(e) => handleMarginInput(u, 'resep', e.currentTarget.value)}
                    placeholder="0"
                    title="Margin Resep (%)"
                    class="w-6 bg-transparent py-1 pl-1.5 pr-0 text-right font-mono text-[11px] font-bold text-blue-700 outline-none"
                  />
                  <span class="text-[9px] text-blue-400 font-bold px-1 select-none pointer-events-none">%</span>
                </div>
                <NumberInput
                  min={0}
                  thousandSeparator="."
                  oninput={(val) => handlePriceInput(u, 'resep', val)}
                  bind:value={u.salePriceResep}
                  class="w-20 sm:w-22 bg-slate-50 border border-slate-200 rounded-lg px-2 py-1 text-right font-mono font-bold text-blue-700 text-xs focus:bg-white focus:border-brand-blue"
                />
              </div>
            </td>
            <td class="py-2 px-2 text-right">
              <div class="inline-flex items-center gap-1 justify-end">
                <div class="relative flex items-center bg-purple-50/70 border border-purple-200/80 rounded-lg focus-within:border-purple-600 focus-within:bg-white shadow-2xs">
                  <input
                    type="text"
                    step="0.5"
                    bind:value={u.marginMember}
                    oninput={(e) => handleMarginInput(u, 'member', e.currentTarget.value)}
                    placeholder="0"
                    title="Margin Member (%)"
                    class="w-6 bg-transparent py-1 pl-1.5 pr-0 text-right font-mono text-[11px] font-bold text-purple-700 outline-none"
                  />
                  <span class="text-[9px] text-purple-400 font-bold px-1 select-none pointer-events-none">%</span>
                </div>
                <NumberInput
                  min={0}
                  thousandSeparator="."
                  oninput={(val) => handlePriceInput(u, 'member', val)}
                  bind:value={u.salePriceMember}
                  class="w-20 sm:w-22 bg-slate-50 border border-purple-200/90 rounded-lg px-2 py-1 text-right font-mono font-bold text-purple-700 text-xs focus:bg-white focus:border-purple-600"
                />
              </div>
            </td>
            <td class="py-2 px-2 text-right">
              <div class="inline-flex items-center gap-1 justify-end">
                <div class="relative flex items-center bg-slate-100 border border-slate-200 rounded-lg focus-within:border-slate-500 focus-within:bg-white shadow-2xs">
                  <input
                    type="text"
                    step="0.5"
                    bind:value={u.marginGrosir}
                    oninput={(e) => handleMarginInput(u, 'grosir', e.currentTarget.value)}
                    placeholder="0"
                    title="Margin Grosir (%)"
                    class="w-6 bg-transparent py-1 pl-1.5 pr-0 text-right font-mono text-[11px] font-bold text-slate-700 outline-none"
                  />
                  <span class="text-[9px] text-slate-400 font-bold px-1 select-none pointer-events-none">%</span>
                </div>
                <NumberInput
                  min={0}
                  thousandSeparator="."
                  oninput={(val) => handlePriceInput(u, 'grosir', val)}
                  bind:value={u.salePriceGrosir}
                  class="w-20 sm:w-22 bg-slate-50 border border-slate-200 rounded-lg px-2 py-1 text-right font-mono font-bold text-slate-600 text-xs focus:bg-white focus:border-brand-blue"
                />
              </div>
            </td>
            <td class="py-2 px-2 text-center">
              <input
                type="checkbox"
                checked={uIdx === 0 ? true : u.isSellable}
                disabled={uIdx === 0}
                onchange={(e) => {
                  if (uIdx > 0) u.isSellable = (e.currentTarget as HTMLInputElement).checked;
                }}
                class="w-4 h-4 rounded text-emerald-600 disabled:opacity-50"
                aria-label="Jual di kasir POS ({u.unitName})"
              />
            </td>
            <td class="py-2 px-2 text-center">
              <input
                type="checkbox"
                bind:checked={u.isPurchaseUnit}
                class="w-4 h-4 rounded text-amber-600"
                aria-label="Satuan pemesanan SP ({u.unitName})"
              />
            </td>
            <td class="py-2 px-2 text-center">
              {#if uIdx > 0}
                <button
                  type="button"
                  onclick={() => removeUnitRow(uIdx)}
                  class="p-1 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                  title="Hapus Satuan Kemasan"
                >
                  <Trash2 class="w-3.5 h-3.5" />
                </button>
              {/if}
            </td>
          </tr>
        {/each}
      </tbody>
    </table>
  </div>
</div>
