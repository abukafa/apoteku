<script lang="ts">
  import { ClipboardCheck } from "lucide-svelte";
  import DataTable from "$lib/components/ui/DataTable.svelte";
  import SortableTh from "$lib/components/ui/SortableTh.svelte";
  import type { PelayananState } from "../pelayananController.svelte";

  let { state }: { state: PelayananState } = $props();
</script>

<DataTable
  title="Log Pelayanan Informasi Obat (PIO)"
  subtitle="Dokumentasi konseling apoteker kepada pasien, riwayat alergi, dan catatan cara pakai"
  searchPlaceholder="Cari nomor resep, nama pasien, atau obat..."
  bind:searchValue={state.pioSearchQuery}
  totalCount={state.sortedCounselings.length}
  currentPage={state.pioPage}
  totalPages={state.pioTotalPages}
  pageSize={state.PAGE_SIZE}
  onPageChange={(p) => (state.pioPage = p)}
  isLoading={state.isLoadingData}
  emptyText="Belum ada catatan dokumentasi PIO & konseling"
  emptyIcon={ClipboardCheck}
>
  {#snippet titleContent()}
    <div class="flex items-center gap-2.5">
      <div class="w-9 h-9 rounded-xl bg-blue-50 text-[#1d63d8] flex items-center justify-center font-bold">
        <ClipboardCheck class="w-5 h-5" />
      </div>
      <div>
        <h3 class="text-sm sm:text-base font-bold text-slate-900 tracking-tight flex items-center gap-2">
          <span>Log Pelayanan Informasi Obat (PIO)</span>
          <span class="px-2 py-0.5 rounded-full text-xs font-bold bg-blue-50 text-[#1d63d8] border border-blue-200/60">
            {state.sortedCounselings.length}
          </span>
        </h3>
        <p class="text-[11px] text-slate-500 font-medium">Dokumentasi konseling apoteker kepada pasien, riwayat alergi, dan catatan cara pakai</p>
      </div>
    </div>
  {/snippet}

  {#snippet header()}
    <SortableTh key="date" label="Waktu" dataType="date" sortKey={state.pioSortKey} sortDirection={state.pioSortDirection} onsort={state.handlePioSort} />
    <SortableTh key="patientName" label="Pasien" sortKey={state.pioSortKey} sortDirection={state.pioSortDirection} onsort={state.handlePioSort} />
    <SortableTh key="drugSummary" label="Obat & Signa" sortKey={state.pioSortKey} sortDirection={state.pioSortDirection} onsort={state.handlePioSort} />
    <SortableTh key="allergyNote" label="Alergi" sortKey={state.pioSortKey} sortDirection={state.pioSortDirection} onsort={state.handlePioSort} />
    <SortableTh key="pioPoints" label="Edukasi PIO" sortKey={state.pioSortKey} sortDirection={state.pioSortDirection} onsort={state.handlePioSort} />
    <SortableTh key="pharmacistName" label="Apoteker" sortKey={state.pioSortKey} sortDirection={state.pioSortDirection} onsort={state.handlePioSort} />
  {/snippet}

  {#snippet rows()}
    {#if state.isLoadingData}
      <tr>
        <td colspan="6" class="text-center py-12 text-xs text-slate-400">
          Memuat log konseling PIO dari server...
        </td>
      </tr>
    {:else if state.paginatedCounselings.length === 0}
      <tr>
        <td colspan="6" class="text-center py-12 text-slate-400">
          <ClipboardCheck class="w-10 h-10 mx-auto mb-2 opacity-30" />
          <p class="font-medium text-sm">Belum ada catatan dokumentasi PIO & konseling</p>
          <p class="text-xs text-slate-400">Catatan konseling akan otomatis terekam di database saat resep diselesaikan (PIO).</p>
        </td>
      </tr>
    {:else}
      {#each state.paginatedCounselings as c}
        <tr class="hover:bg-blue-50/40 transition-colors">
          <td class="py-3.5 px-4 font-mono font-bold text-slate-900">
            {c.recipeNumber}
            <div class="text-[10px] text-slate-400 font-normal">{c.date}</div>
          </td>
          <td class="py-3.5 px-4 font-bold text-slate-800">
            {c.patientName}
            <div class="text-slate-500 font-semibold text-xs">{c.doctorName}</div>
          </td>
          <td class="py-3.5 px-4">
            <div class="font-bold text-slate-800 text-xs">{c.drugSummary}</div>
            <div class="text-[11px] text-brand-blue font-mono font-semibold">{c.signa}</div>
          </td>
          <td class="py-3.5 px-4 text-xs text-slate-600">
            {c.allergyNote}
          </td>
          <td class="py-3.5 px-4 text-xs text-slate-700 max-w-sm">
            {c.pioPoints}
          </td>
          <td class="py-3.5 px-4 text-xs font-bold text-slate-800">
            {c.pharmacistName}
          </td>
        </tr>
      {/each}
    {/if}
  {/snippet}
</DataTable>
