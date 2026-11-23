<script lang="ts">
  import { ShoppingBag, Eye, Trash2, CreditCard, CheckCircle2 } from "lucide-svelte";
  import DataTable from "$lib/components/ui/DataTable.svelte";
  import SortableTh from "$lib/components/ui/SortableTh.svelte";
  import Select from "$lib/components/ui/Select.svelte";
  import Badge from "$lib/components/ui/Badge.svelte";
  import { compareTableValues, type SortDirection, type SortState } from "$lib/components/ui/DataTable.types";
  import { formatRupiah } from "@apoteku/core";
  import type { PurchaseInvoiceRecord } from "../types";

  let {
    invoices = [],
    canPayDebt = true,
    canReceiveInvoice = true,
    onPayDebt,
    onViewDetail,
    onDeleteInvoice
  }: {
    invoices: PurchaseInvoiceRecord[];
    canPayDebt?: boolean;
    canReceiveInvoice?: boolean;
    onPayDebt: (inv: PurchaseInvoiceRecord) => void;
    onViewDetail: (inv: PurchaseInvoiceRecord) => void;
    onDeleteInvoice: (inv: PurchaseInvoiceRecord) => void;
  } = $props();

  const PAGE_SIZE = 25;
  let searchQuery = $state("");
  let invoiceStatusFilter = $state<"ALL" | "UNPAID" | "PARTIAL" | "OVERDUE" | "DUE_SOON" | "PAID">("ALL");
  let invoicePage = $state(1);
  let invoiceSortKey = $state<string>("invoiceDate");
  let invoiceSortDirection = $state<SortDirection>("desc");

  function getDueAlert(dueDateStr?: string, isPaid?: boolean) {
    if (isPaid) return { label: "Lunas", daysLeft: 0, color: "text-emerald-600 font-medium", isOverdue: false, isDueSoon: false };
    if (!dueDateStr) return { label: "-", daysLeft: 0, color: "text-slate-500", isOverdue: false, isDueSoon: false };

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const due = new Date(dueDateStr);
    due.setHours(0, 0, 0, 0);

    const diffDays = Math.ceil((due.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
    if (diffDays < 0) {
      return {
        label: `Lewat ${Math.abs(diffDays)} Hari`,
        daysLeft: diffDays,
        color: "text-brand-red-600 font-bold",
        isOverdue: true,
        isDueSoon: false
      };
    }
    if (diffDays <= 7) {
      return {
        label: diffDays === 0 ? "Jatuh Tempo Hari Ini" : `H-${diffDays} Segera Bayar`,
        daysLeft: diffDays,
        color: "text-amber-600 font-bold",
        isOverdue: false,
        isDueSoon: true
      };
    }
    return {
      label: `${diffDays} hari lagi`,
      daysLeft: diffDays,
      color: "text-slate-500",
      isOverdue: false,
      isDueSoon: false
    };
  }

  let filteredInvoices = $derived(
    invoices.filter((inv) => {
      const isPaid = inv.status === "PAID" || inv.paidAmount >= inv.totalAmount;
      const dueInfo = getDueAlert(inv.dueDate, isPaid);

      let matchStatus = invoiceStatusFilter === "ALL";
      if (invoiceStatusFilter === "PAID") {
        matchStatus = isPaid;
      } else if (invoiceStatusFilter === "OVERDUE") {
        matchStatus = !isPaid && dueInfo.isOverdue;
      } else if (invoiceStatusFilter === "DUE_SOON") {
        matchStatus = !isPaid && dueInfo.isDueSoon;
      } else if (invoiceStatusFilter === "PARTIAL") {
        matchStatus = !isPaid && inv.paidAmount > 0;
      } else if (invoiceStatusFilter === "UNPAID") {
        matchStatus = !isPaid;
      }

      const q = searchQuery.toLowerCase();
      const matchSearch =
        inv.invoiceNumber.toLowerCase().includes(q) ||
        inv.supplierName.toLowerCase().includes(q);
      return matchStatus && matchSearch;
    })
  );

  function handleInvoiceSort(state: SortState) {
    invoiceSortKey = state.key;
    invoiceSortDirection = state.direction;
    invoicePage = 1;
  }

  let sortedInvoices = $derived.by(() => {
    if (!invoiceSortKey || !invoiceSortDirection) return filteredInvoices;
    const copy = [...filteredInvoices];
    return copy.sort((a, b) => {
      let valA: any;
      let valB: any;
      let type: "string" | "number" | "date" = "string";

      switch (invoiceSortKey) {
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
        case "dueDate":
          valA = a.dueDate;
          valB = b.dueDate;
          type = "date";
          break;
        case "status":
          valA = a.status;
          valB = b.status;
          break;
        case "totalAmount":
          valA = Number(a.totalAmount || 0);
          valB = Number(b.totalAmount || 0);
          type = "number";
          break;
        case "remainingDebt":
          valA = Math.max(0, Number(a.totalAmount || 0) - Number(a.paidAmount || 0));
          valB = Math.max(0, Number(b.totalAmount || 0) - Number(b.paidAmount || 0));
          type = "number";
          break;
        default:
          valA = (a as Record<string, any>)[invoiceSortKey];
          valB = (b as Record<string, any>)[invoiceSortKey];
      }
      return compareTableValues(valA, valB, invoiceSortDirection, type);
    });
  });

  let invoiceTotalPages = $derived(
    Math.max(1, Math.ceil(sortedInvoices.length / PAGE_SIZE))
  );

  let paginatedInvoices = $derived(
    sortedInvoices.slice((invoicePage - 1) * PAGE_SIZE, invoicePage * PAGE_SIZE)
  );
</script>

<DataTable
  title="Daftar Faktur Pembelian Masuk"
  subtitle="Faktur masuk dari PBF, jatuh tempo hutang, dan verifikasi penerimaan barang"
  searchPlaceholder="Cari nomor faktur atau nama distributor PBF..."
  bind:searchValue={searchQuery}
  totalCount={sortedInvoices.length}
  currentPage={invoicePage}
  totalPages={invoiceTotalPages}
  pageSize={PAGE_SIZE}
  onPageChange={(p) => (invoicePage = p)}
  emptyText="Tidak ada faktur pembelian yang cocok dengan filter pencarian."
  emptyIcon={ShoppingBag}
>
  {#snippet titleContent()}
    <div class="flex items-center gap-2.5">
      <div class="w-9 h-9 rounded-xl bg-blue-50 text-[#1d63d8] flex items-center justify-center font-bold">
        <ShoppingBag class="w-5 h-5" />
      </div>
      <div>
        <h3 class="text-sm sm:text-base font-bold text-slate-900 tracking-tight flex items-center gap-2">
          <span>Daftar Faktur Pembelian Masuk</span>
          <span class="px-2 py-0.5 rounded-full text-xs font-bold bg-blue-50 text-[#1d63d8] border border-blue-200/60">
            {sortedInvoices.length} Faktur
          </span>
        </h3>
        <p class="text-[11px] text-slate-500 font-medium">Faktur masuk dari PBF, jatuh tempo hutang, dan verifikasi penerimaan barang</p>
      </div>
    </div>
  {/snippet}

  {#snippet filters()}
    <div class="w-52 shrink-0">
      <Select
        value={invoiceStatusFilter}
        onchange={(val) => {
          invoiceStatusFilter = val as typeof invoiceStatusFilter;
          invoicePage = 1;
        }}
        options={[
          { value: "ALL", label: "Semua Status Tagihan" },
          { value: "DUE_SOON", label: "Segera Jatuh Tempo (H-7)", badge: "Penting" },
          { value: "OVERDUE", label: "Lewat Tempo (Overdue)", badge: "Prioritas" },
          { value: "UNPAID", label: "Semua Belum Lunas" },
          { value: "PARTIAL", label: "Dibayar Sebagian" },
          { value: "PAID", label: "Sudah Lunas" }
        ]}
      />
    </div>
  {/snippet}

  {#snippet header()}
    <SortableTh key="invoiceNumber" label="Faktur" sortKey={invoiceSortKey} sortDirection={invoiceSortDirection} onsort={handleInvoiceSort} />
    <SortableTh key="supplierName" label="Distributor" sortKey={invoiceSortKey} sortDirection={invoiceSortDirection} onsort={handleInvoiceSort} />
    <SortableTh key="invoiceDate" label="Tanggal" dataType="date" sortKey={invoiceSortKey} sortDirection={invoiceSortDirection} onsort={handleInvoiceSort} />
    <SortableTh key="dueDate" label="Tempo" dataType="date" sortKey={invoiceSortKey} sortDirection={invoiceSortDirection} onsort={handleInvoiceSort} />
    <SortableTh key="status" label="Status" align="center" sortKey={invoiceSortKey} sortDirection={invoiceSortDirection} onsort={handleInvoiceSort} />
    <SortableTh key="totalAmount" label="Total" dataType="currency" align="right" sortKey={invoiceSortKey} sortDirection={invoiceSortDirection} onsort={handleInvoiceSort} />
    <SortableTh key="remainingDebt" label="Sisa" dataType="currency" align="right" sortKey={invoiceSortKey} sortDirection={invoiceSortDirection} onsort={handleInvoiceSort} />
    <th class="py-3 px-4 text-center">Aksi</th>
  {/snippet}

  {#snippet rows()}
    {#if paginatedInvoices.length === 0}
      <tr>
        <td colspan="8" class="py-12 text-center text-xs text-slate-400">
          <div class="flex flex-col items-center justify-center gap-2">
            <ShoppingBag class="w-8 h-8 text-slate-300" />
            <span>Tidak ada faktur pembelian yang cocok dengan filter pencarian.</span>
          </div>
        </td>
      </tr>
    {:else}
      {#each paginatedInvoices as inv}
        {@const remainingDebt = Math.max(0, inv.totalAmount - inv.paidAmount)}
        {@const isPaid = inv.status === "PAID" || remainingDebt === 0}
        {@const dueInfo = getDueAlert(inv.dueDate, isPaid)}
        <tr class="hover:bg-blue-50/40 transition-colors">
          <td class="py-3.5 px-4 font-mono font-bold text-slate-900">
            {inv.invoiceNumber}
            {#if inv.poNumber}
              <div class="text-[10px] text-brand-blue font-sans font-semibold">
                Ref: {inv.poNumber}
              </div>
            {/if}
          </td>
          <td class="py-3.5 px-4">
            <div class="font-bold text-slate-800">{inv.supplierName}</div>
            <div class="text-[11px] text-slate-400">{inv.branchName} • {inv.itemsCount} Item</div>
          </td>
          <td class="py-3.5 px-4 font-mono text-slate-600">{inv.invoiceDate}</td>
          <td class="py-3.5 px-4 font-mono">
            <div class="font-bold {dueInfo.isOverdue ? 'text-brand-red-600' : dueInfo.isDueSoon ? 'text-amber-600' : 'text-slate-800'}">
              {inv.dueDate}
            </div>
            <div class="text-[10px] {dueInfo.color}">
              {dueInfo.label}
            </div>
          </td>
          <td class="py-3.5 px-4 text-center">
            {#if inv.status === "PAID"}
              <Badge type="SUCCESS" label="LUNAS" />
            {:else if inv.status === "PARTIAL"}
              <Badge type="INFO" label="SEBAGIAN" />
            {:else if dueInfo.isOverdue}
              <Badge type="DANGER" label="OVERDUE" />
            {:else}
              <Badge type="WARNING" label="BELUM LUNAS" />
            {/if}
          </td>
          <td class="py-3.5 px-4 text-right font-mono font-bold text-slate-900">
            {formatRupiah(inv.totalAmount)}
          </td>
          <td class="py-3.5 px-4 text-right font-mono font-black {remainingDebt > 0 ? 'text-brand-red-600' : 'text-emerald-600'}">
            {formatRupiah(remainingDebt)}
          </td>
          <td class="py-3.5 px-4 text-center">
            <div class="flex items-start justify-start gap-1.5">
              {#if remainingDebt > 0}
                {#if canPayDebt}
                  <button
                    type="button"
                    onclick={() => onPayDebt(inv)}
                    class="px-2.5 py-1 rounded-lg bg-brand-blue-50 hover:bg-brand-blue-100 text-brand-blue-700 text-[11px] font-bold transition-colors inline-flex items-center gap-1 cursor-pointer"
                  >
                    <CreditCard class="w-3 h-3" />
                    <span>Bayar</span>
                  </button>
                {:else}
                  <span class="text-amber-600 font-bold text-[11px]">Belum Lunas</span>
                {/if}
              {:else}
                <span class="text-emerald-600 font-bold text-[11px] flex items-center justify-center gap-1">
                  <CheckCircle2 class="w-3.5 h-3.5" /> Lunas
                </span>
              {/if}

              <button
                type="button"
                onclick={() => onViewDetail(inv)}
                class="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-600 hover:text-brand-blue cursor-pointer"
                title="Detail Faktur & Riwayat Pembayaran"
              >
                <Eye class="w-3.5 h-3.5" />
              </button>

              {#if inv.paidAmount === 0 && canReceiveInvoice}
                <button
                  type="button"
                  onclick={() => onDeleteInvoice(inv)}
                  class="p-1.5 rounded-lg border border-slate-200 hover:bg-red-50 text-slate-400 hover:text-brand-red-600 transition-colors cursor-pointer"
                  title="Batalkan / Void Faktur"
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
