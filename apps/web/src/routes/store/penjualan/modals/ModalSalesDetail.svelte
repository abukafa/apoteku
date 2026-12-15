<script lang="ts">
  import { FileText, X, Ban, Stethoscope, Printer, RotateCcw, Lock } from "lucide-svelte";
  import { portal } from "$lib/actions/portal";
  import { formatRupiah } from "@apoteku/core";
  import { networkStore } from "$lib/stores/networkStore.svelte";
  import type { SalesState } from "../salesController.svelte";

  let { sales }: { sales: SalesState } = $props();
</script>

{#if sales.isDetailModalOpen && sales.selectedTransaction}
  <div
    use:portal
    data-modal-overlay
    class="modal-overlay print:!hidden fixed inset-0 top-0 left-0 right-0 bottom-0 !m-0 !mt-0 !p-4 bg-[#0a192f]/50 backdrop-blur-md z-[100] flex items-center justify-center overflow-y-auto w-screen h-screen"
    onclick={(e) => {
      if (e.target === e.currentTarget) sales.isDetailModalOpen = false;
    }}
    role="presentation"
  >
    <div class="bg-white/95 backdrop-blur-xl rounded-2xl max-w-2xl w-full p-6 shadow-2xl border border-white/80 space-y-4 animate-in fade-in zoom-in-95 duration-150 my-auto">
      <!-- Modal Header -->
      <div class="flex items-center justify-between border-b border-slate-100 pb-3">
        <div class="flex items-center gap-2 text-slate-900 font-bold">
          <FileText class="w-5 h-5 text-brand-blue" />
          <div>
            <div class="flex items-center gap-2">
              <span>Rincian Nota Penjualan</span>
              {#if sales.selectedTransaction.branchName}
                <span class="px-2 py-0.5 rounded-full text-[10px] bg-blue-50 text-brand-blue border border-blue-200 font-semibold">
                  {sales.selectedTransaction.branchName}
                </span>
              {/if}
            </div>
            <div class="font-mono text-xs text-brand-blue-700">{sales.selectedTransaction.invoiceNo}</div>
          </div>
        </div>
        <button
          onclick={() => (sales.isDetailModalOpen = false)}
          class="p-1 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
          aria-label="Tutup"
        >
          <X class="w-5 h-5" />
        </button>
      </div>

      {#if sales.selectedTransaction.status === "VOID"}
        <div class="p-3 bg-red-50 border border-red-200 rounded-xl text-xs text-red-900 flex items-start gap-2">
          <Ban class="w-4 h-4 text-red-600 mt-0.5 shrink-0" />
          <div class="leading-relaxed">
            <div class="font-bold text-red-800">TRANSAKSI INI TELAH DIBATALKAN (VOID)</div>
            <div class="text-[11px] text-red-700 mt-0.5">
              Alasan: <strong>{sales.selectedTransaction.voidReason || "Pembatalan transaksi kasir"}</strong><br />
              {#if sales.selectedTransaction.voidedByName}
                Dibatalkan oleh: <strong>{sales.selectedTransaction.voidedByName}</strong><br />
              {/if}
              Waktu Pembatalan: {sales.selectedTransaction.voidedAt ? new Date(sales.selectedTransaction.voidedAt).toLocaleString("id-ID") : "-"}
            </div>
          </div>
        </div>
      {/if}

      <!-- Detail Info Bar -->
      <div class="grid grid-cols-2 sm:grid-cols-5 gap-2.5 bg-slate-50 p-3 rounded-xl border border-slate-100 text-xs">
        <div>
          <span class="text-slate-400 block text-[10px]">Cabang</span>
          <span class="font-semibold text-slate-800 truncate block" title={sales.selectedTransaction.branchName}>{sales.selectedTransaction.branchName || "Pusat"}</span>
        </div>
        <div>
          <span class="text-slate-400 block text-[10px]">Waktu Transaksi</span>
          <span class="font-semibold text-slate-800">{sales.selectedTransaction.createdAt}</span>
        </div>
        <div>
          <span class="text-slate-400 block text-[10px]">Kasir Pelayan</span>
          <span class="font-semibold text-slate-800">{sales.selectedTransaction.cashierName}</span>
        </div>
        <div>
          <span class="text-slate-400 block text-[10px]">Pelanggan</span>
          <span class="font-semibold text-slate-800">{sales.selectedTransaction.customerName}</span>
        </div>
        <div>
          <span class="text-slate-400 block text-[10px]">Metode / Status</span>
          <span class="font-bold text-brand-blue">{sales.selectedTransaction.paymentMethod} ({sales.selectedTransaction.paymentStatus})</span>
        </div>
      </div>

      <!-- Resep Detail jika ada -->
      {#if sales.selectedTransaction.patientName || sales.selectedTransaction.doctorName}
        <div class="bg-blue-50/60 p-3 rounded-xl border border-blue-100 text-xs flex items-center justify-between">
          <div class="space-y-0.5">
            <div class="font-bold text-brand-navy-900 flex items-center gap-1.5">
              <Stethoscope class="w-4 h-4 text-brand-blue" />
              <span>Resep: {sales.selectedTransaction.prescriptionNo || "Resep Dokter Langsung"}</span>
            </div>
            <div class="text-slate-600">Pasien: <strong>{sales.selectedTransaction.patientName}</strong> &bull; Dokter: {sales.selectedTransaction.doctorName}</div>
          </div>
          <span class="px-2.5 py-1 rounded-lg text-[10px] font-bold bg-white text-brand-blue border border-blue-200">
            Dispensing Terverifikasi
          </span>
        </div>
      {/if}

      <!-- Item Table -->
      <div class="overflow-x-auto rounded-xl border border-slate-100">
        <table class="w-full text-left text-xs border-collapse">
          <thead>
            <tr class="bg-slate-50 text-slate-500 font-bold border-b border-slate-100">
              <th class="py-2.5 px-3">Nama Produk / Obat</th>
              <th class="py-2.5 px-3">Batch & ED</th>
              <th class="py-2.5 px-3 text-center">Qty</th>
              <th class="py-2.5 px-3 text-right">Harga</th>
              <th class="py-2.5 px-3 text-right">Subtotal</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-100 font-medium text-slate-700">
            {#if !sales.selectedTransaction.items || sales.selectedTransaction.items.length === 0}
              <tr>
                <td colspan="5" class="py-6 text-center text-slate-400 italic">
                  Tidak ada rincian item obat yang tercatat pada nota transaksi ini.
                </td>
              </tr>
            {:else}
              {#each sales.selectedTransaction.items as item}
                <tr class={item.isVoided || Number(item.qty || 0) === 0 ? "bg-rose-50/50 text-slate-400" : ""}>
                  <td class="py-2.5 px-3">
                    <div class="flex items-center gap-1.5 flex-wrap">
                      <span class={item.isVoided || Number(item.qty || 0) === 0 ? "line-through font-semibold text-slate-500" : "font-semibold text-slate-900"}>{item.productName}</span>
                      {#if item.isVoided || Number(item.qty || 0) === 0}
                        <span class="px-1.5 py-0.2 rounded text-[9px] font-bold bg-rose-100 text-rose-700 border border-rose-300">
                          DINOLKAN (AUDIT)
                        </span>
                      {/if}
                    </div>
                    {#if item.voidReason}
                      <div class="text-[10px] text-rose-600 font-medium mt-0.5">
                        Alasan: {item.voidReason}
                      </div>
                    {/if}
                  </td>
                  <td class="py-2.5 px-3 font-mono text-[11px] text-slate-500">
                    {item.batchNo} ({item.expDate})
                  </td>
                  <td class="py-2.5 px-3 text-center font-bold">
                    {#if item.isVoided || Number(item.qty || 0) === 0}
                      <span class="text-rose-600 font-mono">0 <span class="text-[10px] text-slate-400 font-normal">({item.originalQty || 1})</span></span> {item.unit}
                    {:else}
                      {item.qty} {item.unit}
                    {/if}
                  </td>
                  <td class="py-2.5 px-3 text-right font-mono">{formatRupiah(item.price)}</td>
                  <td class="py-2.5 px-3 text-right font-mono font-bold {item.isVoided || Number(item.qty || 0) === 0 ? 'text-slate-400 line-through' : 'text-slate-900'}">{formatRupiah(item.subtotal)}</td>
                </tr>
              {/each}
            {/if}
          </tbody>
        </table>
      </div>

      <!-- Financial Calculation Summary -->
      <div class="bg-slate-50 p-3.5 rounded-xl border border-slate-100 space-y-1.5 text-xs">
        <div class="flex justify-between text-slate-600">
          <span>Subtotal Barang:</span>
          <span class="font-mono font-bold">{formatRupiah(sales.selectedTransaction.subtotal)}</span>
        </div>
        {#if sales.selectedTransaction.discountAmount > 0}
          <div class="flex justify-between text-emerald-600 font-semibold">
            <span>Diskon Faktur:</span>
            <span class="font-mono">- {formatRupiah(sales.selectedTransaction.discountAmount)}</span>
          </div>
        {/if}
        {#if sales.selectedTransaction.tuslahAmount > 0}
          <div class="flex justify-between text-slate-600">
            <span>Jasa Farmasi / Tuslah Racikan:</span>
            <span class="font-mono font-bold">+{formatRupiah(sales.selectedTransaction.tuslahAmount)}</span>
          </div>
        {/if}
        {#if sales.selectedTransaction.embalaseAmount > 0}
          <div class="flex justify-between text-slate-600">
            <span>Wadah / Embalase / Ongkir:</span>
            <span class="font-mono font-bold">+{formatRupiah(sales.selectedTransaction.embalaseAmount)}</span>
          </div>
        {/if}
        <div class="flex justify-between text-sm font-black text-slate-900 pt-2 border-t border-slate-200">
          <span>GRAND TOTAL:</span>
          <span class="text-brand-blue-700 font-mono text-base">{formatRupiah(sales.selectedTransaction.grandTotal)}</span>
        </div>
        <div class="flex justify-between text-slate-500 text-[11px] pt-1">
          <span>Uang Diterima: {formatRupiah(sales.selectedTransaction.paidAmount)}</span>
          <span>Kembalian: {formatRupiah(sales.selectedTransaction.changeAmount)}</span>
        </div>
      </div>

      <!-- Footer Buttons -->
      <div class="border-t border-slate-100 pt-3 flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onclick={() => sales.handleReprintThermal(sales.selectedTransaction)}
          disabled={sales.selectedTransaction.status === "VOID"}
          class="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-bold transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
        >
          <Printer class="w-4 h-4 text-emerald-600" />
          <span>{sales.selectedTransaction.status === "VOID" ? "Struk Telah Dibatalkan" : "Cetak Ulang Struk Kasir"}</span>
        </button>

        <div class="flex items-center gap-2">
          {#if sales.canRefund && sales.selectedTransaction.status !== "VOID"}
            <button
              type="button"
              onclick={() => {
                sales.isDetailModalOpen = false;
                sales.handleGoToReturn(sales.selectedTransaction);
              }}
              disabled={!networkStore.effectiveOnline}
              title={networkStore.effectiveOnline ? "Ajukan Refund / Retur" : "Retur membutuhkan koneksi online"}
              class="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-amber-200 bg-amber-50 hover:bg-amber-100 disabled:opacity-45 disabled:cursor-not-allowed text-amber-800 text-xs font-bold transition-colors cursor-pointer"
            >
              {#if !networkStore.effectiveOnline}
                <Lock class="w-3.5 h-3.5 text-amber-600" />
              {:else}
                <RotateCcw class="w-4 h-4 text-amber-600" />
              {/if}
              <span>Refund / Retur</span>
            </button>
          {/if}

          {#if sales.canVoidSale && sales.selectedTransaction.status !== "VOID"}
            <button
              type="button"
              onclick={() => {
                sales.isDetailModalOpen = false;
                sales.openVoidModal(sales.selectedTransaction);
              }}
              disabled={!networkStore.effectiveOnline}
              title={networkStore.effectiveOnline ? "Batalkan Nota (Void)" : "Void transaksi membutuhkan koneksi online"}
              class="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-red-200 bg-red-50 hover:bg-red-100 disabled:opacity-45 disabled:cursor-not-allowed text-red-700 text-xs font-bold transition-colors cursor-pointer"
            >
              {#if !networkStore.effectiveOnline}
                <Lock class="w-3.5 h-3.5 text-red-500" />
              {:else}
                <Ban class="w-4 h-4 text-red-600" />
              {/if}
              <span>Batalkan Nota (Void)</span>
            </button>
          {/if}

          <button
            type="button"
            onclick={() => (sales.isDetailModalOpen = false)}
            class="px-4 py-2 rounded-xl bg-brand-blue-700 hover:bg-brand-blue-800 text-white font-bold text-xs shadow-sm cursor-pointer"
          >
            Tutup
          </button>
        </div>
      </div>
    </div>
  </div>
{/if}
