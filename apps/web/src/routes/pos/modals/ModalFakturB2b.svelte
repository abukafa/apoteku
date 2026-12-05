<script lang="ts">
  import { FileText, X, Printer } from "lucide-svelte";
  import { portal } from "$lib/actions/portal";
  import { tenantStore } from "$lib/stores/tenantStore.svelte";
  import { alertStore } from "$lib/stores/alertStore.svelte";
  import type { CheckoutResult, Branch, Customer } from "../types";

  let {
    open = $bindable(false),
    lastCheckoutResult,
    selectedBranch = null,
    selectedCustomer = null,
    b2bInvoiceBtnIndex = 0
  }: {
    open?: boolean;
    lastCheckoutResult: CheckoutResult | null;
    selectedBranch?: Branch | null;
    selectedCustomer?: Customer | null;
    b2bInvoiceBtnIndex?: number;
  } = $props();

  let printBtnEl: HTMLButtonElement | null = $state(null);

  function handleModalKeydown(e: KeyboardEvent) {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      open = false;
      return;
    }
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      e.preventDefault();
      e.stopPropagation();
      b2bInvoiceBtnIndex = b2bInvoiceBtnIndex === 0 ? 1 : 0;
      return;
    }
    if (e.key === "Enter") {
      e.preventDefault();
      e.stopPropagation();
      if (b2bInvoiceBtnIndex === 0) {
        alertStore.toast("Faktur niaga B2B berhasil dicetak.", "success", "Cetak Faktur");
        open = false;
      } else {
        open = false;
      }
    }
  }

  $effect(() => {
    if (open) {
      setTimeout(() => printBtnEl?.focus(), 50);
    }
  });
</script>

{#if open && lastCheckoutResult}
  <div
    use:portal
    data-modal-overlay
    class="modal-overlay print:!hidden fixed inset-0 bg-[#0a192f]/50 backdrop-blur-md z-[110] flex items-center justify-center p-4 overflow-y-auto"
    tabindex="-1"
    onkeydown={handleModalKeydown}
    role="presentation"
  >
    <div class="bg-white rounded-2xl max-w-lg w-full p-5 shadow-2xl border border-slate-200 space-y-4 my-auto">
      <div class="flex items-center justify-between pb-2 border-b border-slate-100">
        <h3 class="text-sm font-bold text-slate-900 flex items-center gap-2">
          <FileText class="w-4 h-4 text-purple-600" />
          <span>Faktur Penjualan Niaga Grosir / Faskes</span>
        </h3>
        <button onclick={() => (open = false)} class="text-slate-400 hover:text-slate-600 p-1">
          <X class="w-4 h-4" />
        </button>
      </div>

      <div class="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-3 text-xs">
        <div class="flex justify-between items-start border-b border-slate-200 pb-2">
          <div>
            <div class="font-black text-sm text-[#091b42]">{(selectedBranch?.name || tenantStore.current?.name || "APOTEK HAFIDZ FARMA").toUpperCase()}</div>
            <div class="text-[10px] text-slate-500">SIA: {selectedBranch?.siaNumber || selectedBranch?.sia || "-"} &bull; {selectedBranch?.npwp ? `NPWP: ${selectedBranch.npwp}` : "NPWP Terdaftar"}</div>
          </div>
          <div class="text-right">
            <div class="font-mono font-bold text-xs text-purple-900">{lastCheckoutResult.invoiceNumber}</div>
            <div class="text-[10px] text-slate-500">{new Date(lastCheckoutResult.transactionTime).toLocaleDateString("id-ID")}</div>
          </div>
        </div>

        <div>
          <div class="text-[10px] text-slate-500">Kepada Yth:</div>
          <div class="font-bold text-sm text-slate-900">{lastCheckoutResult.payload.customerName || "Klinik / Faskes Rekanan"}</div>
          <div class="text-[11px] text-slate-600">{selectedCustomer?.address || "-"}</div>
        </div>

        <table class="w-full text-left text-[11px] border-collapse">
          <thead>
            <tr class="border-y border-slate-200 text-slate-600 font-bold">
              <th class="py-1">Item Obat</th>
              <th class="py-1 text-center">Qty</th>
              <th class="py-1 text-right">Harga Grosir</th>
              <th class="py-1 text-right">Subtotal</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-100">
            {#each lastCheckoutResult.payload.items as it}
              <tr>
                <td class="py-1.5 font-medium">{it.name}</td>
                <td class="py-1.5 text-center font-mono">{it.quantity} {it.selectedUnit}</td>
                <td class="py-1.5 text-right font-mono">Rp {it.unitPrice.toLocaleString("id-ID")}</td>
                <td class="py-1.5 text-right font-mono font-bold">Rp {it.subtotal.toLocaleString("id-ID")}</td>
              </tr>
            {/each}
          </tbody>
        </table>

        <div class="border-t border-slate-200 pt-2 flex justify-between items-center text-xs font-black">
          <span>TOTAL TAGIHAN FAKTUR:</span>
          <span class="font-mono text-purple-900 text-sm">Rp {lastCheckoutResult.payload.grandTotal.toLocaleString("id-ID")}</span>
        </div>
      </div>

      <div class="pt-2 border-t border-slate-100 flex items-center justify-end gap-2">
        <button
          bind:this={printBtnEl}
          type="button"
          onclick={() => {
            alertStore.toast("Faktur niaga B2B berhasil dicetak.", "success", "Cetak Faktur");
            open = false;
          }}
          class="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white font-bold text-xs flex items-center gap-1.5 transition-all {b2bInvoiceBtnIndex === 0 ? 'ring-2 ring-offset-2 ring-purple-500 scale-[1.01]' : ''}"
        >
          <Printer class="w-4 h-4" />
          <span>Cetak Faktur A4 / 80mm</span>
        </button>
        <button
          type="button"
          onclick={() => (open = false)}
          class="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 font-bold text-xs transition-all {b2bInvoiceBtnIndex === 1 ? 'ring-2 ring-offset-2 ring-blue-500 scale-[1.01]' : ''}"
        >
          Tutup
        </button>
      </div>
    </div>
  </div>
{/if}
