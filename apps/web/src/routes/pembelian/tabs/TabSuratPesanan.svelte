<script lang="ts">
  import { FileText, Printer, ArrowRightLeft, Truck } from "lucide-svelte";
  import DataTable from "$lib/components/ui/DataTable.svelte";
  import SortableTh from "$lib/components/ui/SortableTh.svelte";
  import { compareTableValues, type SortDirection, type SortState } from "$lib/components/ui/DataTable.types";
  import { formatRupiah } from "@apoteku/core";
  import type { PurchaseOrderRecord } from "../types";

  let {
    purchaseOrders = [],
    canReceiveInvoice = true,
    onReceiveSp,
    onReceiveKsn,
    onPrintSp
  }: {
    purchaseOrders: PurchaseOrderRecord[];
    canReceiveInvoice?: boolean;
    onReceiveSp: (sp: PurchaseOrderRecord) => void;
    onReceiveKsn: (sp: PurchaseOrderRecord) => void;
    onPrintSp: (sp: PurchaseOrderRecord) => void;
  } = $props();

  const PAGE_SIZE = 25;
  let spSearchQuery = $state("");
  let spPage = $state(1);
  let spSortKey = $state<string>("orderDate");
  let spSortDirection = $state<SortDirection>("desc");

  let filteredPurchaseOrders = $derived(
    purchaseOrders.filter((sp) => {
      const q = spSearchQuery.toLowerCase();
      return (
        sp.orderNumber.toLowerCase().includes(q) ||
        sp.supplierName.toLowerCase().includes(q) ||
        sp.orderType.toLowerCase().includes(q) ||
        (sp.branchName && sp.branchName.toLowerCase().includes(q))
      );
    })
  );

  function handleSpSort(state: SortState) {
    spSortKey = state.key;
    spSortDirection = state.direction;
    spPage = 1;
  }

  let sortedPurchaseOrders = $derived.by(() => {
    if (!spSortKey || !spSortDirection) return filteredPurchaseOrders;
    const copy = [...filteredPurchaseOrders];
    return copy.sort((a, b) => {
      let valA: any;
      let valB: any;
      let type: "string" | "number" | "date" = "string";

      switch (spSortKey) {
        case "orderNumber":
          valA = a.orderNumber;
          valB = b.orderNumber;
          break;
        case "orderType":
          valA = a.orderType;
          valB = b.orderType;
          break;
        case "supplierName":
          valA = a.supplierName;
          valB = b.supplierName;
          break;
        case "branchName":
          valA = a.branchName || "";
          valB = b.branchName || "";
          break;
        case "pharmacistName":
          valA = a.pharmacistName;
          valB = b.pharmacistName;
          break;
        case "totalItems":
          valA = Number(a.totalItems || (a.items?.length ?? 0));
          valB = Number(b.totalItems || (b.items?.length ?? 0));
          type = "number";
          break;
        case "estimatedAmount":
          valA = Number(a.estimatedAmount || 0);
          valB = Number(b.estimatedAmount || 0);
          type = "number";
          break;
        case "status":
          valA = a.status;
          valB = b.status;
          break;
        default:
          valA = (a as Record<string, any>)[spSortKey];
          valB = (b as Record<string, any>)[spSortKey];
      }
      return compareTableValues(valA, valB, spSortDirection, type);
    });
  });

  let spTotalPages = $derived(
    Math.max(1, Math.ceil(sortedPurchaseOrders.length / PAGE_SIZE))
  );

  let paginatedPurchaseOrders = $derived(
    sortedPurchaseOrders.slice((spPage - 1) * PAGE_SIZE, spPage * PAGE_SIZE)
  );
</script>

<DataTable
  title="Daftar Surat Pesanan (SP)"
  subtitle="Dokumen kendali pemesanan obat resmi ke distributor farmasi (PBF) sesuai standar regulasi BPOM"
  searchPlaceholder="Cari nomor SP, nama distributor, atau jenis SP..."
  bind:searchValue={spSearchQuery}
  totalCount={sortedPurchaseOrders.length}
  currentPage={spPage}
  totalPages={spTotalPages}
  pageSize={PAGE_SIZE}
  onPageChange={(p) => (spPage = p)}
  emptyText="Belum ada Surat Pesanan yang diterbitkan."
  emptyIcon={FileText}
