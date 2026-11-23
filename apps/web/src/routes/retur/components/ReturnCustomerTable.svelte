<script lang="ts">
  import { ShoppingBag, Store, User, Check, Eye } from "lucide-svelte";
  import DataTable from "$lib/components/ui/DataTable.svelte";
  import SortableTh from "$lib/components/ui/SortableTh.svelte";
  import Badge from "$lib/components/ui/Badge.svelte";
  import Select from "$lib/components/ui/Select.svelte";
  import { formatRupiah } from "@apoteku/core";
  import type { ReturnState } from "../returnController.svelte";

  let { ctrl }: { ctrl: ReturnState } = $props();
</script>

<DataTable
  title="Daftar Retur Penjualan Kasir"
  subtitle="Pengembalian obat dari pasien/pelanggan, refund tunai, dan disposisi fisik stok"
  searchPlaceholder="Cari nomor retur, struk, pelanggan, atau obat..."
  bind:searchValue={ctrl.searchQuery}
  totalCount={ctrl.sortedCustomerReturns.length}
  currentPage={ctrl.salesReturnPage}
  totalPages={ctrl.salesReturnTotalPages}
  pageSize={ctrl.pageSize}
  onPageChange={(p) => (ctrl.salesReturnPage = p)}
  emptyText="Belum ada riwayat retur penjualan"
  emptyIcon={ShoppingBag}
