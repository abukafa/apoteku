<script lang="ts">
  import {
    Plus,
    Ban,
    BanIcon,
    Trash2,
    CheckCircle2
  } from "lucide-svelte";
  import Select from "$lib/components/ui/Select.svelte";
  import SearchableSelect from "$lib/components/ui/SearchableSelect.svelte";
  import NumberInput from "$lib/components/ui/NumberInput.svelte";
  import {
    formatRupiah,
    calculateInvoiceLineNet,
    calculatePriceGrowth,
    calculatePriceGrowthFromCatalog,
    calculateGrossBuyPriceFromNet
  } from "@apoteku/core";
  import { getSpCandidateUnits, resolvePurchaseUnitMeta } from "../utils";
  import { buildPurchaseProductOption, createPembelianProductSearch } from "../remoteProductSearch.svelte";
  import type { InvoiceItemRow } from "../types";

  let {
    items = $bindable([]),
    products = [],
    poNumber = "NONE"
  }: {
    items: InvoiceItemRow[];
    products: any[];
    poNumber?: string;
  } = $props();

  const productSearch = createPembelianProductSearch(() => products);

  function resolveItemUnitMeta(productIdOrName: string, unitName?: string) {
    const prod = productSearch.products.find((p) => p.id === productIdOrName || p.name === productIdOrName);
    return resolvePurchaseUnitMeta(prod, unitName);
  }

  function calcRowSubtotal(item: InvoiceItemRow): number {
    if (item.isRejected || (item.qty || 0) <= 0) return 0;
    return calculateInvoiceLineNet(item.qty || 0, item.hna || 0, item.disc1 || 0, item.disc2 || 0).netto;
  }

  const eligibleItems = $derived(
    items.filter((it) => !it.isRejected && (it.qty || 0) > 0)
  );
  const allUpdateHnaChecked = $derived(
    eligibleItems.length > 0 && eligibleItems.every((it) => Boolean(it.updateCatalogHna))
  );

  function toggleSelectAllUpdateHna(checked: boolean) {
    for (const it of items) {
      if (!it.isRejected && (it.qty || 0) > 0) {
        it.updateCatalogHna = checked;
        it.updateCatalogHnaTouched = true;
      }
    }
  }

  function handleHnaInput(item: InvoiceItemRow, nextHna: number, catalogHna: number) {
    const safeHna = Math.max(0, Number(nextHna) || 0);
    item.hna = safeHna;
    const g = calculatePriceGrowthFromCatalog(catalogHna, safeHna, item.disc1 || 0, item.disc2 || 0);
    item.growPrice = g.growPrice;
    item.growPercent = g.growPercent;
    if (!item.updateCatalogHnaTouched) {
      item.updateCatalogHna = g.growPrice !== 0;
    }
  }

  function handleDiscountInput(item: InvoiceItemRow, nextDisc1: number, catalogHna: number) {
    const safeDisc = Math.max(0, Math.min(100, Number.isFinite(Number(nextDisc1)) ? Number(nextDisc1) : 0));
    item.disc1 = safeDisc;
    const g = calculatePriceGrowthFromCatalog(catalogHna, item.hna || 0, safeDisc, item.disc2 || 0);
    item.growPrice = g.growPrice;
    item.growPercent = g.growPercent;
    if (!item.updateCatalogHnaTouched) {
      item.updateCatalogHna = g.growPrice !== 0;
    }
  }

  function handleGrowPriceInput(item: InvoiceItemRow, nextGrow: number, catalogHna: number) {
    item.growPrice = nextGrow;
    const g = calculatePriceGrowth(catalogHna, nextGrow);
    item.growPercent = g.growPercent;
    const d1 = Math.max(0, Math.min(100, Number(item.disc1 || 0)));
    const d2 = Math.max(0, Math.min(100, Number(item.disc2 || 0)));
    if ((1 - d1 / 100) * (1 - d2 / 100) > 0) {
      item.hna = calculateGrossBuyPriceFromNet(g.newCatalogHna, d1, d2);
    }
    if (!item.updateCatalogHnaTouched) {
      item.updateCatalogHna = nextGrow !== 0;
    }
  }

  function addNewInvoiceItem() {
    const p = products[0];
    const meta = resolveItemUnitMeta(p?.id || "");

    items.push({
      productId: p?.id || "",
      productName: p?.name || "Produk Baru",
      batchNo: "",
      expiredDate: "",
      unit: meta.unit,
      conversionFactor: meta.factor,
      baseUnit: meta.baseUnit,
      qty: 1,
      hna: meta.buyPrice,
      growPrice: 0,
      updateCatalogHna: false,
      updateCatalogHnaTouched: false,
      disc1: 0,
      disc2: 0
    });
  }

  function removeInvoiceItem(index: number) {
    if (items.length > 1) {
      items.splice(index, 1);
    }
  }
