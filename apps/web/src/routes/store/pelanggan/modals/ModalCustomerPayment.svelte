<script lang="ts">
  import { CreditCard, X } from "lucide-svelte";
  import { portal } from "$lib/actions/portal";
  import Select from "$lib/components/ui/Select.svelte";
  import { formatRupiah, calculateDebtSettlement } from "@apoteku/core";
  import type { CustomerState } from "../customerController.svelte";

  let { ctrl }: { ctrl: CustomerState } = $props();
</script>

{#if ctrl.isReceiveDebtPaymentOpen && ctrl.selectedDebtCustomer}
  <div
    use:portal
    data-modal-overlay
    class="modal-overlay fixed inset-0 top-0 left-0 right-0 bottom-0 !m-0 !mt-0 !p-4 bg-[#0a192f]/50 backdrop-blur-md z-[100] flex items-center justify-center overflow-y-auto w-screen h-screen"
    onclick={(e) => {
      if (e.target === e.currentTarget) ctrl.isReceiveDebtPaymentOpen = false;
    }}
    role="presentation"
  >
    <div class="bg-white/95 backdrop-blur-xl rounded-2xl max-w-md w-full p-6 shadow-2xl border border-white/80 space-y-4 animate-in fade-in zoom-in-95 duration-150 my-auto">
      <div class="flex items-center justify-between border-b border-slate-100 pb-3">
        <div class="flex items-center gap-2 text-slate-900 font-bold">
          <CreditCard class="w-5 h-5 text-brand-blue" />
          <span>Penerimaan Pembayaran Piutang Pasien</span>
        </div>
        <button
          onclick={() => (ctrl.isReceiveDebtPaymentOpen = false)}
          class="p-1 text-slate-400 hover:text-slate-600 rounded-lg cursor-pointer"
          aria-label="Tutup"
        >
          <X class="w-5 h-5" />
        </button>
      </div>

      <div class="space-y-3 text-xs">
        <div class="bg-slate-50 p-3 rounded-xl border border-slate-100 space-y-1">
          <div class="text-slate-500 text-[11px]">Nama Pasien / Debitur:</div>
          <div class="font-bold text-slate-900 text-sm">{ctrl.selectedDebtCustomer.customerName}</div>
          <div class="font-mono text-slate-600 text-xs">No. Bon: {ctrl.selectedDebtCustomer.invoiceRef}</div>
          <div class="flex justify-between pt-2 border-t border-slate-200 font-bold">
            <span class="text-slate-500">Saldo Piutang:</span>
            <span class="text-brand-red-600 font-mono">{formatRupiah(ctrl.selectedDebtCustomer.totalDebt)}</span>
          </div>
        </div>

        <div>
          <label for="pay-meth" class="font-bold text-slate-700 block mb-1">Metode Penerimaan</label>
          <Select
            id="pay-meth"
            bind:value={ctrl.debtPaymentMethod}
            options={[
              "KAS_TUNAI (Tunai Kasir)",
              "TRANSFER_BANK (Transfer Rekening Apotek)",
              "QRIS_DINAMIS (Scan QRIS Kasir)"
            ]}
          />
        </div>

        <div>
          <label for="debt-pay-amount" class="font-bold text-slate-700 block mb-1">Nominal Diterima (Rp)</label>
          <input
            id="debt-pay-amount"
            type="number"
            bind:value={ctrl.debtPaymentAmount}
            max={ctrl.selectedDebtCustomer.totalDebt}
            class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-mono font-bold text-slate-900 text-sm"
          />
        </div>

        {#if ctrl.selectedDebtCustomer}
          {@const settlement = calculateDebtSettlement(ctrl.selectedDebtCustomer.totalDebt, 0, ctrl.debtPaymentAmount)}
          <div class="p-2.5 rounded-xl border text-[11px] font-mono {settlement.isPaidOff ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-blue-50 border-blue-200 text-blue-800'}">
            <div class="flex justify-between">
              <span>Sisa Piutang:</span>
              <span class="font-bold">{formatRupiah(settlement.remainingDebt)}</span>
            </div>
            {#if settlement.isPaidOff}
              <div class="text-[10px] font-bold text-emerald-600 mt-0.5">LUNAS SEPENUHNYA</div>
            {/if}
          </div>
        {/if}
      </div>

      <div class="border-t border-slate-100 pt-3 flex items-center justify-end gap-2">
        <button
          type="button"
          onclick={() => (ctrl.isReceiveDebtPaymentOpen = false)}
          class="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 font-bold text-xs hover:bg-slate-50 cursor-pointer"
        >
          Batal
        </button>
        <button
          type="button"
          onclick={() => ctrl.handleSaveDebtPayment()}
          class="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-sm cursor-pointer"
        >
          Simpan & Cetak Kwitansi
        </button>
      </div>
    </div>
  </div>
{/if}
