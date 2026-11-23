<script lang="ts">
  import { Clock, Trash2 } from "lucide-svelte";
  import DataTable from "$lib/components/ui/DataTable.svelte";
  import SortableTh from "$lib/components/ui/SortableTh.svelte";
  import { formatRupiah } from "@apoteku/core";
  import type { SupplierState } from "../supplierController.svelte";

  let { ctrl }: { ctrl: SupplierState } = $props();
</script>

<DataTable
  title="Riwayat Pembayaran PBF"
  subtitle="Log transaksi pelunasan hutang dan bukti pengeluaran kas/bank"
  searchPlaceholder="Cari nomor bukti, faktur, atau distributor..."
  bind:searchValue={ctrl.searchQuery}
  totalCount={ctrl.filteredDebtPayments.length}
  currentPage={ctrl.paymentPage}
  totalPages={ctrl.paymentTotalPages}
  pageSize={ctrl.pageSize}
  onPageChange={(p) => (ctrl.paymentPage = p)}
  emptyText="Belum ada riwayat pembayaran hutang PBF"
  emptyIcon={Clock}
>
  {#snippet titleContent()}
    <div class="flex items-center gap-2.5">
      <div class="w-9 h-9 rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center font-bold">
        <Clock class="w-5 h-5" />
      </div>
      <div>
        <h3 class="text-sm sm:text-base font-bold text-slate-900 tracking-tight flex items-center gap-2">
          <span>Riwayat Pembayaran PBF</span>
          <span class="px-2 py-0.5 rounded-full text-xs font-bold bg-purple-50 text-purple-700 border border-purple-200/60">
            {ctrl.filteredDebtPayments.length} Pembayaran
          </span>
        </h3>
        <p class="text-[11px] text-slate-500 font-medium">Log transaksi pelunasan hutang dan bukti pengeluaran kas/bank</p>
      </div>
    </div>
  {/snippet}

  {#snippet header()}
    <SortableTh key="paymentNumber" label="No. Bukti" sortKey={ctrl.paymentSortKey} sortDirection={ctrl.paymentSortDirection} onsort={ctrl.handlePaymentSort} />
    <SortableTh key="paymentDate" label="Tanggal" dataType="date" sortKey={ctrl.paymentSortKey} sortDirection={ctrl.paymentSortDirection} onsort={ctrl.handlePaymentSort} />
    <SortableTh key="supplierName" label="Distributor PBF" sortKey={ctrl.paymentSortKey} sortDirection={ctrl.paymentSortDirection} onsort={ctrl.handlePaymentSort} />
    <SortableTh key="invoiceNumber" label="Ref. Faktur" sortKey={ctrl.paymentSortKey} sortDirection={ctrl.paymentSortDirection} onsort={ctrl.handlePaymentSort} />
    <SortableTh key="paymentMethod" label="Metode" sortKey={ctrl.paymentSortKey} sortDirection={ctrl.paymentSortDirection} onsort={ctrl.handlePaymentSort} />
    <SortableTh key="amountPaid" label="Nominal Dibayar" dataType="currency" align="right" sortKey={ctrl.paymentSortKey} sortDirection={ctrl.paymentSortDirection} onsort={ctrl.handlePaymentSort} />
    <th class="py-3 px-4 text-center">Aksi</th>
  {/snippet}

  {#snippet rows()}
    {#if ctrl.paginatedDebtPayments.length === 0}
      <tr>
        <td colspan="7" class="text-center py-12 text-slate-400">
          <Clock class="w-10 h-10 mx-auto mb-2 opacity-30" />
          <p class="font-medium text-sm">Belum ada riwayat pembayaran hutang PBF</p>
          <p class="text-xs text-slate-400">Pembayaran hutang yang diproses pada tab "Buku Hutang PBF" akan tercatat di sini.</p>
        </td>
      </tr>
    {:else}
      {#each ctrl.paginatedDebtPayments as p}
        <tr class="hover:bg-blue-50/40 transition-colors">
          <td class="py-3.5 px-4 font-mono font-bold text-slate-900">
            {p.paymentNumber}
          </td>
          <td class="py-3.5 px-4 font-mono text-slate-600 text-xs">
            {p.paymentDate ? String(p.paymentDate).slice(0, 10) : "-"}
          </td>
          <td class="py-3.5 px-4 font-bold text-slate-800">
            {p.supplierName || "-"}
          </td>
          <td class="py-3.5 px-4 font-mono text-brand-blue font-semibold">
            {p.invoiceNumber || "-"}
          </td>
          <td class="py-3.5 px-4">
            <span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-700">
              {p.paymentMethod.replace(/_/g, " ")}
            </span>
          </td>
          <td class="py-3.5 px-4 text-right font-mono font-black text-emerald-600">
            {formatRupiah(p.amountPaid)}
          </td>
          <td class="py-3.5 px-4 text-center">
            <button
              type="button"
              disabled={ctrl.isDeletingPaymentId === p.id}
              onclick={() => ctrl.handleDeleteDebtPayment(p)}
              class="p-1.5 rounded-lg border border-slate-200 hover:bg-rose-50 text-slate-500 hover:text-rose-600 transition-colors disabled:opacity-50"
              title="Batalkan Pembayaran (Pulihkan Saldo Faktur)"
            >
              <Trash2 class="w-3.5 h-3.5" />
            </button>
          </td>
        </tr>
      {/each}
    {/if}
  {/snippet}
</DataTable>
