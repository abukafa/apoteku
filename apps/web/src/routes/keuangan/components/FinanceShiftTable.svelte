<script lang="ts">
  import { Lock, CheckCircle2 } from "lucide-svelte";
  import DataTable from "$lib/components/ui/DataTable.svelte";
  import SortableTh from "$lib/components/ui/SortableTh.svelte";
  import Badge from "$lib/components/ui/Badge.svelte";
  import Select from "$lib/components/ui/Select.svelte";
  import { formatRupiah } from "@apoteku/core";
  import type { FinanceState } from "../financeController.svelte";

  let { finance }: { finance: FinanceState } = $props();
</script>

<DataTable
  title="Rekonsiliasi Kasir & Setoran Laci"
  subtitle="Pencatatan modal kasir, penerimaan penjualan, dan selisih fisik tutup shift"
  searchPlaceholder="Cari kode shift, nama kasir, atau jadwal..."
  bind:searchValue={finance.shiftSearchQuery}
  totalCount={finance.sortedShiftRecords.length}
  currentPage={finance.shiftPage}
  totalPages={finance.shiftTotalPages}
  pageSize={finance.pageSize}
  onPageChange={(p) => (finance.shiftPage = p)}
  isLoading={finance.isLoading}
  emptyText="Belum ada catatan shift kasir untuk cabang ini."
  emptyIcon={Lock}
>
  {#snippet titleContent()}
    <div class="flex items-center gap-2.5">
      <div class="w-9 h-9 rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center font-bold">
        <Lock class="w-5 h-5" />
      </div>
      <div>
        <h3 class="text-sm sm:text-base font-bold text-slate-900 tracking-tight flex items-center gap-2">
          <span>Rekonsiliasi Kasir & Setoran Laci</span>
          <span class="px-2 py-0.5 rounded-full text-xs font-bold bg-purple-50 text-purple-700 border border-purple-200/60">
            {finance.sortedShiftRecords.length} Shift
          </span>
        </h3>
        <p class="text-[11px] text-slate-500 font-medium">Pencatatan modal kasir, penerimaan penjualan, dan selisih fisik tutup shift</p>
      </div>
    </div>
  {/snippet}

  {#snippet filters()}
    <div class="w-44 shrink-0">
      <Select
        value={finance.shiftStatusFilter}
        onchange={(val) => {
          finance.shiftStatusFilter = val as typeof finance.shiftStatusFilter;
          finance.shiftPage = 1;
        }}
        options={[
          { value: "ALL", label: "Semua Shift" },
          { value: "OPEN", label: "Shift Aktif" },
          { value: "CLOSED", label: "Sudah Ditutup" }
        ]}
      />
    </div>
  {/snippet}

  {#snippet header()}
    <SortableTh key="shiftCode" label="Shift" sortKey={finance.shiftSortKey} sortDirection={finance.shiftSortDirection} onsort={(s) => finance.handleShiftSort(s)} />
    <SortableTh key="cashierName" label="Kasir" sortKey={finance.shiftSortKey} sortDirection={finance.shiftSortDirection} onsort={(s) => finance.handleShiftSort(s)} />
    <SortableTh key="initialCash" label="Modal" dataType="currency" align="right" sortKey={finance.shiftSortKey} sortDirection={finance.shiftSortDirection} onsort={(s) => finance.handleShiftSort(s)} />
    <SortableTh key="expectedCash" label="Sistem" dataType="currency" align="right" sortKey={finance.shiftSortKey} sortDirection={finance.shiftSortDirection} onsort={(s) => finance.handleShiftSort(s)} />
    <SortableTh key="actualCash" label="Fisik" dataType="currency" align="right" sortKey={finance.shiftSortKey} sortDirection={finance.shiftSortDirection} onsort={(s) => finance.handleShiftSort(s)} />
    <SortableTh key="totalNonCash" label="Non-Tunai" dataType="currency" align="right" sortKey={finance.shiftSortKey} sortDirection={finance.shiftSortDirection} onsort={(s) => finance.handleShiftSort(s)} />
    <SortableTh key="cashDifference" label="Selisih" dataType="currency" align="center" sortKey={finance.shiftSortKey} sortDirection={finance.shiftSortDirection} onsort={(s) => finance.handleShiftSort(s)} />
    <SortableTh key="isOpen" label="Status" align="center" sortKey={finance.shiftSortKey} sortDirection={finance.shiftSortDirection} onsort={(s) => finance.handleShiftSort(s)} />
    <th class="py-3 px-4 text-center">Aksi</th>
  {/snippet}

  {#snippet rows()}
    {#if finance.paginatedShiftRecords.length === 0}
      <tr>
        <td colspan="9" class="py-12 text-center text-slate-400 text-xs">
          {finance.isLoading ? "Memuat riwayat shift kasir..." : "Belum ada catatan shift kasir untuk cabang ini."}
        </td>
      </tr>
    {/if}
    {#each finance.paginatedShiftRecords as s}
      <tr class="hover:bg-blue-50/40 transition-colors">
        <td class="py-3.5 px-4">
          <div class="font-mono font-bold text-slate-900">{s.shiftCode}</div>
          <div class="text-[11px] text-slate-500">{s.shiftLabel}</div>
        </td>
        <td class="py-3.5 px-4">
          <div class="font-bold text-slate-800">{s.cashierName}</div>
          <div class="text-[10px] text-slate-400">{s.branchName}</div>
        </td>
        <td class="py-3.5 px-4 text-right font-mono text-slate-600">
          {formatRupiah(s.initialCash)}
        </td>
        <td class="py-3.5 px-4 text-right font-mono font-bold text-slate-900">
          {formatRupiah(s.expectedCash)}
        </td>
        <td class="py-3.5 px-4 text-right font-mono font-bold text-brand-blue">
          {s.isOpen ? "-" : formatRupiah(s.actualCash)}
        </td>
        <td class="py-3.5 px-4 text-right font-mono text-emerald-600 font-semibold">
          {formatRupiah(s.totalNonCash)}
        </td>
        <td class="py-3.5 px-4 text-center font-mono">
          {#if s.isOpen}
            <Badge type="INFO" label="BERJALAN" />
          {:else if s.cashDifference === 0}
            <Badge type="SUCCESS" label="KLOP (Rp 0)" />
          {:else}
            <span class="font-bold text-brand-red-600">{formatRupiah(s.cashDifference)}</span>
          {/if}
        </td>
        <td class="py-3.5 px-4 text-center">
          {#if s.isOpen}
            <button
              type="button"
              onclick={() => finance.openCloseShiftModal(s)}
              class="px-2.5 py-1 rounded-lg bg-brand-red-600 hover:bg-brand-red-700 text-white text-[11px] font-bold inline-flex items-center gap-1 shadow-xs cursor-pointer"
            >
              <Lock class="w-3 h-3" />
              <span>Tutup Shift</span>
            </button>
          {:else}
            <span class="text-emerald-600 font-bold text-[11px] inline-flex items-center gap-1">
              <CheckCircle2 class="w-3.5 h-3.5" /> Ditutup
            </span>
          {/if}
        </td>
      </tr>
    {/each}
  {/snippet}
</DataTable>