>
  {#snippet titleContent()}
    <div class="flex items-center gap-2.5">
      <div class="w-9 h-9 rounded-xl bg-blue-50 text-[#1d63d8] flex items-center justify-center font-bold">
        <ShoppingBag class="w-5 h-5" />
      </div>
      <div>
        <h3 class="text-sm sm:text-base font-bold text-slate-900 tracking-tight flex items-center gap-2">
          <span>Daftar Retur Penjualan Kasir</span>
          <span class="px-2 py-0.5 rounded-full text-xs font-bold bg-blue-50 text-[#1d63d8] border border-blue-200/60">
            {ctrl.sortedCustomerReturns.length} Retur
          </span>
        </h3>
        <p class="text-[11px] text-slate-500 font-medium">Pengembalian obat dari pasien/pelanggan, refund tunai, dan disposisi fisik stok</p>
      </div>
    </div>
  {/snippet}

  {#snippet filters()}
    <div class="w-44 shrink-0">
      <Select
        value={ctrl.salesReturnStatusFilter}
        onchange={(val) => {
          ctrl.salesReturnStatusFilter = val as typeof ctrl.salesReturnStatusFilter;
          ctrl.salesReturnPage = 1;
        }}
        options={[
          { value: "ALL", label: "Semua Status" },
          { value: "PENDING", label: "Menunggu" },
          { value: "APPROVED", label: "Disetujui" }
        ]}
      />
    </div>
  {/snippet}

  {#snippet header()}
    <SortableTh
      key="date"
      label="Tanggal"
      dataType="date"
      sortKey={ctrl.salesReturnSortKey}
      sortDirection={ctrl.salesReturnSortDirection}
      onsort={ctrl.handleSalesReturnSort}
    />
    <SortableTh
      key="productName"
      label="Produk"
      sortKey={ctrl.salesReturnSortKey}
      sortDirection={ctrl.salesReturnSortDirection}
      onsort={ctrl.handleSalesReturnSort}
    />
    <SortableTh
      key="stockDisposition"
      label="Alokasi"
      sortKey={ctrl.salesReturnSortKey}
      sortDirection={ctrl.salesReturnSortDirection}
      onsort={ctrl.handleSalesReturnSort}
    />
    <SortableTh
      key="customerName"
      label="Pelanggan"
      sortKey={ctrl.salesReturnSortKey}
      sortDirection={ctrl.salesReturnSortDirection}
      onsort={ctrl.handleSalesReturnSort}
    />
    <SortableTh
      key="refundAmount"
      label="Pengembalian"
      dataType="currency"
      align="right"
      sortKey={ctrl.salesReturnSortKey}
      sortDirection={ctrl.salesReturnSortDirection}
      onsort={ctrl.handleSalesReturnSort}
    />
    <SortableTh
      key="status"
      label="Status"
      align="center"
      sortKey={ctrl.salesReturnSortKey}
      sortDirection={ctrl.salesReturnSortDirection}
      onsort={ctrl.handleSalesReturnSort}
    />
    <th class="py-3 px-4 text-center">Aksi</th>
  {/snippet}

  {#snippet rows()}
    {#if ctrl.paginatedCustomerReturns.length === 0}
      <tr>
        <td colspan="7" class="text-center py-12 text-slate-400">
          <ShoppingBag class="w-10 h-10 mx-auto mb-2 opacity-30" />
          <p class="font-medium text-sm">Belum ada riwayat retur penjualan</p>
          <p class="text-xs text-slate-400">Retur dari pelanggan akan otomatis tercatat dan dapat diproses di sini.</p>
        </td>
      </tr>
    {:else}
      {#each ctrl.paginatedCustomerReturns as r}
        <tr class="hover:bg-blue-50/40 transition-colors">
          <td class="py-3.5 px-4 font-mono font-bold text-slate-900">
            {r.date}
            {#if (ctrl.selectedBranchId === "ALL" || ctrl.canSelectBranch) && r.branchName}
              <div class="text-[10px] text-brand-blue font-semibold truncate flex items-center gap-1 mt-0.5" title={r.branchName}>
                <Store class="w-3 h-3 flex-shrink-0" />
                <span>{r.branchName}</span>
              </div>
            {/if}
          </td>
          <td class="py-3.5 px-4">
            <div class="font-bold text-slate-800">{r.productName} ({r.qty} {r.unit})</div>
            <div class="flex items-center gap-1.5 mt-0.5">
              <span class="font-mono text-[10px] text-slate-500">Batch: {r.batchNo}</span>
            </div>
          </td>
          <td>
            <span
              class="px-1.5 py-0.5 rounded text-[10px] font-bold {r.stockDisposition === 'LAYAK_JUAL'
                ? 'bg-emerald-100 text-emerald-700'
                : 'bg-amber-100 text-amber-700'}"
            >
              {r.stockDisposition === "LAYAK_JUAL" ? "Stok Layak Jual" : "Rak Karantina"}
            </span>
          </td>
          <td class="py-3.5 px-4 text-slate-500 text-[11px] max-w-xs">
            <div class="font-bold text-slate-800">{r.customerName}</div>
            <div>{r.reason}</div>
            <div class="text-[10px] text-slate-600 font-medium flex items-center gap-1 mt-0.5">
              <User class="w-2.5 h-2.5 text-slate-400 flex-shrink-0" />
              <span>Kasir: {r.cashier || "Kasir"}</span>
            </div>
          </td>
          <td class="py-3.5 px-4 text-right">
            <div class="font-mono font-black text-brand-red-600">{formatRupiah(r.refundAmount)}</div>
            <div class="text-[10px] text-slate-400 font-semibold">
              {r.compensationType === "REFUND_TUNAI" ? "Refund Tunai" : "Tukar Barang"}
            </div>
          </td>
          <td class="py-3.5 px-4 text-center">
            {#if r.status === "APPROVED"}
              <Badge type="SUCCESS" label="DISETUJUI" />
            {:else}
              <Badge type="WARNING" label="MENUNGGU" />
            {/if}
          </td>
          <td class="py-3.5 px-4 text-center">
            <div class="flex items-center justify-center gap-1.5">
              {#if r.status === "PENDING" && ctrl.canCustomerReturn}
                <button
                  type="button"
                  onclick={() => ctrl.approveCustomerReturn(r.id)}
                  class="px-2 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold inline-flex items-center gap-1"
                  title="Setujui Retur Pelanggan"
                >
                  <Check class="w-3 h-3" />
                  <span>Setujui</span>
                </button>
              {/if}
              <button
                type="button"
                onclick={() => {
                  ctrl.selectedDetailType = "PENJUALAN";
                  ctrl.selectedCustomerReturn = r;
                  ctrl.isDetailModalOpen = true;
                }}
                class="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-600 hover:text-brand-blue"
                title="Detail & Cetak Bukti Retur"
              >
                <Eye class="w-3.5 h-3.5" />
              </button>
            </div>
          </td>
        </tr>
      {/each}
    {/if}
  {/snippet}
</DataTable>
