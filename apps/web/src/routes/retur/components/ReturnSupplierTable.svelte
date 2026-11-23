<script lang="ts">
  import { RotateCcw, Store, User, Eye } from "lucide-svelte";
  import DataTable from "$lib/components/ui/DataTable.svelte";
  import SortableTh from "$lib/components/ui/SortableTh.svelte";
  import Badge from "$lib/components/ui/Badge.svelte";
  import Select from "$lib/components/ui/Select.svelte";
  import { formatRupiah } from "@apoteku/core";
  import type { ReturnState } from "../returnController.svelte";

  let { ctrl }: { ctrl: ReturnState } = $props();
</script>

<DataTable
  title="Daftar Retur Pembelian ke Distributor PBF"
  subtitle="Pengembalian obat rusak atau near-ED ke PBF dan penerbitan nota kredit (CN)"
  searchPlaceholder="Cari nomor retur, faktur PBF, distributor, atau obat..."
  bind:searchValue={ctrl.pbfSearchQuery}
  totalCount={ctrl.sortedSupplierReturns.length}
  currentPage={ctrl.purchaseReturnPage}
  totalPages={ctrl.purchaseReturnTotalPages}
  pageSize={ctrl.pageSize}
  onPageChange={(p) => (ctrl.purchaseReturnPage = p)}
  emptyText="Belum ada klaim retur pembelian ke PBF"
  emptyIcon={RotateCcw}
