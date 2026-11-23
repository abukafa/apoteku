<script lang="ts">
  import {
    AlertTriangle,
    Search,
    ChevronLeft,
    ChevronRight,
    Clock,
    CheckCircle2
  } from "lucide-svelte";
  import { getProductTotalStock, getExpiryLevelClasses } from "../utils";

  let {
    lowStockProducts = [],
    expiringBatches = [],
    normalizedExpiryDays = 90,
    expiryWarningDays = $bindable(90)
  }: {
    lowStockProducts: any[];
    expiringBatches: any[];
    normalizedExpiryDays: number;
    expiryWarningDays: number;
  } = $props();

  const DEFEKTA_PAGE_SIZE = 15;
  let defektaPage = $state(1);
  let defektaSearchQuery = $state("");

  let filteredDefektaProducts = $derived(
    lowStockProducts.filter((p) => {
      const q = defektaSearchQuery.toLowerCase().trim();
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        (p.genericName && p.genericName.toLowerCase().includes(q))
      );
    })
  );

  let defektaTotalPages = $derived(
    Math.max(1, Math.ceil(filteredDefektaProducts.length / DEFEKTA_PAGE_SIZE))
  );

  let paginatedDefektaProducts = $derived(
    filteredDefektaProducts.slice(
      (defektaPage - 1) * DEFEKTA_PAGE_SIZE,
      defektaPage * DEFEKTA_PAGE_SIZE
    )
  );
</script>

