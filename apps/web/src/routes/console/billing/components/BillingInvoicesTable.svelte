<script lang="ts">
  import { Printer, QrCode } from "lucide-svelte";
  import {
    formatRupiah,
    getInvoiceAgingBadgeMeta,
    resolveInvoiceBreakdown
  } from "@apoteku/core";
  import DataTable from "$lib/components/ui/DataTable.svelte";
  import SortableTh from "$lib/components/ui/SortableTh.svelte";
  import Select from "$lib/components/ui/Select.svelte";
  import type { SortDirection, SortState } from "$lib/components/ui/DataTable.types";
  import { applyTableSort, paginateSlice } from "../../utils/tableHelpers";
  import { printSaasInvoice } from "../../utils/printInvoice";

  interface Props {
    invoices: any[];
    isLoading: boolean;
    isSuperAdmin: boolean;
    busyId: string | null;
    search: string;
    statusFilter: string;
    onSearchOrFilterChange: () => void;
    onOpenQris: (inv: any) => void;
    onVerify: (invoiceId: string) => void;
  }

  let {
    invoices,
    isLoading,
    isSuperAdmin,
    busyId,
    search = $bindable(""),
    statusFilter = $bindable("ALL"),
    onSearchOrFilterChange,
    onOpenQris,
    onVerify
  }: Props = $props();

  const statusFilterOptions = [
    { value: "ALL", label: "Semua Status" },
    { value: "PENDING_VERIFICATION", label: "Verifikasi QRIS" },
    { value: "UNPAID", label: "Belum Dibayar" },
    { value: "PAID", label: "Lunas (PAID)" }
  ];

  let sortKey = $state("");
  let sortDir = $state<SortDirection>(null);
  let page = $state(1);
  let pageSize = $state(10);

  const sortedInvoices = $derived(
    applyTableSort(
      invoices,
      sortKey,
      sortDir,
      (inv, key) => {
        if (key === "createdAt") return inv.createdAt;
        if (key === "tenantName") return inv.tenantName;
        if (key === "amount") return Number(inv.amount || 0);
        if (key === "status") return inv.status;
        return inv.invoiceNo;
      },
      (key) => (key === "amount" ? "currency" : key === "createdAt" ? "date" : "string")
    )
  );
  const pagedInvoices = $derived(paginateSlice(sortedInvoices, page, pageSize));

  function handleSort(s: SortState) {
    sortKey = s.key;
    sortDir = s.direction;
    page = 1;
  }
</script>

<DataTable
  title="Daftar Tagihan & Invoice"
  showSearch={true}
  searchPlaceholder="Cari nomor invoice atau nama apotek..."
  bind:searchValue={search}
  onSearchChange={() => {
    page = 1;
    onSearchOrFilterChange();
  }}
  {isLoading}
  totalCount={sortedInvoices.length}
  currentPage={pagedInvoices.safePage}
  totalPages={pagedInvoices.totalPages}
  {pageSize}
  pageSizeOptions={[10, 25, 50]}
  onPageChange={(p) => (page = p)}
  onPageSizeChange={(s) => {
    pageSize = s;
    page = 1;
  }}
  emptyText="Belum ada invoice tagihan."
