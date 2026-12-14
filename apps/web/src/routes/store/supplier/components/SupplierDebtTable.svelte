<script lang="ts">
  import { DollarSign } from "lucide-svelte";
  import DataTable from "$lib/components/ui/DataTable.svelte";
  import SortableTh from "$lib/components/ui/SortableTh.svelte";
  import Badge from "$lib/components/ui/Badge.svelte";
  import { formatRupiah } from "@apoteku/core";
  import type { SupplierState } from "../supplierController.svelte";

  let { ctrl }: { ctrl: SupplierState } = $props();
</script>

<DataTable
  title="Buku Hutang PBF"
  subtitle="Daftar faktur pembelian tempo dengan status jatuh tempo dan pembayaran"
  searchPlaceholder="Cari nomor faktur atau nama distributor..."
  bind:searchValue={ctrl.searchQuery}
  totalCount={ctrl.filteredPbfDebts.length}
  currentPage={ctrl.debtPage}
  totalPages={ctrl.debtTotalPages}
  pageSize={ctrl.pageSize}
  onPageChange={(p) => (ctrl.debtPage = p)}
  emptyText="Tidak ada hutang dagang PBF yang belum lunas"
  emptyIcon={DollarSign}
>
  {#snippet titleContent()}
    <div class="flex items-center gap-2.5">
      <div class="w-9 h-9 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center font-bold">
        <DollarSign class="w-5 h-5" />
      </div>
      <div>
        <h3 class="text-sm sm:text-base font-bold text-slate-900 tracking-tight flex items-center gap-2">
          <span>Buku Hutang PBF</span>
          <span class="px-2 py-0.5 rounded-full text-xs font-bold bg-amber-50 text-amber-700 border border-amber-200/60">
            {ctrl.filteredPbfDebts.length} Faktur Belum Lunas
          </span>
        </h3>
        <p class="text-[11px] text-slate-500 font-medium">Daftar faktur pembelian tempo dengan status jatuh tempo dan pembayaran</p>
      </div>
    </div>
  {/snippet}

  {#snippet header()}
    <SortableTh key="invoiceRef" label="No. Faktur" sortKey={ctrl.debtSortKey} sortDirection={ctrl.debtSortDirection} onsort={ctrl.handleDebtSort} />
    <SortableTh key="supplierName" label="Distributor PBF" sortKey={ctrl.debtSortKey} sortDirection={ctrl.debtSortDirection} onsort={ctrl.handleDebtSort} />
    <SortableTh key="dueDate" label="Jatuh Tempo" dataType="date" sortKey={ctrl.debtSortKey} sortDirection={ctrl.debtSortDirection} onsort={ctrl.handleDebtSort} />
    <SortableTh key="totalDebt" label="Sisa Hutang" dataType="currency" align="right" sortKey={ctrl.debtSortKey} sortDirection={ctrl.debtSortDirection} onsort={ctrl.handleDebtSort} />
    <SortableTh key="status" label="Status Tempo" align="center" sortKey={ctrl.debtSortKey} sortDirection={ctrl.debtSortDirection} onsort={ctrl.handleDebtSort} />
    <th class="py-3 px-4 text-center">Aksi</th>
  {/snippet}

  {#snippet rows()}
    {#if ctrl.paginatedPbfDebts.length === 0}
      <tr>
        <td colspan="6" class="text-center py-12 text-slate-400">
          <DollarSign class="w-10 h-10 mx-auto mb-2 opacity-30" />
          <p class="font-medium text-sm">Tidak ada hutang dagang PBF yang belum lunas</p>
          <p class="text-xs text-slate-400">Semua faktur pembelian tempo telah diselesaikan.</p>
        </td>
      </tr>
    {:else}
      {#each ctrl.paginatedPbfDebts as d}
        <tr class="hover:bg-blue-50/40 transition-colors">
          <td class="py-3.5 px-4 font-mono font-bold text-slate-900">
            {d.invoiceRef}
          </td>
          <td class="py-3.5 px-4 font-bold text-slate-800">
            {d.supplierName}
          </td>
          <td class="py-3.5 px-4 font-mono {d.daysLeft < 0 ? 'text-rose-600 font-bold' : d.daysLeft <= 7 ? 'text-amber-600 font-bold' : 'text-slate-600'}">
            <div>{d.dueDate}</div>
            <div class="text-[10px] font-normal">
              {#if d.daysLeft < 0}
                Lewat {Math.abs(d.daysLeft)} hari
              {:else if d.daysLeft === 0}
                Jatuh tempo hari ini
              {:else}
                Sisa {d.daysLeft} hari
              {/if}
            </div>
          </td>
          <td class="py-3.5 px-4 text-right">
            <div class="font-mono font-black text-brand-blue">{formatRupiah(d.totalDebt)}</div>
            {#if d.paidAmount && d.paidAmount > 0}
              <div class="text-[10px] text-slate-400">Terbayar: {formatRupiah(d.paidAmount)}</div>
            {/if}
          </td>
          <td class="py-3.5 px-4 text-center">
            {#if d.status === "OVERDUE"}
              <Badge type="DANGER" label="LEWAT TEMPO" />
            {:else if d.status === "DUE_SOON"}
              <Badge type="WARNING" label="DEKAT TEMPO" />
            {:else}
              <Badge type="INFO" label="LANCAR" />
            {/if}
          </td>
          <td class="py-3.5 px-4 text-center">
            <button
              type="button"
              onclick={() => ctrl.openPayPbfDebt(d)}
              class="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold transition-colors shadow-sm"
              title="Bayar Hutang Faktur PBF"
            >
              Bayar Hutang
            </button>
          </td>
        </tr>
      {/each}
    {/if}
  {/snippet}
</DataTable>
