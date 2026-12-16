<script lang="ts">
  import { Lock, X, Banknote } from "lucide-svelte";
  import { portal } from "$lib/actions/portal";
  import CashDenominationCounter from "$lib/components/pos/CashDenominationCounter.svelte";
  import { formatRupiah } from "@apoteku/core";
  import type { FinanceState } from "../financeController.svelte";
    import { RupiahSign } from "$lib/components/icons";

  let { finance }: { finance: FinanceState } = $props();
</script>

{#if finance.isCloseShiftModalOpen && finance.selectedShiftForClose}
  <div
    use:portal
    data-modal-overlay
    class="modal-overlay fixed inset-0 top-0 left-0 right-0 bottom-0 !m-0 !mt-0 !p-4 bg-[#0a192f]/50 backdrop-blur-md z-[100] flex items-center justify-center overflow-y-auto w-screen h-screen"
    onclick={(e) => {
      if (e.target === e.currentTarget) finance.isCloseShiftModalOpen = false;
    }}
    role="presentation"
  >
    <div class="bg-white/95 backdrop-blur-xl rounded-2xl {finance.closeShiftMode === 'DENOMINATION' ? 'max-w-xl' : 'max-w-md'} w-full p-6 shadow-2xl border border-white/80 space-y-4 animate-in fade-in zoom-in-95 duration-150 my-auto text-xs max-h-[92vh] flex flex-col">
      <div class="flex items-center justify-between border-b border-slate-100 pb-3 flex-shrink-0">
        <div class="flex items-center gap-2 text-slate-900 font-bold text-sm">
          <Lock class="w-5 h-5 text-brand-red-600" />
          <span>Tutup & Rekonsiliasi Shift Kasir</span>
        </div>
        <button
          onclick={() => (finance.isCloseShiftModalOpen = false)}
          class="p-1 text-slate-400 hover:text-slate-600 rounded-lg cursor-pointer"
          aria-label="Tutup"
        >
          <X class="w-5 h-5" />
        </button>
      </div>

      <div class="space-y-3 overflow-y-auto pr-1">
        <div class="bg-slate-50 p-3.5 rounded-xl border border-slate-200 space-y-1.5">
          <div class="flex justify-between">
            <span class="text-slate-500">Kode Shift:</span>
            <strong class="font-mono text-brand-blue">{finance.selectedShiftForClose.shiftCode}</strong>
          </div>
          <div class="flex justify-between">
            <span class="text-slate-500">Kasir:</span>
            <strong>{finance.selectedShiftForClose.cashierName} ({finance.selectedShiftForClose.shiftLabel})</strong>
          </div>
          <div class="flex justify-between">
            <span class="text-slate-500">Modal Awal Laci:</span>
            <strong class="font-mono">{formatRupiah(finance.selectedShiftForClose.initialCash)}</strong>
          </div>
          <div class="flex justify-between">
            <span class="text-slate-500">Non-Tunai (QRIS/EDC):</span>
            <strong class="font-mono text-emerald-700">{formatRupiah(finance.selectedShiftForClose.totalNonCash)}</strong>
          </div>
          {#if (finance.selectedShiftForClose.pettyCashOut ?? 0) > 0}
            <div class="flex justify-between text-amber-800 bg-amber-50 px-2 py-1 rounded-lg border border-amber-200">
              <span>Pengeluaran Kas Kecil Laci:</span>
              <strong class="font-mono text-brand-red-600">- {formatRupiah(finance.selectedShiftForClose.pettyCashOut || 0)}</strong>
            </div>
          {/if}
          {#if (finance.selectedShiftForClose.pettyCashIn ?? 0) > 0}
            <div class="flex justify-between text-emerald-800 bg-emerald-50 px-2 py-1 rounded-lg border border-emerald-200">
              <span>Pemasukan / Modal Kas Laci:</span>
              <strong class="font-mono text-emerald-600">+ {formatRupiah(finance.selectedShiftForClose.pettyCashIn || 0)}</strong>
            </div>
          {/if}
          {#if (finance.selectedShiftForClose.cashRefunds ?? 0) > 0}
            <div class="flex justify-between text-rose-800 bg-rose-50 px-2 py-1 rounded-lg border border-rose-200">
              <span>Refund Retur Penjualan:</span>
              <strong class="font-mono text-rose-600">- {formatRupiah(finance.selectedShiftForClose.cashRefunds || 0)}</strong>
            </div>
          {/if}
          <div class="pt-2 border-t border-slate-200 flex justify-between font-bold text-sm">
            <span>Tunai Sistem (Expected):</span>
            <span class="font-mono text-slate-900">{formatRupiah(finance.selectedShiftForClose.expectedCash)}</span>
          </div>
        </div>

        <!-- TAB SWITCH: HITUNG PECAHAN VS MANUAL -->
        <div class="flex items-center p-1 bg-slate-100 rounded-xl gap-1">
          <button
            type="button"
            onclick={() => (finance.closeShiftMode = "DENOMINATION")}
            class="flex-1 py-1.5 text-xs font-bold rounded-lg transition-all flex items-center justify-center gap-1.5 cursor-pointer {finance.closeShiftMode === 'DENOMINATION' ? 'bg-white text-blue-800 shadow-sm' : 'text-slate-600 hover:text-slate-900'}"
          >
            <Banknote class="w-3.5 h-3.5" />
            Hitung Pecahan
          </button>
          <button
            type="button"
            onclick={() => (finance.closeShiftMode = "DIRECT")}
            class="flex-1 py-1.5 text-xs font-bold rounded-lg transition-all flex items-center justify-center gap-1.5 cursor-pointer {finance.closeShiftMode === 'DIRECT' ? 'bg-white text-blue-800 shadow-sm' : 'text-slate-600 hover:text-slate-900'}"
          >
            <RupiahSign class="w-3.5 h-3.5" />
            Input Manual
          </button>
        </div>

        {#if finance.closeShiftMode === "DENOMINATION"}
          <CashDenominationCounter
            bind:counts={finance.closeShiftDenomCounts}
            expectedCash={finance.selectedShiftForClose.expectedCash}
            onTotalChange={(tot: number) => {
              finance.actualCountedCashInput = tot;
            }}
          />
        {:else}
          <div>
            <label for="cls-actual" class="font-bold text-slate-700 block mb-1">Uang Tunai Fisik Dihitung di Laci (Rp)</label>
            <input
              id="cls-actual"
              type="number"
              bind:value={finance.actualCountedCashInput}
              class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-mono font-bold text-brand-blue text-sm"
            />
            <div class="mt-1 font-mono text-[11px] {finance.closeShiftRecon?.status === 'BALANCED' ? 'text-emerald-600' : 'text-brand-red-600'} font-bold">
              Selisih: {formatRupiah(finance.closeShiftRecon?.cashDifference ?? 0)}
              {#if finance.closeShiftRecon?.status === "SURPLUS"}
                (Surplus / Kas Lebih)
              {:else if finance.closeShiftRecon?.status === "DEFICIT"}
                (Defisit / Kas Kurang)
              {:else}
                (Seimbang / Sesuai)
              {/if}
            </div>
          </div>
        {/if}

        <div>
          <label for="cls-notes" class="font-bold text-slate-700 block mb-1">Catatan Rekonsiliasi</label>
          <input
            id="cls-notes"
            type="text"
            bind:value={finance.closeShiftNotes}
            class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2"
          />
        </div>
      </div>

      <div class="border-t border-slate-100 pt-3 flex justify-end gap-2 flex-shrink-0">
        <button
          type="button"
          onclick={() => (finance.isCloseShiftModalOpen = false)}
          class="px-3 py-1.5 rounded-xl border border-slate-200 text-slate-600 font-bold cursor-pointer"
        >
          Batal
        </button>
        <button
          type="button"
          onclick={() => finance.handleConfirmCloseShift()}
          disabled={finance.isClosingShift}
          class="px-4 py-1.5 rounded-xl bg-brand-red-600 hover:bg-brand-red-700 text-white font-bold disabled:opacity-50 cursor-pointer"
        >
          {finance.isClosingShift ? "Menutup..." : "Konfirmasi Tutup Shift"}
        </button>
      </div>
    </div>
  </div>
{/if}
