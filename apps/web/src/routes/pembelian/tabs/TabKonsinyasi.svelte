<script lang="ts">
  import { Truck, CheckCircle2, Plus, Trash2 } from "lucide-svelte";
  import DataTable from "$lib/components/ui/DataTable.svelte";
  import SortableTh from "$lib/components/ui/SortableTh.svelte";
  import Badge from "$lib/components/ui/Badge.svelte";
  import { compareTableValues, type SortDirection, type SortState } from "$lib/components/ui/DataTable.types";
  import { formatRupiah } from "@apoteku/core";
  import type { ConsignmentRecord, ConsignmentSettlementRecord } from "../types";

  let {
    consignments = [],
    settlements = [],
    canReceiveInvoice = true,
    onOpenAddKsn,
    onOpenSettleKsn,
    onDeleteConsignment
  }: {
    consignments: ConsignmentRecord[];
    settlements: ConsignmentSettlementRecord[];
    canReceiveInvoice?: boolean;
    onOpenAddKsn: () => void;
    onOpenSettleKsn: (ksn: ConsignmentRecord) => void;
    onDeleteConsignment: (ksn: ConsignmentRecord) => void;
  } = $props();

  let ksnSubView = $state<"titipan" | "riwayat">("titipan");
  let ksnSearchQuery = $state("");
  let ksnPage = $state(1);
  let settlementPage = $state(1);
  const PAGE_SIZE = 25;

  let filteredConsignments = $derived(
    consignments.filter((c) => {
      const q = ksnSearchQuery.toLowerCase();
      return (
        c.receiptNumber.toLowerCase().includes(q) ||
        c.supplierName.toLowerCase().includes(q) ||
        c.productName.toLowerCase().includes(q) ||
        (c.batchNo || "").toLowerCase().includes(q)
      );
    })
  );

  let filteredSettlements = $derived(
    settlements.filter((s) => {
      const q = ksnSearchQuery.toLowerCase();
      return (
        s.settlementNumber.toLowerCase().includes(q) ||
        s.supplierName.toLowerCase().includes(q) ||
        s.items.some((it) => it.productName.toLowerCase().includes(q))
      );
    })
  );

  let ksnSortKey = $state<string>("date");
  let ksnSortDirection = $state<SortDirection>("desc");

  function handleKsnSort(state: SortState) {
    ksnSortKey = state.key;
    ksnSortDirection = state.direction;
    ksnPage = 1;
  }

  let sortedConsignments = $derived.by(() => {
    if (!ksnSortKey || !ksnSortDirection) return filteredConsignments;
    const copy = [...filteredConsignments];
    return copy.sort((a, b) => {
      let valA: any;
      let valB: any;
      let type: "string" | "number" | "date" = "string";

      switch (ksnSortKey) {
        case "receiptNumber":
          valA = a.receiptNumber;
          valB = b.receiptNumber;
          break;
        case "supplierName":
          valA = a.supplierName;
          valB = b.supplierName;
          break;
        case "productName":
          valA = a.productName;
          valB = b.productName;
          break;
        case "receivedQty":
          valA = Number(a.receivedQty || 0);
          valB = Number(b.receivedQty || 0);
          type = "number";
          break;
        case "soldQty":
          valA = Number(a.soldQty || 0);
          valB = Number(b.soldQty || 0);
          type = "number";
          break;
        case "remainingQty":
          valA = Number(a.remainingQty || 0);
          valB = Number(b.remainingQty || 0);
          type = "number";
          break;
        case "unitPrice":
          valA = Number(a.unitPrice || 0);
          valB = Number(b.unitPrice || 0);
          type = "number";
          break;
        case "unsettledAmount":
          valA = Number(a.unsettledAmount || 0);
          valB = Number(b.unsettledAmount || 0);
          type = "number";
          break;
        case "status":
          valA = a.status;
          valB = b.status;
          break;
        default:
          valA = (a as Record<string, any>)[ksnSortKey];
          valB = (b as Record<string, any>)[ksnSortKey];
      }
      return compareTableValues(valA, valB, ksnSortDirection, type);
    });
  });

  let ksnTotalPages = $derived(
    Math.max(1, Math.ceil(sortedConsignments.length / PAGE_SIZE))
  );
  let paginatedConsignments = $derived(
    sortedConsignments.slice((ksnPage - 1) * PAGE_SIZE, ksnPage * PAGE_SIZE)
  );

  let settlementSortKey = $state<string>("settlementDate");
  let settlementSortDirection = $state<SortDirection>("desc");

  function handleSettlementSort(state: SortState) {
    settlementSortKey = state.key;
    settlementSortDirection = state.direction;
    settlementPage = 1;
  }

  let sortedSettlements = $derived.by(() => {
    if (!settlementSortKey || !settlementSortDirection) return filteredSettlements;
    const copy = [...filteredSettlements];
    return copy.sort((a, b) => {
      let valA: any;
      let valB: any;
      let type: "string" | "number" | "date" = "string";

      switch (settlementSortKey) {
        case "settlementNumber":
          valA = a.settlementNumber;
          valB = b.settlementNumber;
          break;
        case "supplierName":
          valA = a.supplierName;
          valB = b.supplierName;
          break;
        case "settlementDate":
          valA = a.settlementDate;
          valB = b.settlementDate;
          type = "date";
          break;
        case "totalPaidAmount":
          valA = Number(a.totalPaidAmount || 0);
          valB = Number(b.totalPaidAmount || 0);
          type = "number";
          break;
        default:
          valA = (a as Record<string, any>)[settlementSortKey];
          valB = (b as Record<string, any>)[settlementSortKey];
      }
      return compareTableValues(valA, valB, settlementSortDirection, type);
    });
  });

  let settlementTotalPages = $derived(
    Math.max(1, Math.ceil(sortedSettlements.length / PAGE_SIZE))
  );
  let paginatedSettlements = $derived(
    sortedSettlements.slice((settlementPage - 1) * PAGE_SIZE, settlementPage * PAGE_SIZE)
  );
