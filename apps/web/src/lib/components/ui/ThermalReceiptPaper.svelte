<script lang="ts">
  import { tenantStore } from "$lib/stores/tenantStore.svelte";
  import {
    type ThermalReceiptData,
    formatThermalDateTime,
    formatThermalRupiah
  } from "$lib/components/ui/ThermalReceiptSheet.svelte";

  interface Props {
    receipt: ThermalReceiptData | null;
    paperWidth?: "58mm" | "80mm";
  }

  let { receipt, paperWidth = "80mm" }: Props = $props();
</script>

{#if receipt}
  <div
    class="bg-white text-slate-900 font-mono shadow-lg border border-slate-300/80 rounded-xl p-4 sm:p-5 pb-6 sm:pb-7 mx-auto text-[11px] leading-relaxed transition-all select-all box-border self-start shrink-0 {paperWidth === '58mm' ? 'w-full max-w-[260px]' : 'w-full max-w-[320px]'}"
    style="height: fit-content !important; min-height: fit-content !important; align-self: flex-start !important; flex-shrink: 0 !important; display: block;"
  >
    <!-- HEADER STRUK (DINAMIS DARI NAMA APOTEK, CABANG, ALAMAT, KONTAK & LEGALITAS) -->
    <div class="text-center space-y-0.5 mb-2 pb-1">
      <div class="font-black text-xs sm:text-sm tracking-wide text-slate-900 uppercase break-words leading-tight">
        {receipt.branchName || receipt.storeName || tenantStore.current.name}
      </div>
      {#if receipt.branchAddress || tenantStore.current.address}
        <div class="font-semibold text-[10.5px] text-slate-700 leading-tight break-words">
          {receipt.branchAddress || tenantStore.current.address}
        </div>
      {/if}
      <div class="text-[10px] text-slate-600 break-words">
        Telp/WA: {receipt.branchPhone || tenantStore.current.phone}
      </div>
      {#if receipt.sia || tenantStore.current.siaNumber}
        <div class="text-[9.5px] text-slate-500 break-words">
          SIA: {receipt.sia || tenantStore.current.siaNumber}
        </div>
      {/if}
      {#if receipt.pharmacistName || tenantStore.current.pharmacistName}
        <div class="text-[9.5px] text-slate-500 break-words">
          Apoteker: {receipt.pharmacistName || tenantStore.current.pharmacistName}
        </div>
      {/if}
      {#if receipt.isReprint}
        <div class="text-[9px] font-black uppercase tracking-wider text-amber-800 bg-amber-50 py-0.5 px-1 rounded mt-1 border border-amber-200">
          ** CETAK ULANG / COPY STRUK **
        </div>
      {/if}
      {#if receipt.paymentMethod === "TEMPO"}
        <div class="text-[9.5px] font-black uppercase tracking-wider text-rose-800 bg-rose-50 py-0.5 px-1 rounded mt-1 border border-rose-200">
          ** TRANSAKSI BON / TEMPO **
        </div>
      {/if}
    </div>

    <!-- DOUBLE DIVIDER -->
    <div class="border-t-2 border-slate-900 my-2"></div>

    <!-- INFORMASI TRANSAKSI -->
    <div class="space-y-0.5 text-[10px] text-slate-700">
      <div class="flex justify-between items-baseline gap-2">
        <span class="text-slate-500 flex-shrink-0">No. Faktur</span>
        <span class="font-bold text-slate-900 font-mono text-right break-all">{receipt.invoiceNumber}</span>
      </div>
      <div class="flex justify-between items-baseline gap-2">
        <span class="text-slate-500 flex-shrink-0">Waktu</span>
        <span class="text-right flex-shrink-0">{formatThermalDateTime(receipt.transactionTime)}</span>
      </div>
      <div class="flex justify-between items-baseline gap-2">
        <span class="text-slate-500 flex-shrink-0">Kasir</span>
        <span class="text-right font-medium break-words">{receipt.cashierName || "Kasir Utama"}</span>
      </div>
      <div class="flex justify-between items-baseline gap-2">
        <span class="text-slate-500 flex-shrink-0">Pelanggan</span>
        <span class="text-right font-medium break-words">
          {receipt.customerName || "Umum"}{receipt.priceTier ? ` (${receipt.priceTier})` : ""}
        </span>
      </div>
      {#if receipt.patientName}
        <div class="flex justify-between items-baseline gap-2">
          <span class="text-slate-500 flex-shrink-0">Pasien</span>
          <span class="text-right font-medium break-words">{receipt.patientName}</span>
        </div>
      {/if}
      {#if receipt.doctorName}
        <div class="flex justify-between items-baseline gap-2">
          <span class="text-slate-500 flex-shrink-0">Dokter</span>
          <span class="text-right font-medium break-words">{receipt.doctorName}</span>
        </div>
      {/if}
    </div>

    <!-- DIVIDER -->
    <div class="border-t border-dashed border-slate-400 my-2"></div>

    <!-- RINCIAN ITEM OBAT / BARANG -->
    <div class="space-y-1.5 text-[10.5px]">
      {#if receipt.items.length === 0}
        <div class="text-[9.5px] italic text-center py-2 text-slate-400">(Tidak ada rincian item)</div>
      {:else}
        {#each receipt.items as item}
          <div class="space-y-0.5">
            <div class="font-bold text-slate-900 break-words leading-tight">
              {item.name}{item.unit ? ` (${item.unit})` : ""}
            </div>
            <div class="flex justify-between items-baseline text-slate-700 gap-2">
              <span class="break-words">{item.quantity} x {formatThermalRupiah(item.unitPrice)}</span>
              <span class="font-bold text-slate-900 text-right flex-shrink-0">{formatThermalRupiah(item.subtotal)}</span>
            </div>
            {#if item.batches && item.batches.length > 0}
              <div class="text-[9px] text-slate-500 break-words">
                {#each item.batches as b}[B:{b.batchNumber} ED:{b.expiryDate || "-"}] {/each}
              </div>
            {/if}
          </div>
        {/each}
      {/if}
    </div>

    <!-- DIVIDER -->
    <div class="border-t border-dashed border-slate-400 my-2"></div>

    <!-- KALKULASI TOTAL AKHIR -->
    <div class="space-y-0.5 text-[10px] text-slate-700">
      <div class="flex justify-between items-baseline gap-2">
        <span class="text-slate-600">Subtotal</span>
        <span class="font-medium text-right flex-shrink-0">{formatThermalRupiah(receipt.subtotal)}</span>
      </div>
      {#if (receipt.discountAmount ?? 0) > 0}
        <div class="flex justify-between items-baseline gap-2 text-rose-600 font-medium">
          <span>Diskon Faktur</span>
          <span class="text-right flex-shrink-0">-{formatThermalRupiah(receipt.discountAmount)}</span>
        </div>
      {/if}
      {#if (receipt.taxAmount ?? 0) > 0}
        <div class="flex justify-between items-baseline gap-2">
          <span class="text-slate-600">PPN (11%)</span>
          <span class="text-right flex-shrink-0">{formatThermalRupiah(receipt.taxAmount)}</span>
        </div>
      {/if}
      {#if (receipt.tuslahAmount ?? 0) > 0}
        <div class="flex justify-between items-baseline gap-2">
          <span class="text-slate-600">Jasa / Tuslah</span>
          <span class="text-right flex-shrink-0">{formatThermalRupiah(receipt.tuslahAmount)}</span>
        </div>
      {/if}
      {#if (receipt.embalaseAmount ?? 0) > 0}
        <div class="flex justify-between items-baseline gap-2">
          <span class="text-slate-600">Embalase / Wadah</span>
          <span class="text-right flex-shrink-0">{formatThermalRupiah(receipt.embalaseAmount)}</span>
        </div>
      {/if}
      {#if (receipt.serviceFee ?? 0) > 0 && !receipt.items.some(it => it.name?.includes('[JASA]'))}
        <div class="flex justify-between items-baseline gap-2">
          <span class="text-slate-600">Jasa / Tindakan{receipt.serviceFeeNote ? ` (${receipt.serviceFeeNote})` : ""}</span>
          <span class="text-right flex-shrink-0">{formatThermalRupiah(receipt.serviceFee)}</span>
        </div>
      {/if}
      {#if (receipt.shippingCost ?? 0) > 0 && !receipt.items.some(it => it.name?.includes('[ONGKIR]'))}
        <div class="flex justify-between items-baseline gap-2">
          <span class="text-slate-600">Ongkir{receipt.shippingCourier ? ` (${receipt.shippingCourier})` : ""}</span>
          <span class="text-right flex-shrink-0">{formatThermalRupiah(receipt.shippingCost)}</span>
        </div>
      {/if}
      {#if (receipt.roundingAmount ?? 0) !== 0}
        <div class="flex justify-between items-baseline gap-2">
          <span class="text-slate-600">Pembulatan</span>
          <span class="text-right flex-shrink-0">{formatThermalRupiah(receipt.roundingAmount)}</span>
        </div>
      {/if}

      <div class="border-t border-slate-300 my-1"></div>

      <div class="flex justify-between items-baseline font-black text-xs text-slate-950 py-0.5 gap-2">
        <span>TOTAL AKHIR</span>
        <span class="text-sm font-black text-right flex-shrink-0">{formatThermalRupiah(receipt.grandTotal)}</span>
      </div>

      {#if receipt.paymentMethod === "TEMPO"}
        <div class="flex justify-between items-baseline font-semibold text-slate-800 gap-2">
          <span>Uang Muka (DP)</span>
          <span class="text-right flex-shrink-0">{formatThermalRupiah(receipt.paidAmount)}</span>
        </div>
        <div class="flex justify-between items-baseline font-bold text-rose-600 gap-2">
          <span>Sisa Piutang (Bon)</span>
          <span class="text-right flex-shrink-0">{formatThermalRupiah(Math.max(0, (receipt.grandTotal || 0) - (receipt.paidAmount || 0)))}</span>
        </div>
      {:else}
        <div class="flex justify-between items-baseline gap-2">
          <span class="text-slate-600">Pembayaran ({receipt.paymentMethod || "CASH"})</span>
          <span class="font-medium text-right flex-shrink-0">{formatThermalRupiah(receipt.paidAmount)}</span>
        </div>
        <div class="flex justify-between items-baseline gap-2">
          <span class="text-slate-600">Kembalian</span>
          <span class="font-medium text-right flex-shrink-0">{formatThermalRupiah(receipt.changeAmount)}</span>
        </div>
      {/if}
    </div>

    <!-- DOUBLE DIVIDER -->
    <div class="border-t-2 border-slate-900 my-2"></div>

    <!-- FOOTER UCAPAN -->
    <div class="text-center space-y-0.5 text-[9.5px] text-slate-600 pt-1 break-words">
      <div class="font-semibold text-slate-800 break-words">Terima kasih atas kunjungan Anda</div>
      <div class="break-words">Semoga Lekas Sembuh</div>
      <div class="italic text-slate-500 break-words">-- {tenantStore.current.tagline || "Ikhtiar Sehat Keluarga"} --</div>
    </div>
  </div>
{/if}
