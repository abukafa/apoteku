<script lang="ts">
  import { Plus, Trash2, RefreshCw, ShoppingBag } from "lucide-svelte";
  import Select from "$lib/components/ui/Select.svelte";
  import SearchableSelect from "$lib/components/ui/SearchableSelect.svelte";
  import { alertStore } from "$lib/stores/alertStore.svelte";
  import { generateUuid } from "$lib/utils/uuid";
  import { formatRupiah } from "@apoteku/core";
  import { resolvePurchaseUnitMeta, getSpCandidateUnits, type LastOrderResult } from "../utils";
  import { buildPurchaseProductOption, createPembelianProductSearch } from "../remoteProductSearch.svelte";
  import type { SpItemRow } from "../types";
  import NumberInput from "$lib/components/ui/NumberInput.svelte";

  let {
    items = $bindable([]),
    products = [],
    lastOrderInfo = null,
    onReloadLastOrder
  }: {
    items: SpItemRow[];
    products: any[];
    lastOrderInfo?: LastOrderResult | null;
    onReloadLastOrder?: () => void;
  } = $props();

  let draftSpProductName = $state("");
  let draftSpQty = $state(1);
  let draftSpUnit = $state("BOX");
  let draftSpHna = $state(0);
  let showAllSpUnits = $state(false);

  const productSearch = createPembelianProductSearch(() => products);

  let currentSpProduct = $derived(
    productSearch.products.find((p) => p.name === draftSpProductName)
  );

  let availableSpUnits = $derived.by(() => {
    const candidates = getSpCandidateUnits(currentSpProduct, showAllSpUnits);
    if (candidates.length === 0) {
      const defUnit = currentSpProduct?.defaultPurchaseUnit || currentSpProduct?.baseUnit || "BOX";
      return [{ value: defUnit, label: defUnit }];
    }
    return candidates.map((u: any) => ({
      value: u.unitName,
      label: `${u.unitName} (Isi ${Number(u.conversionFactor || 1)} ${currentSpProduct.baseUnit})`
    }));
  });

  $effect(() => {
    if (products.length > 0 && !draftSpProductName) {
      draftSpProductName = products[0].name;
      const meta = resolvePurchaseUnitMeta(products[0]);
      draftSpUnit = meta.unit;
      draftSpHna = meta.buyPrice;
    }
  });

  let selectedSpItems = $derived(
    items.filter((it) => it.selected !== false)
  );

  let totalEstimatedSpAmount = $derived(
    selectedSpItems.reduce(
      (sum, it) => sum + Number(it.qty || 0) * Number(it.estimatedHna || 0),
      0
    )
  );

  let allSpItemsSelected = $derived(
    items.length > 0 && items.every((it) => it.selected !== false)
  );

  function handleSpProductChange(val: string) {
    draftSpProductName = val;
    const prod = productSearch.resolveAndRemember(val);
    if (prod) {
      const meta = resolvePurchaseUnitMeta(prod);
      draftSpUnit = meta.unit;
      draftSpHna = meta.buyPrice;
    }
  }

  function handleSpUnitChange(val: string) {
    draftSpUnit = val;
    if (!currentSpProduct) return;
    const meta = resolvePurchaseUnitMeta(currentSpProduct, val);
    draftSpHna = meta.buyPrice;
  }

  function toggleSelectAllSpItems(val: boolean) {
    items.forEach((it) => (it.selected = val));
  }

  function clearSpItems() {
    items = [];
  }

  function updateSpItemQty(idx: number, delta: number) {
    if (!items[idx]) return;
    const current = Number(items[idx].qty || 1);
    items[idx].qty = Math.max(1, current + delta);
  }

  function addDraftItemToSp() {
    if (!draftSpProductName.trim() || draftSpQty <= 0) {
      alertStore.warning("Obat Belum Dipilih", "Pilih nama obat dan tentukan jumlah pesanan.");
      return;
    }
    const prod = productSearch.resolveAndRemember(draftSpProductName);
    const existingIdx = items.findIndex(
      (it) =>
        it.productName.toLowerCase() === draftSpProductName.trim().toLowerCase() &&
        it.unit === draftSpUnit
    );
    if (existingIdx >= 0) {
      items[existingIdx].qty += Number(draftSpQty);
      items[existingIdx].selected = true;
      alertStore.toast(`Jumlah ${draftSpProductName} ditambahkan ke item yang sudah ada.`, "info");
    } else {
      items = [
        ...items,
        {
          productId: prod?.id || generateUuid(),
          productName: draftSpProductName,
          qty: Number(draftSpQty),
          unit: draftSpUnit,
          estimatedHna: Math.max(0, Number(draftSpHna) || 0),
          selected: true,
          isFromPreviousOrder: false
        }
      ];
    }
    draftSpQty = 1;
  }

  function removeDraftItemFromSp(idx: number) {
    items = items.filter((_, i) => i !== idx);
  }
</script>