</script>

<div class="flex flex-wrap items-center justify-between gap-2 mb-3">
  <div class="inline-flex rounded-xl bg-slate-100 p-1 text-xs font-bold">
    <button
      type="button"
      onclick={() => (ksnSubView = "titipan")}
      class="px-3 py-1.5 rounded-lg transition-all {ksnSubView === 'titipan' ? 'bg-white text-brand-blue-700 shadow-2xs' : 'text-slate-500 hover:text-slate-700'}"
    >
      Daftar Titipan Barang ({filteredConsignments.length})
    </button>
    <button
      type="button"
      onclick={() => (ksnSubView = "riwayat")}
      class="px-3 py-1.5 rounded-lg transition-all {ksnSubView === 'riwayat' ? 'bg-white text-brand-blue-700 shadow-2xs' : 'text-slate-500 hover:text-slate-700'}"
    >
      Riwayat Setoran & Retur ({filteredSettlements.length})
    </button>
  </div>
  <div class="text-[11px] text-slate-500 font-medium">
    Penjualan POS pada batch konsinyasi (<span class="font-mono font-bold text-purple-700">KSN-*</span>) otomatis terhitung riil untuk setor bagi hasil.
  </div>
</div>

{#if ksnSubView === "titipan"}
  <DataTable
    title="Manajemen Konsinyasi (Titipan)"
    subtitle="Pencatatan barang titipan vendor, kalkulasi penjualan POS, dan sisa stok fisik"
    searchPlaceholder="Cari nomor tanda terima, batch, vendor konsinyor, atau produk..."
    bind:searchValue={ksnSearchQuery}
    totalCount={sortedConsignments.length}
    currentPage={ksnPage}
    totalPages={ksnTotalPages}
    pageSize={PAGE_SIZE}
    onPageChange={(p) => (ksnPage = p)}
    emptyText="Belum ada titipan barang konsinyasi aktif."
    emptyIcon={Truck}
  >
    {#snippet titleContent()}
      <div class="flex items-center gap-2.5">
        <div class="w-9 h-9 rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center font-bold">
          <Truck class="w-5 h-5" />
        </div>
        <div>
          <h3 class="text-sm sm:text-base font-bold text-slate-900 tracking-tight flex items-center gap-2">
            <span>Manajemen Konsinyasi (Titipan)</span>
            <span class="px-2 py-0.5 rounded-full text-xs font-bold bg-purple-50 text-purple-700 border border-purple-200/60">
              {sortedConsignments.length} Batch Titipan
            </span>
          </h3>
          <p class="text-[11px] text-slate-500 font-medium">Pencatatan barang titipan vendor, kalkulasi penjualan POS, dan sisa stok fisik</p>
        </div>
      </div>
    {/snippet}

    {#snippet actions()}
      {#if canReceiveInvoice}
        <button
          type="button"
          onclick={onOpenAddKsn}
          class="px-3 py-1.5 rounded-xl bg-brand-blue-700 hover:bg-brand-blue-800 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-xs shrink-0"
        >
          <Plus class="w-3.5 h-3.5" />
          <span>Terima Titipan Baru</span>
        </button>
      {/if}
    {/snippet}

    {#snippet header()}
      <SortableTh key="receiptNumber" label="Nomor & Batch" sortKey={ksnSortKey} sortDirection={ksnSortDirection} onsort={handleKsnSort} />
      <SortableTh key="supplierName" label="Vendor" sortKey={ksnSortKey} sortDirection={ksnSortDirection} onsort={handleKsnSort} />
      <SortableTh key="productName" label="Produk" sortKey={ksnSortKey} sortDirection={ksnSortDirection} onsort={handleKsnSort} />
      <SortableTh key="receivedQty" label="Titip" align="center" dataType="number" sortKey={ksnSortKey} sortDirection={ksnSortDirection} onsort={handleKsnSort} />
      <SortableTh key="soldQty" label="Laku" align="center" dataType="number" sortKey={ksnSortKey} sortDirection={ksnSortDirection} onsort={handleKsnSort} />
      <SortableTh key="remainingQty" label="Sisa" align="center" dataType="number" sortKey={ksnSortKey} sortDirection={ksnSortDirection} onsort={handleKsnSort} />
      <SortableTh key="unitPrice" label="Setor" align="right" dataType="currency" sortKey={ksnSortKey} sortDirection={ksnSortDirection} onsort={handleKsnSort} />
      <SortableTh key="unsettledAmount" label="Belum" align="right" dataType="currency" sortKey={ksnSortKey} sortDirection={ksnSortDirection} onsort={handleKsnSort} />
      <SortableTh key="status" label="Status" align="center" sortKey={ksnSortKey} sortDirection={ksnSortDirection} onsort={handleKsnSort} />
      <th class="py-3 px-4 text-center">Aksi</th>
    {/snippet}

    {#snippet rows()}
      {#if paginatedConsignments.length === 0}
        <tr>
          <td colspan="10" class="py-12 text-center text-xs text-slate-400">
            <div class="flex flex-col items-center justify-center gap-2">
              <Truck class="w-8 h-8 text-slate-300" />
              <span>Belum ada titipan barang konsinyasi aktif.</span>
            </div>
          </td>
        </tr>
      {:else}
        {#each paginatedConsignments as ksn}
          {@const canSettle = (ksn.unsettledSoldQty ?? 0) > 0 || ksn.remainingQty > 0}
          {@const canDelete = ksn.soldQty === 0 && (ksn.settledQty ?? 0) === 0 && (ksn.returnedQty ?? 0) === 0}
          <tr class="hover:bg-blue-50/40 transition-colors">
            <td class="py-3.5 px-4 font-mono font-bold text-slate-900 min-w-[160px]">
              {ksn.receiptNumber}
              <div class="text-[10px] text-slate-400 font-normal">{ksn.date} • Batch: {ksn.batchNo || "-"}</div>
              {#if ksn.poNumber}
                <div class="text-[10px] text-purple-600 font-sans font-semibold">Ref: {ksn.poNumber}</div>
              {/if}
            </td>
            <td class="py-3.5 px-4 font-bold text-slate-800">
              {ksn.supplierName}
              <div class="text-[10px] text-slate-400 font-normal">{ksn.branchName || "Pusat"}</div>
            </td>
            <td class="py-3.5 px-4 font-semibold text-slate-900 min-w-[140px]">
              {ksn.productName}
              <div class="text-[10px] text-slate-400 font-normal">
                ED: {ksn.expiredDate || "-"} • Satuan Dasar: {ksn.baseUnit || "PCS"}
              </div>
            </td>
            <td class="py-3.5 px-4 text-center font-bold text-slate-700 font-mono">
              {ksn.receivedQty}
              <div class="text-[10px] text-slate-400 font-normal">{ksn.baseUnit || "PCS"}</div>
            </td>
            <td class="py-3.5 px-4 text-center font-mono">
              <span class="font-black text-emerald-600">{ksn.soldQty}</span>
              {#if (ksn.settledQty ?? 0) > 0}
                <div class="text-[10px] text-slate-400">Disetor: {ksn.settledQty}</div>
              {/if}
            </td>
            <td class="py-3.5 px-4 text-center font-mono">
              <span class="font-bold text-amber-600">{ksn.remainingQty}</span>
              <div class="text-[10px] text-slate-400 font-normal">{ksn.baseUnit || "PCS"}</div>
              {#if (ksn.returnedQty ?? 0) > 0}
                <div class="text-[10px] text-slate-400">Retur: {ksn.returnedQty}</div>
              {/if}
            </td>
            <td class="py-3.5 px-4 text-right font-mono text-slate-600">
              {formatRupiah(ksn.unitPrice)}
              <div class="text-[10px] text-slate-400">Jual: {formatRupiah(ksn.sellingPrice)}</div>
            </td>
            <td class="py-3.5 px-4 text-right font-mono font-black {ksn.unsettledAmount > 0 ? 'text-brand-blue' : 'text-slate-400'}">
              {formatRupiah(ksn.unsettledAmount)}
              {#if (ksn.totalPaidAmount ?? 0) > 0}
                <div class="text-[10px] text-emerald-600 font-normal">Terbayar: {formatRupiah(ksn.totalPaidAmount || 0)}</div>
              {/if}
            </td>
            <td class="py-3.5 px-4 text-center">
              {#if ksn.status === "SETTLED"}
                <Badge type="SUCCESS" label="LUNAS SELESAI" />
              {:else if ksn.status === "READY_TO_SETTLE"}
                <Badge type="WARNING" label="SIAP SETOR" />
              {:else}
                <Badge type="INFO" label="DITITIP" />
              {/if}
            </td>
            <td class="py-3.5 px-4 text-center max-w-[100px]">
              <div class="flex items-center justify-center gap-1.5">
                {#if canSettle && ksn.status !== "SETTLED"}
                  <button
                    type="button"
                    onclick={() => onOpenSettleKsn(ksn)}
                    class="px-2.5 py-1 rounded-lg font-bold text-[11px] transition-colors {ksn.unsettledAmount > 0 ? 'bg-emerald-600 hover:bg-emerald-700 text-white' : 'bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200'}"
                  >
                    {ksn.unsettledAmount > 0 ? "Setor" : "Retur"}
                  </button>
                {:else}
                  <span class="text-emerald-600 font-bold text-[11px] inline-flex items-center gap-1">
                    <CheckCircle2 class="w-3.5 h-3.5" /> Selesai
                  </span>
                {/if}
                {#if canDelete}
                  <button
                    type="button"
                    onclick={() => onDeleteConsignment(ksn)}
                    class="p-1.5 rounded-lg border border-slate-200 hover:bg-red-50 text-slate-400 hover:text-brand-red-600 transition-colors"
                    title="Batalkan / Hapus Penerimaan Konsinyasi"
                  >
                    <Trash2 class="w-3.5 h-3.5" />
                  </button>
                {/if}
              </div>
            </td>
          </tr>
        {/each}
      {/if}
    {/snippet}
  </DataTable>
{:else}
  <DataTable
    title="Riwayat Setoran Bagi Hasil & Retur Konsinyasi"
    subtitle="Bukti kas keluar pembayaran bagi hasil titipan dan pengembalian barang sisa"
    searchPlaceholder="Cari nomor bukti setor, vendor konsinyor, atau produk..."
    bind:searchValue={ksnSearchQuery}
    totalCount={sortedSettlements.length}
    currentPage={settlementPage}
    totalPages={settlementTotalPages}
    pageSize={PAGE_SIZE}
    onPageChange={(p) => (settlementPage = p)}
    emptyText="Belum ada riwayat setoran bagi hasil maupun retur konsinyasi."
    emptyIcon={CheckCircle2}
  >
    {#snippet titleContent()}
      <div class="flex items-center gap-2.5">
        <div class="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center font-bold">
          <CheckCircle2 class="w-5 h-5" />
        </div>
        <div>
          <h3 class="text-sm sm:text-base font-bold text-slate-900 tracking-tight flex items-center gap-2">
            <span>Riwayat Setoran Bagi Hasil & Retur Konsinyasi</span>
            <span class="px-2 py-0.5 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200/60">
              {sortedSettlements.length} Bukti Setoran
            </span>
          </h3>
          <p class="text-[11px] text-slate-500 font-medium">Bukti kas keluar pembayaran bagi hasil titipan dan pengembalian barang sisa</p>
        </div>
      </div>
    {/snippet}

    {#snippet header()}
      <SortableTh key="settlementNumber" label="No. Setoran" sortKey={settlementSortKey} sortDirection={settlementSortDirection} onsort={handleSettlementSort} />
      <SortableTh key="supplierName" label="Vendor Konsinyor" sortKey={settlementSortKey} sortDirection={settlementSortDirection} onsort={handleSettlementSort} />
      <th class="py-3 px-4">Rincian Item</th>
      <th class="py-3 px-4 text-center">Qty Laku</th>
      <th class="py-3 px-4 text-center">Qty Retur</th>
      <th class="py-3 px-4">Metode / Akun</th>
      <SortableTh key="totalPaidAmount" label="Total Disetor" dataType="currency" align="right" sortKey={settlementSortKey} sortDirection={settlementSortDirection} onsort={handleSettlementSort} />
    {/snippet}

    {#snippet rows()}
      {#if paginatedSettlements.length === 0}
        <tr>
          <td colspan="7" class="py-12 text-center text-xs text-slate-400">
            <div class="flex flex-col items-center justify-center gap-2">
              <CheckCircle2 class="w-8 h-8 text-slate-300" />
              <span>Belum ada riwayat setoran bagi hasil maupun retur konsinyasi.</span>
            </div>
          </td>
        </tr>
      {:else}
        {#each paginatedSettlements as stl}
          {@const totalSold = stl.items.reduce((a, b) => a + b.soldQty, 0)}
          {@const totalRet = stl.items.reduce((a, b) => a + b.returnedQty, 0)}
          <tr class="hover:bg-blue-50/40 transition-colors">
            <td class="py-3.5 px-4 font-mono font-bold text-slate-900">
              {stl.settlementNumber}
              <div class="text-[10px] text-slate-400 font-normal">{stl.settlementDate}</div>
            </td>
            <td class="py-3.5 px-4 font-bold text-slate-800">
              {stl.supplierName}
              <div class="text-[10px] text-slate-400 font-normal">{stl.branchName}</div>
            </td>
            <td class="py-3.5 px-4 text-slate-700">
              {#each stl.items as it}
                <div class="font-semibold text-xs">{it.productName}</div>
                <div class="text-[10px] text-slate-400 font-mono">Batch: {it.batchNo} • {formatRupiah(it.unitCost)}/{it.baseUnit}</div>
              {/each}
            </td>
            <td class="py-3.5 px-4 text-center font-mono font-bold text-emerald-700">{totalSold}</td>
            <td class="py-3.5 px-4 text-center font-mono font-bold text-amber-600">{totalRet}</td>
            <td class="py-3.5 px-4 font-mono text-[11px] text-slate-600">{stl.paymentMethod}</td>
            <td class="py-3.5 px-4 text-right font-mono font-black text-brand-blue">
              {formatRupiah(stl.totalPaidAmount)}
            </td>
          </tr>
        {/each}
      {/if}
    {/snippet}
  </DataTable>
{/if}
