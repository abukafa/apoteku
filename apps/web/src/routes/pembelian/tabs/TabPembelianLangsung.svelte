<script lang="ts">
  import { Banknote, Building2, Eye, Landmark, Plus, Trash2, Wallet } from "lucide-svelte";
  import DataTable from "$lib/components/ui/DataTable.svelte";
  import SortableTh from "$lib/components/ui/SortableTh.svelte";
  import Select from "$lib/components/ui/Select.svelte";
  import Badge from "$lib/components/ui/Badge.svelte";
  import { compareTableValues, type SortDirection, type SortState } from "$lib/components/ui/DataTable.types";
  import { formatRupiah } from "@apoteku/core";
  import type { PurchaseInvoiceRecord } from "../types";

  let {
    purchases = [],
    canReceiveInvoice = false,
    onOpenAddDirect,
    onViewDetail,
    onDeletePurchase
  }: {
    purchases: PurchaseInvoiceRecord[];
    canReceiveInvoice?: boolean;
    onOpenAddDirect: () => void;
    onViewDetail: (inv: PurchaseInvoiceRecord) => void;
    onDeletePurchase: (inv: PurchaseInvoiceRecord) => void;
  } = $props();

  const PAGE_SIZE = 25;
  let searchQuery = $state("");
  let accountFilter = $state<"ALL" | "KAS_LACI" | "KAS_BRANKAS" | "BANK_TRANSFER">("ALL");
  let currentPage = $state(1);
  let sortKey = $state<string>("invoiceDate");
  let sortDirection = $state<SortDirection>("desc");

  function getAccountMeta(account?: string) {
    const upper = String(account || "KAS_LACI").toUpperCase();
    if (upper === "KAS_BRANKAS") {
      return { label: "Kas Brankas", badgeType: "WARNING" as const, icon: Wallet };
    }
    if (upper === "BANK_TRANSFER") {
      return { label: "Transfer Bank", badgeType: "INFO" as const, icon: Landmark };
    }
    return { label: "Kas Laci Kasir", badgeType: "SUCCESS" as const, icon: Banknote };
  }

  let filteredPurchases = $derived(
    purchases.filter((inv) => {
      const acc = String(inv.paymentAccount || "KAS_LACI").toUpperCase();
      const matchAcc = accountFilter === "ALL" || acc === accountFilter;
      const q = searchQuery.trim().toLowerCase();
      const matchSearch =
        !q ||
        inv.invoiceNumber.toLowerCase().includes(q) ||
        inv.supplierName.toLowerCase().includes(q) ||
        (inv.notes || "").toLowerCase().includes(q);
      return matchAcc && matchSearch;
    })
  );

  function handleSort(state: SortState) {
    sortKey = state.key;
    sortDirection = state.direction;
    currentPage = 1;
  }

  let sortedPurchases = $derived.by(() => {
    if (!sortKey || !sortDirection) return filteredPurchases;
    return [...filteredPurchases].sort((a, b) => {
      let valA: any;
      let valB: any;
      let type: "string" | "number" | "date" = "string";
      switch (sortKey) {
        case "invoiceNumber":
          valA = a.invoiceNumber;
          valB = b.invoiceNumber;
          break;
        case "supplierName":
          valA = a.supplierName;
          valB = b.supplierName;
          break;
        case "invoiceDate":
          valA = a.invoiceDate;
          valB = b.invoiceDate;
          type = "date";
          break;
        case "paymentAccount":
          valA = a.paymentAccount || "KAS_LACI";
          valB = b.paymentAccount || "KAS_LACI";
          break;
        case "totalAmount":
          valA = Number(a.totalAmount || 0);
          valB = Number(b.totalAmount || 0);
          type = "number";
          break;
        default:
          valA = (a as Record<string, any>)[sortKey];
          valB = (b as Record<string, any>)[sortKey];
      }
      return compareTableValues(valA, valB, sortDirection, type);
    });
  });

  let totalPages = $derived(Math.max(1, Math.ceil(sortedPurchases.length / PAGE_SIZE)));
  let paginatedPurchases = $derived(
    sortedPurchases.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE)
  );
  let totalFilteredAmount = $derived(
    filteredPurchases.reduce((sum, inv) => sum + Number(inv.totalAmount || 0), 0)
  );
</script>

<DataTable
  title="Daftar Pembelian Langsung (Tunai / Transfer)"
  subtitle="Pembelian barang langsung tanpa tempo hutang — otomatis lunas dan tercatat di Arus Kas"
  searchPlaceholder="Cari nomor nota, nama toko / apotek, atau catatan..."
  bind:searchValue={searchQuery}
  totalCount={sortedPurchases.length}
  {currentPage}
  {totalPages}
  pageSize={PAGE_SIZE}
  onPageChange={(p) => (currentPage = p)}
  emptyText="Belum ada transaksi pembelian langsung yang sesuai dengan filter."
  emptyIcon={Banknote}
