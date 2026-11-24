<script lang="ts">
  import {
    AlertCircle,
    CheckCircle2,
    RefreshCw,
    FileText,
    ArrowUpDown,
    ExternalLink,
    Boxes,
    Search
  } from "lucide-svelte";

  let {
    items = [],
    isLoading = false,
    onRefresh,
    onViewStockCard
  }: {
    items: Array<{
      id: string;
      branchId: string;
      locationId: string;
      productId: string;
      productName: string;
      sku: string;
      barcode: string;
      drugClass: string;
      baseUnit: string;
      totalStock: number;
      deficitQty: number;
      updatedAt: string;
    }>;
    isLoading?: boolean;
    onRefresh: () => void;
    onViewStockCard: (productId: string) => void;
  } = $props();

  let searchQuery = $state("");

  let filteredItems = $derived.by(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (it) =>
        it.productName.toLowerCase().includes(q) ||
        it.sku.toLowerCase().includes(q) ||
        (it.barcode && it.barcode.toLowerCase().includes(q))
    );
  });

  let totalDeficitUnits = $derived(
    items.reduce((acc, curr) => acc + Number(curr.deficitQty || 0), 0)
  );
</script>

<div class="space-y-4">
  <!-- HEADER & SUMMARY CARD -->
  <div class="bg-white rounded-2xl border border-slate-100 shadow-sm p-4 sm:p-5">
    <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 pb-4">
      <div class="flex items-start gap-3">
        <div class="w-10 h-10 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
          <Boxes class="w-5 h-5" />
        </div>
        <div>
          <div class="flex items-center gap-2 flex-wrap">
            <h3 class="text-sm font-bold text-slate-800">Tunggakan Input Faktur Pembelian (Stok Minus)</h3>
            <span class="px-2 py-0.5 rounded-full text-[10px] font-black bg-amber-100 text-amber-800 uppercase tracking-wide">
              Audit Gudang
            </span>
          </div>
          <p class="text-xs text-slate-500 mt-0.5">
            Daftar produk yang telah dijual oleh kasir saat fisik barang sudah tiba di apotek namun faktur distributor PBF belum sempat diinput.
          </p>
        </div>
      </div>

      <div class="flex items-center gap-2">
        <button
          type="button"
          onclick={onRefresh}
          disabled={isLoading}
          class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50 transition-colors disabled:opacity-50 cursor-pointer"
        >
          <RefreshCw class="w-3.5 h-3.5 {isLoading ? 'animate-spin' : ''}" />
          <span>Segarkan Data</span>
        </button>

        <a
          href="/pembelian"
          class="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold transition-all shadow-sm cursor-pointer"
        >
          <FileText class="w-3.5 h-3.5" />
          <span>Input Faktur Masuk (PBF)</span>
        </a>
      </div>
    </div>

    <!-- METRIK TUNGGAKAN -->
    <div class="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-4">
      <div class="p-3 rounded-xl bg-amber-50/60 border border-amber-200">
        <div class="text-[11px] font-semibold text-amber-800">Total Item Defisit</div>
        <div class="text-xl font-black text-amber-900 mt-0.5">
          {items.length} <span class="text-xs font-bold text-amber-700">produk</span>
        </div>
      </div>

      <div class="p-3 rounded-xl bg-rose-50/60 border border-rose-200">
        <div class="text-[11px] font-semibold text-rose-800">Total Kuantitas Minus</div>
        <div class="text-xl font-black text-rose-900 mt-0.5">
          {totalDeficitUnits.toLocaleString("id-ID")} <span class="text-xs font-bold text-rose-700">satuan dasar</span>
        </div>
      </div>

      <div class="p-3 rounded-xl bg-emerald-50/60 border border-emerald-200">
        <div class="text-[11px] font-semibold text-emerald-800">Mekanisme Auto-Rekonsiliasi</div>
        <div class="text-xs font-bold text-emerald-900 mt-1 flex items-center gap-1.5">
          <CheckCircle2 class="w-4 h-4 text-emerald-600 shrink-0" />
          <span>Otomatis lunas saat faktur diinput</span>
        </div>
      </div>
    </div>
  </div>

  <!-- SEARCH & FILTER BAR -->
  <div class="bg-white rounded-2xl border border-slate-100 shadow-sm p-3 flex items-center justify-between gap-3">
    <div class="relative flex-1 max-w-sm">
      <Search class="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
      <input
        type="text"
        bind:value={searchQuery}
        placeholder="Cari nama obat, SKU, atau barcode..."
        class="w-full pl-9 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-brand-blue/30 text-slate-800"
      />
    </div>

    <div class="text-xs text-slate-500 font-medium">
      Menampilkan <span class="font-bold text-slate-700">{filteredItems.length}</span> dari <span class="font-bold text-slate-700">{items.length}</span> obat
    </div>
  </div>

  <!-- TABEL AUDIT TUNGGAKAN -->
  <div class="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
    {#if filteredItems.length === 0}
      <div class="p-12 text-center space-y-3">
        <div class="w-14 h-14 rounded-2xl bg-emerald-50 text-emerald-600 mx-auto flex items-center justify-center">
          <CheckCircle2 class="w-7 h-7" />
        </div>
        <div>
          <h4 class="text-sm font-bold text-slate-800">Tidak Ada Tunggakan Input Faktur</h4>
          <p class="text-xs text-slate-500 max-w-sm mx-auto mt-1 leading-relaxed">
            Semua transaksi kasir telah tercatat dengan saldo stok normal. Tidak ada obat dengan saldo minus yang menunggu rekonsiliasi faktur.
          </p>
        </div>
      </div>
    {:else}
      <div class="overflow-x-auto">
        <table class="w-full text-left text-xs border-collapse">
          <thead>
            <tr class="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold uppercase tracking-wider text-[10px]">
              <th class="py-2.5 px-3 w-12 text-center">No</th>
              <th class="py-2.5 px-3">Kode / Barcode</th>
              <th class="py-2.5 px-3">Nama Produk Obat</th>
              <th class="py-2.5 px-3 text-center">Golongan</th>
              <th class="py-2.5 px-3 text-right">Defisit Kasir (Minus)</th>
              <th class="py-2.5 px-3 text-right">Saldo Stok Sistem</th>
              <th class="py-2.5 px-3">Waktu Terakhir</th>
              <th class="py-2.5 px-3 text-center w-36">Aksi Rekonsiliasi</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-100">
            {#each filteredItems as item, idx}
              <tr class="hover:bg-amber-50/30 transition-colors">
                <td class="py-2.5 px-3 text-center font-mono text-slate-400 text-[11px]">
                  {idx + 1}
                </td>

                <td class="py-2.5 px-3 font-mono text-[11px] text-slate-600">
                  <div class="font-bold text-slate-800">{item.sku}</div>
                  {#if item.barcode && item.barcode !== item.sku}
                    <div class="text-[10px] text-slate-400">{item.barcode}</div>
                  {/if}
                </td>

                <td class="py-2.5 px-3">
                  <div class="font-bold text-slate-900 text-xs">{item.productName}</div>
                  <div class="text-[10px] text-slate-400">Satuan Dasar: {item.baseUnit}</div>
                </td>

                <td class="py-2.5 px-3 text-center">
                  <span class="px-2 py-0.5 rounded text-[10px] font-bold {item.drugClass === 'ETHICAL' ? 'bg-rose-100 text-rose-800' : item.drugClass === 'LIMITED_OTC' ? 'bg-blue-100 text-blue-800' : 'bg-emerald-100 text-emerald-800'}">
                    {item.drugClass || "REGULER"}
                  </span>
                </td>

                <td class="py-2.5 px-3 text-right font-mono font-bold">
                  <span class="px-2 py-0.5 rounded-lg bg-rose-100 text-rose-800 border border-rose-300">
                    -{item.deficitQty} {item.baseUnit}
                  </span>
                </td>

                <td class="py-2.5 px-3 text-right font-mono font-bold text-slate-700">
                  <span class="{item.totalStock < 0 ? 'text-rose-600' : 'text-slate-700'}">
                    {item.totalStock} {item.baseUnit}
                  </span>
                </td>

                <td class="py-2.5 px-3 text-slate-500 font-mono text-[11px]">
                  {item.updatedAt ? new Date(item.updatedAt).toLocaleDateString("id-ID", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "-"}
                </td>

                <td class="py-2.5 px-3 text-center">
                  <div class="flex items-center justify-center gap-1.5">
                    <button
                      type="button"
                      onclick={() => onViewStockCard(item.productId)}
                      class="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
                      title="Buka Kartu Stok & Mutasi"
                    >
                      <ArrowUpDown class="w-3.5 h-3.5" />
                    </button>

                    <a
                      href="/pembelian"
                      class="px-2 py-1 rounded-lg bg-blue-50 text-blue-700 hover:bg-blue-100 font-bold text-[11px] flex items-center gap-1 transition-colors"
                      title="Input faktur masuk untuk menutup minus ini"
                    >
                      <span>Input Faktur</span>
                      <ExternalLink class="w-3 h-3" />
                    </a>
                  </div>
                </td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
    {/if}
  </div>
</div>
