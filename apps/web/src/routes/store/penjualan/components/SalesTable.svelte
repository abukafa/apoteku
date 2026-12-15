<script lang="ts">
  import {
    ShoppingCart,
    Ban,
    Store,
    User,
    Stethoscope,
    Banknote,
    QrCode,
    ArrowUpRight,
    CreditCard,
    Clock,
    Eye,
    Printer,
    RotateCcw
  } from "lucide-svelte";
  import DataTable from "$lib/components/ui/DataTable.svelte";
  import SortableTh from "$lib/components/ui/SortableTh.svelte";
  import Badge from "$lib/components/ui/Badge.svelte";
  import Select from "$lib/components/ui/Select.svelte";
  import { formatRupiah } from "@apoteku/core";
  import { networkStore } from "$lib/stores/networkStore.svelte";
  import type { SalesState } from "../salesController.svelte";

  let { sales }: { sales: SalesState } = $props();
</script>

<DataTable
  title={sales.activeTab === "VOID" ? "Daftar Transaksi Dibatalkan (VOID)" : "Buku Catatan Penjualan"}
  subtitle={sales.activeTab === "VOID" ? "Monitoring nota penjualan kasir yang dibatalkan oleh otorisator / admin" : "Monitoring transaksi kasir, resep, dan delivery"}
  searchPlaceholder={sales.activeTab === "VOID" ? "Cari nomor nota void, alasan pembatalan, kasir, atau pelanggan..." : "Cari nomor faktur nota, nama pelanggan/pasien, atau nama kasir..."}
  bind:searchValue={sales.searchQuery}
  totalCount={sales.filteredSales.length}
  currentPage={sales.currentPage}
  totalPages={sales.totalPages}
  pageSize={sales.pageSize}
  onPageChange={(p) => (sales.currentPage = p)}
  onSearchChange={() => (sales.currentPage = 1)}
  isLoading={sales.isLoading}
  emptyText={sales.activeTab === "VOID" ? "Tidak ada riwayat transaksi yang dibatalkan (VOID)." : "Tidak ada transaksi penjualan yang cocok dengan filter pencarian."}
  emptyIcon={sales.activeTab === "VOID" ? Ban : ShoppingCart}