<div class="bg-slate-50 p-3.5 rounded-xl border border-slate-200 space-y-3 text-xs">
  <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-1 border-b border-slate-200/80">
    <div class="flex items-center gap-2">
      <span class="font-bold text-slate-800 text-sm">Daftar Item SP</span>
      {#if items.length > 0}
        <span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-brand-blue/10 text-brand-blue font-mono">
          {selectedSpItems.length} dari {items.length} dipilih
        </span>
      {/if}
    </div>

    {#if items.length > 0}
      <div class="flex items-center gap-1.5 self-end sm:self-auto">
        <button
          type="button"
          onclick={() => toggleSelectAllSpItems(!allSpItemsSelected)}
          class="px-2 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-600 font-bold text-[11px] transition-colors cursor-pointer"
        >
          {allSpItemsSelected ? "Batal Pilih Semua" : "Pilih Semua"}
        </button>
        {#if lastOrderInfo && onReloadLastOrder}
          <button
            type="button"
            onclick={onReloadLastOrder}
            class="px-2 py-1 rounded-lg border border-purple-200 bg-purple-50 hover:bg-purple-100 text-purple-700 font-bold text-[11px] transition-colors cursor-pointer flex items-center gap-1"
            title="Muat ulang seluruh item dari pesanan terakhir"
          >
            <RefreshCw class="w-3 h-3" />
            <span>Reset Terakhir</span>
          </button>
        {/if}
        <button
          type="button"
          onclick={clearSpItems}
          class="px-2 py-1 rounded-lg border border-red-200 bg-red-50 hover:bg-red-100 text-red-600 font-bold text-[11px] transition-colors cursor-pointer"
          title="Hapus semua item"
        >
          Kosongkan
        </button>
      </div>
    {/if}
  </div>

  <!-- Input Tambah Manual Obat Lain -->
  <div class="p-2.5 bg-white rounded-xl border border-slate-200 space-y-1.5">
    <div class="text-[11px] font-bold text-slate-700 flex items-center gap-1.5">
      <Plus class="w-3.5 h-3.5 text-brand-blue" />
      <span>Tambah Manual Obat Lain ke Surat Pesanan:</span>
    </div>
    <div class="grid grid-cols-12 gap-2 items-end">
      <div class="col-span-5">
        <label for="sp-item-prod" class="text-[10px] font-semibold text-slate-500 block mb-0.5">Pilih Obat</label>
        <SearchableSelect
          id="sp-item-prod"
          value={draftSpProductName}
          onchange={handleSpProductChange}
          onsearch={(q) => productSearch.search(q)}
          loading={productSearch.isSearching}
          searchPlaceholder="Cari nama obat, SKU, atau barcode..."
          options={productSearch.products.map(buildPurchaseProductOption)}
        />
      </div>
      <div class="col-span-2">
        <label for="sp-item-qty" class="text-[10px] font-semibold text-slate-500 block mb-0.5">Jumlah Qty</label>
        <input
          id="sp-item-qty"
          type="number"
          min="1"
          bind:value={draftSpQty}
          class="w-full bg-slate-50 border border-slate-200 rounded-xl px-2 py-2 font-mono font-bold text-center text-xs focus:bg-white"
        />
      </div>
      <div class="col-span-2">
        <div class="flex items-center mb-0.5 gap-1">
          <label for="sp-item-unit" class="text-[10px] font-semibold text-slate-500">Satuan</label>
          <button
            type="button"
            onclick={() => (showAllSpUnits = !showAllSpUnits)}
            class="text-[10px] font-bold {showAllSpUnits ? 'text-brand-blue' : 'text-slate-400 hover:text-slate-600'} cursor-pointer"
            title="Tampilkan juga satuan eceran"
          >
            {showAllSpUnits ? "Semua" : "Beli"}
          </button>
        </div>
        <Select
          id="sp-item-unit"
          value={draftSpUnit}
          onchange={handleSpUnitChange}
          options={availableSpUnits}
        />
      </div>
      <div class="col-span-2">
        <label for="sp-item-hna" class="text-[10px] font-semibold text-slate-500 block mb-0.5">Estimasi HNA</label>
        <NumberInput
          id="sp-item-hna"
          min={0}
          step={500}
          thousandSeparator="."
          bind:value={draftSpHna}
          class="w-full bg-slate-50 border border-slate-200 rounded-xl px-2 py-2 font-mono font-bold text-right text-xs focus:bg-white"
        />
      </div>
      <div class="col-span-1">
        <button
          type="button"
          onclick={addDraftItemToSp}
          class="w-full py-2.5 rounded-xl bg-brand-blue-700 hover:bg-brand-blue-800 text-white font-bold flex items-center justify-center shadow-xs cursor-pointer transition-colors"
          title="Tambah ke Daftar SP"
        >
          <Plus class="w-4 h-4" />
        </button>
      </div>
    </div>
  </div>

  <!-- LIST ITEM OBAT -->
  <div class="divide-y divide-slate-200 bg-white rounded-xl border border-slate-200 overflow-hidden max-h-72 overflow-y-auto scrollbar-minimalist shadow-inner">
    {#if items.length === 0}
      <div class="py-10 text-center text-slate-400 space-y-1.5">
        <ShoppingBag class="w-7 h-7 mx-auto text-slate-300" />
        <div class="font-medium text-xs text-slate-600">Daftar Item Surat Pesanan Masih Kosong</div>
        <div class="text-[11px] text-slate-400 max-w-sm mx-auto">
          {lastOrderInfo ? "Pilih obat di atas untuk ditambahkan, atau klik 'Reset Terakhir'." : "Pilih nama obat di atas, atur jumlah dan satuan, lalu klik tombol (+)."}
        </div>
      </div>
    {:else}
      {#each items as item, idx}
        <div
          class="px-3 py-2.5 flex items-center justify-between gap-3 transition-colors {item.selected === false
            ? 'bg-slate-50/70 opacity-60'
            : 'hover:bg-slate-50/80 bg-white'}"
        >
          <div class="flex items-center gap-3 min-w-0 flex-1">
            <label class="flex items-center cursor-pointer p-1 -m-1" title={item.selected === false ? "Centang untuk memesan obat ini" : "Batal memesan obat ini"}>
              <input
                type="checkbox"
                bind:checked={item.selected}
                class="w-4 h-4 rounded text-brand-blue focus:ring-brand-blue border-slate-300 cursor-pointer"
              />
            </label>
            <div class="min-w-0 flex-1">
              <div class="flex items-center gap-2 flex-wrap">
                <span class="font-bold text-slate-800 text-xs {item.selected === false ? 'line-through text-slate-400' : ''}">
                  {idx + 1}. {item.productName}
                </span>
                {#if item.isFromPreviousOrder}
                  <span class="px-1.5 py-0.2 rounded text-[9px] font-bold bg-purple-50 text-purple-700 border border-purple-200">
                    Riwayat
                  </span>
                {:else}
                  <span class="px-1.5 py-0.2 rounded text-[9px] font-bold bg-blue-50 text-brand-blue border border-blue-200">
                    Manual
                  </span>
                {/if}
              </div>
              <div class="text-[10px] text-slate-500 font-mono mt-0.5">
                HNA: {formatRupiah(item.estimatedHna)} / {item.unit}
              </div>
            </div>
          </div>

          <div class="flex items-center gap-3 flex-shrink-0">
            <div class="flex items-center gap-1 bg-slate-50 p-1 rounded-xl border border-slate-200">
              <button
                type="button"
                disabled={item.selected === false}
                onclick={() => updateSpItemQty(idx, -1)}
                class="w-6 h-6 rounded-lg bg-white hover:bg-slate-200 text-slate-700 disabled:opacity-40 flex items-center justify-center font-bold text-xs shadow-2xs cursor-pointer"
                title="Kurangi Qty"
              >
                -
              </button>
              <input
                type="number"
                min="1"
                disabled={item.selected === false}
                bind:value={item.qty}
                class="w-12 bg-transparent text-center font-mono font-bold text-xs text-slate-900 border-none p-0 focus:ring-0 disabled:text-slate-400"
              />
              <button
                type="button"
                disabled={item.selected === false}
                onclick={() => updateSpItemQty(idx, 1)}
                class="w-6 h-6 rounded-lg bg-white hover:bg-slate-200 text-slate-700 disabled:opacity-40 flex items-center justify-center font-bold text-xs shadow-2xs cursor-pointer"
                title="Tambah Qty"
              >
                +
              </button>
              <span class="text-[10.5px] font-bold text-slate-600 px-1">{item.unit}</span>
            </div>

            <div class="text-right min-w-[90px]">
              <div class="font-mono font-bold text-xs {item.selected === false ? 'text-slate-300 line-through' : 'text-slate-900'}">
                {formatRupiah(item.estimatedHna * item.qty)}
              </div>
            </div>

            <button
              type="button"
              onclick={() => removeDraftItemFromSp(idx)}
              class="p-1.5 rounded-lg hover:bg-red-50 text-slate-400 hover:text-red-600 transition-colors cursor-pointer"
              title="Hapus obat ini dari daftar"
            >
              <Trash2 class="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      {/each}
    {/if}
  </div>

  {#if items.length > 0}
    <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-1 font-bold text-xs pt-2 border-t border-slate-200">
      <div class="text-slate-600 flex items-center gap-1.5">
        <span>Total Estimasi Nilai Pesanan:</span>
        <span class="text-[11px] font-normal text-slate-500">
          ({selectedSpItems.length} dari {items.length} obat dipesan)
        </span>
      </div>
      <span class="font-mono text-brand-blue text-base font-black">
        {formatRupiah(totalEstimatedSpAmount)}
      </span>
    </div>
  {/if}
</div>
