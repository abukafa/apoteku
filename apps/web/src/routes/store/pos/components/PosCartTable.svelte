<script lang="ts">
  import { Search, X, RotateCcw, Ban, ShoppingCart } from "lucide-svelte";
  import { tenantStore } from "$lib/stores/tenantStore.svelte";
  import type { CartItem, Product, PriceTier } from "../types";
  import { MODE_CONFIG, getAvailableStock } from "../utils";

  let {
    cart = $bindable([]),
    productMap,
    allCatalogProducts = [],
    customerTypeDropdown = "general",
    currentPriceTier = "general",
    fastSearchInputEl = $bindable(null),
    fastSearchQuery = $bindable(""),
    showAutocomplete = $bindable(false),
    autocompleteMatches = [],
    selectedAutocompleteIndex = $bindable(0),
    onToggleRsp,
    onUpdateUnit,
    onUpdateQty,
    onUpdateDiscountPercent,
    onUpdateDiscountAmount,
    onVoidItem,
    onRestoreItem,
    onFastSearchKeydown,
    onSelectFastProduct,
    onOpenPriceCheck,
    onFocusSearchInput,
    onFocusCartQty
  }: {
    cart?: CartItem[];
    productMap: Map<string, Product>;
    allCatalogProducts?: Product[];
    customerTypeDropdown?: PriceTier;
    currentPriceTier?: PriceTier;
    fastSearchInputEl?: HTMLInputElement | null;
    fastSearchQuery?: string;
    showAutocomplete?: boolean;
    autocompleteMatches?: Product[];
    selectedAutocompleteIndex?: number;
    onToggleRsp: (idx: number) => void;
    onUpdateUnit: (idx: number, unit: string) => void;
    onUpdateQty: (idx: number, qty: number) => void;
    onUpdateDiscountPercent: (idx: number, pct: number) => void;
    onUpdateDiscountAmount: (idx: number, amt: number) => void;
    onVoidItem: (idx: number) => void;
    onRestoreItem: (idx: number) => void;
    onFastSearchKeydown: (e: KeyboardEvent) => void;
    onSelectFastProduct: (product: Product) => void;
    onOpenPriceCheck: () => void;
    onFocusSearchInput: () => void;
    onFocusCartQty: (idx: number) => void;
  } = $props();
</script>

