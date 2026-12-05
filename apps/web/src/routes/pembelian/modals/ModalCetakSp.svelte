<script lang="ts">
  import { portal } from "$lib/actions/portal";
  import { tenantStore } from "$lib/stores/tenantStore.svelte";
  import { formatRupiah } from "@apoteku/core";
  import type { PurchaseOrderRecord } from "../types";
  import { Printer } from "lucide-svelte";

  let {
    open = $bindable(false),
    sp = null
  }: {
    open: boolean;
    sp: PurchaseOrderRecord | null;
  } = $props();
</script>

{#if open && sp}
  <div
    use:portal
    data-modal-overlay
    class="modal-overlay print-active-sheet fixed inset-0 top-0 left-0 right-0 bottom-0 !m-0 !mt-0 !p-4 bg-[#0a192f]/50 backdrop-blur-md z-[100] flex items-center justify-center overflow-y-auto w-screen h-screen"
    onclick={(e) => {
      if (e.target === e.currentTarget) open = false;
    }}
    role="presentation"
  >
    <div class="bg-white rounded-2xl max-w-2xl w-full p-6 sm:p-8 shadow-2xl border border-slate-200 space-y-4 my-auto text-xs print-sheet-card">
      <!-- KOP APOTEK RESMI -->
      <div class="border-b-2 border-slate-900 pb-3 text-center space-y-0.5">
        <div class="font-black text-sm uppercase tracking-wide text-slate-900">{sp.branchName || tenantStore.current.name}</div>
        <div class="text-[11px] text-slate-600">SIA: {sp.branchSiaNumber || tenantStore.current.siaNumber} &bull; {sp.branchAddress || (tenantStore.current.city ? `${tenantStore.current.address}, ${tenantStore.current.city}` : tenantStore.current.address)}</div>
        <div class="text-[10px] text-slate-500 font-mono">Telp: {sp.branchPhone || tenantStore.current.phone} &bull; Email: {tenantStore.current.email}</div>
      </div>

      <!-- JUDUL SP SESUAI PERATURAN BPOM -->
      <div class="text-center space-y-0.5 py-1">
        <div class="font-black text-sm uppercase text-slate-900 tracking-wider">
          SURAT PESANAN OBAT {sp.orderType}
        </div>
        <div class="font-mono text-xs font-bold text-brand-blue">
          Nomor: {sp.orderNumber}
        </div>
      </div>

      <!-- IDENTITAS APOTEKER & PBF -->
      <div class="bg-slate-50 p-3 rounded-xl border border-slate-200 text-[11px] space-y-1.5">
        <div class="text-slate-600 font-medium">Yang bertanda tangan di bawah ini:</div>
        <div class="grid grid-cols-[120px_1fr] gap-1 pl-1">
          <span class="text-slate-500">Nama Apoteker:</span>
          <strong class="text-slate-900">{sp.pharmacistName}</strong>
          <span class="text-slate-500">Nomor SIPA:</span>
          <span class="font-mono font-bold text-slate-800">{sp.sipa}</span>
          <span class="text-slate-500">Jabatan:</span>
          <span class="text-slate-800">Apoteker Pengelola Apotek (APA)</span>
        </div>
        <div class="pt-2 border-t border-slate-200 text-slate-700 pl-1">
          Mengajukan pesanan obat kepada Distributor Farmasi (PBF):
          <strong class="text-slate-900 block pt-0.5">{sp.supplierName}</strong>
        </div>
      </div>

      <!-- TABEL RINCIAN OBAT DIPESAN -->
      <div class="border border-slate-200 rounded-xl overflow-hidden">
        <table class="w-full text-[11px]">
          <thead class="bg-slate-100 border-b border-slate-200 text-slate-700 font-bold">
            <tr>
              <th class="py-2 px-2.5 text-center w-8">No</th>
              <th class="py-2 px-2.5 text-left">Nama Obat / Zat Aktif / Bentuk Sediaan</th>
              <th class="py-2 px-2.5 text-center w-20">Satuan</th>
              <th class="py-2 px-2.5 text-center w-16">Jumlah</th>
              <th class="py-2 px-2.5 text-right w-24">Estimasi HNA</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-100">
            {#if sp.items && sp.items.length > 0}
              {#each sp.items as item, idx}
                <tr>
                  <td class="py-2 px-2.5 text-center text-slate-500 font-mono">{idx + 1}</td>
                  <td class="py-2 px-2.5 font-medium text-slate-900">{item.productName}</td>
                  <td class="py-2 px-2.5 text-center text-slate-600">{item.unit}</td>
                  <td class="py-2 px-2.5 text-center font-mono font-bold text-slate-900">{item.qty}</td>
                  <td class="py-2 px-2.5 text-right font-mono text-slate-700">{formatRupiah(item.estimatedHna * item.qty)}</td>
                </tr>
              {/each}
            {:else}
              <tr>
                <td class="py-2 px-2.5 text-center font-mono text-slate-500">1</td>
                <td class="py-2 px-2.5 font-medium text-slate-900">Amoxicillin 500mg Kaplet</td>
                <td class="py-2 px-2.5 text-center text-slate-600">BOX</td>
                <td class="py-2 px-2.5 text-center font-mono font-bold text-slate-900">5</td>
                <td class="py-2 px-2.5 text-right font-mono text-slate-700">{formatRupiah(sp.estimatedAmount)}</td>
              </tr>
            {/if}
          </tbody>
          <tfoot class="bg-slate-50 font-bold border-t border-slate-200">
            <tr>
              <td colspan="4" class="py-2 px-2.5 text-right text-slate-700">Total Perkiraan Pesanan:</td>
              <td class="py-2 px-2.5 text-right font-mono text-brand-blue">{formatRupiah(sp.estimatedAmount)}</td>
            </tr>
          </tfoot>
        </table>
      </div>

      <!-- KETERANGAN RANGKAP & TANDA TANGAN -->
      <div class="grid grid-cols-2 gap-4 items-end pt-2 text-[11px] text-slate-600 print-avoid-break">
        <div class="text-[10px] space-y-0.5 border-l-2 border-slate-300 pl-2">
          <div class="font-bold text-slate-700">Ketentuan Rangkap (BPOM):</div>
          <div>• Lembar 1: PBF Asli (Distributor)</div>
          <div>• Lembar 2: Balai Besar POM / Dinkes</div>
          <div>• Lembar 3: Arsip Apotek (Dokumen Kendali)</div>
          <div class="pt-1 text-slate-500">Dibuat oleh: <strong class="text-slate-800">{sp.createdByName || "Petugas Pengadaan"}</strong></div>
        </div>
        <div class="text-right space-y-1">
          <div>{tenantStore.current.city}, {sp.orderDate}</div>
          <div class="text-slate-500 text-[10px]">Apoteker Pengelola Apotek (APA),</div>
          <div class="h-14 flex items-center justify-end relative">
            {#if sp.branchSignatureUrl || tenantStore.current.signatureUrl}
              <img src={sp.branchSignatureUrl || tenantStore.current.signatureUrl} alt="TTD APA" class="h-12 w-auto object-contain" />
            {/if}
            {#if sp.branchStampUrl || tenantStore.current.stampUrl}
              <img src={sp.branchStampUrl || tenantStore.current.stampUrl} alt="Stempel Apotek" class="h-12 w-auto object-contain -ml-6 opacity-85" />
            {/if}
            {#if !(sp.branchSignatureUrl || tenantStore.current.signatureUrl) && !(sp.branchStampUrl || tenantStore.current.stampUrl)}
              <span class="text-[9px] text-slate-400 italic">(Tanda Tangan & Stempel)</span>
            {/if}
          </div>
          <div class="font-bold text-slate-900 underline">{sp.pharmacistName || tenantStore.current.pharmacistName}</div>
          <div class="text-[10px] text-slate-500 font-mono">SIPA: {sp.sipa || tenantStore.current.sipaNumber}</div>
        </div>
      </div>

      <div class="border-t border-slate-100 pt-3 flex justify-end gap-2 no-print">
        <button
          type="button"
          onclick={() => (open = false)}
          class="px-3 py-1.5 rounded-xl border border-slate-200 text-slate-600 font-bold hover:bg-slate-50 text-xs transition-colors cursor-pointer"
        >
          Tutup
        </button>
        <button
          type="button"
          onclick={() => {
            window.print();
          }}
          class="px-4 py-1.5 rounded-xl bg-brand-blue-700 hover:bg-brand-blue-800 text-white font-bold inline-flex items-center gap-1.5 shadow-sm text-xs transition-colors cursor-pointer"
        >
          <Printer class="w-3.5 h-3.5" />
          <span>Cetak Dokumen Resmi (A4)</span>
        </button>
      </div>
    </div>
  </div>
{/if}
