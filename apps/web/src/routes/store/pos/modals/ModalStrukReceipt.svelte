<script lang="ts">
  import { Printer, X, Pill, Truck, FileText } from "lucide-svelte";
  import { portal } from "$lib/actions/portal";
  import ThermalReceiptSheet from "$lib/components/ui/ThermalReceiptSheet.svelte";
  import type { CheckoutResult, ThermalReceiptData } from "../types";
  import { MODE_CONFIG } from "../utils";

  let {
    open = $bindable(false),
    lastCheckoutResult,
    activeThermalReceipt,
    customerTypeDropdown = "general",
    receiptModalBtnIndex = 0,
    hasExtraReceiptBtn = false,
    onPrintThermal,
    onOpenEtiket,
    onOpenDeliverySlip,
    onOpenB2bInvoice
  }: {
    open?: boolean;
    lastCheckoutResult: CheckoutResult | null;
    activeThermalReceipt: ThermalReceiptData | null;
    customerTypeDropdown?: string;
    receiptModalBtnIndex?: number;
    hasExtraReceiptBtn?: boolean;
    onPrintThermal: () => void;
    onOpenEtiket: () => void;
    onOpenDeliverySlip: () => void;
    onOpenB2bInvoice: () => void;
  } = $props();

  let printBtnEl: HTMLButtonElement | null = $state(null);

  function handleModalKeydown(e: KeyboardEvent) {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      open = false;
      return;
    }
    const maxIdx = hasExtraReceiptBtn ? 2 : 1;
    if (e.key === "ArrowRight") {
      e.preventDefault();
      e.stopPropagation();
      receiptModalBtnIndex = (receiptModalBtnIndex + 1) % (maxIdx + 1);
      return;
    }
    if (e.key === "ArrowLeft") {
      e.preventDefault();
      e.stopPropagation();
      receiptModalBtnIndex = (receiptModalBtnIndex - 1 + (maxIdx + 1)) % (maxIdx + 1);
      return;
    }
    if (e.key === "Enter") {
      e.preventDefault();
      e.stopPropagation();
      if (receiptModalBtnIndex === 0) {
        onPrintThermal();
      } else if (receiptModalBtnIndex === 1 && hasExtraReceiptBtn) {
        if (lastCheckoutResult?.payload.customerType === "RESEP") onOpenEtiket();
        else if (lastCheckoutResult?.payload.customerType === "DELIVERY") onOpenDeliverySlip();
        else if (lastCheckoutResult?.payload.customerType === "GROSIR") onOpenB2bInvoice();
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
    class="modal-overlay print:!hidden fixed inset-0 top-0 left-0 right-0 bottom-0 bg-[#0a192f]/50 backdrop-blur-md z-[100] flex items-center justify-center p-4 overflow-y-auto"
    tabindex="-1"
    onkeydown={handleModalKeydown}
    role="presentation"
  >
    <div class="bg-white rounded-2xl max-w-lg w-full p-4 shadow-2xl border border-slate-200 space-y-4 my-auto">
      <div class="flex items-center justify-between pb-2 border-b border-slate-100">
        <div class="flex items-center gap-2">
          <Printer class="w-4 h-4 text-emerald-600" />
          <h3 class="text-sm font-bold text-slate-900">Nota Penjualan & Output Kasir</h3>
          <span class="px-2 py-0.5 rounded text-[10px] font-bold border {MODE_CONFIG[customerTypeDropdown]?.badgeBg || 'bg-slate-100'}">
            {lastCheckoutResult.payload.customerType}
          </span>
        </div>
        <button onclick={() => (open = false)} class="text-slate-400 hover:text-slate-600 p-1 cursor-pointer">
          <X class="w-4 h-4" />
        </button>
      </div>

      <!-- Thermal Paper Box -->
      <div class="bg-slate-100 p-3 rounded-xl overflow-y-auto max-h-[50vh] flex justify-center border border-slate-200">
        <ThermalReceiptSheet mode="preview" receipt={activeThermalReceipt} paperWidth="80mm" />
      </div>

      <!-- DYNAMIC OUTPUT BUTTONS BERDASARKAN KATEGORI -->
      <div class="space-y-2 pt-1 border-t border-slate-100">
        <div class="flex items-center gap-2">
          <button
            bind:this={printBtnEl}
            onclick={onPrintThermal}
            class="flex-1 py-2 px-4 rounded-xl bg-[#0c2e7a] hover:bg-[#091b42] text-white font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer shadow-sm transition-all {receiptModalBtnIndex === 0 ? 'ring-2 ring-offset-2 ring-blue-500 scale-[1.01]' : ''}"
          >
            <Printer class="w-4 h-4" />
            <span>Cetak Thermal (Enter)</span>
          </button>

          <!-- Output Tambahan: Etiket Obat jika RESEP -->
          {#if lastCheckoutResult.payload.customerType === "RESEP"}
            <button
              type="button"
              onclick={onOpenEtiket}
              class="py-2 px-3 rounded-xl bg-blue-50 hover:bg-blue-100 text-[#0c2e7a] border border-blue-200 font-bold text-xs flex items-center gap-1 cursor-pointer transition-all {receiptModalBtnIndex === 1 ? 'ring-2 ring-offset-2 ring-blue-500 scale-[1.01]' : ''}"
              title="Cetak Etiket Obat Putih / Biru"
            >
              <Pill class="w-3.5 h-3.5 text-blue-600" />
              <span>Etiket Obat</span>
            </button>
          {/if}

          <!-- Output Tambahan: Surat Jalan jika DELIVERY -->
          {#if lastCheckoutResult.payload.customerType === "DELIVERY"}
            <button
              type="button"
              onclick={onOpenDeliverySlip}
              class="py-2 px-3 rounded-xl bg-orange-50 hover:bg-orange-100 text-orange-900 border border-orange-200 font-bold text-xs flex items-center gap-1 cursor-pointer transition-all {receiptModalBtnIndex === 1 ? 'ring-2 ring-offset-2 ring-orange-500 scale-[1.01]' : ''}"
              title="Cetak Surat Jalan Antar Pasien"
            >
              <Truck class="w-3.5 h-3.5 text-orange-600" />
              <span>Surat Jalan</span>
            </button>
          {/if}

          <!-- Output Tambahan: Faktur Niaga jika GROSIR -->
          {#if lastCheckoutResult.payload.customerType === "GROSIR"}
            <button
              type="button"
              onclick={onOpenB2bInvoice}
              class="py-2 px-3 rounded-xl bg-purple-50 hover:bg-purple-100 text-purple-900 border border-purple-200 font-bold text-xs flex items-center gap-1 cursor-pointer transition-all {receiptModalBtnIndex === 1 ? 'ring-2 ring-offset-2 ring-purple-500 scale-[1.01]' : ''}"
              title="Cetak Faktur Niaga Grosir"
            >
              <FileText class="w-3.5 h-3.5 text-purple-600" />
              <span>Faktur B2B</span>
            </button>
          {/if}

          <button
            onclick={() => (open = false)}
            class="py-2 px-3 rounded-xl border border-slate-200 text-slate-600 font-bold text-xs cursor-pointer transition-all {receiptModalBtnIndex === (hasExtraReceiptBtn ? 2 : 1) ? 'ring-2 ring-offset-2 ring-blue-500 scale-[1.01]' : ''}"
          >
            Tutup
          </button>
        </div>
      </div>
    </div>
  </div>
{/if}
