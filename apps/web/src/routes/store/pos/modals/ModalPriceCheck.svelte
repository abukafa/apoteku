<script lang="ts">
  import { Search, X, PackageSearch, ShoppingCart, AlertCircle, ImageOff } from "lucide-svelte";
  import { portal } from "$lib/actions/portal";
  import { classifySipnapCategory } from "@apoteku/core";
  import { tenantStore } from "$lib/stores/tenantStore.svelte";
  import type { Product, PriceTier } from "../types";
  import { getAvailableStock } from "../utils";

  let {
    open = $bindable(false),
    allCatalogProducts = [],
    currentPriceTier = "general",
    onSelectProduct,
    onClose
  }: {
    open?: boolean;
    allCatalogProducts: Product[];
    currentPriceTier?: PriceTier;
    onSelectProduct: (product: Product) => void;
    onClose: () => void;
  } = $props();

  let priceCheckSearch = $state("");
  let priceCheckInputEl: HTMLInputElement | null = $state(null);
  let priceCheckStockFilter: "ALL" | "IN_STOCK" | "OUT_OF_STOCK" = $state("ALL");
  let priceCheckClassFilter: "ALL" | "OTC" | "LIMITED_OTC" | "ETHICAL" = $state("ALL");
  let selectedPriceCheckIndex = $state(0);
  let priceCheckPage = $state(1);
  const PRICE_CHECK_PAGE_SIZE = 12;
  let viewportWidth = $state(typeof window !== "undefined" ? window.innerWidth : 1280);
  let masonryColCount = $derived(viewportWidth >= 1024 ? 3 : viewportWidth >= 768 ? 2 : 1);
  let brokenImageIds = $state<Record<string, boolean>>({});

  function getProductClinicalDetails(product: Product): Array<{ label: string; value: string }> {
    const rows: Array<{ label: string; value: string }> = [];
    const desc = (product.description || "").trim();
    const ind = (product.indication || "").trim();
    const comp = (product.composition || "").trim();
    const generic = (product.genericName || "").trim();
    const dosage = (product.dosage || "").trim();
    const sideEffects = (product.sideEffects || "").trim();
    const dosageForm = (product.dosageForm || "").trim();

    if (dosageForm) rows.push({ label: "Bentuk Sediaan", value: dosageForm });
    if (desc) rows.push({ label: "Deskripsi", value: desc });
    if (ind && ind !== "-" && ind !== "Sesuai anjuran medis") rows.push({ label: "Indikasi", value: ind });
    if (comp) rows.push({ label: "Komposisi", value: comp });
    if (generic && generic.toLowerCase() !== comp.toLowerCase()) rows.push({ label: "Zat Aktif", value: generic });
    if (dosage) rows.push({ label: "Dosis", value: dosage });
    if (sideEffects) rows.push({ label: "Efek Samping", value: sideEffects });
    return rows;
  }

  let priceCheckStockCounts = $derived.by(() => {
    let inStock = 0;
    let outOfStock = 0;
    for (const p of allCatalogProducts) {
      if (getAvailableStock(p) > 0) inStock++;
      else outOfStock++;
    }
    return { inStock, outOfStock };
  });

  let priceCheckFilteredProducts = $derived.by(() => {
    const q = priceCheckSearch.trim().toLowerCase();
    return allCatalogProducts.filter((p) => {
      if (q) {
        const matchText =
          p.name.toLowerCase().includes(q) ||
          p.sku.toLowerCase().includes(q) ||
          p.barcode.includes(q) ||
          (p.genericName || "").toLowerCase().includes(q) ||
          (p.composition || "").toLowerCase().includes(q) ||
          (p.indication || "").toLowerCase().includes(q) ||
          (p.description || "").toLowerCase().includes(q);
        if (!matchText) return false;
      }
      const st = getAvailableStock(p);
      if (priceCheckStockFilter === "IN_STOCK" && st <= 0) return false;
      if (priceCheckStockFilter === "OUT_OF_STOCK" && st > 0) return false;
      if (priceCheckClassFilter !== "ALL" && p.drugClass !== priceCheckClassFilter) return false;
      return true;
    });
  });

  let priceCheckTotalPages = $derived(
    Math.max(1, Math.ceil(priceCheckFilteredProducts.length / PRICE_CHECK_PAGE_SIZE))
  );

  let priceCheckPagedProducts = $derived(
    priceCheckFilteredProducts.slice(
      (priceCheckPage - 1) * PRICE_CHECK_PAGE_SIZE,
      priceCheckPage * PRICE_CHECK_PAGE_SIZE
    )
  );

  let masonryColumns = $derived.by(() => {
    const cols: Array<Array<{ product: Product; pIdx: number }>> = Array.from(
      { length: masonryColCount },
      () => []
    );
    priceCheckPagedProducts.forEach((product, pIdx) => {
      cols[pIdx % masonryColCount].push({ product, pIdx });
    });
    return cols;
  });

  function prevPriceCheckPage() {
    if (priceCheckPage > 1) {
      priceCheckPage--;
      selectedPriceCheckIndex = 0;
    }
  }

  function nextPriceCheckPage() {
    if (priceCheckPage < priceCheckTotalPages) {
      priceCheckPage++;
      selectedPriceCheckIndex = 0;
    }
  }

  function canSelectZeroStock(product: Product): { allowed: boolean; isSipnap: boolean; label: string } {
    const sipnapCat = classifySipnapCategory({
      drugClass: product.drugClass,
      activeSubstance: product.genericName,
      name: product.name
    });
    const isSipnap = sipnapCat !== null;

    if (isSipnap) {
      const allowed = Boolean(tenantStore.current.allowZeroStockSipnap);
      return {
        allowed,
        isSipnap: true,
        label: allowed
          ? `Pilih (${sipnapCat} - Stok Minus)`
          : `Stok Kosong (${sipnapCat} Terkunci)`
      };
    } else {
      const allowed = Boolean(tenantStore.current.allowZeroStockNonSipnap);
      return {
        allowed,
        isSipnap: false,
        label: allowed
          ? "Pilih (Stok Minus)"
          : "Stok Kosong di Cabang"
      };
    }
  }

  $effect(() => {
    if (open) {
      selectedPriceCheckIndex = 0;
      priceCheckPage = 1;
      setTimeout(() => {
        priceCheckInputEl?.focus();
        priceCheckInputEl?.select();
      }, 50);
    }
  });

  function handleModalKeydown(e: KeyboardEvent) {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      onClose();
      return;
    }

    if (e.key === "PageDown") {
      e.preventDefault();
      e.stopPropagation();
      nextPriceCheckPage();
      return;
    }

    if (e.key === "PageUp") {
      e.preventDefault();
      e.stopPropagation();
      prevPriceCheckPage();
      return;
    }

    if (priceCheckPagedProducts.length > 0) {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        e.stopPropagation();
        selectedPriceCheckIndex = Math.min(selectedPriceCheckIndex + masonryColCount, priceCheckPagedProducts.length - 1);
        return;
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        e.stopPropagation();
        selectedPriceCheckIndex = Math.max(selectedPriceCheckIndex - masonryColCount, 0);
        return;
      }
      if (e.key === "ArrowRight") {
        e.preventDefault();
        e.stopPropagation();
        selectedPriceCheckIndex = Math.min(selectedPriceCheckIndex + 1, priceCheckPagedProducts.length - 1);
        return;
      }
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        e.stopPropagation();
        selectedPriceCheckIndex = Math.max(selectedPriceCheckIndex - 1, 0);
        return;
      }
      if (e.key === "Enter") {
        const product = priceCheckPagedProducts[selectedPriceCheckIndex];
        if (product) {
          const stock = getAvailableStock(product);
          const zeroStockInfo = canSelectZeroStock(product);
          if (stock > 0 || zeroStockInfo.allowed) {
            e.preventDefault();
            e.stopPropagation();
            onSelectProduct(product);
          }
        }
        return;
      }
    }
  }
