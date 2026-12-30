<script lang="ts">
  import { PauseCircle, X, ArrowUpRight } from "lucide-svelte";
  import { portal } from "$lib/actions/portal";
  import { formatRupiah } from "@apoteku/core";
  import type { SalesState } from "../salesController.svelte";

  let { sales }: { sales: SalesState } = $props();
</script>

{#if sales.isHeldModalOpen && sales.selectedHeldCart}
  <div
    use:portal
    data-modal-overlay
    class="modal-overlay fixed inset-0 top-0 left-0 right-0 bottom-0 !m-0 !mt-0 !p-4 bg-[#0a192f]/50 backdrop-blur-md z-[100] flex items-center justify-center overflow-y-auto w-screen h-screen"
    onclick={(e) => {
      if (e.target === e.currentTarget) sales.isHeldModalOpen = false;
    }}
    role="presentation"
  >
    <div class="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-amber-200 space-y-4 animate-in fade-in zoom-in-95 duration-150 my-auto">
      <div class="flex items-center justify-between border-b border-slate-100 pb-3">
        <div class="flex items-center gap-2 text-amber-900 font-bold">
          <PauseCircle class="w-5 h-5 text-amber-600" />
          <div>
            <div class="text-sm font-bold text-slate-900">Antrean Keranjang Diparkir (F6)</div>
            <div class="font-mono text-xs text-amber-800">{sales.selectedHeldCart.refNo} &bull; Jam {sales.selectedHeldCart.heldAt}</div>
          </div>
        </div>
        <button
          onclick={() => (sales.isHeldModalOpen = false)}
          class="p-1 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100 cursor-pointer"
          aria-label="Tutup"
        >
          <X class="w-5 h-5" />
        </button>
      </div>

      <div class="bg-amber-50/70 p-3 rounded-xl border border-amber-200/60 text-xs space-y-1">
        <div class="flex justify-between">
          <span class="text-amber-800">Pelanggan / Pasien:</span>
          <span class="font-bold text-amber-950">{sales.selectedHeldCart.customerName} ({sales.selectedHeldCart.patientName})</span>
        </div>
        <div class="flex justify-between">
          <span class="text-amber-800">Mode Transaksi:</span>
          <span class="font-bold uppercase text-amber-950">{sales.selectedHeldCart.customerType}</span>
        </div>
        <div class="flex justify-between">
          <span class="text-amber-800">Penyimpanan:</span>
          <span class="font-semibold text-amber-950">{sales.selectedHeldCart.source === 'POS_LOCAL' ? 'Kasir POS Offline (localStorage)' : 'Database Server'}</span>
        </div>
      </div>

      <div class="overflow-x-auto rounded-xl border border-slate-100 max-h-60 overflow-y-auto">
        <table class="w-full text-left text-xs border-collapse">
          <thead>
            <tr class="bg-slate-50 text-slate-500 font-bold border-b border-slate-100 sticky top-0">
              <th class="py-2 px-3">Obat</th>
              <th class="py-2 px-3 text-center">Qty</th>
              <th class="py-2 px-3 text-right">Harga</th>
              <th class="py-2 px-3 text-right">Subtotal</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-100 font-medium text-slate-700">
            {#each sales.selectedHeldCart.items as item}
              <tr>
                <td class="py-2 px-3 font-semibold text-slate-900">{item.name || item.productName}</td>
                <td class="py-2 px-3 text-center font-bold">{item.quantity || item.qty} {item.selectedUnit || item.unit || "PCS"}</td>
                <td class="py-2 px-3 text-right font-mono">{formatRupiah(item.unitPrice || item.price || 0)}</td>
                <td class="py-2 px-3 text-right font-mono font-bold text-slate-900">{formatRupiah(item.subtotal || 0)}</td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>

      <div class="flex justify-between items-center text-sm font-black text-slate-900 pt-2 border-t border-slate-200">
        <span>ESTIMASI TOTAL:</span>
        <span class="text-amber-700 font-mono text-base">{formatRupiah(sales.selectedHeldCart.total)}</span>
      </div>

      <div class="border-t border-slate-100 pt-3 flex items-center justify-between">
        <button
          type="button"
          onclick={() => (sales.isHeldModalOpen = false)}
          class="px-4 py-2 rounded-xl border border-slate-200 hover:bg-slate-100 text-slate-600 text-xs font-bold cursor-pointer"
        >
          Tutup
        </button>
        <a
          href="/store/pos?recallId={encodeURIComponent(sales.selectedHeldCart.id)}"
          class="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-sm"
        >
          <span>Panggil di Kasir POS (F7)</span>
          <ArrowUpRight class="w-4 h-4" />
        </a>
      </div>
    </div>
  </div>
{/if}
