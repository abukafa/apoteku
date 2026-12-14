<script lang="ts">
  import { Truck, X } from "lucide-svelte";
  import { portal } from "$lib/actions/portal";
  import Select from "$lib/components/ui/Select.svelte";
  import { formatRupiah, calculateDebtSettlement } from "@apoteku/core";
  import type { SupplierState } from "../supplierController.svelte";

  let { ctrl }: { ctrl: SupplierState } = $props();
</script>

{#if ctrl.isPayPbfDebtModalOpen && ctrl.selectedPbfDebt}
  <div
    use:portal
    data-modal-overlay
    class="modal-overlay fixed inset-0 top-0 left-0 right-0 bottom-0 !m-0 !mt-0 !p-4 bg-[#0a192f]/50 backdrop-blur-md z-[100] flex items-center justify-center overflow-y-auto w-screen h-screen"
    onclick={(e) => {
      if (e.target === e.currentTarget) ctrl.isPayPbfDebtModalOpen = false;
    }}
    role="presentation"
  >
    <div class="bg-white/95 backdrop-blur-xl rounded-2xl max-w-md w-full p-6 shadow-2xl border border-white/80 space-y-4 animate-in fade-in zoom-in-95 duration-150 my-auto">
      <div class="flex items-center justify-between border-b border-slate-100 pb-3">
        <div class="flex items-center gap-2 text-slate-900 font-bold">
          <Truck class="w-5 h-5 text-brand-blue" />
          <span>Pembayaran Hutang PBF</span>
        </div>
        <button
          onclick={() => (ctrl.isPayPbfDebtModalOpen = false)}
          class="p-1 text-slate-400 hover:text-slate-600 rounded-lg"
          aria-label="Tutup"
        >
          <X class="w-5 h-5" />
        </button>
      </div>

      <div class="space-y-3 text-xs">
        <div class="bg-slate-50 p-3 rounded-xl border border-slate-100 space-y-1">
          <div class="text-slate-500 text-[11px]">Distributor Dituju:</div>
          <div class="font-bold text-slate-900 text-sm">{ctrl.selectedPbfDebt.supplierName}</div>
          <div class="font-mono text-slate-600 text-xs">Faktur Ref: {ctrl.selectedPbfDebt.invoiceRef}</div>
          <div class="flex justify-between pt-2 border-t border-slate-200 font-bold">
            <span class="text-slate-500">Sisa Tagihan:</span>
            <span class="text-brand-red-600 font-mono">{formatRupiah(ctrl.selectedPbfDebt.totalDebt)}</span>
          </div>
        </div>

        <div>
          <label for="pbf-pay-meth" class="font-bold text-slate-700 block mb-1">Metode / Akun Pengeluaran Kas-Bank</label>
          <Select
            id="pbf-pay-meth"
            bind:value={ctrl.pbfPaymentMethod}
            options={[
              "TRANSFER_BRI (Rekening BRI Apotek)",
              "TRANSFER_MANDIRI (Rekening Mandiri)",
              "BILYET_GIRO (Giro Bank)",
              "KAS_KASIR (Kas Operasional)"
            ]}
          />
        </div>

        <div>
          <div class="flex items-center justify-between mb-1">
            <label for="pbf-pay-amount" class="font-bold text-slate-700">Nominal Pembayaran (Rp)</label>
            <button
              type="button"
              onclick={() => {
                if (ctrl.selectedPbfDebt) {
                  ctrl.pbfPaymentAmount = ctrl.selectedPbfDebt.totalDebt;
                }
              }}
              class="text-[10px] font-bold text-brand-blue hover:underline"
            >
              Bayar Lunas Penuh
            </button>
          </div>
          <input
            id="pbf-pay-amount"
            type="number"
            min="1"
            max={ctrl.selectedPbfDebt.totalDebt}
            bind:value={ctrl.pbfPaymentAmount}
            class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-mono font-bold text-slate-900 text-sm"
          />
          {#if ctrl.selectedPbfDebt && ctrl.pbfPaymentAmount > 0}
            {@const settlement = calculateDebtSettlement(ctrl.selectedPbfDebt.totalDebt, 0, ctrl.pbfPaymentAmount)}
            <div class="text-[10px] mt-1 font-medium {settlement.isPaidOff ? 'text-emerald-600' : 'text-amber-600'}">
              Sisa tagihan setelah pembayaran: {formatRupiah(settlement.remainingDebt)} (Status: {settlement.isPaidOff ? 'LUNAS' : 'SEBAGIAN/PARTIAL'})
            </div>
          {/if}
        </div>

        <div>
          <label for="pbf-pay-ref" class="font-bold text-slate-700 block mb-1">No. Bukti / Referensi Bank (Opsional)</label>
          <input
            id="pbf-pay-ref"
            type="text"
            bind:value={ctrl.pbfPaymentRef}
            placeholder="Contoh: TF-BRI-99821 atau No. Warkat Giro"
            class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-mono text-xs"
          />
        </div>
      </div>

      <div class="border-t border-slate-100 pt-3 flex items-center justify-end gap-2">
        <button
          type="button"
          onclick={() => (ctrl.isPayPbfDebtModalOpen = false)}
          disabled={ctrl.isSavingPayment}
          class="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 font-bold text-xs hover:bg-slate-50"
        >
          Batal
        </button>
        <button
          type="button"
          onclick={() => ctrl.handleSavePbfPayment()}
          disabled={ctrl.isSavingPayment}
          class="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-sm disabled:opacity-50 inline-flex items-center gap-1.5"
        >
          {#if ctrl.isSavingPayment}
            <div class="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
            <span>Memproses...</span>
          {:else}
            <span>Konfirmasi Bayar</span>
          {/if}
        </button>
      </div>
    </div>
  </div>
{/if}