</script>

<svelte:window bind:innerWidth={viewportWidth} />

{#if open}
  <div
    use:portal
    data-modal-overlay
    onkeydown={handleModalKeydown}
    class="modal-overlay print:!hidden fixed inset-0 bg-[#0a192f]/60 backdrop-blur-md z-[100] flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
    role="presentation"
  >
    <div class="bg-white rounded-2xl max-w-4xl w-full p-4 sm:p-5 shadow-2xl border border-slate-200 flex flex-col max-h-[92vh] my-auto">
      <!-- Header Modal -->
      <div class="flex items-center justify-between pb-2.5 border-b border-slate-100 flex-shrink-0">
        <div class="flex items-center gap-2">
          <div class="w-8 h-8 rounded-lg bg-blue-100 text-blue-700 flex items-center justify-center font-bold text-xs">
            F3
          </div>
          <div>
            <h3 class="text-sm font-bold text-slate-900 flex items-center gap-2">
              <span>Cek Katalog & Harga Obat</span>
            </h3>
          </div>
        </div>
        <button
          onclick={onClose}
          class="text-slate-400 hover:text-slate-600 p-1.5 rounded-lg hover:bg-slate-100 cursor-pointer"
          title="Tutup (Esc)"
        >
          <X class="w-5 h-5" />
        </button>
      </div>

      <!-- Search Bar & Filters Controls -->
      <div class="py-2.5 flex-shrink-0 space-y-2">
        <div class="relative flex items-center">
          <Search class="w-4 h-4 text-blue-600 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            bind:this={priceCheckInputEl}
            type="text"
            bind:value={priceCheckSearch}
            onkeydown={handleModalKeydown}
            placeholder="Cari nama obat, barcode, atau SKU..."
            class="w-full pl-9 pr-8 py-2 text-xs font-semibold rounded-xl border border-blue-200 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-[#1d63d8]"
          />
          {#if priceCheckSearch}
            <button
              type="button"
              onclick={() => {
                priceCheckSearch = "";
                priceCheckInputEl?.focus();
              }}
              class="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
            >
              <X class="w-4 h-4" />
            </button>
          {/if}
        </div>

        <!-- Filter Chips -->
        <div class="flex flex-wrap items-center justify-between gap-2 text-xs pt-0.5">
          <!-- Ketersediaan Stok -->
          <div class="flex items-center gap-1">
            <span class="text-[10px] font-bold text-slate-400 uppercase mr-1">Stok:</span>
            <button
              type="button"
              onclick={() => (priceCheckStockFilter = "ALL")}
              class="px-2 py-0.5 rounded-md text-[11px] font-bold transition-colors cursor-pointer {priceCheckStockFilter === 'ALL' ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}"
            >
              Semua ({allCatalogProducts.length.toLocaleString("id-ID")})
            </button>
            <button
              type="button"
              onclick={() => (priceCheckStockFilter = "IN_STOCK")}
              class="px-2 py-0.5 rounded-md text-[11px] font-bold transition-colors cursor-pointer {priceCheckStockFilter === 'IN_STOCK' ? 'bg-emerald-600 text-white' : 'bg-slate-100 text-emerald-800 hover:bg-emerald-50'}"
            >
              Ada Stok ({priceCheckStockCounts.inStock.toLocaleString("id-ID")})
            </button>
            <button
              type="button"
              onclick={() => (priceCheckStockFilter = "OUT_OF_STOCK")}
              class="px-2 py-0.5 rounded-md text-[11px] font-bold transition-colors cursor-pointer {priceCheckStockFilter === 'OUT_OF_STOCK' ? 'bg-rose-600 text-white' : 'bg-slate-100 text-rose-800 hover:bg-rose-50'}"
            >
              Stok Kosong ({priceCheckStockCounts.outOfStock.toLocaleString("id-ID")})
            </button>
          </div>

          <!-- Golongan Obat -->
          <div class="flex items-center gap-1">
            <span class="text-[10px] font-bold text-slate-400 uppercase mr-1">Golongan:</span>
            <button
              type="button"
              onclick={() => (priceCheckClassFilter = "ALL")}
              class="px-2 py-0.5 rounded-md text-[11px] font-bold transition-colors cursor-pointer {priceCheckClassFilter === 'ALL' ? 'bg-slate-800 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}"
            >
              Semua
            </button>
            <button
              type="button"
              onclick={() => (priceCheckClassFilter = "OTC")}
              class="px-2 py-0.5 rounded-md text-[11px] font-bold transition-colors cursor-pointer {priceCheckClassFilter === 'OTC' ? 'bg-emerald-600 text-white' : 'bg-slate-100 text-emerald-800 hover:bg-emerald-50'}"
            >
              Bebas (G)
            </button>
            <button
              type="button"
              onclick={() => (priceCheckClassFilter = "LIMITED_OTC")}
              class="px-2 py-0.5 rounded-md text-[11px] font-bold transition-colors cursor-pointer {priceCheckClassFilter === 'LIMITED_OTC' ? 'bg-blue-600 text-white' : 'bg-slate-100 text-blue-800 hover:bg-blue-50'}"
            >
              Terbatas (W)
            </button>
            <button
              type="button"
              onclick={() => (priceCheckClassFilter = "ETHICAL")}
              class="px-2 py-0.5 rounded-md text-[11px] font-bold transition-colors cursor-pointer {priceCheckClassFilter === 'ETHICAL' ? 'bg-rose-600 text-white' : 'bg-slate-100 text-rose-800 hover:bg-rose-50'}"
            >
              Keras (K)
            </button>
          </div>
        </div>
      </div>

      <!-- Body: Responsive Cards Grid -->
      <div class="flex-1 min-h-0 overflow-y-auto py-3 pr-1 scrollbar-minimalist p-4 border rounded-xl">
        {#if priceCheckFilteredProducts.length === 0}
          <div class="py-16 text-center text-slate-400 space-y-2">
            <PackageSearch class="w-10 h-10 text-slate-300 mx-auto" />
            <div class="text-xs font-bold text-slate-600">Tidak ada obat yang cocok dengan filter pencarian.</div>
            <div class="text-[11px] text-slate-400">Coba ubah kata kunci atau ganti filter stok/golongan obat.</div>
          </div>
        {:else}
          <div class="flex items-start gap-3">
            {#each masonryColumns as column, colIdx (colIdx)}
              <div class="flex-1 min-w-0 flex flex-col gap-3">
                {#each column as { product, pIdx } (product.id)}
                  {@const stock = getAvailableStock(product)}
                  {@const primaryUnit = product.units[0]}
                  {@const isSelected = selectedPriceCheckIndex === pIdx}
                  {@const earliestBatch = product.batches.find((b) => b.stock > 0) || product.batches[0]}
                  {@const zeroStockInfo = canSelectZeroStock(product)}
                  {@const clinicalDetails = getProductClinicalDetails(product)}
                  {@const hasValidPhoto = Boolean(product.imageUrl && !brokenImageIds[product.id])}
                  <div class="bg-white rounded-xl border transition-all p-3 flex flex-col justify-between {isSelected ? 'border-blue-500 ring-2 ring-blue-500/40 shadow-md scale-[1.01]' : 'border-slate-200/90 shadow-2xs hover:shadow-md hover:border-blue-300'}">
                <div class="space-y-2">
                  <!-- Header: Foto Produk + Badge & Nama Produk -->
                  <div class="flex items-start gap-2.5">
                    <div class="w-12 h-12 rounded-lg border border-slate-200/90 bg-slate-100 overflow-hidden flex items-center justify-center shrink-0">
                      {#if hasValidPhoto}
                        <img
                          src={product.imageUrl}
                          alt={product.name}
                          class="w-full h-full object-cover"
                          loading="lazy"
                          onerror={() => {
                            brokenImageIds = { ...brokenImageIds, [product.id]: true };
                          }}
                        />
                      {:else}
                        <div class="flex flex-col items-center justify-center text-slate-400 text-center leading-none px-0.5">
                          <ImageOff class="w-4 h-4 text-slate-300" />
                          <span class="text-[7px] font-bold uppercase tracking-tight mt-0.5">No Photo</span>
                        </div>
                      {/if}
                    </div>
                    <div class="min-w-0 flex-1 space-y-1">
                      <div class="flex items-start justify-between gap-1.5">
                        <div class="flex items-center gap-1.5 min-w-0">
                          <span class="w-5 h-5 rounded shrink-0 {product.drugClass === 'ETHICAL' ? 'bg-rose-100 text-rose-800' : product.drugClass === 'LIMITED_OTC' ? 'bg-blue-100 text-blue-800' : 'bg-emerald-100 text-emerald-800'} text-[10px] font-bold flex items-center justify-center">
                            {product.drugClass === 'ETHICAL' ? 'K' : product.drugClass === 'LIMITED_OTC' ? 'W' : 'G'}
                          </span>
                          <h4 class="font-bold text-xs text-slate-900 leading-snug line-clamp-2" title={product.name}>
                            {product.name}
                          </h4>
                        </div>
                      </div>
                      <div class="flex items-center gap-1.5 flex-wrap text-[10px] font-mono text-slate-400">
                        <span>{product.sku}</span>
                        {#if product.dosageForm}
                          <span class="px-1.5 py-0.2 rounded bg-slate-100 text-slate-600 font-sans font-semibold text-[9px]">
                            {product.dosageForm}
                          </span>
                        {/if}
                      </div>
                    </div>
                  </div>

                  <!-- Detail Klinis Lengkap -->
                  {#if clinicalDetails.length > 0}
                    <div class="bg-blue-50/40 border border-blue-100/80 rounded-lg px-2 py-1.5 text-[10px] text-slate-600 space-y-1.5">
                      {#each clinicalDetails as detail}
                        <div>
                          <span class="font-bold text-slate-700 block text-[9px] uppercase tracking-wide">{detail.label}</span>
                          <p class="text-[10px] text-slate-600 whitespace-pre-line leading-snug">{detail.value}</p>
                        </div>
                      {/each}
                    </div>
                  {/if}

                  <!-- Status Stok & ED -->
                  <div class="flex items-center justify-between text-xs px-2 py-1 rounded-lg {stock > 0 ? 'bg-emerald-50 text-emerald-800 border border-emerald-200/70' : zeroStockInfo.allowed ? 'bg-amber-50 text-amber-800 border border-amber-200/80' : 'bg-rose-50 text-rose-700 border border-rose-200/70'}">
                    <div class="flex items-center gap-1.5 flex-wrap">
                      <span class="w-2 h-2 rounded-full {stock > 0 ? 'bg-emerald-500' : zeroStockInfo.allowed ? 'bg-amber-500' : 'bg-rose-500'}"></span>
                      <span class="font-bold text-[11px]">
                        {stock > 0 ? `${stock} ${product.baseUnit}` : 'Stok 0'}
                      </span>
                      {#if stock <= 0 && zeroStockInfo.allowed}
                        <span class="px-1.5 py-0.2 rounded text-[9px] bg-amber-200/80 text-amber-900 font-bold border border-amber-300">
                          STOK MINUS (REKON)
                        </span>
                      {/if}
                    </div>
                    {#if stock > 0 && earliestBatch}
                      <span class="text-[10px] font-mono text-slate-500">
                        ED: {earliestBatch.expiryDate}
                      </span>
                    {:else if stock <= 0 && zeroStockInfo.allowed}
                      <span class="text-[10px] font-mono text-amber-700 font-semibold">
                        (Batch Pending)
                      </span>
                    {/if}
                  </div>

                  <!-- Rincian Harga 4 Tier -->
                  <div class="bg-slate-50 border border-slate-200/80 rounded-lg p-2 text-[11px] font-mono space-y-1">
                    <div class="flex justify-between items-center text-[10px] text-slate-400 border-b border-slate-200/60 pb-0.5">
                      <span>Harga ({primaryUnit?.unit || product.baseUnit}):</span>
                    </div>
                    <div class="grid grid-cols-2 gap-x-2 gap-y-0.5">
                      <div class="flex justify-between">
                        <span class="text-slate-500">Umum:</span>
                        <span class="font-bold text-slate-900">Rp {Math.round(primaryUnit?.prices.general || 0).toLocaleString("id-ID")}</span>
                      </div>
                      <div class="flex justify-between">
                        <span class="text-blue-600">Resep:</span>
                        <span class="font-bold text-blue-800">Rp {Math.round(primaryUnit?.prices.prescription || primaryUnit?.prices.general || 0).toLocaleString("id-ID")}</span>
                      </div>
                      <div class="flex justify-between">
                        <span class="text-amber-600">Member:</span>
                        <span class="font-bold text-amber-800">Rp {Math.round(primaryUnit?.prices.member || primaryUnit?.prices.general || 0).toLocaleString("id-ID")}</span>
                      </div>
                      <div class="flex justify-between">
                        <span class="text-purple-600">Grosir:</span>
                        <span class="font-bold text-purple-800">Rp {Math.round(primaryUnit?.prices.wholesale || primaryUnit?.prices.general || 0).toLocaleString("id-ID")}</span>
                      </div>
                    </div>
                  </div>
                </div>

                <!-- Action Button -->
                <div class="pt-2">
                  {#if stock > 0}
                    <button
                      type="button"
                      onclick={() => onSelectProduct(product)}
                      class="w-full py-1.5 px-3 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer shadow-2xs"
                    >
                      <ShoppingCart class="w-3.5 h-3.5" />
                      <span>Pilih ke Keranjang</span>
                    </button>
                  {:else if zeroStockInfo.allowed}
                    <button
                      type="button"
                      onclick={() => onSelectProduct(product)}
                      class="w-full py-1.5 px-3 rounded-lg bg-amber-500 hover:bg-amber-600 text-white font-bold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer shadow-2xs"
                      title="Fisik barang tersedia namun saldo sistem 0. Transaksi akan masuk daftar Rekonsiliasi Stok Minus."
                    >
                      <AlertCircle class="w-3.5 h-3.5" />
                      <span>{zeroStockInfo.label}</span>
                    </button>
                  {:else}
                    <button
                      type="button"
                      disabled
                      class="w-full py-1.5 px-3 rounded-lg bg-slate-100 text-slate-400 font-bold text-xs flex items-center justify-center cursor-not-allowed border border-slate-200"
                      title={zeroStockInfo.label}
                    >
                      {zeroStockInfo.label}
                    </button>
                    {/if}
                  </div>
                </div>
                {/each}
              </div>
            {/each}
          </div>
        {/if}
      </div>

      <!-- Pagination Controls Bar -->
      {#if priceCheckFilteredProducts.length > 0}
        <div class="flex items-center justify-between pt-2.5 px-1 flex-shrink-0 text-xs">
          <div class="text-[11px] text-slate-500 font-medium">
            Menampilkan <span class="font-bold text-slate-700">{((priceCheckPage - 1) * PRICE_CHECK_PAGE_SIZE) + 1} - {Math.min(priceCheckPage * PRICE_CHECK_PAGE_SIZE, priceCheckFilteredProducts.length)}</span> dari <span class="font-bold text-slate-700">{priceCheckFilteredProducts.length.toLocaleString("id-ID")}</span> obat
          </div>

          <div class="flex items-center gap-1.5">
            <button
              type="button"
              disabled={priceCheckPage <= 1}
              onclick={prevPriceCheckPage}
              class="px-2.5 py-1 rounded-lg border border-slate-200 text-xs font-bold transition-all disabled:opacity-40 disabled:cursor-not-allowed hover:bg-slate-100 cursor-pointer"
              title="Halaman Sebelumnya (PageUp)"
            >
              &larr; Prev
            </button>
            <div class="flex items-center gap-1 px-1">
              <span class="text-xs font-bold text-slate-800">{priceCheckPage}</span>
              <span class="text-xs text-slate-400">/</span>
              <span class="text-xs font-semibold text-slate-500">{priceCheckTotalPages}</span>
            </div>
            <button
              type="button"
              disabled={priceCheckPage >= priceCheckTotalPages}
              onclick={nextPriceCheckPage}
              class="px-2.5 py-1 rounded-lg border border-slate-200 text-xs font-bold transition-all disabled:opacity-40 disabled:cursor-not-allowed hover:bg-slate-100 cursor-pointer"
              title="Halaman Selanjutnya (PageDown)"
            >
              Next &rarr;
            </button>
          </div>
        </div>
      {/if}
    </div>
  </div>
{/if}
