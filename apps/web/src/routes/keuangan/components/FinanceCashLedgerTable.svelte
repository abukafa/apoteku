<script lang="ts">
  import { Wallet, Trash2 } from "lucide-svelte";
  import DataTable from "$lib/components/ui/DataTable.svelte";
  import SortableTh from "$lib/components/ui/SortableTh.svelte";
  import Select from "$lib/components/ui/Select.svelte";
  import { formatRupiah } from "@apoteku/core";
  import type { FinanceState } from "../financeController.svelte";

  let { finance }: { finance: FinanceState } = $props();
</script>

<DataTable
  title="Buku Kas Operasional Harian"
  subtitle="Arus kas masuk dan keluar per cabang operasional"
  searchPlaceholder="Cari keterangan, nomor referensi, atau kategori..."
  bind:searchValue={finance.searchQuery}
  totalCount={finance.sortedCashEntries.length}
  currentPage={finance.cashPage}
  totalPages={finance.cashTotalPages}
  pageSize={finance.pageSize}
  onPageChange={(p) => (finance.cashPage = p)}
  isLoading={finance.isLoading}
  emptyText="Belum ada transaksi arus kas untuk cabang ini."
  emptyIcon={Wallet}
>
  {#snippet titleContent()}
    <div class="flex items-center gap-2.5">
      <div class="w-9 h-9 rounded-xl bg-blue-50 text-[#1d63d8] flex items-center justify-center font-bold">
        <Wallet class="w-5 h-5" />
      </div>
      <div>
        <h3 class="text-sm sm:text-base font-bold text-slate-900 tracking-tight flex items-center gap-2">
          <span>Buku Kas Operasional Harian</span>
          <span class="px-2 py-0.5 rounded-full text-xs font-bold bg-blue-50 text-[#1d63d8] border border-blue-200/60">
            {finance.sortedCashEntries.length} Mutasi
          </span>
        </h3>
        <p class="text-[11px] text-slate-500 font-medium">Arus kas masuk dan keluar per cabang operasional</p>
      </div>
    </div>
  {/snippet}

  {#snippet filters()}
    <div class="w-44 shrink-0">
      <Select
        value={finance.ledgerTypeFilter}
        onchange={(val) => {
          finance.ledgerTypeFilter = val as typeof finance.ledgerTypeFilter;
          finance.cashPage = 1;
        }}
        options={[
          { value: "ALL", label: "Semua Arus Kas" },
          { value: "IN", label: "Kas Masuk (IN)" },
          { value: "OUT", label: "Kas Keluar (OUT)" }
        ]}
      />
    </div>
  {/snippet}

  {#snippet header()}
    <SortableTh key="time" label="Waktu" dataType="date" sortKey={finance.cashSortKey} sortDirection={finance.cashSortDirection} onsort={(s) => finance.handleCashSort(s)} />
    <SortableTh key="refNumber" label="Referensi" sortKey={finance.cashSortKey} sortDirection={finance.cashSortDirection} onsort={(s) => finance.handleCashSort(s)} />
    <SortableTh key="account" label="Akun" sortKey={finance.cashSortKey} sortDirection={finance.cashSortDirection} onsort={(s) => finance.handleCashSort(s)} />
    <SortableTh key="description" label="Keterangan" sortKey={finance.cashSortKey} sortDirection={finance.cashSortDirection} onsort={(s) => finance.handleCashSort(s)} />
    <SortableTh key="in" label="Masuk" dataType="currency" align="right" sortKey={finance.cashSortKey} sortDirection={finance.cashSortDirection} onsort={(s) => finance.handleCashSort(s)} />
    <SortableTh key="out" label="Keluar" dataType="currency" align="right" sortKey={finance.cashSortKey} sortDirection={finance.cashSortDirection} onsort={(s) => finance.handleCashSort(s)} />
    <SortableTh key="operator" label="Petugas" align="center" sortKey={finance.cashSortKey} sortDirection={finance.cashSortDirection} onsort={(s) => finance.handleCashSort(s)} />
    <th class="py-3 px-4 text-center">Aksi</th>
  {/snippet}

  {#snippet rows()}
    {#if finance.paginatedCashEntries.length === 0}
      <tr>
        <td colspan="8" class="py-12 text-center text-slate-400 text-xs">
          {finance.isLoading ? "Memuat riwayat transaksi kas..." : "Belum ada transaksi arus kas untuk cabang ini."}
        </td>
      </tr>
    {/if}
    {#each finance.paginatedCashEntries as entry}
      <tr class="hover:bg-blue-50/40 transition-colors">
        <td class="py-3.5 px-4 font-mono text-slate-500 text-[11px]">
          {entry.time}
          <div class="font-sans text-[10px] text-slate-400">{entry.branchName}</div>
        </td>
        <td class="py-3.5 px-4 font-mono font-bold text-brand-blue whitespace-nowrap">
          {entry.refNumber}
          <div class="text-[10px] font-mono text-slate-400 mt-0.5">
            {entry.category}
          </div>
        </td>
        <td class="py-3.5 px-4">
          <div class="px-2 py-0.5 rounded text-center text-[8px] {entry.type === 'IN' ? 'bg-emerald-100 text-emerald-700' : 'bg-red-100 text-brand-red-700'}">
            {entry.account}
          </div>
        </td>
        <td class="py-3.5 px-4 text-slate-700 text-xs">{entry.description}</td>
        <td class="py-3.5 px-4 text-right font-mono font-bold text-emerald-600">
          {entry.type === "IN" ? formatRupiah(entry.amount) : "-"}
        </td>
        <td class="py-3.5 px-4 text-right font-mono font-bold text-brand-red-600">
          {entry.type === "OUT" ? formatRupiah(entry.amount) : "-"}
        </td>
        <td class="py-3.5 px-4 text-center text-slate-600 font-semibold">{entry.operator}</td>
        <td class="py-3.5 px-4 text-center">
          {#if finance.canManageCashflow}
            <button
              type="button"
              onclick={() => finance.handleDeleteEntry(entry)}
              disabled={finance.deletingEntryId === entry.id}
              class="p-1.5 rounded-lg text-slate-400 hover:text-brand-red-600 hover:bg-red-50 transition-colors disabled:opacity-40 cursor-pointer"
              title="Hapus / Batalkan Transaksi Kas"
              aria-label="Hapus Transaksi Kas"
            >
              <Trash2 class="w-4 h-4" />
            </button>
          {:else}
            <span class="text-slate-300 text-xs">-</span>
          {/if}
        </td>
      </tr>
    {/each}
  {/snippet}
</DataTable>
