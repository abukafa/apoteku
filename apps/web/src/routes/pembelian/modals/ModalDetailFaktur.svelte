<script lang="ts">
  import { X } from "lucide-svelte";
  import { portal } from "$lib/actions/portal";
  import { formatRupiah } from "@apoteku/core";
  import type { PurchaseInvoiceRecord } from "../types";

  let {
    open = $bindable(false),
    invoice
  }: {
    open: boolean;
    invoice: PurchaseInvoiceRecord | null;
  } = $props();
</script>

{#if open && invoice}
  <div
    use:portal
    data-modal-overlay
    class="modal-overlay fixed inset-0 top-0 left-0 right-0 bottom-0 !m-0 !mt-0 !p-4 bg-[#0a192f]/50 backdrop-blur-md z-[100] flex items-center justify-center overflow-y-auto w-screen h-screen"
    onclick={(e) => {
      if (e.target === e.currentTarget) open = false;
    }}
    role="presentation"
  >
    <div class="bg-white/95 backdrop-blur-xl rounded-2xl max-w-3xl w-full p-6 shadow-2xl border border-white/80 space-y-4 animate-in fade-in zoom-in-95 duration-150 my-auto max-h-[92vh] overflow-y-auto scrollbar-minimalist">
      <div class="flex items-center justify-between border-b border-slate-100 pb-3">
        <div>
          <div class="flex items-center gap-2">
            <span class="font-mono font-bold {invoice.isCredit === false ? 'text-emerald-700' : 'text-brand-blue'} text-xs">{invoice.invoiceNumber}</span>
            {#if invoice.isCredit === false}
              <span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                Pembelian Langsung (Lunas)
              </span>
            {/if}
          </div>
          <div class="font-bold text-slate-900 text-sm mt-0.5">{invoice.supplierName}</div>
        </div>
        <button
          onclick={() => (open = false)}
          class="p-1 text-slate-400 hover:text-slate-600 rounded-lg"
          aria-label="Tutup"
        >
          <X class="w-5 h-5" />
        </button>
      </div>

      <div class="grid grid-cols-2 gap-2 bg-slate-50 p-3 rounded-xl border border-slate-200 text-xs">
        <div>Cabang: <strong>{invoice.branchName}</strong></div>
        <div>Petugas: <strong>{invoice.receivedByName || "Petugas Gudang"}</strong></div>
        <div>{invoice.isCredit === false ? "Tgl Pembelian" : "Tgl Faktur"}: <strong class="font-mono">{invoice.invoiceDate}</strong></div>
        {#if invoice.isCredit === false}
          <div>
            Sumber Dana:
            <strong class="text-emerald-700">
              {invoice.paymentAccount === "KAS_BRANKAS"
                ? "Tunai — Kas Brankas"
                : invoice.paymentAccount === "BANK_TRANSFER"
                  ? "Transfer Bank"
                  : "Tunai — Kas Laci Kasir"}
            </strong>
          </div>
        {:else}
          <div>Jatuh Tempo: <strong class="font-mono text-brand-red-600">{invoice.dueDate}</strong></div>
        {/if}
        <div>PPN: <strong>{invoice.taxPercent}% ({invoice.itemsCount} Item)</strong></div>
        <div>Catatan: <strong>{invoice.notes}</strong></div>
      </div>

      <div class="grid grid-cols-3 gap-2 text-center text-xs">
        <div class="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
          <div class="text-slate-500 text-[10px]">Total Tagihan</div>
          <div class="font-mono font-bold text-slate-900">{formatRupiah(invoice.totalAmount)}</div>
        </div>
        <div class="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200">
          <div class="text-emerald-700 text-[10px]">Sudah Dibayar</div>
          <div class="font-mono font-bold text-emerald-700">{formatRupiah(invoice.paidAmount)}</div>
        </div>
        <div class="p-2.5 rounded-xl bg-red-50 border border-red-200">
          <div class="text-red-700 text-[10px]">Sisa Hutang</div>
          <div class="font-mono font-bold text-red-700">
            {formatRupiah(invoice.totalAmount - invoice.paidAmount)}
          </div>
        </div>
      </div>

      <!-- RINCIAN ITEM OBAT MASUK -->
      {#if invoice.items && invoice.items.length > 0}
        <div class="space-y-2 text-xs">
          <div class="font-bold text-slate-800 flex justify-between items-center">
            <span>Rincian Item Obat ({invoice.items.length} Macam)</span>
            <span class="text-[11px] text-slate-500 font-mono">Tervalidasi Gudang</span>
          </div>
          <div class="border border-slate-200 rounded-xl overflow-x-auto shadow-xs">
            <table class="w-full text-left text-xs">
              <thead class="bg-slate-100 text-slate-700 font-bold border-b border-slate-200 text-[11px]">
                <tr>
                  <th class="py-2 px-3">Nama Obat</th>
                  <th class="py-2 px-3">Batch & ED</th>
                  <th class="py-2 px-3 text-center">Qty</th>
                  <th class="py-2 px-3 text-right">Harga Beli</th>
                  <th class="py-2 px-3 text-center">Disc%</th>
                  <th class="py-2 px-3 text-right">Subtotal</th>
                  <th class="py-2 px-3 text-center">Grow &amp; Katalog</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-100 bg-white">
                {#each invoice.items as item}
                  {@const gp = Number(item.growPrice || 0)}
                  {@const gpct = Number(item.growPercent || 0)}
                  <tr class="hover:bg-slate-50/50">
                    <td class="py-2 px-3 font-medium text-slate-900">{item.productName}</td>
                    <td class="py-2 px-3 font-mono text-[11px] text-slate-600">
                      {item.batchNo || "NON-BATCH"} <span class="text-slate-400">(ED: {item.expiredDate || "-"})</span>
                    </td>
                    <td class="py-2 px-3 text-center font-bold text-slate-800 font-mono">
                      {item.qty} {item.unit}
                    </td>
                    <td class="py-2 px-3 text-right font-mono text-slate-700">
                      {formatRupiah(item.hna)}
                    </td>
                    <td class="py-2 px-3 text-center font-mono text-slate-600">
                      {item.disc1}%
                    </td>
                    <td class="py-2 px-3 text-right font-mono font-bold text-slate-900">
                      {formatRupiah(item.subtotal || (item.qty * item.hna * (1 - item.disc1 / 100)))}
                    </td>
                    <td class="py-2 px-3 text-center">
                      <div class="flex flex-col items-center gap-0.5">
                        {#if gp !== 0}
                          <span class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md font-mono font-bold text-[10px] {gp > 0 ? 'bg-amber-50 text-amber-800 border border-amber-200' : 'bg-emerald-50 text-emerald-700 border border-emerald-200'}">
                            <span>{gpct > 0 ? "+" : ""}{gpct}%</span>
                            <span>({gp > 0 ? "+" : ""}{formatRupiah(gp, false)})</span>
                          </span>
                        {:else}
                          <span class="text-[10px] text-slate-400 font-mono">0%</span>
                        {/if}
                        {#if item.updateCatalogHna}
                          <div class="flex items-center gap-1 flex-wrap justify-center">
                            <span class="px-1.5 py-0.2 rounded bg-indigo-50 border border-indigo-200 text-indigo-700 text-[9px] font-bold">
                              HNA ✓
                            </span>
                            {#if item.salePriceUpdated}
                              <span class="px-1.5 py-0.2 rounded bg-emerald-50 border border-emerald-200 text-emerald-700 text-[9px] font-bold">
                                HJA ✓
                              </span>
                            {/if}
                          </div>
                        {/if}
                      </div>
                    </td>
                  </tr>
                {/each}
              </tbody>
            </table>
          </div>
        </div>
      {/if}

      {#if invoice.payments && invoice.payments.length > 0}
        <div class="space-y-1.5 text-xs">
          <div class="font-bold text-slate-800">Riwayat Bukti Pelunasan (RLH)</div>
          <div class="divide-y divide-slate-100 border border-slate-200 rounded-xl">
            {#each invoice.payments as pay}
              <div class="p-2.5 flex items-center justify-between">
                <div>
                  <div class="font-mono font-bold text-slate-800">{pay.paymentNumber}</div>
                  <div class="text-[10px] text-slate-500">{pay.paymentDate} • {pay.paymentMethod}</div>
                </div>
                <div class="font-mono font-bold text-emerald-700">{formatRupiah(pay.amountPaid)}</div>
              </div>
            {/each}
          </div>
        </div>
      {/if}
    </div>
  </div>
{/if}