>
  {#snippet titleContent()}
    <div class="flex items-center gap-2.5">
      <div class="w-9 h-9 rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center font-bold">
        <RotateCcw class="w-5 h-5" />
      </div>
      <div>
        <h3 class="text-sm sm:text-base font-bold text-slate-900 tracking-tight flex items-center gap-2">
          <span>Daftar Retur Pembelian ke Distributor PBF</span>
          <span class="px-2 py-0.5 rounded-full text-xs font-bold bg-purple-50 text-purple-700 border border-purple-200/60">
            {ctrl.sortedSupplierReturns.length} Retur
          </span>
        </h3>
        <p class="text-[11px] text-slate-500 font-medium">Pengembalian obat rusak atau near-ED ke PBF dan penerbitan nota kredit (CN)</p>
      </div>
    </div>
  {/snippet}

  {#snippet filters()}
    <div class="w-44 shrink-0">
      <Select
        value={ctrl.purchaseReturnStatusFilter}
        onchange={(val) => {
          ctrl.purchaseReturnStatusFilter = val as typeof ctrl.purchaseReturnStatusFilter;
          ctrl.purchaseReturnPage = 1;
        }}
        options={[
          { value: "ALL", label: "Semua Status" },
          { value: "QUARANTINED", label: "Karantina" },
          { value: "SENT_TO_SUPPLIER", label: "Dikirim ke PBF" },
          { value: "RESOLVED", label: "Selesai (CN)" }
        ]}
      />
    </div>
  {/snippet}

  {#snippet header()}
    <SortableTh
      key="returnNumber"
      label="Nomor"
      sortKey={ctrl.purchaseReturnSortKey}
      sortDirection={ctrl.purchaseReturnSortDirection}
      onsort={ctrl.handlePurchaseReturnSort}
    />
    <SortableTh
      key="invoiceRef"
      label="Faktur"
      sortKey={ctrl.purchaseReturnSortKey}
      sortDirection={ctrl.purchaseReturnSortDirection}
      onsort={ctrl.handlePurchaseReturnSort}
    />
    <SortableTh
      key="supplierName"
      label="Distributor"
      sortKey={ctrl.purchaseReturnSortKey}
      sortDirection={ctrl.purchaseReturnSortDirection}
      onsort={ctrl.handlePurchaseReturnSort}
    />
    <SortableTh
      key="productName"
      label="Produk"
      sortKey={ctrl.purchaseReturnSortKey}
      sortDirection={ctrl.purchaseReturnSortDirection}
      onsort={ctrl.handlePurchaseReturnSort}
    />
    <SortableTh
      key="reason"
      label="Alasan"
      sortKey={ctrl.purchaseReturnSortKey}
      sortDirection={ctrl.purchaseReturnSortDirection}
      onsort={ctrl.handlePurchaseReturnSort}
    />
    <SortableTh
      key="totalValue"
      label="Nilai"
      dataType="currency"
      align="right"
      sortKey={ctrl.purchaseReturnSortKey}
      sortDirection={ctrl.purchaseReturnSortDirection}
      onsort={ctrl.handlePurchaseReturnSort}
    />
    <SortableTh
      key="status"
      label="Status"
      align="center"
      sortKey={ctrl.purchaseReturnSortKey}
      sortDirection={ctrl.purchaseReturnSortDirection}
      onsort={ctrl.handlePurchaseReturnSort}
    />
    <th class="py-3 px-4 text-center">Aksi</th>
  {/snippet}

  {#snippet rows()}
    {#if ctrl.paginatedSupplierReturns.length === 0}
      <tr>
        <td colspan="8" class="text-center py-12 text-slate-400">
          <RotateCcw class="w-10 h-10 mx-auto mb-2 opacity-30" />
          <p class="font-medium text-sm">Belum ada klaim retur pembelian ke PBF</p>
          <p class="text-xs text-slate-400">Klaim barang rusak atau near-ED ke distributor dapat dicatat menggunakan tombol "Input Retur ke PBF".</p>
        </td>
      </tr>
    {:else}
      {#each ctrl.paginatedSupplierReturns as r}
        <tr class="hover:bg-blue-50/40 transition-colors">
          <td class="py-3.5 px-4 font-mono font-bold text-slate-900">
            {r.returnNumber}
            <div class="text-[10px] text-slate-400 font-normal">{r.date}</div>
            {#if (ctrl.selectedBranchId === "ALL" || ctrl.canSelectBranch) && r.branchName}
              <div class="text-[10px] text-brand-blue font-semibold truncate flex items-center gap-1 mt-0.5" title={r.branchName}>
                <Store class="w-3 h-3 flex-shrink-0" />
                <span>{r.branchName}</span>
              </div>
            {/if}
          </td>
          <td class="py-3.5 px-4 font-mono text-brand-blue font-semibold">
            {r.invoiceRef}
            {#if r.creditNoteNo}
              <div class="text-[10px] text-emerald-700 font-bold">CN: {r.creditNoteNo}</div>
            {/if}
          </td>
          <td class="py-3.5 px-4 font-bold text-slate-800">
            <div>{r.supplierName}</div>
            <div class="text-[10px] text-slate-600 font-medium flex items-center gap-1 mt-0.5">
              <User class="w-2.5 h-2.5 text-slate-400 flex-shrink-0" />
              <span>PIC: {r.pic || "Apoteker"}</span>
            </div>
          </td>
          <td class="py-3.5 px-4">
            <div class="font-bold text-slate-800">{r.productName} ({r.qty} {r.unit})</div>
            <div class="text-[10px] font-mono text-slate-500">Batch: {r.batchNo}</div>
          </td>
          <td class="py-3.5 px-4 text-slate-500 text-[11px] max-w-xs">{r.reason}</td>
          <td class="py-3.5 px-4 text-right">
            <div class="font-mono font-black text-brand-blue">{formatRupiah(r.totalValue)}</div>
            <div class="text-[10px] text-slate-400 font-semibold">
              {r.settlementType === "NOTA_KREDIT" ? "Potong Hutang (CN)" : "Tukar Batch Baru"}
            </div>
          </td>
          <td class="py-3.5 px-4 text-center">
            {#if r.status === "RESOLVED"}
              <Badge type="SUCCESS" label="SELESAI (CN)" />
            {:else if r.status === "SENT_TO_SUPPLIER"}
              <Badge type="WARNING" label="DIKIRIM KE PBF" />
            {:else}
              <Badge type="INFO" label="KARANTINA" />
            {/if}
          </td>
          <td class="py-3.5 px-4 text-center">
            <div class="flex items-center justify-center gap-1.5">
              {#if r.status !== "RESOLVED" && ctrl.canSupplierReturn}
                <button
                  type="button"
                  onclick={() => ctrl.openResolveSupplierReturn(r)}
                  class="px-2.5 py-1 rounded-lg bg-brand-blue-50 hover:bg-brand-blue-100 text-brand-blue-700 text-[11px] font-bold transition-colors"
                  title="Terima Nota Kredit / Penggantian Batch dari PBF"
                >
                  Terima CN
                </button>
              {/if}
              <button
                type="button"
                onclick={() => {
                  ctrl.selectedDetailType = "PEMBELIAN";
                  ctrl.selectedSupplierReturn = r;
                  ctrl.isDetailModalOpen = true;
                }}
                class="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-600 hover:text-brand-blue"
                title="Detail & Cetak Nota Retur PBF"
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
