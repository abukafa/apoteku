<script lang="ts">
  import { CheckCircle2, X } from "lucide-svelte";
  import { portal } from "$lib/actions/portal";
  import Select from "$lib/components/ui/Select.svelte";
  import { formatRupiah } from "@apoteku/core";
  import type { ReturnState } from "../returnController.svelte";

  let { ctrl }: { ctrl: ReturnState } = $props();
</script>

{#if ctrl.isResolvePbfModalOpen && ctrl.selectedSupplierReturn}
  <div
    use:portal
    data-modal-overlay
    class="modal-overlay fixed inset-0 top-0 left-0 right-0 bottom-0 !m-0 !mt-0 !p-4 bg-[#0a192f]/50 backdrop-blur-md z-[100] flex items-center justify-center overflow-y-auto w-screen h-screen"
    onclick={(e) => {
      if (e.target === e.currentTarget) ctrl.isResolvePbfModalOpen = false;
    }}
    role="presentation"
  >
    <div class="bg-white/95 backdrop-blur-xl rounded-2xl max-w-md w-full p-6 shadow-2xl border border-white/80 space-y-4 animate-in fade-in zoom-in-95 duration-150 my-auto text-xs">
      <div class="flex items-center justify-between border-b border-slate-100 pb-3">
        <div class="font-bold text-slate-900 flex items-center gap-2 text-sm">
          <CheckCircle2 class="w-5 h-5 text-emerald-600" />
          <span>Penyelesaian Klaim Retur PBF</span>
        </div>
        <button
          onclick={() => (ctrl.isResolvePbfModalOpen = false)}
          class="p-1 text-slate-400 hover:text-slate-600 rounded-lg"
          aria-label="Tutup"
        >
          <X class="w-5 h-5" />
        </button>
      </div>

      <div class="bg-slate-50 p-3 rounded-xl border border-slate-200 space-y-1">
        <div class="font-mono font-bold text-brand-blue">
          {ctrl.selectedSupplierReturn.returnNumber} • Ref: {ctrl.selectedSupplierReturn.invoiceRef}
        </div>
        <div class="font-bold text-slate-900">{ctrl.selectedSupplierReturn.supplierName}</div>
        <div class="text-slate-600">
          {ctrl.selectedSupplierReturn.productName} ({ctrl.selectedSupplierReturn.qty} {ctrl.selectedSupplierReturn.unit})
        </div>
        <div class="pt-2 border-t border-slate-200 flex justify-between font-bold">
          <span>Nilai Klaim:</span>
          <span class="font-mono text-brand-blue">{formatRupiah(ctrl.selectedSupplierReturn.totalValue)}</span>
        </div>
      </div>

      <div class="space-y-3">
        <div>
          <label for="res-type" class="font-bold text-slate-700 block mb-1">Hasil Penyelesaian PBF</label>
          <Select
            id="res-type"
            value={ctrl.resolveSettlementType}
            onchange={(val) => (ctrl.resolveSettlementType = val as "NOTA_KREDIT" | "TUKAR_BATCH")}
            options={[
              { value: "NOTA_KREDIT", label: "Nota Kredit (Potong Tagihan Faktur)" },
              { value: "TUKAR_BATCH", label: "Tukar Guling Batch Baru Diterima" }
            ]}
          />
        </div>
        <div>
          <label for="res-cn" class="font-bold text-slate-700 block mb-1">No. Nota Kredit (CN) / Surat Jalan Pengganti</label>
          <input
            id="res-cn"
            type="text"
            bind:value={ctrl.resolveCreditNoteNo}
            placeholder="Contoh: CN-012/PBF/2026"
            class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-mono font-bold"
          />
        </div>
      </div>

      <div class="border-t border-slate-100 pt-3 flex justify-end gap-2">
        <button
          type="button"
          onclick={() => (ctrl.isResolvePbfModalOpen = false)}
          class="px-3 py-1.5 rounded-xl border border-slate-200 text-slate-600 font-bold"
        >
          Batal
        </button>
        <button
          type="button"
          onclick={() => ctrl.handleConfirmResolvePbf()}
          class="px-4 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
        >
          Simpan & Selesaikan
        </button>
      </div>
    </div>
  </div>
{/if}
