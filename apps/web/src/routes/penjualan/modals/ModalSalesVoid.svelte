<script lang="ts">
  import { Ban, X } from "lucide-svelte";
  import { portal } from "$lib/actions/portal";
  import { formatRupiah } from "@apoteku/core";
  import type { SalesState } from "../salesController.svelte";

  let { sales }: { sales: SalesState } = $props();
</script>

{#if sales.isVoidModalOpen && sales.transactionToVoid}
  <div
    use:portal
    data-modal-overlay
    class="modal-overlay fixed inset-0 top-0 left-0 right-0 bottom-0 !m-0 !mt-0 !p-4 bg-[#0a192f]/50 backdrop-blur-md z-[110] flex items-center justify-center overflow-y-auto w-screen h-screen"
    onclick={(e) => {
      if (e.target === e.currentTarget && !sales.isSubmittingVoid) sales.isVoidModalOpen = false;
    }}
    role="presentation"
  >
    <div class="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-red-200 overflow-hidden animate-in fade-in zoom-in duration-150">
      <div class="p-4 bg-red-50 border-b border-red-100 flex items-center justify-between">
        <div class="flex items-center gap-2 text-red-900 font-bold text-sm">
          <Ban class="w-5 h-5 text-red-600" />
          <span>Batalkan Transaksi (Void Nota)</span>
        </div>
        <button
          onclick={() => (sales.isVoidModalOpen = false)}
          disabled={sales.isSubmittingVoid}
          class="text-slate-400 hover:text-slate-600 p-1 rounded-lg cursor-pointer"
          aria-label="Tutup"
        >
          <X class="w-4 h-4" />
        </button>
      </div>

      <div class="p-5 space-y-4 text-xs">
        <div class="p-3 bg-amber-50 border border-amber-200 rounded-xl text-amber-900 leading-relaxed">
          <strong>Perhatian:</strong> Tindakan ini akan membatalkan nota <strong>{sales.transactionToVoid.invoiceNo || sales.transactionToVoid.invoiceNumber}</strong> ({formatRupiah(sales.transactionToVoid.grandTotal)}). Seluruh stok obat pada nota ini akan otomatis <strong>dikembalikan ke batch rak apotek</strong>.
        </div>

        <div>
          <label for="void-reason" class="block font-bold text-slate-700 mb-1">
            Alasan Pembatalan Nota <span class="text-red-500">*</span>
          </label>
          <textarea
            id="void-reason"
            bind:value={sales.voidReason}
            rows={3}
            placeholder="Contoh: Pelanggan salah pilih obat, salah input jumlah, salah metode bayar..."
            class="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-xs text-slate-800 focus:bg-white focus:ring-2 focus:ring-red-500/20 focus:border-red-500 resize-none"
          ></textarea>
        </div>
      </div>

      <div class="p-4 bg-slate-50 border-t border-slate-100 flex items-center justify-end gap-2">
        <button
          type="button"
          onclick={() => (sales.isVoidModalOpen = false)}
          disabled={sales.isSubmittingVoid}
          class="px-4 py-2 rounded-xl border border-slate-200 hover:bg-slate-100 text-slate-600 text-xs font-bold cursor-pointer"
        >
          Batal
        </button>
        <button
          type="button"
          onclick={() => sales.handleConfirmVoid()}
          disabled={sales.isSubmittingVoid || !sales.voidReason.trim()}
          class="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-sm cursor-pointer"
        >
          {#if sales.isSubmittingVoid}
            <div class="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
            <span>Memproses Void...</span>
          {:else}
            <Ban class="w-4 h-4" />
            <span>Ya, Batalkan Nota</span>
          {/if}
        </button>
      </div>
    </div>
  </div>
{/if}