</script>

<div class="space-y-2">
  <div class="flex items-center justify-between">
    <h4 class="font-bold text-slate-800 text-xs">Rincian Obat, Nomor Batch & Verifikasi Fisik</h4>
    <button
      type="button"
      onclick={addNewInvoiceItem}
      class="px-2.5 py-1 rounded-lg bg-brand-blue-50 hover:bg-brand-blue-100 text-brand-blue-700 font-bold text-xs inline-flex items-center gap-1 transition-colors cursor-pointer"
    >
      <Plus class="w-3.5 h-3.5" />
      <span>Tambah Obat / Bonus</span>
    </button>
  </div>

  <div class="border border-slate-200 rounded-xl overflow-x-auto shadow-xs">
    <table class="w-full text-left text-xs">
      <thead class="bg-slate-100 text-slate-600 font-bold border-b border-slate-200 text-[11px]">
        <tr>
          <th class="py-2.5 px-3">Nama Obat</th>
          <th class="py-2.5 px-3 w-40">No. Batch & ED</th>
          <th class="py-2.5 px-3 w-28 text-center">Qty Diterima</th>
          <th class="py-2.5 px-3 w-28 text-center">HNA Beli</th>
          <th class="py-2.5 px-2 w-16 text-center">Disc%</th>
          <th class="py-2.5 px-2 w-24 text-right">Subtotal</th>
          <th class="py-2.5 px-2 w-20 text-center" title="Persentase perubahan otomatis = (HNA Beli Netto setelah diskon − HNA Katalog) ÷ HNA Katalog × 100%">Grow (%)</th>
          <th class="py-2.5 px-2 w-32 text-center" title="Selisih otomatis = HNA Beli Netto setelah diskon − HNA Katalog (2-arah, boleh negatif)">Grow Harga</th>
          <th class="py-2.5 px-2 w-16 text-center" title="Centang untuk memperbarui HNA Katalog Obat sesuai HNA Beli Netto setelah diskon">Update</th>
          <th class="py-2.5 px-2 w-20 text-center">Aksi</th>
        </tr>
      </thead>
      <tbody class="divide-y divide-slate-100 bg-white">
        {#each items as item, idx}
          {@const rowMeta = resolveItemUnitMeta(item.productId || item.productName, item.unit)}
          {@const rowProd = rowMeta.prod}
          {@const rowOrderedUnits = rowProd
            ? [
                ...getSpCandidateUnits(rowProd, false),
                ...(rowProd.units || []).filter(
                  (u: any) => !getSpCandidateUnits(rowProd, false).some((pu: any) => pu.unitName === u.unitName)
                )
              ]
            : []}
          {@const rowUnitOptions = rowOrderedUnits.length
            ? rowOrderedUnits.map((u: any) => ({
                value: u.unitName,
                label: `${u.unitName} (${Number(u.conversionFactor || 1)} ${rowProd.baseUnit || "PCS"})`
              }))
            : [{ value: item.unit || "BOX", label: item.unit || "BOX" }]}
          {@const activeFactor = Math.max(1, Number(item.conversionFactor || rowMeta.factor || 1))}
          {@const catalogHna = Number(rowMeta.buyPrice || 0)}
          {@const rowGrowth = calculatePriceGrowthFromCatalog(catalogHna, item.hna || 0, item.disc1 || 0, item.disc2 || 0)}
          <tr class="transition-colors {item.isRejected ? 'bg-red-50/50 text-slate-500' : (item.qtyRemaining !== undefined && item.qtyRemaining <= 0 ? 'bg-slate-50/70 text-slate-600' : 'hover:bg-slate-50/50')}">
            <td class="p-2">
              {#if item.isRejected}
                <div class="py-1">
                  <div class="font-bold text-slate-500 line-through">{item.productName}</div>
                  <div class="inline-flex items-center gap-1 text-[10px] text-red-600 font-bold bg-red-100 px-1.5 py-0.5 rounded mt-0.5">
                    <Ban class="w-3 h-3" />
                    <span>Ditolak: {item.discrepancyReason || "Barang tidak diterima"}</span>
                  </div>
                </div>
              {:else if item.qtyRemaining !== undefined && item.qtyRemaining <= 0}
                <div class="py-1">
                  <div class="font-bold text-slate-800">{item.productName}</div>
                  <div class="inline-flex items-center gap-1 text-[10px] text-emerald-700 font-bold bg-emerald-50 border border-emerald-200/80 px-1.5 py-0.5 rounded mt-0.5">
                    <CheckCircle2 class="w-3 h-3 text-emerald-600" />
                    <span>Diterima ({item.qtyOrdered} {item.unit})</span>
                  </div>
                </div>
              {:else}
                <SearchableSelect
                  id={`inv-product-${idx}`}
                  value={item.productName}
                  onchange={(val) => {
                    item.productName = val;
                    const p = productSearch.resolveAndRemember(val);
                    if (p) {
                      item.productId = p.id;
                      const m = resolveItemUnitMeta(p.id);
                      item.unit = m.unit;
                      item.conversionFactor = m.factor;
                      item.baseUnit = m.baseUnit;
                      item.hna = m.buyPrice;
                      item.disc1 = 0;
                      item.disc2 = 0;
                      item.growPrice = 0;
                      item.growPercent = 0;
                      item.updateCatalogHna = false;
                      item.updateCatalogHnaTouched = false;
                    }
                  }}
                  onsearch={(q) => productSearch.search(q)}
                  loading={productSearch.isSearching}
                  variant="default"
                  size="sm"
                  searchPlaceholder="Cari nama obat, SKU, atau barcode..."
                  options={productSearch.products.map(buildPurchaseProductOption)}
                />
              {/if}
            </td>
            <td class="p-2 w-40">
              <div class={item.isRejected ? 'hidden' : 'space-y-1.5'}>
                <div class="relative">
                  <input
                    type="text"
                    bind:value={item.batchNo}
                    placeholder="No. Batch"
                    title="Nomor Batch Fisik Kemasan Obat"
                    class="w-full bg-slate-50 hover:bg-white focus:bg-white border border-slate-200 focus:border-brand-blue-500 rounded-lg px-2 py-1 font-mono font-bold text-xs uppercase placeholder:normal-case placeholder:font-normal placeholder:text-slate-400 tracking-wider transition-colors disabled:opacity-40 disabled:bg-slate-100"
                  />
                </div>
                <input
                  type="date"
                  bind:value={item.expiredDate}
                  title="Tanggal Kadaluarsa"
                  class="w-full bg-slate-50 hover:bg-white focus:bg-white border border-slate-200 focus:border-brand-blue-500 rounded-lg px-2 py-1 font-mono text-xs transition-colors disabled:opacity-40 disabled:bg-slate-100"
                />
              </div>
            </td>
            <td class="p-2 item-center">
              <div class="grid grid-cols-[auto_1fr] gap-2 items-start {item.isRejected ? 'hidden' : ''}">
                <div>
                  <input
                    type="number"
                    min="0"
                    bind:value={item.qty}
                    class="w-20 py-2 bg-slate-50 border border-slate-200 rounded-xl px-2 py-1.5 font-bold text-center text-xs disabled:opacity-40 disabled:bg-slate-100"
                  />
                  <div class="text-[9px] font-bold text-brand-blue-700 text-center rounded-md bg-blue-50 border border-blue-100 mt-1 py-0.5 font-mono">
                    {((item.qty || 0) * activeFactor).toLocaleString("id-ID")} {item.baseUnit || rowMeta.baseUnit}
                  </div>
                </div>
                <div>
                  <Select
                    aria-label="Satuan {item.productName}"
                    value={item.unit}
                    onchange={(val: any) => {
                      const selectedUnit = typeof val === "string" ? val : val?.currentTarget?.value || val;
                      item.unit = selectedUnit;
                      const m = resolveItemUnitMeta(item.productId || item.productName, selectedUnit);
                      item.conversionFactor = m.factor;
                      item.baseUnit = m.baseUnit;
                      item.hna = m.buyPrice;
                      const g = calculatePriceGrowthFromCatalog(m.buyPrice, m.buyPrice, item.disc1 || 0, item.disc2 || 0);
                      item.growPrice = g.growPrice;
                      item.growPercent = g.growPercent;
                      item.updateCatalogHna = g.growPrice !== 0;
                      item.updateCatalogHnaTouched = false;
                    }}
                    options={rowUnitOptions}
                  />
                  {#if poNumber !== "NONE" && item.qtyOrdered !== undefined}
                    {@const expectedTarget = item.qtyRemaining !== undefined ? item.qtyRemaining : item.qtyOrdered}
                    {#if item.qty === expectedTarget}
                      <div class="text-[9px] font-bold text-center rounded-md bg-emerald-50 border border-emerald-100 text-emerald-600 mt-1 py-0.5">
                        ✓ Pas {expectedTarget} {item.unit}
                      </div>
                    {:else if item.qty < expectedTarget}
                      <div class="text-[9px] font-bold text-amber-700 rounded-md bg-amber-50 border border-amber-100 text-center mt-1 py-0.5">
                        ⚠ Kurang {expectedTarget - item.qty}
                      </div>
                    {:else}
                      <div class="text-[9px] font-bold text-blue-700 text-center rounded-md bg-blue-50 border border-blue-100 mt-1 py-0.5">
                        ⚠ Lebih {item.qty - expectedTarget}
                      </div>
                    {/if}
                  {:else}
                    <div class="text-[9px] font-bold text-brand-blue-700 text-center rounded-md bg-blue-50 border border-blue-100 mt-1 py-0.5 font-mono">
                      Tambahan
                    </div>
                  {/if}
                </div>
              </div>
            </td>
            <td class="p-2 w-32">
              <NumberInput
                min={0}
                step={500}
                thousandSeparator="."
                value={item.hna}
                oninput={(val) => handleHnaInput(item, val, catalogHna)}
                class="w-full py-2 bg-slate-50 border border-slate-200 rounded-xl px-2 py-1.5 font-mono text-center text-xs disabled:opacity-40 disabled:bg-slate-100 {item.isRejected ? 'hidden' : ''}"
              />
              {#if (item.disc1 || 0) > 0}
                <div
                  class="text-[9px] font-semibold text-center rounded-md mt-1 py-0.5 {rowGrowth.newCatalogHna > catalogHna ? 'text-amber-700 border border-amber-100 bg-amber-50' : rowGrowth.newCatalogHna < catalogHna ? 'text-emerald-700 border border-emerald-100 bg-emerald-50' : 'text-slate-600 border border-slate-200 bg-slate-50'} {item.isRejected ? 'hidden' : ''}"
                  title="HNA Beli Netto setelah diskon {item.disc1}% (HNA Katalog lama: {formatRupiah(catalogHna, false)})"
                >
                  Net: {formatRupiah(rowGrowth.newCatalogHna, false)}
                </div>
              {:else if catalogHna > 0 && item.hna !== catalogHna}
                <div class="text-[9px] font-semibold text-center rounded-md mt-1 py-0.5 {item.hna > catalogHna ? 'text-amber-700 border border-amber-100 bg-amber-50' : 'text-emerald-700 border border-emerald-100 bg-emerald-50'} {item.isRejected ? 'hidden' : ''}">
                  {formatRupiah(catalogHna, false)}
                </div>
              {:else if item.estimatedHna && item.hna !== item.estimatedHna}
                <div class="text-[9px] font-semibold text-center rounded-md mt-1 py-0.5 {item.hna > item.estimatedHna ? 'text-amber-700 border border-amber-100 bg-amber-50' : 'text-emerald-700 border border-emerald-100 bg-emerald-50'} {item.isRejected ? 'hidden' : ''}">
                  SP: {formatRupiah(item.estimatedHna, false)}
                </div>
              {/if}
            </td>
            <td class="p-2 w-16">
              <input
                type="number"
                min="0"
                max="100"
                step="0.5"
                value={item.disc1}
                oninput={(e) => handleDiscountInput(item, Number(e.currentTarget.value), catalogHna)}
                class="w-full py-2 bg-slate-50 border border-slate-200 rounded-xl px-2 py-1.5 font-mono text-center text-xs disabled:opacity-40 disabled:bg-slate-100 {item.isRejected ? 'hidden' : ''}"
              />
            </td>
            <td class="px-2 py-2 text-xs text-end font-mono font-bold text-slate-900 whitespace-nowrap">
              {formatRupiah(calcRowSubtotal(item), false)}
            </td>
            <td class="p-2 w-20 text-center">
              {#if !item.isRejected}
                <span
                  class="inline-flex items-center justify-center min-w-[3.5rem] px-2 py-1 rounded-lg font-mono font-bold text-[11px] border {rowGrowth.growPercent > 0 ? 'bg-amber-50 text-amber-800 border-amber-200' : rowGrowth.growPercent < 0 ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-slate-50 text-slate-500 border-slate-200'}"
                  title="Otomatis terhitung dari (HNA Beli Netto setelah diskon − HNA Katalog) ÷ HNA Katalog"
                >
                  {rowGrowth.growPercent > 0 ? "+" : ""}{rowGrowth.growPercent}%
                </span>
              {/if}
            </td>
            <td class="p-2 w-32">
              {#if !item.isRejected}
                <NumberInput
                  allowNegative={true}
                  step={500}
                  thousandSeparator="."
                  placeholder="0"
                  value={item.growPrice ?? rowGrowth.growPrice}
                  oninput={(val) => handleGrowPriceInput(item, val, catalogHna)}
                  class="w-full py-2 bg-slate-50 border border-slate-200 focus:bg-white focus:border-indigo-500 rounded-xl px-2 py-1.5 font-mono text-center text-xs {rowGrowth.growPrice > 0 ? 'text-amber-800 font-bold' : rowGrowth.growPrice < 0 ? 'text-emerald-700 font-bold' : 'text-slate-700'}"
                />
              {/if}
            </td>
            <td class="p-2 text-center">
              {#if !item.isRejected && (item.qty || 0) > 0}
                <input
                  type="checkbox"
                  checked={Boolean(item.updateCatalogHna)}
                  onchange={(e) => {
                    item.updateCatalogHna = e.currentTarget.checked;
                    item.updateCatalogHnaTouched = true;
                  }}
                  class="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                  title="Update HNA katalog obat ini menjadi {formatRupiah(rowGrowth.newCatalogHna)}"
                  aria-label="Update HNA katalog {item.productName}"
                />
              {/if}
            </td>
            
            <td class="p-2 text-center">
              <div class="flex items-center justify-center gap-1 relative">
                {#if item.isRejected}
                  <button
                    type="button"
                    onclick={() => {
                      item.isRejected = false;
                      item.qty = item.qtyRemaining !== undefined && item.qtyRemaining > 0 ? item.qtyRemaining : (item.qtyOrdered || 1);
                      item.discrepancyReason = "";
                    }}
                    class="px-2 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 font-bold text-[10px] border border-emerald-300 shadow-xs transition-colors cursor-pointer"
                    title="Batal tolak barang ini"
                  >
                    Batal Tolak
                  </button>
                {:else if poNumber !== "NONE"}
                  <div class="relative">
                    <button
                      type="button"
                      onclick={() => {
                        item.showDiscrepancyMenu = !item.showDiscrepancyMenu;
                      }}
                      class="px-2 py-1 rounded-lg bg-red-50 hover:bg-red-100 text-red-700 font-bold text-[10px] border border-red-200 transition-colors whitespace-nowrap cursor-pointer"
                      title="Tolak atau catat diskrepansi barang"
                    >
                      <BanIcon class="w-3.5 h-3.5" />
                    </button>
                    {#if item.showDiscrepancyMenu}
                      <div class="fixed inset-0 z-40" onclick={() => (item.showDiscrepancyMenu = false)} role="presentation"></div>
                      <div class="absolute right-0 top-full mt-1 w-48 bg-white rounded-xl shadow-2xl border border-slate-200 p-1.5 z-50 text-[11px] space-y-0.5 text-left animate-in fade-in zoom-in-95">
                        <div class="font-bold text-slate-700 px-2 py-1 border-b border-slate-100 text-[10px]">Alasan Penolakan:</div>
                        <button
                          type="button"
                          onclick={() => {
                            item.isRejected = true;
                            item.qty = 0;
                            item.discrepancyReason = "Stok PBF Kosong";
                            item.showDiscrepancyMenu = false;
                          }}
                          class="w-full text-left px-2 py-1.5 rounded-lg hover:bg-red-50 text-red-700 font-medium cursor-pointer"
                        >
                          📦 Stok PBF Kosong
                        </button>
                        <button
                          type="button"
                          onclick={() => {
                            item.isRejected = true;
                            item.qty = 0;
                            item.discrepancyReason = "Kemasan Rusak / Pecah";
                            item.showDiscrepancyMenu = false;
                          }}
                          class="w-full text-left px-2 py-1.5 rounded-lg hover:bg-red-50 text-red-700 font-medium cursor-pointer"
                        >
                          💥 Kemasan Rusak / Cacat
                        </button>
                        <button
                          type="button"
                          onclick={() => {
                            item.isRejected = true;
                            item.qty = 0;
                            item.discrepancyReason = "Kadaluarsa Dekat (<6 bln)";
                            item.showDiscrepancyMenu = false;
                          }}
                          class="w-full text-left px-2 py-1.5 rounded-lg hover:bg-red-50 text-red-700 font-medium cursor-pointer"
                        >
                          ⏳ Kadaluarsa Dekat (&lt;6 Bln)
                        </button>
                        <button
                          type="button"
                          onclick={() => {
                            item.isRejected = true;
                            item.qty = 0;
                            item.discrepancyReason = "Barang Salah / Tidak Dipesan";
                            item.showDiscrepancyMenu = false;
                          }}
                          class="w-full text-left px-2 py-1.5 rounded-lg hover:bg-red-50 text-red-700 font-medium cursor-pointer"
                        >
                          🚫 Salah / Tidak Sesuai
                        </button>
                        <button
                          type="button"
                          onclick={() => {
                            item.isRejected = true;
                            item.qty = 0;
                            item.discrepancyReason = "Kenaikan Harga Ditolak";
                            item.showDiscrepancyMenu = false;
                          }}
                          class="w-full text-left px-2 py-1.5 rounded-lg hover:bg-red-50 text-red-700 font-medium cursor-pointer"
                        >
                          📈 Harga Naik
                        </button>
                      </div>
                    {/if}
                  </div>
                {/if}

                {#if items.length > 1}
                  <button
                    type="button"
                    onclick={() => removeInvoiceItem(idx)}
                    class="p-1 text-slate-400 hover:text-brand-red-600 transition-colors cursor-pointer"
                    title="Hapus baris obat"
                  >
                    <Trash2 class="w-3.5 h-3.5" />
                  </button>
                {/if}
              </div>
            </td>
          </tr>
        {/each}
      </tbody>
    </table>
  </div>
</div>