>
  {#snippet titleContent()}
    <div class="flex items-center gap-2.5">
      <div class="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center font-bold">
        <Banknote class="w-5 h-5" />
      </div>
      <div>
        <h3 class="text-sm sm:text-base font-bold text-slate-900 tracking-tight flex items-center gap-2">
          <span>Pembelian Langsung (Lunas)</span>
          <span class="px-2 py-0.5 rounded-full text-[11px] font-mono bg-emerald-50 text-emerald-700 border border-emerald-200">
            {formatRupiah(totalFilteredAmount)}
          </span>
        </h3>
        <p class="text-[11px] text-slate-500">
          Belanja CITO / tunai / transfer tanpa tempo — langsung menambah stok &amp; memotong kas
        </p>
      </div>
    </div>
  {/snippet}

  {#snippet filters()}
    <div class="flex items-center gap-2 flex-wrap">
      <div class="w-48">
        <Select
          value={accountFilter}
          onchange={(val) => {
            accountFilter = val;
            currentPage = 1;
          }}
          size="sm"
          options={[
            { value: "ALL", label: "Semua Sumber Dana" },
            { value: "KAS_LACI", label: "Tunai — Kas Laci Kasir" },
            { value: "KAS_BRANKAS", label: "Tunai — Kas Brankas" },
            { value: "BANK_TRANSFER", label: "Transfer Bank" }
          ]}
        />
      </div>
      {#if canReceiveInvoice}
        <button
          type="button"
          onclick={onOpenAddDirect}
          class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-colors shadow-xs cursor-pointer"
        >
          <Plus class="w-3.5 h-3.5" />
          <span>Input Pembelian Langsung</span>
        </button>
      {/if}
    </div>
  {/snippet}

  {#snippet header()}
    <SortableTh key="invoiceNumber" label="No. Nota & Tgl" {sortKey} {sortDirection} onsort={handleSort} />
    <SortableTh key="supplierName" label="Toko / Sumber Pembelian" {sortKey} {sortDirection} onsort={handleSort} />
    <th class="py-3 px-4 text-left font-bold text-slate-600">Cabang &amp; Petugas</th>
    <SortableTh key="paymentAccount" label="Sumber Dana" align="center" {sortKey} {sortDirection} onsort={handleSort} />
    <SortableTh key="totalAmount" label="Total Bayar" dataType="currency" align="right" {sortKey} {sortDirection} onsort={handleSort} />
    <th class="py-3 px-4 text-center font-bold text-slate-600">Aksi</th>
  {/snippet}

  {#snippet rows()}
    {#if paginatedPurchases.length === 0}
      <tr>
        <td colspan="6" class="py-12 text-center text-xs text-slate-400">
          <div class="flex flex-col items-center justify-center gap-2">
            <Banknote class="w-8 h-8 text-slate-300" />
            <span>Belum ada transaksi pembelian langsung yang sesuai dengan filter.</span>
          </div>
        </td>
      </tr>
    {:else}
      {#each paginatedPurchases as inv (inv.id)}
        {@const acc = getAccountMeta(inv.paymentAccount)}
        <tr class="hover:bg-slate-50/70 transition-colors">
          <td class="py-3 px-4">
            <div class="font-mono font-bold text-emerald-700 text-xs">{inv.invoiceNumber}</div>
            <div class="text-[11px] text-slate-500 font-mono mt-0.5">
              {inv.invoiceDate} • {inv.itemsCount} item
            </div>
          </td>
          <td class="py-3 px-4">
            <div class="font-bold text-slate-900 text-xs">{inv.supplierName}</div>
            {#if inv.notes && inv.notes !== "Pembelian Langsung (Lunas)"}
              <div class="text-[11px] text-slate-500 truncate max-w-xs">{inv.notes}</div>
            {/if}
          </td>
          <td class="py-3 px-4">
            <div class="text-xs font-semibold text-slate-700 flex items-center gap-1">
              <Building2 class="w-3.5 h-3.5 text-slate-400" />
              <span>{inv.branchName}</span>
            </div>
            <div class="text-[10px] text-slate-500 mt-0.5">{inv.receivedByName || "Petugas Gudang"}</div>
          </td>
          <td class="py-3 px-4 text-center">
            <Badge type={acc.badgeType} label={acc.label} />
          </td>
          <td class="py-3 px-4 text-right">
            <div class="font-mono font-bold text-slate-900 text-xs">{formatRupiah(inv.totalAmount)}</div>
            <div class="text-[10px] font-bold text-emerald-600">Lunas</div>
          </td>
          <td class="py-3 px-4">
            <div class="flex items-center justify-center gap-1.5">
              <button
                type="button"
                onclick={() => onViewDetail(inv)}
                class="p-1.5 rounded-lg bg-slate-100 hover:bg-brand-blue hover:text-white text-slate-600 transition-colors cursor-pointer"
                title="Lihat Detail Nota"
              >
                <Eye class="w-3.5 h-3.5" />
              </button>
              {#if canReceiveInvoice}
                <button
                  type="button"
                  onclick={() => onDeletePurchase(inv)}
                  class="p-1.5 rounded-lg bg-red-50 hover:bg-red-600 hover:text-white text-red-600 transition-colors cursor-pointer"
                  title="Batalkan / Void Pembelian Langsung"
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