>
  {#snippet titleContent()}
    <div class="flex items-center gap-2.5">
      <div class="w-9 h-9 rounded-xl bg-blue-50 text-brand-blue flex items-center justify-center font-bold">
        <FileText class="w-5 h-5" />
      </div>
      <div>
        <h3 class="text-sm sm:text-base font-bold text-slate-900 tracking-tight flex items-center gap-2">
          <span>Daftar Surat Pesanan (SP) Resmi</span>
          <span class="px-2 py-0.5 rounded-full text-xs font-bold bg-blue-50 text-brand-blue border border-blue-200/60">
            {sortedPurchaseOrders.length} Dokumen SP
          </span>
        </h3>
        <p class="text-[11px] text-slate-500 font-medium">Dokumen kendali pemesanan obat resmi ke PBF sesuai regulasi BPOM</p>
      </div>
    </div>
  {/snippet}

  {#snippet header()}
    <SortableTh key="orderNumber" label="Nomor" sortKey={spSortKey} sortDirection={spSortDirection} onsort={handleSpSort} />
    <SortableTh key="orderType" label="Jenis" sortKey={spSortKey} sortDirection={spSortDirection} onsort={handleSpSort} />
    <SortableTh key="supplierName" label="Distributor" sortKey={spSortKey} sortDirection={spSortDirection} onsort={handleSpSort} />
    <SortableTh key="branchName" label="Cabang Apotek" sortKey={spSortKey} sortDirection={spSortDirection} onsort={handleSpSort} />
    <SortableTh key="totalItems" label="Item" align="center" dataType="number" sortKey={spSortKey} sortDirection={spSortDirection} onsort={handleSpSort} />
    <SortableTh key="estimatedAmount" label="Nilai" align="right" dataType="currency" sortKey={spSortKey} sortDirection={spSortDirection} onsort={handleSpSort} />
    <SortableTh key="status" label="Status" align="center" sortKey={spSortKey} sortDirection={spSortDirection} onsort={handleSpSort} />
    <th class="py-3 px-4 text-center">Aksi</th>
  {/snippet}

  {#snippet rows()}
    {#if paginatedPurchaseOrders.length === 0}
      <tr>
        <td colspan="8" class="py-12 text-center text-xs text-slate-400">
          <div class="flex flex-col items-center justify-center gap-2">
            <FileText class="w-8 h-8 text-slate-300" />
            <span>Tidak ada Surat Pesanan yang cocok dengan kriteria pencarian.</span>
          </div>
        </td>
      </tr>
    {:else}
      {#each paginatedPurchaseOrders as sp}
        <tr class="hover:bg-blue-50/40 transition-colors">
          <td class="py-3.5 px-4 font-mono font-bold text-slate-900">
            {sp.orderNumber}
            <div class="text-[10px] text-slate-400 font-sans font-normal">{sp.orderDate}</div>
          </td>
          <td class="py-3.5 px-4">
            <span class="px-2 py-0.5 rounded-full text-[10px] font-bold {sp.orderType === 'PSIKOTROPIKA' ? 'bg-rose-100 text-rose-800' : sp.orderType === 'PREKURSOR' ? 'bg-amber-100 text-amber-800' : sp.orderType === 'OOT' ? 'bg-purple-100 text-purple-800' : 'bg-blue-100 text-brand-blue'}">
              {sp.orderType}
            </span>
          </td>
          <td class="py-3.5 px-4 font-bold text-slate-800">{sp.supplierName}</td>
          <td class="py-3.5 px-4">
            <div class="font-semibold text-slate-700 text-xs">{sp.branchName || "Apotek Hafidz Farma"}</div>
            <div class="text-[10px] text-slate-400">APA: {sp.pharmacistName}</div>
          </td>
          <td class="py-3.5 px-4 text-center font-bold text-slate-800">{sp.totalItems} Obat</td>
          <td class="py-3.5 px-4 text-right font-mono font-bold text-slate-800">
            {formatRupiah(sp.estimatedAmount)}
          </td>
          <td class="py-3.5 px-4 text-center">
            <span class="px-2 py-0.5 rounded-full text-[10px] font-bold {sp.status === 'RECEIVED' ? 'bg-emerald-100 text-emerald-700' : sp.status === 'SENT' ? 'bg-sky-100 text-sky-700' : 'bg-slate-100 text-slate-600'}">
              {sp.status}
            </span>
          </td>
          <td class="py-3.5 px-4 text-center">
            <div class="flex items-end justify-end gap-1.5">
              {#if sp.status !== "RECEIVED" && canReceiveInvoice}
                {#if sp.orderType === "KONSINYASI"}
                  <button
                    type="button"
                    onclick={() => onReceiveKsn(sp)}
                    class="px-2.5 py-1 rounded-lg bg-purple-600 hover:bg-purple-700 text-white text-[11px] font-bold transition-colors inline-flex items-center gap-1 cursor-pointer"
                    title="Terima barang titipan konsinyasi berdasarkan SP ini"
                  >
                    <Truck class="w-3 h-3" />
                    <span>Terima Titipan</span>
                  </button>
                {:else}
                  <button
                    type="button"
                    onclick={() => onReceiveSp(sp)}
                    class="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold transition-colors inline-flex items-center gap-1 cursor-pointer"
                    title="Konversi SP menjadi Faktur Penerimaan PBF"
                  >
                    <ArrowRightLeft class="w-3 h-3" />
                    <span>Terima Faktur</span>
                  </button>
                {/if}
              {/if}
              <button
                type="button"
                onclick={() => onPrintSp(sp)}
                class="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-600 hover:text-brand-blue cursor-pointer"
                title="Cetak Dokumen SP Resmi BPOM"
              >
                <Printer class="w-4 h-4" />
              </button>
            </div>
          </td>
        </tr>
      {/each}
    {/if}
  {/snippet}
</DataTable>
