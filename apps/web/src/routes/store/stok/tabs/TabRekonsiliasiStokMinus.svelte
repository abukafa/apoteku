<script lang="ts">
  import {
    CheckCircle2,
    RefreshCw,
    FileText,
    ArrowUpDown,
    ExternalLink,
    Boxes,
    Search,
    Scale,
    ArrowLeftRight
  } from "lucide-svelte";

  export interface DeficitReconciliationItem {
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
    unbatchedQty?: number;
    deficitQty: number;
    lastDeficitNote?: string | null;
    lastDeficitAt?: string | null;
    updatedAt: string;
  }

  let {
    items = [],
    isLoading = false,
    canAdjust = false,
    canStockSwap = false,
    onRefresh,
    onViewStockCard,
    onOpenAdjust,
    onOpenSwap
  }: {
    items: DeficitReconciliationItem[];
    isLoading?: boolean;
    canAdjust?: boolean;
    canStockSwap?: boolean;
    onRefresh: () => void;
    onViewStockCard: (productId: string) => void;
    onOpenAdjust: (productId: string) => void;
    onOpenSwap: (productId: string) => void;
  } = $props();

  let searchQuery = $state("");

  let filteredItems = $derived.by(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (it) =>
        it.productName.toLowerCase().includes(q) ||
        it.sku.toLowerCase().includes(q) ||
        (it.barcode && it.barcode.toLowerCase().includes(q)) ||
        (it.lastDeficitNote && it.lastDeficitNote.toLowerCase().includes(q))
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
        <div class="w-10 h-10 rounded-xl bg-rose-50 text-rose-700 flex items-center justify-center shrink-0">
          <Boxes class="w-5 h-5" />
        </div>
        <div>
          <div class="flex items-center gap-2 flex-wrap">
            <h3 class="text-sm font-bold text-slate-800">Rekonsiliasi Stok Minus</h3>
            <span class="hidden md:inline px-2 py-0.5 rounded-full text-[10px] font-black bg-rose-100 text-rose-800 uppercase tracking-wide">
              Audit Gudang & APA
            </span>
          </div>
          <p class="text-xs text-slate-500 mt-0.5">
            Daftar produk dengan saldo minus akibat penjualan kasir saat stok 0.
          </p>
        </div>
      </div>
    </div>

    <!-- METRIK REKONSILIASI -->
    <div class="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-4">
      <div class="p-3 rounded-xl bg-amber-50/60 border border-amber-200">
        <div class="text-[11px] font-semibold text-amber-800">Total Item Perlu Rekonsiliasi</div>
        <div class="text-xl font-black text-amber-900 mt-0.5">
          {items.length} <span class="text-xs font-bold text-amber-700">produk</span>
        </div>
      </div>

      <div class="p-3 rounded-xl bg-rose-50/60 border border-rose-200">
        <div class="text-[11px] font-semibold text-rose-800">Total Kuantitas Defisit</div>
        <div class="text-xl font-black text-rose-900 mt-0.5">
          {totalDeficitUnits.toLocaleString("id-ID")} <span class="text-xs font-bold text-rose-700">satuan dasar</span>
        </div>
      </div>

      <div class="p-3 rounded-xl bg-emerald-50/60 border border-emerald-200">
        <div class="text-[11px] font-semibold text-emerald-800">Auto-Rekonsiliasi Multi-Jalur</div>
        <div class="text-xs font-bold text-emerald-900 mt-1 flex items-center gap-1.5">
          <CheckCircle2 class="w-4 h-4 text-emerald-600 shrink-0" />
          <span>Lunas via Faktur, Adjust, Tukar Stok</span>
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
        placeholder="Cari nama obat, SKU, barcode, atau nota..."
        class="w-full pl-9 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-brand-blue/30 text-slate-800"
      />
    </div>

    <div class="text-xs text-slate-500 font-medium">
      Menampilkan <span class="font-bold text-slate-700">{filteredItems.length}</span> dari <span class="font-bold text-slate-700">{items.length}</span> obat
    </div>
  </div>

  <!-- TABEL AUDIT REKONSILIASI STOK MINUS -->
  <div class="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
    {#if filteredItems.length === 0}
      <div class="p-12 text-center space-y-3">
        <div class="w-14 h-14 rounded-2xl bg-emerald-50 text-emerald-600 mx-auto flex items-center justify-center">
          <CheckCircle2 class="w-7 h-7" />
        </div>
        <div>
          <h4 class="text-sm font-bold text-slate-800">Tidak Ada Stok Minus yang Menunggu Rekonsiliasi</h4>
          <p class="text-xs text-slate-500 max-w-md mx-auto mt-1 leading-relaxed">
            Seluruh transaksi kasir telah tercatat dengan saldo stok seimbang. Tidak ada obat dengan defisit yang memerlukan penyesuaian faktur, opname, atau tukar stok.
          </p>
        </div>
      </div>
    {:else}
      <div class="overflow-x-auto">
        <table class="w-full text-left text-xs border-collapse">
          <thead>
            <tr class="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold uppercase tracking-wider text-[10px]">
              <th class="py-2.5 px-3 w-10 text-center">No</th>
              <th class="py-2.5 px-3">Kode / Barcode</th>
              <th class="py-2.5 px-3">Nama Produk Obat</th>
              <th class="py-2.5 px-3 text-center">Golongan</th>
              <th class="py-2.5 px-3 text-right">Defisit Minus</th>
              <th class="py-2.5 px-3 text-right">Saldo Sistem</th>
              <th class="py-2.5 px-3">Kronologi / Terakhir</th>
              <th class="py-2.5 px-3 text-center">Aksi Rekonsiliasi</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-100">
            {#each filteredItems as item, idx}
              <tr class="hover:bg-rose-50/20 transition-colors">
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
                  <span class="px-2 py-0.5 rounded text-[10px] font-bold {item.drugClass === 'ETHICAL' || item.drugClass === 'KERAS' ? 'bg-rose-100 text-rose-800' : item.drugClass === 'LIMITED_OTC' || item.drugClass === 'BEBAS_TERBATAS' ? 'bg-blue-100 text-blue-800' : 'bg-emerald-100 text-emerald-800'}">
                    {item.drugClass || "REGULER"}
                  </span>
                </td>

                <td class="py-2.5 px-3 text-right font-mono font-bold">
                  <span class="px-2 py-0.5 rounded-lg bg-rose-100 text-rose-800 border border-rose-300">
                    -{item.deficitQty}
                  </span>
                </td>

                <td class="py-2.5 px-3 text-right font-mono font-bold">
                  <span class="{item.totalStock < 0 ? 'text-rose-600' : 'text-slate-700'}">
                    {item.totalStock} {item.baseUnit}
                  </span>
                </td>

                <td class="py-2.5 px-3 text-slate-500 text-[11px] max-w-[220px]">
                  {#if item.lastDeficitNote}
                    <div class="text-slate-700 font-medium truncate" title={item.lastDeficitNote}>
                      {item.lastDeficitNote}
                    </div>
                  {/if}
                  <div class="font-mono text-[10px] text-slate-400 mt-0.5">
                    {item.updatedAt ? new Date(item.updatedAt).toLocaleDateString("id-ID", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "-"}
                  </div>
                </td>

                <td class="py-2.5 px-3 text-center">
                  <div class="flex flex-wrap items-center justify-center gap-1.5">
                    {#if canAdjust}
                      <button
                        type="button"
                        onclick={() => onOpenAdjust(item.productId)}
                        class="px-2 py-1 rounded-lg bg-amber-50 text-amber-800 border border-amber-200 hover:bg-amber-100 font-bold text-[11px] inline-flex items-center gap-1 transition-colors cursor-pointer"
                        title="Sesuaikan stok fisik (salah hitung opname / stok fisik ternyata ada)"
                      >
                        <Scale class="w-3 h-3" />
                        <span>Adjust</span>
                      </button>
                    {/if}

                    {#if canStockSwap}
                      <button
                        type="button"
                        onclick={() => onOpenSwap(item.productId)}
                        class="px-2 py-1 rounded-lg bg-purple-50 text-purple-800 border border-purple-200 hover:bg-purple-100 font-bold text-[11px] inline-flex items-center gap-1 transition-colors cursor-pointer"
                        title="Tukar stok dari obat identik yang salah pilih SKU"
                      >
                        <ArrowLeftRight class="w-3 h-3" />
                        <span>Tukar</span>
                      </button>
                    {/if}

                    <a
                      href="/store/pembelian"
                      class="px-2 py-1 rounded-lg bg-blue-50 text-blue-700 border border-blue-200 hover:bg-blue-100 font-bold text-[11px] inline-flex items-center gap-1 transition-colors"
                      title="Input faktur pembelian PBF untuk menutup stok minus ini"
                    >
                      <span>Faktur</span>
                      <ExternalLink class="w-3 h-3" />
                    </a>

                    <button
                      type="button"
                      onclick={() => onViewStockCard(item.productId)}
                      class="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
                      title="Buka Kartu Stok & Audit Mutasi"
                    >
                      <ArrowUpDown class="w-3.5 h-3.5" />
                    </button>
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
