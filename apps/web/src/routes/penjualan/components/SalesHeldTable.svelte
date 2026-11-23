<script lang="ts">
  import { PauseCircle, Clock, Stethoscope, ArrowUpRight, Eye } from "lucide-svelte";
  import DataTable from "$lib/components/ui/DataTable.svelte";
  import { formatRupiah } from "@apoteku/core";
  import type { SalesState } from "../salesController.svelte";

  let { sales }: { sales: SalesState } = $props();
</script>

<DataTable
  title="Daftar Antrean Kasir Diparkir (Pending / Hold)"
  subtitle="Monitoring antrean pelanggan yang dipending sementara (F6) dan siap dipanggil kembali (F7)"
  searchPlaceholder="Cari no. ref antrean, nama pelanggan, atau pasien..."
  bind:searchValue={sales.searchQuery}
  totalCount={sales.filteredHeldList.length}
  currentPage={sales.currentPage}
  totalPages={sales.totalHeldPages}
  pageSize={sales.pageSize}
  onPageChange={(p) => (sales.currentPage = p)}
  onSearchChange={() => (sales.currentPage = 1)}
  isLoading={sales.isLoading}
  emptyText="Tidak ada antrean kasir yang sedang diparkir / pending."
  emptyIcon={PauseCircle}
>
  {#snippet titleContent()}
    <div class="flex items-center gap-2.5">
      <div class="w-9 h-9 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center font-bold">
        <PauseCircle class="w-5 h-5" />
      </div>
      <div>
        <h3 class="text-sm sm:text-base font-bold text-slate-900 tracking-tight flex items-center gap-2">
          <span>Antrean Kasir Diparkir (Pending / Hold)</span>
          <span class="px-2 py-0.5 rounded-full text-xs font-bold bg-amber-50 text-amber-700 border border-amber-200/60">
            {sales.filteredHeldList.length} Antrean
          </span>
        </h3>
        <p class="text-[11px] text-slate-500 font-medium">Antrean yang dipending kasir untuk melayani antrean lain terlebih dahulu</p>
      </div>
    </div>
  {/snippet}

  {#snippet header()}
    <th class="py-3 px-4 text-left">No.</th>
    <th class="py-3 px-4 text-left">Waktu</th>
    <th class="py-3 px-4 text-left">Pelanggan</th>
    <th class="py-3 px-4 text-center">Transaksi</th>
    <th class="py-3 px-4 text-center">Item</th>
    <th class="py-3 px-4 text-right">Tagihan</th>
    <th class="py-3 px-4 text-center">Penyimpanan</th>
    <th class="py-3 px-4 text-center">Aksi</th>
  {/snippet}

  {#snippet rows()}
    {#each sales.paginatedHeldList as h}
      <tr class="hover:bg-amber-50/40 transition-colors">
        <td class="py-3 px-4 max-w-[140px]">
          <div class="font-mono font-bold text-amber-900 truncate">{h.refNo}</div>
          <div class="text-[10px] text-slate-400 font-mono">ID: {h.id}</div>
        </td>
        <td class="py-3 px-4">
          <div class="text-xs font-semibold text-slate-800 flex items-center gap-1">
            <Clock class="w-3.5 h-3.5 text-amber-600 shrink-0" />
            <span>{h.heldAt}</span>
          </div>
        </td>
        <td class="py-3 px-4">
          <div class="font-bold text-slate-800">{h.customerName}</div>
          {#if h.patientName && h.patientName !== h.customerName}
            <div class="text-[11px] text-brand-blue flex items-center gap-1 mt-0.5">
              <Stethoscope class="w-3 h-3 shrink-0" />
              <span>{h.patientName}</span>
            </div>
          {/if}
        </td>
        <td class="py-3 px-4 text-center">
          <span class="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-700 uppercase border border-slate-200">
            {h.customerType}
          </span>
        </td>
        <td class="py-3 px-4 text-center font-bold font-mono text-slate-800">
          {h.itemCount} Item
        </td>
        <td class="py-3 px-4 text-right font-mono font-bold text-slate-900">
          {formatRupiah(h.total)}
        </td>
        <td class="py-3 px-4 text-center">
          {#if h.source === "POS_LOCAL"}
            <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
              <span class="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
              Kasir POS (Offline)
            </span>
          {:else}
            <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-200">
              Server DB
            </span>
          {/if}
        </td>
        <td class="py-3 px-4 text-center">
          <div class="flex items-center justify-center gap-1.5">
            <button
              type="button"
              onclick={() => sales.openHeldDetail(h)}
              class="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-600 hover:text-amber-700 transition-colors cursor-pointer"
              title="Lihat Keranjang Diparkir"
            >
              <Eye class="w-4 h-4" />
            </button>
            <a
              href="/pos?recallId={encodeURIComponent(h.id)}"
              class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold transition-colors shadow-2xs"
              title="Buka Kasir POS untuk Recall Antrean (F7)"
            >
              <span>Panggil di Kasir</span>
              <ArrowUpRight class="w-3.5 h-3.5" />
            </a>
          </div>
        </td>
      </tr>
    {/each}
  {/snippet}

  {#snippet footerSummary()}
    <tr>
      <td colspan="5" class="py-3 px-4 text-slate-600 uppercase text-[11px] tracking-wider text-right font-semibold">
        Total Estimasi Antrean Diparkir:
      </td>
      <td class="py-3 px-4 text-right font-black text-amber-700 font-mono text-sm">
        {formatRupiah(sales.totalHeldNominal)}
      </td>
      <td colspan="2"></td>
    </tr>
  {/snippet}
</DataTable>