<div class="grid grid-cols-1 lg:grid-cols-2 gap-6">
  <!-- DEFEKTA CARD -->
  <div class="bg-white rounded-2xl border border-slate-100 shadow-sm p-5 space-y-4">
    <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
      <div class="flex items-center gap-2">
        <AlertTriangle class="w-4 h-4 text-brand-red-600" />
        <h3 class="text-sm font-bold text-slate-800">Daftar Defekta</h3>
        <span class="px-2 py-0.5 rounded-full text-xs font-bold bg-red-100 text-brand-red-700">
          {filteredDefektaProducts.length} Obat
        </span>
      </div>
      <div class="relative w-full sm:w-56">
        <Search class="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          bind:value={defektaSearchQuery}
          oninput={() => (defektaPage = 1)}
          placeholder="Cari obat defekta..."
          class="w-full bg-slate-50 pl-8 pr-3 py-1.5 text-xs rounded-xl border border-slate-200 focus:bg-white focus:border-brand-blue-500 focus:outline-none text-slate-700"
        />
      </div>
    </div>

    <div class="space-y-2.5">
      {#each paginatedDefektaProducts as lp}
        {@const stock = getProductTotalStock(lp)}
        <div class="p-3 rounded-xl border border-red-100 bg-red-50/20 flex items-center justify-between">
          <div>
            <div class="font-bold text-xs text-slate-900">{lp.name}</div>
            <div class="text-[11px] text-slate-400 mt-0.5">SKU: {lp.sku} • {lp.genericName || lp.manufacturer}</div>
          </div>
          <div class="text-right">
            <div class="text-xs font-black text-brand-red-600">Sisa Sistem: {stock} {lp.baseUnit}</div>
            <a
              href="/pembelian"
              class="text-[11px] font-bold text-brand-blue hover:underline mt-0.5 inline-block"
            >
              + Buat Surat Pesanan
            </a>
          </div>
        </div>
      {/each}
      {#if paginatedDefektaProducts.length === 0}
        <div class="py-10 text-center text-slate-400 border border-dashed border-slate-200 rounded-xl bg-slate-50/50 text-xs">
          <CheckCircle2 class="w-7 h-7 mx-auto text-emerald-500 mb-1.5" />
          <div class="font-bold text-slate-700">Stok aman</div>
          <div class="text-[11px] text-slate-400 mt-0.5">Tidak ada produk di bawah batas minimum stok.</div>
        </div>
      {/if}
    </div>

    {#if defektaTotalPages > 1}
      <div class="pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
        <span>
          Hal. <strong class="text-slate-700">{defektaPage}</strong> / <strong class="text-slate-700">{defektaTotalPages}</strong>
          ({filteredDefektaProducts.length} obat)
        </span>
        <div class="flex items-center gap-1.5">
          <button
            type="button"
            disabled={defektaPage <= 1}
            onclick={() => (defektaPage = Math.max(1, defektaPage - 1))}
            class="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed"
            aria-label="Halaman Defekta Sebelumnya"
          >
            <ChevronLeft class="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            disabled={defektaPage >= defektaTotalPages}
            onclick={() => (defektaPage = Math.min(defektaTotalPages, defektaPage + 1))}
            class="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed"
            aria-label="Halaman Defekta Selanjutnya"
          >
            <ChevronRight class="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    {/if}
  </div>

  <!-- ED ALERT CARD -->
  <div class="bg-white rounded-2xl border border-slate-100 shadow-sm p-5 space-y-3.5">
    <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
      <div class="flex items-center gap-2">
        <Clock class="w-4 h-4 text-amber-500" />
        <h3 class="text-sm font-bold text-slate-800">FEFO Alert</h3>
        <span class="px-2 py-0.5 rounded-full text-xs font-bold {expiringBatches.some((b) => b.expiryMeta.level === 'red') ? 'bg-rose-100 text-rose-700' : 'bg-amber-100 text-amber-700'}">
          {expiringBatches.length} Batch
        </span>
      </div>

      <div class="flex items-center gap-1.5 text-[11px]">
        <label for="expiry-threshold-select" class="font-semibold text-slate-500 whitespace-nowrap">Batas ED:</label>
        <select
          id="expiry-threshold-select"
          value={String([30, 60, 90, 180, 365, 730].includes(normalizedExpiryDays) ? normalizedExpiryDays : "CUSTOM")}
          onchange={(e) => {
            const v = (e.currentTarget as HTMLSelectElement).value;
            if (v !== "CUSTOM") expiryWarningDays = Number(v);
          }}
          class="bg-slate-50 border border-slate-200 rounded-lg px-2 py-1 font-bold text-slate-700 text-[11px] focus:outline-none focus:border-brand-blue-500"
        >
          <option value="30">30 Hari (1 Bln)</option>
          <option value="60">60 Hari (2 Bln)</option>
          <option value="90">90 Hari (3 Bln)</option>
          <option value="180">180 Hari (6 Bln)</option>
          <option value="365">365 Hari (1 Thn)</option>
          <option value="730">730 Hari (2 Thn)</option>
          <option value="CUSTOM">Kustom</option>
        </select>
      </div>
    </div>

    {#if expiringBatches.length === 0}
      <div class="py-10 text-center text-slate-400 border border-dashed border-slate-200 rounded-xl bg-slate-50/50 text-xs">
        <CheckCircle2 class="w-7 h-7 mx-auto text-emerald-500 mb-1.5" />
        <div class="font-bold text-slate-700">Semua batch aman</div>
        <div class="text-[11px] text-slate-400 mt-0.5">
          Tidak ada batch dengan sisa masa simpan &le; {normalizedExpiryDays} hari.
        </div>
      </div>
    {:else}
      <div class="space-y-2.5 max-h-[480px] overflow-y-auto pr-1 scrollbar-minimalist">
        {#each expiringBatches as eb}
          {@const cls = getExpiryLevelClasses(eb.expiryMeta.level)}
          <div class="p-3 rounded-xl border flex items-center justify-between gap-3 {cls.card}">
            <div class="min-w-0">
              <div class="font-bold text-xs text-slate-900 truncate">{eb.productName}</div>
              <div class="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 mt-1 font-mono">
                <span>Batch: <strong class="text-slate-700">{eb.batchNumber}</strong></span>
                <span class="px-1.5 py-0.5 rounded border text-[10px] font-sans font-bold {cls.badge}">
                  {eb.expiryMeta.isExpired ? "KADALUARSA" : eb.expiryMeta.level === "red" ? "KRITIS" : "WASPADA"} &bull; {eb.expiryMeta.label}
                </span>
              </div>
            </div>
            <div class="text-right flex-shrink-0">
              <div class="text-xs font-black font-mono {cls.edText}">
                ED: {eb.expiryDate}
              </div>
              <div class="text-[10px] text-slate-500 mt-0.5">
                Stok: <strong>{eb.stock} {eb.baseUnit}</strong>
              </div>
            </div>
          </div>
        {/each}
      </div>
    {/if}
  </div>
</div>
