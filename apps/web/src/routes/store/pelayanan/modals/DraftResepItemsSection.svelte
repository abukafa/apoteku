<script lang="ts">
  import { Plus, Trash2 } from "lucide-svelte";
  import SearchableSelect from "$lib/components/ui/SearchableSelect.svelte";
  import Select from "$lib/components/ui/Select.svelte";
  import { formatRupiah } from "@apoteku/core";
  import type { PelayananState } from "../pelayananController.svelte";
  import { formatQty, getRemainingBaseForProduct, getUnitResepPrice } from "../utils";

  let { state }: { state: PelayananState } = $props();
</script>

<div class="bg-slate-50 rounded-xl p-3.5 border border-slate-200/80 space-y-3 text-xs">
  {#if state.isLoadingBranchProducts}
    <div class="text-center py-3 text-slate-500 bg-white rounded-xl border border-slate-200">
      Memuat daftar obat & stok cabang {state.selectedModalBranchName}...
    </div>
  {:else if state.branchProducts.length === 0}
    <div class="text-center py-3 text-amber-700 font-semibold bg-amber-50 rounded-xl border border-amber-200">
      Cabang {state.selectedModalBranchName} belum memiliki stok obat tersedia (qty &gt; 0).
    </div>
  {:else}
    <div class="grid grid-cols-12 gap-2 items-end">
      <div class="col-span-12 sm:col-span-5">
        <label for="rsp-add-prod" class="text-[11px] font-semibold text-slate-600 block mb-1">
          Pilih Obat ({state.branchProducts.length} tersedia)
        </label>
        <SearchableSelect
          id="rsp-add-prod"
          value={state.draftItemProductId}
          onchange={state.handleDraftProductChange}
          placeholder="Pilih obat tersedia di cabang..."
          searchPlaceholder="Cari nama obat atau SKU..."
          options={state.branchProducts.map((p) => {
            const remBase = getRemainingBaseForProduct(state.newResepForm.items, p);
            const baseUnitMeta = p.units?.find((u: any) => u.isBaseUnit) || p.units?.[0];
            const hargaResep = getUnitResepPrice(baseUnitMeta);
            const unitLabel = baseUnitMeta?.unitName || p.baseUnit || "UNIT";
            return {
              value: p.id,
              label: p.name,
              sublabel: `Stok: ${formatQty(remBase)} ${p.baseUnit} • Resep: ${formatRupiah(hargaResep)} / ${unitLabel}`,
              badge: `${formatQty(remBase)} ${p.baseUnit}`,
              badgeClass:
                remBase > 0
                  ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                  : "bg-red-50 text-red-700 border border-red-200"
            };
          })}
        />
      </div>
      <div class="col-span-5 sm:col-span-2">
        <label for="rsp-add-unit" class="text-[11px] font-semibold text-slate-600 block mb-1">Satuan</label>
        <Select
          id="rsp-add-unit"
          value={state.draftItemUnit}
          onchange={state.handleDraftUnitChange}
          options={
            state.draftUnitOptions.length > 0
              ? state.draftUnitOptions
              : [{ value: state.selectedDraftProduct?.baseUnit || "TABLET", label: state.selectedDraftProduct?.baseUnit || "TABLET" }]
          }
        />
      </div>
      <div class="col-span-3 sm:col-span-2">
        <label for="rsp-add-qty" class="text-[11px] font-semibold text-slate-600 block mb-1">Qty</label>
        <input
          id="rsp-add-qty"
          type="number"
          min={state.maxDraftQty > 0 ? 1 : 0}
          max={Math.max(1, state.maxDraftQty)}
          bind:value={state.draftItemQty}
          class="w-full bg-white border rounded-xl px-2 py-2 font-mono font-bold text-center {state.draftValidationError ? 'border-red-400 text-red-700 bg-red-50/40' : 'border-slate-200'}"
        />
      </div>
      <div class="col-span-3 sm:col-span-2">
        <label for="rsp-add-dose" class="text-[11px] font-semibold text-slate-600 block mb-1">Dosis</label>
        <input
          id="rsp-add-dose"
          type="text"
          bind:value={state.draftItemDosageNote}
          placeholder="250mg"
          class="w-full bg-white border border-slate-200 rounded-xl px-2 py-2"
        />
      </div>
      <div class="col-span-1">
        <button
          type="button"
          disabled={Boolean(state.draftValidationError) || state.maxDraftQty <= 0}
          onclick={state.addDraftItemToResep}
          class="w-full py-2 rounded-xl bg-brand-blue-700 hover:bg-brand-blue-800 disabled:bg-slate-300 disabled:cursor-not-allowed text-white font-bold flex items-center justify-center"
          title="Tambah R/"
        >
          <Plus class="w-4 h-4" />
        </button>
      </div>
    </div>

    {#if state.selectedDraftProduct}
      <div class="flex flex-wrap items-center justify-between gap-2 text-[11px] px-1">
        <span class="text-slate-600">
          Tersedia: <strong class="font-mono text-slate-900">{formatQty(state.maxDraftQty)} {state.draftItemUnit}</strong>
          {#if state.selectedConversionFactor > 1}
            <span class="text-slate-500">(= {formatQty(state.selectedDraftRemainingBase)} {state.selectedDraftProduct.baseUnit}, 1 {state.draftItemUnit} = {formatQty(state.selectedConversionFactor)} {state.selectedDraftProduct.baseUnit})</span>
          {:else}
            <span class="text-slate-500">• Harga Resep: <strong class="font-mono">{formatRupiah(getUnitResepPrice(state.selectedUnitMeta))}</strong> / {state.draftItemUnit}</span>
          {/if}
        </span>
        {#if state.selectedConversionFactor > 1}
          <span class="text-slate-600">
            Harga Resep: <strong class="font-mono text-slate-900">{formatRupiah(getUnitResepPrice(state.selectedUnitMeta))}</strong> / {state.draftItemUnit}
          </span>
        {/if}
      </div>
    {/if}

    {#if state.draftValidationError}
      <div class="text-[11px] font-semibold text-red-600 bg-red-50 border border-red-200 rounded-lg px-2.5 py-1.5">
        {state.draftValidationError}
      </div>
    {/if}
  {/if}

  {#if state.newResepForm.items.length > 0}
    <div class="divide-y divide-slate-200/70 bg-white rounded-xl border border-slate-200 overflow-hidden">
      {#each state.newResepForm.items as item, idx}
        <div class="px-3 py-2 flex items-center justify-between text-xs">
          <div>
            <span class="font-bold text-slate-800">R/{idx + 1} {item.productName}</span>
            {#if item.dosageNote && item.dosageNote !== "-"}
              <span class="text-slate-500 ml-1">({item.dosageNote})</span>
            {/if}
          </div>
          <div class="flex items-center gap-3">
            <span class="font-mono text-slate-600">
              {item.qty} {item.unit} &times; {formatRupiah(item.unitPrice)}
            </span>
            <span class="font-mono font-bold text-slate-900">
              {formatRupiah(item.qty * item.unitPrice)}
            </span>
            <button
              type="button"
              onclick={() => state.removeDraftItemFromResep(idx)}
              class="text-slate-400 hover:text-red-600"
              title="Hapus Item"
            >
              <Trash2 class="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      {/each}
    </div>
  {:else}
    <div class="text-center py-3 text-slate-400 italic bg-white rounded-xl border border-dashed border-slate-200">
      Belum ada item obat dipilih. Pilih obat di atas lalu klik tombol +.
    </div>
  {/if}

  <div class="flex items-center justify-between pt-1 border-t border-slate-200 text-xs">
    <div class="text-slate-500">
      Subtotal Obat: <strong class="font-mono text-slate-800">{formatRupiah(state.resepTotals.subtotal)}</strong>
      + Jasa: <strong class="font-mono text-slate-800">{formatRupiah((Number(state.newResepForm.tuslah) || 0) + (Number(state.newResepForm.embalase) || 0))}</strong>
    </div>
    <div class="text-sm font-black text-brand-blue font-mono">
      Total: {formatRupiah(state.resepTotals.grandTotal)}
    </div>
  </div>
</div>