<!-- PRIMARY TRANSACTION TABLE CONTAINER (REAL-LOOK EDITABLE GRID) -->
<div class="flex-1 min-h-0 flex flex-col bg-white rounded-xl border border-slate-300 shadow-2xs overflow-hidden">
  <!-- TRANSACTION TABLE BODY (SCROLLABLE SPREADSHEET GRID) -->
  <div class="flex-1 min-h-0 overflow-auto scrollbar-minimalist">
    <table class="w-full border-collapse text-left text-[11px]">
      <thead class="bg-slate-100 text-slate-700 font-bold sticky top-0 z-10 border-b border-slate-300 text-[10px] select-none">
        <tr>
          <th class="px-1.5 py-1.5 text-center w-9 border-r border-slate-300">Rsp</th>
          <th class="px-2 py-1.5 min-w-[260px] border-r border-slate-300">Nama Produk / Barcode</th>
          <th class="px-1.5 py-1.5 w-24 border-r border-slate-300">Satuan</th>
          <!-- <th class="px-2 py-1.5 min-w-[150px] border-r border-slate-300">Aturan Pakai (Signa)</th> -->
          <!-- <th class="px-2 py-1.5 w-24 border-r border-slate-300">No. Batch</th> -->
          <!-- <th class="px-2 py-1.5 w-24 border-r border-slate-300">Exp. Date</th> -->
          <th class="px-1.5 py-1.5 text-center w-14 border-r border-slate-300">Qty</th>
          <th class="px-2 py-1.5 text-right w-24 border-r border-slate-300">Harga Satuan</th>
          <th class="px-1.5 py-1.5 text-center w-14 border-r border-slate-300">Disc %</th>
          <th class="px-2 py-1.5 text-right w-24 border-r border-slate-300">Discount</th>
          <th class="px-2 py-1.5 text-right w-20 border-r border-slate-300">Tuslah</th>
          <th class="px-2 py-1.5 text-right w-20 border-r border-slate-300">Embalase</th>
          <th class="px-2 py-1.5 text-right w-28 border-r border-slate-300">Jumlah Total</th>
          <th class="px-1.5 py-1.5 text-center w-9">#</th>
        </tr>
      </thead>
      <tbody>
        <!-- 1. BARIS ITEM DALAM KERANJANG -->
        {#each cart as item, idx}
          {@const product = productMap.get(item.productId) || allCatalogProducts.find((p) => p.id === item.productId)}
          {@const itemRowTotal = item.isVoided ? 0 : (item.quantity * item.unitPrice) - (item.discountAmount || 0) + (item.tuslahAmount || 0) + (item.embalaseAmount || 0)}
          <tr class="transition-colors border-b border-slate-200 {item.isVoided ? 'bg-rose-50/50 text-slate-400 opacity-75' : item.isZeroStockPending ? 'bg-amber-50/50 hover:bg-amber-50/70 focus-within:bg-amber-50/80' : 'hover:bg-blue-50/20 focus-within:bg-blue-50/30'}">
            <!-- 1. Rsp Checkbox Cell -->
            <td class="p-0 h-[27px] w-9 text-center border-r border-slate-200 align-middle leading-none">
              <input
                type="checkbox"
                disabled={item.isVoided || item.sku === 'SYS-JASA' || item.sku === 'SYS-ONGKIR'}
                bind:checked={item.isPrescription}
                onchange={() => onToggleRsp(idx)}
                class="w-3.5 h-3.5 rounded text-[#0c2e7a] border-slate-300 focus:ring-0 focus:outline-none cursor-pointer disabled:opacity-40 align-middle"
                title={item.sku === 'SYS-JASA' || item.sku === 'SYS-ONGKIR' ? 'Layanan/Ongkir (Bukan obat resep)' : 'Centang jika resep dokter (otomatis menerapkan tuslah/embalase)'}
              />
            </td>

            <!-- 2. Nama Produk Cell -->
            <td class="p-0 h-[27px] px-2 border-r border-slate-200 align-middle">
              <div class="flex items-center justify-between">
                <div class="flex items-center gap-1 truncate">
                  {#if item.isZeroStockPending}
                    <span class="flex-shrink-0 animate-pulse text-[10px]">⚠️</span>
                  {:else if item.sku === 'SYS-JASA'}
                    <span class="px-1 py-0 rounded text-[8.5px] bg-emerald-100 text-emerald-800 font-bold border border-emerald-200 flex-shrink-0 leading-tight">JASA</span>
                  {:else if item.sku === 'SYS-ONGKIR'}
                    <span class="px-1 py-0 rounded text-[8.5px] bg-orange-100 text-orange-800 font-bold border border-orange-200 flex-shrink-0 leading-tight">ONGKIR</span>
                  {:else if product?.productType === 'BUNDLE'}
                    <span class="px-1 py-0 rounded text-[8.5px] bg-purple-100 text-purple-800 font-bold border border-purple-200 flex-shrink-0 leading-tight">PAKET</span>
                  {/if}
                  <span class="font-bold text-[11px] leading-tight truncate {item.isVoided ? 'line-through text-slate-400' : 'text-slate-900'}">{item.name}</span>
                </div>
                <span class="text-[9.5px] text-slate-400 font-mono ml-1.5 flex-shrink-0">{item.sku}</span>
              </div>
            </td>

            <!-- 3. Satuan Dropdown Cell -->
            <td class="p-0 h-[27px] w-24 border-r border-slate-200 relative focus-within:ring-2 focus-within:ring-inset focus-within:ring-blue-600 focus-within:bg-white transition-all">
              {#if product && product.units.length > 1}
                <select
                  data-cart-unit={idx}
                  value={item.selectedUnit}
                  onchange={(e) => onUpdateUnit(idx, e.currentTarget.value)}
                  onkeydown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      e.stopPropagation();
                      onFocusCartQty(idx);
                    } else if (e.key === "Escape") {
                      e.preventDefault();
                      e.stopPropagation();
                      onFocusSearchInput();
                    }
                  }}
                  class="w-full h-full px-1.5 py-0 text-[11px] font-bold text-slate-800 bg-transparent border-0 outline-none focus:outline-none focus:ring-0 cursor-pointer leading-none"
                >
                  {#each product.units as u}
                    <option value={u.unit}>{u.unit}</option>
                  {/each}
                </select>
              {:else}
                <div
                  data-cart-unit={idx}
                  tabindex="0"
                  role="button"
                  onkeydown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      e.stopPropagation();
                      onFocusCartQty(idx);
                    } else if (e.key === "Escape") {
                      e.preventDefault();
                      e.stopPropagation();
                      onFocusSearchInput();
                    }
                  }}
                  class="w-full h-full px-1.5 flex items-center text-[11px] font-semibold text-slate-700 outline-none focus:outline-none cursor-default leading-none"
                >
                  {item.selectedUnit}
                </div>
              {/if}
            </td>

            <!-- 4. Aturan Pakai (Signa) Cell -->
            <!-- <td class="p-0 h-[27px] border-r border-slate-200 focus-within:ring-2 focus-within:ring-inset focus-within:ring-blue-600 focus-within:bg-white transition-all">
              <input
                type="text"
                bind:value={item.dosageInstruction}
                placeholder={item.sku === "SYS-JASA" ? "Catatan tindakan..." : customerTypeDropdown === "prescription" ? "3 x 1 sehari..." : ""}
                class="w-full h-full px-2 py-0 text-[11px] bg-transparent border-0 outline-none focus:outline-none focus:ring-0 text-slate-800 placeholder:text-slate-300 leading-none"
              />
            </td> -->

            <!-- 5. No. Batch Cell -->
            <!-- <td class="p-0 h-[27px] w-24 px-2 border-r border-slate-200 align-middle font-mono text-[10px] {item.isZeroStockPending ? 'text-amber-700 font-bold' : 'text-slate-700'} truncate">
              {item.sku === 'SYS-JASA' || item.sku === 'SYS-ONGKIR' ? '-' : (item.selectedBatchNo || "REGULER")}
            </td> -->

            <!-- 6. Exp. Date Cell -->
            <!-- <td class="p-0 h-[27px] w-24 px-2 border-r border-slate-200 align-middle font-mono text-[10px] {item.isZeroStockPending ? 'text-amber-700 font-semibold' : 'text-slate-600'}">
              {item.sku === 'SYS-JASA' || item.sku === 'SYS-ONGKIR' ? '-' : (item.selectedBatchExp || "-")}
            </td> -->

            <!-- 7. Qty Input Cell -->
            <td class="p-0 h-[27px] w-14 border-r border-slate-200 text-center focus-within:ring-2 focus-within:ring-inset focus-within:ring-blue-600 focus-within:bg-white transition-all">
              <input
                data-cart-qty={idx}
                type="number"
                min="1"
                value={item.quantity}
                onfocus={(e) => e.currentTarget.select()}
                oninput={(e) => {
                  const raw = e.currentTarget.value;
                  if (raw === "") return;
                  onUpdateQty(idx, Number(raw));
                }}
                onblur={(e) => {
                  if (e.currentTarget.value === "" && !item.isVoided) {
                    const fallbackQty = Math.max(1, item.quantity || 1);
                    e.currentTarget.value = String(fallbackQty);
                    onUpdateQty(idx, fallbackQty);
                  }
                }}
                onkeydown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    e.stopPropagation();
                    const parsed = Number(e.currentTarget.value);
                    if (!Number.isFinite(parsed) || parsed < 1) {
                      onUpdateQty(idx, 1);
                    } else if (parsed !== item.quantity) {
                      onUpdateQty(idx, parsed);
                    }
                    onFocusSearchInput();
                  } else if (e.key === "Escape") {
                    e.preventDefault();
                    e.stopPropagation();
                    onFocusSearchInput();
                  }
                }}
                class="cart-qty-input w-full h-full px-1 py-0 text-[11px] font-mono font-bold text-center bg-transparent border-0 outline-none focus:outline-none focus:ring-0 text-slate-900 leading-none"
              />
            </td>

            <!-- 8. Harga Satuan Cell -->
            <td class="p-0 h-[27px] w-24 px-2 border-r border-slate-200 text-right align-middle font-mono text-[11px] text-slate-800">
              {Math.round(item.unitPrice).toLocaleString("id-ID")}
            </td>

            <!-- 9. Disc % Input Cell -->
            <td class="p-0 h-[27px] w-14 border-r border-slate-200 text-center focus-within:ring-2 focus-within:ring-inset focus-within:ring-blue-600 focus-within:bg-white transition-all">
              <input
                type="number"
                min="0"
                max="100"
                value={item.discountPercent}
                oninput={(e) => onUpdateDiscountPercent(idx, Number(e.currentTarget.value))}
                class="w-full h-full px-1 py-0 text-[11px] font-mono text-center bg-transparent border-0 outline-none focus:outline-none focus:ring-0 text-slate-900 leading-none"
              />
            </td>

            <!-- 10. Discount Rp Input Cell -->
            <td class="p-0 h-[27px] w-24 border-r border-slate-200 text-right focus-within:ring-2 focus-within:ring-inset focus-within:ring-blue-600 focus-within:bg-white transition-all">
              <input
                type="number"
                min="0"
                value={item.discountAmount}
                oninput={(e) => onUpdateDiscountAmount(idx, Number(e.currentTarget.value))}
                class="w-full h-full px-2 py-0 text-[11px] font-mono text-right bg-transparent border-0 outline-none focus:outline-none focus:ring-0 text-slate-900 leading-none"
              />
            </td>

            <!-- 11. Tuslah Rp Input Cell -->
            <td class="p-0 h-[27px] w-20 border-r border-slate-200 text-right focus-within:ring-2 focus-within:ring-inset focus-within:ring-blue-600 focus-within:bg-white transition-all">
              <input
                type="number"
                min="0"
                bind:value={item.tuslahAmount}
                class="w-full h-full px-2 py-0 text-[11px] font-mono text-right bg-transparent border-0 outline-none focus:outline-none focus:ring-0 text-slate-900 leading-none"
              />
            </td>

            <!-- 12. Embalase Rp Input Cell -->
            <td class="p-0 h-[27px] w-20 border-r border-slate-200 text-right focus-within:ring-2 focus-within:ring-inset focus-within:ring-blue-600 focus-within:bg-white transition-all">
              <input
                type="number"
                min="0"
                bind:value={item.embalaseAmount}
                class="w-full h-full px-2 py-0 text-[11px] font-mono text-right bg-transparent border-0 outline-none focus:outline-none focus:ring-0 text-slate-900 leading-none"
              />
            </td>

            <!-- 13. Jumlah Total Row Cell -->
            <td class="p-0 h-[27px] w-28 px-2 border-r border-slate-200 text-right align-middle font-mono text-[11px] font-black text-slate-900">
              {Math.round(itemRowTotal).toLocaleString("id-ID")}
            </td>

            <!-- 14. Action Cell (Nolkan / Pulihkan) -->
            <td class="p-0 h-[27px] w-9 text-center align-middle">
              {#if item.isVoided}
                <button
                  type="button"
                  onclick={() => onRestoreItem(idx)}
                  class="w-full h-full flex items-center justify-center text-blue-600 hover:text-blue-800 hover:bg-blue-50/80 transition-colors cursor-pointer"
                  title="Pulihkan kembali baris obat ini (Undo)"
                >
                  <RotateCcw class="w-3 h-3" />
                </button>
              {:else}
                <button
                  type="button"
                  onclick={() => onVoidItem(idx)}
                  class="w-full h-full flex items-center justify-center text-slate-400 hover:text-rose-600 hover:bg-rose-50/60 transition-colors cursor-pointer"
                  title="Nolkan / Batalkan baris obat ini (Audit Void)"
                >
                  <Ban class="w-3 h-3" />
                </button>
              {/if}
            </td>
          </tr>
        {/each}

        <!-- 2. BARIS INPUT OBAT LANGSUNG DI TABEL (ACTIVE EDITABLE ROW) -->
        <tr class="bg-blue-50/20 focus-within:bg-blue-50/40 border-b border-slate-200 transition-colors">
          <!-- 1. Row Index Indicator Cell -->
          <td class="p-0 h-[27px] w-9 text-center border-r border-slate-200 align-middle leading-none">
            <span class="text-[9.5px] font-mono font-bold text-blue-600">+{cart.length + 1}</span>
          </td>

          <!-- 2. Nama Produk / Barcode Cell with Autocomplete Dropdown -->
          <td class="p-0 h-[27px] border-r border-slate-200 relative focus-within:ring-2 focus-within:ring-inset focus-within:ring-blue-600 focus-within:bg-white transition-all">
            <div class="relative w-full h-full flex items-center">
              <Search class="w-3 h-3 text-blue-500 absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                bind:this={fastSearchInputEl}
                type="text"
                bind:value={fastSearchQuery}
                onfocus={() => {
                  if (fastSearchQuery.trim()) showAutocomplete = true;
                }}
                oninput={() => {
                  showAutocomplete = true;
                  selectedAutocompleteIndex = 0;
                }}
                onkeydown={onFastSearchKeydown}
                placeholder="Ketik nama obat / jasa klinik / scan barcode..."
                class="w-full h-full pl-6 pr-6 py-0 text-[11px] font-semibold bg-transparent border-0 outline-none focus:outline-none focus:ring-0 text-blue-950 placeholder:text-slate-400 leading-none"
              />
              {#if fastSearchQuery}
                <button
                  type="button"
                  tabindex="-1"
                  onclick={() => {
                    fastSearchQuery = "";
                    showAutocomplete = false;
                    onFocusSearchInput();
                  }}
                  class="absolute right-1.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <X class="w-3 h-3" />
                </button>
              {/if}
            </div>

            <!-- AUTOCOMPLETE POPUP DROPDOWN (MENGIKUTI KEBIJAKAN STOK MINUS TENANT) -->
            {#if showAutocomplete && autocompleteMatches.length > 0}
              <div
                class="absolute left-0 right-0 top-full mt-0.5 bg-white rounded-lg border border-slate-300 shadow-2xl z-50 max-h-72 overflow-y-auto no-scrollbar"
              >
                {#each autocompleteMatches as match, mIdx}
                  {@const primaryUnit = match.units[0]}
                  {@const price = primaryUnit ? primaryUnit.prices[currentPriceTier] || primaryUnit.prices.general : 0}
                  {@const isService = match.productType === "SERVICE" || match.sku === "SYS-JASA"}
                  {@const stock = isService ? 999999 : getAvailableStock(match)}
                  {@const isZeroStock = !isService && stock <= 0}
                  <button
                    type="button"
                    onclick={() => onSelectFastProduct(match)}
                    class="w-full px-3 py-2 text-left border-b border-slate-100 last:border-0 flex items-center justify-between gap-2 text-xs transition-colors cursor-pointer {mIdx === selectedAutocompleteIndex ? 'bg-blue-100/90 text-blue-950 font-bold' : isService ? 'bg-emerald-50/40 hover:bg-emerald-50' : isZeroStock ? 'bg-amber-50/40 hover:bg-amber-50' : 'hover:bg-slate-50'}"
                  >
                    <div class="flex items-center gap-2 min-w-0">
                      <span class="w-5 h-5 rounded shrink-0 {isService ? 'bg-emerald-600 text-white' : isZeroStock ? 'bg-amber-100 text-amber-800' : match.drugClass === 'ETHICAL' ? 'bg-rose-100 text-rose-800' : match.drugClass === 'LIMITED_OTC' ? 'bg-blue-100 text-blue-800' : 'bg-emerald-100 text-emerald-800'} text-[10px] font-bold flex items-center justify-center">
                        {isService ? 'J' : match.drugClass === 'ETHICAL' ? 'K' : match.drugClass === 'LIMITED_OTC' ? 'W' : 'G'}
                      </span>
                      <div class="min-w-0">
                        <div class="font-bold text-[11px] text-slate-900 truncate">{match.name}</div>
                        <div class="text-[9px] text-slate-500 font-normal">
                          <span class="text-blue-700">Rp {Math.round(price).toLocaleString("id-ID")}/{primaryUnit?.unit || "Pcs"}</span>
                          {#if isService}
                            • <span class="text-emerald-700 font-semibold">{match.genericName || "Layanan Klinik"}</span>
                          {:else if !isZeroStock}
                            • <span class="text-emerald-600">Stok: {stock} {match.baseUnit}</span>
                          {/if}
                        </div>
                      </div>
                    </div>
                    {#if isService}
                      <span class="px-1.5 py-0.5 rounded text-[9px] bg-emerald-100 text-emerald-800 font-bold border border-emerald-300 shrink-0">
                        JASA
                      </span>
                    {:else if isZeroStock}
                      <span class="px-1.5 py-0.5 rounded text-[9px] bg-amber-100 text-amber-900 font-bold border border-amber-300 shrink-0">
                        STOK MINUS
                      </span>
                    {/if}
                  </button>
                {/each}
              </div>
            {:else if showAutocomplete && fastSearchQuery.trim().length >= 2}
              <div class="absolute left-0 right-0 top-full mt-0.5 bg-white p-3 rounded-lg border border-slate-300 shadow-xl z-50 text-center text-xs text-slate-500">
                {#if tenantStore.current.allowZeroStockNonSipnap}
                  Tidak ditemukan obat untuk "<strong>{fastSearchQuery}</strong>" di katalog.<br>
                {:else}
                  Tidak ada obat dengan stok &gt; 0 untuk "<strong>{fastSearchQuery}</strong>" di cabang ini.<br>
                {/if}
                <button
                  type="button"
                  onclick={() => { onOpenPriceCheck(); showAutocomplete = false; }}
                  class="mt-1 text-[11px] text-blue-600 font-bold hover:underline inline-block cursor-pointer"
                >
                  Buka Cek Harga & Katalog Semua Stok (F3) →
                </button>
              </div>
            {/if}
          </td>

          <!-- 3. Satuan Placeholder Cell -->
          <td class="p-0 h-[27px] border-r border-slate-200 px-1.5 align-middle text-slate-400 font-mono text-[10px]">-</td>

          <!-- 4. Aturan Pakai Placeholder Cell -->
          <!-- <td class="p-0 h-[27px] border-r border-slate-200 px-2 align-middle text-slate-300 text-[10px] italic">Signa di baris</td> -->

          <!-- 5. No. Batch Placeholder Cell -->
          <!-- <td class="p-0 h-[27px] border-r border-slate-200 px-2 align-middle text-slate-400 font-mono text-[10px]">-</td> -->

          <!-- 6. Exp. Date Placeholder Cell -->
          <!-- <td class="p-0 h-[27px] border-r border-slate-200 px-2 align-middle text-slate-400 font-mono text-[10px]">-</td> -->

          <!-- 7. Qty Placeholder Cell -->
          <td class="p-0 h-[27px] border-r border-slate-200 text-center align-middle text-slate-400 font-mono text-[11px]">1</td>

          <!-- 8. Harga Satuan Placeholder Cell -->
          <td class="p-0 h-[27px] border-r border-slate-200 px-2 text-right align-middle text-slate-400 font-mono text-[11px]">0</td>

          <!-- 9. Disc % Placeholder Cell -->
          <td class="p-0 h-[27px] border-r border-slate-200 text-center align-middle text-slate-400 font-mono text-[11px]">0%</td>

          <!-- 10. Discount Placeholder Cell -->
          <td class="p-0 h-[27px] border-r border-slate-200 px-2 text-right align-middle text-slate-400 font-mono text-[11px]">0</td>

          <!-- 11. Tuslah Placeholder Cell -->
          <td class="p-0 h-[27px] border-r border-slate-200 px-2 text-right align-middle text-slate-400 font-mono text-[11px]">0</td>

          <!-- 12. Embalase Placeholder Cell -->
          <td class="p-0 h-[27px] border-r border-slate-200 px-2 text-right align-middle text-slate-400 font-mono text-[11px]">0</td>

          <!-- 13. Jumlah Total Placeholder Cell -->
          <td class="p-0 h-[27px] border-r border-slate-200 px-2 text-right align-middle text-slate-400 font-mono text-[11px] font-bold">0</td>

          <!-- 14. Action Placeholder Cell -->
          <td class="p-0 h-[27px] text-center align-middle text-slate-300">-</td>
        </tr>

        <!-- 3. HELPER JIKA KERANJANG MASIH KOSONG -->
        {#if cart.length === 0}
          <tr>
            <td colspan="14" class="py-10 text-center text-slate-400">
              <div class="flex flex-col items-center justify-center space-y-1">
                <ShoppingCart class="w-7 h-7 text-slate-300 mb-1" />
                <span class="text-xs font-bold text-slate-600">Keranjang Transaksi {MODE_CONFIG[customerTypeDropdown].badge}</span>
                <span class="text-[11px] text-slate-400">
                  Ketik nama obat atau scan barcode, atau tekan <kbd class="px-1.5 py-0.5 rounded bg-white border border-slate-300 font-mono text-[10px] text-blue-700 font-bold">F3</kbd> untuk Cek Katalog.
                </span>
              </div>
            </td>
          </tr>
        {/if}
      </tbody>
    </table>
  </div>
</div>