>
  {#snippet filters()}
    <div class="w-full sm:w-44">
      <Select
        variant="white"
        bind:value={statusFilter}
        options={statusFilterOptions}
        ariaLabel="Filter Status Invoice"
        onchange={() => {
          page = 1;
          onSearchOrFilterChange();
        }}
      />
    </div>
  {/snippet}

  {#snippet header()}
    <SortableTh key="invoiceNo" label="Invoice" {sortKey} sortDirection={sortDir} onsort={handleSort} />
    <SortableTh key="createdAt" label="Tgl Terbit" class="hidden md:table-cell" {sortKey} sortDirection={sortDir} onsort={handleSort} />
    <SortableTh key="tenantName" label="Tenant" class="hidden sm:table-cell" {sortKey} sortDirection={sortDir} onsort={handleSort} />
    <th class="hidden lg:table-cell py-3 px-3 text-[11px] font-bold uppercase tracking-wider text-slate-500">Keterangan</th>
    <SortableTh key="amount" label="Nominal" align="right" {sortKey} sortDirection={sortDir} onsort={handleSort} />
    <SortableTh key="status" label="Status" {sortKey} sortDirection={sortDir} onsort={handleSort} />
    <th class="py-3 px-3 sm:px-4 text-right text-[11px] font-bold uppercase tracking-wider text-slate-500">Aksi</th>
  {/snippet}

  {#snippet rows()}
    {#each pagedInvoices.paged as inv (inv.id)}
      {@const aging = getInvoiceAgingBadgeMeta(inv.status, inv.createdAt)}
      {@const bd = resolveInvoiceBreakdown(inv)}
      <tr class="hover:bg-slate-50/70 text-xs">
        <td class="py-3 px-3 sm:px-4 max-w-[140px] sm:max-w-none">
          <div class="font-mono font-semibold text-slate-900 truncate">{inv.invoiceNo}</div>
          <div class="sm:hidden text-[10px] text-slate-500 truncate">
            {inv.tenantName} • {new Date(inv.createdAt).toLocaleDateString("id-ID", { day: "2-digit", month: "short" })}
          </div>
        </td>
        <td class="hidden md:table-cell py-3 px-3 text-slate-600 whitespace-nowrap">
          {new Date(inv.createdAt).toLocaleDateString("id-ID", { day: "2-digit", month: "short", year: "numeric" })}
        </td>
        <td class="hidden sm:table-cell py-3 px-3 font-medium text-slate-800">{inv.tenantName}</td>
        <td class="hidden lg:table-cell py-3 px-3 text-slate-600 max-w-[220px] truncate">
          <div>{inv.notes || inv.paymentMethod}</div>
          {#if inv.payerName || inv.proofImageUrl}
            <div class="text-[10px] text-indigo-600 flex items-center gap-1.5 mt-0.5">
              {#if inv.payerName}<span>Pengirim: {inv.payerName}</span>{/if}
              {#if inv.proofImageUrl}
                <a href={inv.proofImageUrl} target="_blank" rel="noopener" class="underline font-semibold">Lihat Bukti</a>
              {/if}
            </div>
          {/if}
        </td>
        <td class="py-3 px-2 sm:px-3 text-right whitespace-nowrap">
          {#if bd.hasDeductions}
            <div class="text-[10px] text-slate-400 line-through">
              <span class="hidden sm:inline">Normal: </span>{formatRupiah(bd.normalAmount)}
            </div>
            {#if bd.hasDiscount}
              <div class="text-[10px] text-emerald-600 font-medium">
                Diskon{bd.discountPercent !== null ? ` (${bd.discountPercent}%)` : ""}: -{formatRupiah(bd.discountAmount)}{bd.voucherCode ? ` [${bd.voucherCode}]` : ""}
              </div>
            {/if}
            {#if bd.hasProration}
              <div class="text-[10px] text-indigo-600 font-medium">
                Kredit: -{formatRupiah(bd.prorationCredit)}
              </div>
            {/if}
            <div class="font-bold text-slate-900">
              <span class="hidden sm:inline text-[10px] font-semibold text-slate-500 mr-1">Total:</span>{formatRupiah(bd.totalBilled)}
            </div>
          {:else}
            <div class="font-semibold text-slate-900">{formatRupiah(bd.totalBilled)}</div>
          {/if}
        </td>
        <td class="py-3 px-2 sm:px-3 whitespace-nowrap">
          <span
            class="inline-block px-2 py-0.5 rounded-full text-[10px] font-bold border max-w-[100px] sm:max-w-none truncate {aging.tone === 'emerald'
              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
              : aging.tone === 'rose'
                ? 'bg-rose-50 text-rose-700 border-rose-200'
                : aging.tone === 'amber'
                  ? 'bg-amber-50 text-amber-700 border-amber-200'
                  : 'bg-slate-100 text-slate-600 border-slate-200'}"
          >
            {aging.label}
          </span>
        </td>
        <td class="py-3 px-3 sm:px-4 text-right whitespace-nowrap">
          <div class="flex items-center justify-end gap-1 sm:gap-1.5">
            <button
              type="button"
              onclick={() => printSaasInvoice(inv)}
              title="Cetak Invoice (Kop Apoteku.id - Semangkamedia)"
              aria-label="Cetak Invoice"
              class="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-600 hover:text-slate-900"
            >
              <Printer class="w-3.5 h-3.5" />
            </button>
            {#if inv.status !== "PAID"}
              <button
                type="button"
                disabled={busyId === inv.id}
                onclick={() => onOpenQris(inv)}
                class="inline-flex items-center gap-1 px-2 sm:px-2.5 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-semibold text-[10px] sm:text-[11px]"
              >
                <QrCode class="w-3.5 h-3.5" />
                <span class="sm:hidden">Bayar</span>
                <span class="hidden sm:inline">{isSuperAdmin ? "Instruksi" : "Bayar"}</span>
              </button>
            {/if}
            {#if isSuperAdmin && inv.status !== "PAID"}
              <button
                type="button"
                disabled={busyId === inv.id}
                onclick={() => onVerify(inv.id)}
                class="px-2 sm:px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-[10px] sm:text-[11px] disabled:opacity-50"
              >
                <span class="sm:hidden">Lunas</span>
                <span class="hidden sm:inline">Verifikasi Lunas</span>
              </button>
            {/if}
          </div>
        </td>
      </tr>
    {/each}
  {/snippet}
</DataTable>