>
  {#snippet titleContent()}
    <div class="flex items-center gap-2.5">
      {#if sales.activeTab === "VOID"}
        <div class="w-9 h-9 rounded-xl bg-red-50 text-red-600 flex items-center justify-center font-bold">
          <Ban class="w-5 h-5" />
        </div>
        <div>
          <h3 class="text-sm sm:text-base font-bold text-slate-900 tracking-tight flex items-center gap-2">
            <span>Daftar Transaksi Dibatalkan</span>
            <span class="px-2 py-0.5 rounded-full text-xs font-bold bg-red-50 text-red-700 border border-red-200/60">
              {sales.filteredSales.length} Void
            </span>
          </h3>
          <p class="text-[11px] text-slate-500 font-medium">Nota yang dibatalkan dan stok yang dikembalikan</p>
        </div>
      {:else}
        <div class="w-9 h-9 rounded-xl bg-blue-50 text-[#1d63d8] flex items-center justify-center font-bold">
          <ShoppingCart class="w-5 h-5" />
        </div>
        <div>
          <h3 class="text-sm sm:text-base font-bold text-slate-900 tracking-tight flex items-center gap-2">
            <span>Buku Catatan Penjualan</span>
            <span class="px-2 py-0.5 rounded-full text-xs font-bold bg-blue-50 text-[#1d63d8] border border-blue-200/60">
              {sales.filteredSales.length} Transaksi
            </span>
          </h3>
          <p class="text-[11px] text-slate-500 font-medium">Monitoring transaksi kasir, resep, dan delivery</p>
        </div>
      {/if}
    </div>
  {/snippet}

  {#snippet filters()}
    {#if sales.activeTab !== "VOID"}
      <div class="flex items-center gap-2 text-xs">
        <!-- Filter Jenis Transaksi Dropdown -->
        <Select
          bind:value={sales.selectedTypeFilter}
          onchange={() => (sales.currentPage = 1)}
          size="sm"
          align="right"
          options={[
            { value: "ALL", label: "Semua Transaksi" },
            { value: "UMUM", label: "Umum / OTC Bebas" },
            { value: "RESEP", label: "Resep Dokter & Racikan" },
            { value: "GROSIR", label: "Grosir & Bidan" },
            { value: "TEMPO", label: "Piutang / Kredit Tempo" },
            { value: "DELIVERY", label: "Layanan Antar / Delivery" }
          ]}
        />

        <!-- Filter Pembayaran -->
        <Select
          bind:value={sales.selectedPaymentFilter}
          onchange={() => (sales.currentPage = 1)}
          size="sm"
          align="right"
          options={[
            { value: "ALL", label: "Semua Pembayaran" },
            { value: "CASH", label: "Tunai (Cash)" },
            { value: "QRIS", label: "QRIS Dinamis" },
            { value: "TRANSFER", label: "Transfer Bank" },
            { value: "DEBIT", label: "Kartu Debit" },
            { value: "TEMPO", label: "Kredit Tempo" }
          ]}
        />
      </div>
    {/if}
  {/snippet}

  {#snippet header()}
    <SortableTh key="invoiceNo" label="Faktur" sortKey={sales.sortKey} sortDirection={sales.sortDirection} onsort={(s) => sales.handleSort(s)} />
    <SortableTh key="createdAt" label="Waktu & Kasir" sortKey={sales.sortKey} sortDirection={sales.sortDirection} onsort={(s) => sales.handleSort(s)} />
    <SortableTh key="customerName" label="Pelanggan / Pasien" sortKey={sales.sortKey} sortDirection={sales.sortDirection} onsort={(s) => sales.handleSort(s)} />
    <SortableTh key="transactionType" label="Jenis" align="center" sortKey={sales.sortKey} sortDirection={sales.sortDirection} onsort={(s) => sales.handleSort(s)} />
    <SortableTh key="grandTotal" label={sales.activeTab === "VOID" ? "Nilai Batal" : "Total"} align="right" dataType="currency" sortKey={sales.sortKey} sortDirection={sales.sortDirection} onsort={(s) => sales.handleSort(s)} />
    <SortableTh key="paymentStatus" label="Status" align="center" sortKey={sales.sortKey} sortDirection={sales.sortDirection} onsort={(s) => sales.handleSort(s)} />
    <th class="py-3 px-4 text-center">Aksi</th>
  {/snippet}

  {#snippet rows()}
    {#each sales.paginatedSales as trx}
      <tr class="hover:bg-blue-50/40 transition-colors {trx.status === 'VOID' ? 'bg-red-50/20' : ''}">
        <!-- No Faktur -->
        <td class="py-3.5 px-4 max-w-[140px]">
          <div class="font-mono font-bold {trx.status === 'VOID' ? 'text-red-900' : 'text-slate-900'} truncate">{trx.invoiceNo}</div>
          <div class="text-[11px] text-slate-400 font-mono">{trx.itemsCount} Item</div>
          {#if (sales.selectedBranchId === "ALL" || sales.canSelectBranch) && trx.branchName}
            <div class="text-[10px] text-brand-blue font-semibold truncate flex items-center gap-1 mt-0.5" title={trx.branchName}>
              <Store class="w-3 h-3 flex-shrink-0" />
              <span>{trx.branchName}</span>
            </div>
          {/if}
        </td>

        <!-- Waktu & Kasir -->
        <td class="py-3.5 px-4">
          <div class="font-medium text-slate-800 text-xs">{trx.createdAt}</div>
          <div class="text-[11px] text-slate-700 font-semibold flex items-center gap-1 mt-0.5">
            <User class="w-3 h-3 text-slate-400 flex-shrink-0" />
            <span>{trx.cashierName || "Kasir"}</span>
          </div>
          {#if trx.status === "VOID" && trx.voidedByName}
            <div class="text-[10px] text-red-600 font-semibold">
              Di-void oleh: {trx.voidedByName}
            </div>
          {:else if trx.cashierShift}
            <div class="text-[10px] text-slate-400">{trx.cashierShift}</div>
          {/if}
        </td>

        <!-- Pelanggan / Pasien -->
        <td class="py-3.5 px-4">
          <div class="font-bold text-slate-800">{trx.customerName}</div>
          {#if trx.patientName}
            <div class="text-[11px] text-brand-blue flex items-center gap-1 mt-0.5">
              <Stethoscope class="w-3 h-3 flex-shrink-0" />
              <span>{trx.patientName}</span>
            </div>
          {/if}
          {#if trx.doctorName}
            <div class="text-[10px] text-slate-400">R/ {trx.doctorName}</div>
          {/if}
        </td>

        <!-- Jenis Transaksi -->
        <td class="py-3.5 px-4 text-center">
          <div class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg text-[11px] font-bold border border-slate-200 bg-white text-slate-700 shadow-2xs">
            {#if trx.paymentMethod === "CASH"}
              <Banknote class="w-3.5 h-3.5 text-emerald-600" />
              <span>Tunai</span>
            {:else if trx.paymentMethod === "QRIS"}
              <QrCode class="w-3.5 h-3.5 text-blue-600" />
              <span>QRIS</span>
            {:else if trx.paymentMethod === "TRANSFER"}
              <ArrowUpRight class="w-3.5 h-3.5 text-purple-600" />
              <span>Transfer</span>
            {:else if trx.paymentMethod === "DEBIT" || trx.paymentMethod === "EDC_DEBIT"}
              <CreditCard class="w-3.5 h-3.5 text-indigo-600" />
              <span>Debit</span>
            {:else if trx.paymentMethod === "EDC_CREDIT" || trx.paymentMethod === "CREDIT"}
              <CreditCard class="w-3.5 h-3.5 text-indigo-600" />
              <span>Kredit</span>
            {:else}
              <Clock class="w-3.5 h-3.5 text-amber-600" />
              <span>Tempo</span>
            {/if}
          </div>
        </td>

        <!-- Grand Total -->
        <td class="py-3.5 px-4 text-right font-mono font-bold {trx.status === 'VOID' ? 'text-red-700' : 'text-slate-900'}">
          {formatRupiah(trx.grandTotal)}
        </td>

        <!-- Status Bayar -->
        <td class="py-3.5 px-4 text-center">
          {#if trx.status === "VOID"}
            <Badge type="DANGER" label="DIBATALKAN (VOID)" />
          {:else if trx.paymentStatus === "PAID"}
            <Badge type="SUCCESS" label="LUNAS" />
          {:else if trx.paymentStatus === "PARTIAL"}
            <Badge type="WARNING" label="SEBAGIAN" />
          {:else}
            <Badge type="DANGER" label="BELUM LUNAS" />
          {/if}
        </td>

        <!-- Aksi -->
        <td class="py-3.5 px-4 text-center">
          <div class="flex items-center justify-center gap-1.5">
            <button
              type="button"
              onclick={() => sales.openDetail(trx)}
              class="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-600 hover:text-brand-blue transition-colors cursor-pointer"
              title="Lihat Rincian Faktur"
            >
              <Eye class="w-4 h-4" />
            </button>
            <button
              type="button"
              onclick={() => sales.handleReprintThermal(trx)}
              disabled={trx.status === "VOID"}
              class="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-600 hover:text-emerald-600 transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
              title={trx.status === "VOID" ? "Struk dibatalkan" : "Cetak Ulang Struk Thermal ESC/POS"}
            >
              <Printer class="w-4 h-4" />
            </button>
            {#if sales.canRefund && trx.status !== "VOID"}
              <button
                type="button"
                onclick={() => sales.handleGoToReturn(trx)}
                disabled={!networkStore.effectiveOnline}
                class="p-1.5 rounded-lg border border-amber-200 bg-amber-50 hover:bg-amber-100 disabled:opacity-45 disabled:cursor-not-allowed text-amber-700 transition-colors cursor-pointer"
                title={networkStore.effectiveOnline ? "Ajukan Retur / Refund Pembeli" : "Retur membutuhkan koneksi online"}
              >
                <RotateCcw class="w-4 h-4" />
              </button>
            {/if}
            {#if sales.canVoidSale && trx.status !== "VOID"}
              <button
                type="button"
                onclick={() => sales.openVoidModal(trx)}
                disabled={!networkStore.effectiveOnline}
                class="p-1.5 rounded-lg border border-red-200 bg-red-50 hover:bg-red-100 disabled:opacity-45 disabled:cursor-not-allowed text-red-600 transition-colors cursor-pointer"
                title={networkStore.effectiveOnline ? "Batalkan Nota (Void Transaksi)" : "Void transaksi membutuhkan koneksi online"}
              >
                <Ban class="w-4 h-4" />
              </button>
            {/if}
          </div>
        </td>
      </tr>
    {/each}
  {/snippet}

  {#snippet footerSummary()}
    <tr>
      <td colspan="4" class="py-3 px-4 text-slate-600 uppercase text-[11px] tracking-wider text-right font-semibold">
        {sales.activeTab === "VOID" ? "Total Nilai Nota Dibatalkan (VOID):" : "Total Omzet Terfilter:"}
      </td>
      <td class="py-3 px-4 text-right font-black {sales.activeTab === 'VOID' ? 'text-red-600' : 'text-brand-blue'} font-mono text-sm">
        {formatRupiah(sales.totalFilteredNominal)}
      </td>
      <td colspan="2"></td>
    </tr>
  {/snippet}
</DataTable>
