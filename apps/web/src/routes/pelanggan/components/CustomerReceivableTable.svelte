<script lang="ts">
  import { CreditCard, CheckCircle2 } from "lucide-svelte";
  import DataTable from "$lib/components/ui/DataTable.svelte";
  import SortableTh from "$lib/components/ui/SortableTh.svelte";
  import Badge from "$lib/components/ui/Badge.svelte";
  import { formatRupiah } from "@apoteku/core";
  import type { CustomerState } from "../customerController.svelte";

  let { ctrl }: { ctrl: CustomerState } = $props();
</script>

<DataTable
  title="Buku Piutang & Bon Pelanggan"
  subtitle="Daftar faktur belum lunas dengan status jatuh tempo dan pelunasan kasir"
  searchPlaceholder="Cari nama debitur atau nomor bon..."
  bind:searchValue={ctrl.searchQuery}
  totalCount={ctrl.filteredDebtCustomers.length}
  currentPage={ctrl.debtPage}
  totalPages={ctrl.debtTotalPages}
  pageSize={ctrl.pageSize}
  onPageChange={(p) => (ctrl.debtPage = p)}
  emptyText="Tidak ada catatan piutang atau bon berjalan."
  emptyIcon={CreditCard}
>
  {#snippet titleContent()}
    <div class="flex items-center gap-2.5">
      <div class="w-9 h-9 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center font-bold">
        <CreditCard class="w-5 h-5" />
      </div>
      <div>
        <h3 class="text-sm sm:text-base font-bold text-slate-900 tracking-tight flex items-center gap-2">
          <span>Buku Piutang & Bon Pelanggan</span>
          <span class="px-2 py-0.5 rounded-full text-xs font-bold bg-amber-50 text-amber-700 border border-amber-200/60">
            {ctrl.filteredDebtCustomers.length} Faktur Tertunda
          </span>
        </h3>
        <p class="text-[11px] text-slate-500 font-medium">Daftar faktur belum lunas dengan status jatuh tempo dan pelunasan kasir</p>
      </div>
    </div>
  {/snippet}

  {#snippet header()}
    <SortableTh key="invoiceRef" label="Bon" sortKey={ctrl.debtSortKey} sortDirection={ctrl.debtSortDirection} onsort={ctrl.handleDebtSort} />
    <SortableTh key="customerName" label="Pelanggan" sortKey={ctrl.debtSortKey} sortDirection={ctrl.debtSortDirection} onsort={ctrl.handleDebtSort} />
    <SortableTh key="phone" label="Kontak" sortKey={ctrl.debtSortKey} sortDirection={ctrl.debtSortDirection} onsort={ctrl.handleDebtSort} />
    <SortableTh key="dueDate" label="Tempo" dataType="date" sortKey={ctrl.debtSortKey} sortDirection={ctrl.debtSortDirection} onsort={ctrl.handleDebtSort} />
    <SortableTh key="totalDebt" label="Piutang" dataType="currency" align="right" sortKey={ctrl.debtSortKey} sortDirection={ctrl.debtSortDirection} onsort={ctrl.handleDebtSort} />
    <SortableTh key="status" label="Status" align="center" sortKey={ctrl.debtSortKey} sortDirection={ctrl.debtSortDirection} onsort={ctrl.handleDebtSort} />
    <th class="py-3 px-4 text-center">Aksi</th>
  {/snippet}

  {#snippet rows()}
    {#if ctrl.paginatedDebtCustomers.length === 0}
      <tr>
        <td colspan="7" class="py-12 text-center text-xs text-slate-400">
          <div class="flex flex-col items-center justify-center gap-2">
            <CreditCard class="w-8 h-8 text-slate-300" />
            <span class="font-medium text-slate-600">Tidak ada catatan piutang atau bon berjalan.</span>
            <span class="text-[11px] text-slate-400">Semua transaksi penjualan kasir saat ini telah lunas tercatat.</span>
          </div>
        </td>
      </tr>
    {:else}
      {#each ctrl.paginatedDebtCustomers as d}
        <tr class="hover:bg-blue-50/40 transition-colors">
          <td class="py-3.5 px-4 font-mono font-bold text-slate-900 max-w-[200px]">{d.invoiceRef}</td>
          <td class="py-3.5 px-4 font-bold text-slate-800 max-w-[160px]">{d.customerName}</td>
          <td class="py-3.5 px-4 font-mono text-slate-600 text-xs">{d.phone}</td>
          <td class="py-3.5 px-4 font-mono {d.status === 'DUE_SOON' ? 'text-brand-red-600 font-bold' : 'text-slate-600'}">
            {d.dueDate}
          </td>
          <td class="py-3.5 px-4 text-right font-mono font-black text-brand-blue">
            {formatRupiah(d.totalDebt)}
          </td>
          <td class="py-3.5 px-4 text-center">
            {#if d.status === "DUE_SOON"}
              <Badge type="DANGER" label="JATUH TEMPO" />
            {:else}
              <Badge type="WARNING" label="BERJALAN" />
            {/if}
          </td>
          <td class="py-3.5 px-4 text-center">
            {#if d.totalDebt > 0}
              {#if ctrl.canCollectReceivable}
                <button
                  type="button"
                  onclick={() => ctrl.openDebtPayment(d)}
                  class="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] transition-colors cursor-pointer"
                >
                  Terima Bayar
                </button>
              {:else}
                <span class="text-amber-600 font-bold text-[11px]">Belum Lunas</span>
              {/if}
            {:else}
              <span class="text-emerald-600 font-bold text-[11px] flex items-center justify-center gap-1">
                <CheckCircle2 class="w-3.5 h-3.5" /> Lunas
              </span>
            {/if}
          </td>
        </tr>
      {/each}
    {/if}
  {/snippet}
</DataTable>
