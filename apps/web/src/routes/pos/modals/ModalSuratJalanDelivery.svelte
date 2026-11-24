<script lang="ts">
  import { Truck, X, Printer } from "lucide-svelte";
  import { portal } from "$lib/actions/portal";
  import { alertStore } from "$lib/stores/alertStore.svelte";
  import type { CheckoutResult } from "../types";

  let {
    open = $bindable(false),
    lastCheckoutResult,
    courierName = "Kurir Internal",
    deliveryRecipientPhone = "",
    deliveryAddress = "",
    deliverySlipBtnIndex = 0
  }: {
    open?: boolean;
    lastCheckoutResult: CheckoutResult | null;
    courierName?: string;
    deliveryRecipientPhone?: string;
    deliveryAddress?: string;
    deliverySlipBtnIndex?: number;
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
      deliverySlipBtnIndex = deliverySlipBtnIndex === 0 ? 1 : 0;
      return;
    }
    if (e.key === "Enter") {
      e.preventDefault();
      e.stopPropagation();
      if (deliverySlipBtnIndex === 0) {
        alertStore.toast("Surat jalan dicetak.", "success", "Cetak");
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
    <div class="bg-white rounded-2xl max-w-md w-full p-5 shadow-2xl border border-slate-200 space-y-4 my-auto">
      <div class="flex items-center justify-between pb-2 border-b border-slate-100">
        <h3 class="text-sm font-bold text-slate-900 flex items-center gap-2">
          <Truck class="w-4 h-4 text-orange-600" />
          <span>Surat Jalan Pengantaran Pasien (Delivery)</span>
        </h3>
        <button onclick={() => (open = false)} class="text-slate-400 hover:text-slate-600 p-1">
          <X class="w-4 h-4" />
        </button>
      </div>

      <div class="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-3 text-xs">
        <div class="text-center border-b border-slate-200 pb-2">
          <div class="font-black text-sm">SURAT JALAN PENGANTARAN OBAT</div>
          <div class="text-[10px] text-slate-500 font-mono">No. Ref: {lastCheckoutResult.invoiceNumber}</div>
        </div>

        <div class="space-y-1">
          <div class="flex justify-between"><span class="text-slate-500">Penerima:</span> <strong class="text-slate-900">{lastCheckoutResult.payload.patientName}</strong></div>
          <div class="flex justify-between"><span class="text-slate-500">Telepon / WA:</span> <strong class="text-slate-900">{lastCheckoutResult.payload.deliveryRecipientPhone || deliveryRecipientPhone || "-"}</strong></div>
          <div class="flex justify-between"><span class="text-slate-500">Alamat Antar:</span> <span class="text-right text-slate-800 font-medium max-w-[200px]">{lastCheckoutResult.payload.deliveryAddress || lastCheckoutResult.payload.deliveryRecipientAddress || deliveryAddress || "Alamat Pasien"}</span></div>
          <div class="flex justify-between"><span class="text-slate-500">Kurir Pengantar:</span> <span class="font-bold text-orange-800">{lastCheckoutResult.payload.deliveryCourier || courierName}</span></div>
          <div class="flex justify-between"><span class="text-slate-500">Metode Tagihan:</span> <span class="font-bold text-emerald-700">{lastCheckoutResult.payload.paymentMethod} (Rp {lastCheckoutResult.payload.grandTotal.toLocaleString("id-ID")})</span></div>
        </div>

        <div class="border-t border-slate-200 pt-2">
          <div class="font-bold text-[11px] mb-1">Rincian Paket Obat:</div>
          {#each lastCheckoutResult.payload.items as it}
            <div class="flex justify-between text-[11px] text-slate-700">
              <span>{it.name}</span>
              <span class="font-mono">{it.quantity} {it.selectedUnit}</span>
            </div>
          {/each}
        </div>

        <!-- Kolom Tanda Tangan -->
        <div class="grid grid-cols-2 gap-4 pt-4 text-center text-[10px]">
          <div>
            <div class="text-slate-500 mb-8">Kurir Pengantar,</div>
            <div class="border-t border-slate-300 pt-1 font-bold">({courierName})</div>
          </div>
          <div>
            <div class="text-slate-500 mb-8">Penerima Paket,</div>
            <div class="border-t border-slate-300 pt-1 font-bold">({lastCheckoutResult.payload.patientName})</div>
          </div>
        </div>
      </div>

      <div class="pt-2 border-t border-slate-100 flex items-center justify-end gap-2">
        <button
          bind:this={printBtnEl}
          type="button"
          onclick={() => {
            alertStore.toast("Surat jalan dicetak.", "success", "Cetak");
            open = false;
          }}
          class="px-4 py-2 rounded-xl bg-orange-600 hover:bg-orange-700 text-white font-bold text-xs flex items-center gap-1.5 transition-all {deliverySlipBtnIndex === 0 ? 'ring-2 ring-offset-2 ring-orange-500 scale-[1.01]' : ''}"
        >
          <Printer class="w-4 h-4" />
          <span>Cetak Surat Jalan</span>
        </button>
        <button
          type="button"
          onclick={() => (open = false)}
          class="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 font-bold text-xs transition-all {deliverySlipBtnIndex === 1 ? 'ring-2 ring-offset-2 ring-blue-500 scale-[1.01]' : ''}"
        >
          Tutup
        </button>
      </div>
    </div>
  </div>
{/if}
