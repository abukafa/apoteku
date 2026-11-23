<script lang="ts">
  import { ShieldAlert, RotateCcw, Ban, Store, User, Eye } from "lucide-svelte";
  import DataTable from "$lib/components/ui/DataTable.svelte";
  import { formatRupiah } from "@apoteku/core";
  import type { SalesState } from "../salesController.svelte";

  let { sales }: { sales: SalesState } = $props();
</script>

<DataTable
  title="Log Item Nol di Kasir"
  subtitle="Riwayat baris obat yang dinolkan di keranjang belanja"
  searchPlaceholder="Cari nama obat dinolkan, no faktur nota, kasir, atau alasan..."
  bind:searchValue={sales.searchQuery}
  totalCount={sales.filteredVoidedItems.length}
  currentPage={sales.currentPage}
  totalPages={sales.totalVoidedItemsPages}
  pageSize={sales.pageSize}
  onPageChange={(p) => (sales.currentPage = p)}
  onSearchChange={() => (sales.currentPage = 1)}
  isLoading={sales.isLoading}
  emptyText="Belum ada riwayat baris obat yang dinolkan di kasir."
  emptyIcon={ShieldAlert}
>
  {#snippet titleContent()}
    <div class="flex items-center justify-between w-full flex-wrap gap-2">
      <div class="flex items-center gap-2.5">
        <div class="w-9 h-9 rounded-xl bg-purple-50 text-purple-700 flex items-center justify-center font-bold">
          <ShieldAlert class="w-5 h-5" />
        </div>
        <div>
          <h3 class="text-sm sm:text-base font-bold text-slate-900 tracking-tight flex items-center gap-2">
            <span>Log Item Nol di Kasir</span>
            <span class="px-2 py-0.5 rounded-full text-xs font-bold bg-purple-50 text-purple-700 border border-purple-200/60">
              {sales.filteredVoidedItems.length} Baris Dinolkan
            </span>
          </h3>
          <p class="text-[11px] text-slate-500 font-medium">Item batal dibeli namun tersimpan di riwayat audit internal</p>
        </div>
      </div>

      <div class="flex items-center gap-2">
        <button
          type="button"
          onclick={() => sales.cleanLocalSyncCache()}
          class="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 hover:text-slate-900 text-xs font-semibold shadow-xs cursor-pointer transition-colors"
          title="Bersihkan antrean offline yang sudah tersinkron ke server"
        >
          <RotateCcw class="w-3.5 h-3.5" />
          <span>Bersihkan Cache Sinkron</span>
        </button>
        <button
          type="button"
          onclick={() => sales.resetLocalDummySales()}
          class="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-rose-200 bg-rose-50/60 hover:bg-rose-100/60 text-rose-700 text-xs font-semibold shadow-xs cursor-pointer transition-colors"
          title="Hapus seluruh antrean data lokal / transaksi uji coba dari browser"
        >
          <Ban class="w-3.5 h-3.5" />
          <span>Hapus Data Uji Lokal</span>
        </button>
      </div>
    </div>
  {/snippet}

  {#snippet header()}
    <th class="py-3 px-4 text-left">Faktur</th>
    <th class="py-3 px-4 text-left">Kasir</th>
    <th class="py-3 px-4 text-left">Obat</th>
    <th class="py-3 px-4 text-center">Qty</th>
    <th class="py-3 px-4 text-right">Nilai</th>
    <th class="py-3 px-4 text-left">Alasan</th>
    <th class="py-3 px-4 text-center">Aksi</th>
  {/snippet}

  {#snippet rows()}
    {#each sales.paginatedVoidedItems as rec}
      <tr class="hover:bg-purple-50/40 transition-colors">
        <td class="py-3 px-4 max-w-[140px]">
          <div class="font-mono font-bold text-slate-900 truncate">{rec.invoiceNo}</div>
          <div class="text-[11px] text-slate-500">{rec.createdAt}</div>
          {#if rec.branchName}
            <div class="text-[10px] text-brand-blue font-semibold truncate flex items-center gap-1 mt-0.5">
              <Store class="w-3 h-3 flex-shrink-0" />
              <span>{rec.branchName}</span>
            </div>
          {/if}
        </td>
        <td class="py-3 px-4">
          <div class="text-xs font-bold text-slate-800 flex items-center gap-1">
            <User class="w-3 h-3 text-slate-400 shrink-0" />
            <span>{rec.cashierName}</span>
          </div>
          <div class="text-[11px] text-slate-500 mt-0.5 truncate max-w-[130px]">{rec.customerName}</div>
        </td>
        <td class="py-3 px-4">
          <div class="font-bold text-slate-900">{rec.productName}</div>
          <div class="text-[11px] font-mono text-slate-400">Batch: {rec.batchNo}</div>
        </td>
        <td class="py-3 px-4 text-center">
          <div class="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-rose-50 border border-rose-200 text-xs font-bold">
            <span class="line-through text-slate-400 font-mono">{rec.originalQty}</span>
            <span class="text-slate-400">&rarr;</span>
            <span class="text-rose-600 font-mono">0 {rec.unit}</span>
          </div>
        </td>
        <td class="py-3 px-4 text-right font-mono">
          <div class="font-bold text-rose-600">{formatRupiah(rec.lostSubtotal)}</div>
          <div class="text-[10px] text-slate-400">@ {formatRupiah(rec.price)}</div>
        </td>
        <td class="py-3 px-4 max-w-[200px]">
          <div class="text-xs text-slate-700 italic bg-slate-50 p-1.5 rounded border border-slate-100 truncate" title={rec.voidReason}>
            "{rec.voidReason}"
          </div>
        </td>
        <td class="py-3 px-4 text-center">
          <button
            type="button"
            onclick={() => sales.openDetail(rec.parentSale)}
            class="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-600 hover:text-brand-blue transition-colors cursor-pointer"
            title="Lihat Nota Induk Transaksi"
          >
            <Eye class="w-4 h-4" />
          </button>
        </td>
      </tr>
    {/each}
  {/snippet}

  {#snippet footerSummary()}
    <tr>
      <td colspan="4" class="py-3 px-4 text-slate-600 uppercase text-[11px] tracking-wider text-right font-semibold">
        Total Nilai Obat Dinolkan Terfilter:
      </td>
      <td class="py-3 px-4 text-right font-black text-rose-600 font-mono text-sm">
        {formatRupiah(sales.totalVoidedItemsLost)}
      </td>
      <td colspan="3"></td>
    </tr>
  {/snippet}
</DataTable>
