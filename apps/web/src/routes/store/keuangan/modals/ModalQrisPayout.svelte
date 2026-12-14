<script lang="ts">
  import { CreditCard, X } from "lucide-svelte";
  import { portal } from "$lib/actions/portal";
  import { formatRupiah } from "@apoteku/core";
  import { tenantStore } from "$lib/stores/tenantStore.svelte";
  import type { FinanceState } from "../financeController.svelte";

  let { finance }: { finance: FinanceState } = $props();
</script>

{#if finance.isPayoutModalOpen}
  <div
    use:portal
    data-modal-overlay
    class="modal-overlay fixed inset-0 top-0 left-0 right-0 bottom-0 !m-0 !mt-0 !p-4 bg-[#0a192f]/50 backdrop-blur-md z-[100] flex items-center justify-center overflow-y-auto w-screen h-screen"
    onclick={(e) => {
      if (e.target === e.currentTarget) finance.isPayoutModalOpen = false;
    }}
    role="presentation"
  >
    <div class="bg-white/95 backdrop-blur-xl rounded-2xl max-w-md w-full p-6 shadow-2xl border border-white/80 space-y-4 animate-in fade-in zoom-in-95 duration-150 my-auto">
      <div class="flex items-center justify-between border-b border-slate-100 pb-3">
        <div class="flex items-center gap-2 text-slate-900 font-bold">
          <CreditCard class="w-5 h-5 text-brand-blue" />
          <span>Penarikan Dana QRIS (Payout)</span>
        </div>
        <button
          onclick={() => (finance.isPayoutModalOpen = false)}
          class="p-1 text-slate-400 hover:text-slate-600 rounded-lg cursor-pointer"
          aria-label="Tutup"
        >
          <X class="w-5 h-5" />
        </button>
      </div>

      {#if finance.payoutSuccess}
        <div class="p-3 bg-emerald-50 text-emerald-800 rounded-xl text-xs font-bold border border-emerald-200 flex items-center gap-2">
          <span>{finance.payoutSuccess}</span>
        </div>
      {:else}
        <div class="space-y-3 text-xs">
          <div class="bg-slate-50 p-3 rounded-xl border border-slate-100 space-y-1.5">
            <div class="text-slate-500 text-[11px]">Rekening Bank Tujuan:</div>
            <div class="font-bold text-slate-800 text-sm">{tenantStore.primaryBankAccount.bank}</div>
            <div class="font-mono text-slate-700">No. Rek: <strong>{tenantStore.primaryBankAccount.accountNumber}</strong></div>
            <div class="text-[11px] text-slate-500">A/N: {tenantStore.primaryBankAccount.accountHolder}</div>
          </div>

          <div>
            <label for="payout-amount" class="font-bold text-slate-700 block mb-1">Nominal Penarikan (Rp)</label>
            <input
              id="payout-amount"
              type="number"
              bind:value={finance.payoutAmount}
              max={finance.qrisBalance}
              class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-mono font-bold text-slate-900 text-sm"
            />
            <div class="text-[10px] text-slate-400 mt-1">Maksimal penarikan: {formatRupiah(finance.qrisBalance)} (Bebas biaya admin)</div>
          </div>
        </div>

        <div class="border-t border-slate-100 pt-3 flex items-center justify-end gap-2">
          <button
            type="button"
            onclick={() => (finance.isPayoutModalOpen = false)}
            class="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 font-bold text-xs hover:bg-slate-50 cursor-pointer"
          >
            Batal
          </button>
          <button
            type="button"
            onclick={() => finance.handlePayoutSubmit()}
            disabled={finance.isSubmittingPayout}
            class="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-sm disabled:opacity-50 cursor-pointer"
          >
            {finance.isSubmittingPayout ? "Memproses..." : "Proses Penarikan Dana"}
          </button>
        </div>
      {/if}
    </div>
  </div>
{/if}
