<script lang="ts">
  import { CheckCircle2, X } from "lucide-svelte";
  import { portal } from "$lib/actions/portal";
  import type { PelayananState } from "../pelayananController.svelte";

  let { state }: { state: PelayananState } = $props();
</script>

{#if state.isPioModalOpen}
  <div
    use:portal
    data-modal-overlay
    class="modal-overlay print:!hidden fixed inset-0 top-0 left-0 right-0 bottom-0 !m-0 !mt-0 !p-4 bg-[#0a192f]/50 backdrop-blur-md z-[100] flex items-center justify-center overflow-y-auto w-screen h-screen"
    onclick={(e) => {
      if (e.target === e.currentTarget) state.isPioModalOpen = false;
    }}
    role="presentation"
  >
    <div class="bg-white/95 backdrop-blur-xl rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-white/80 space-y-4 animate-in fade-in zoom-in-95 duration-150 my-auto">
      <div class="flex items-center justify-between border-b border-slate-100 pb-3">
        <div class="flex items-center gap-2 text-slate-900 font-bold">
          <CheckCircle2 class="w-5 h-5 text-emerald-600" />
          <span>Penyerahan Obat & Dokumentasi PIO</span>
        </div>
        <button
          onclick={() => (state.isPioModalOpen = false)}
          class="p-1 text-slate-400 hover:text-slate-600 rounded-lg"
          aria-label="Tutup"
        >
          <X class="w-5 h-5" />
        </button>
      </div>

      <div class="bg-slate-50 rounded-xl p-3 border border-slate-200 text-xs space-y-1">
        <div class="flex justify-between">
          <span class="font-mono font-bold text-brand-blue">{state.pioForm.recipeNumber}</span>
          <span class="font-semibold text-slate-600">{state.pioForm.doctorName}</span>
        </div>
        <div class="font-bold text-slate-900 text-sm">{state.pioForm.patientName}</div>
        <div class="text-slate-600">{state.pioForm.drugSummary} • <strong>{state.pioForm.signa}</strong></div>
      </div>

      <div class="space-y-3 text-xs">
        <div>
          <label for="pio-allergy" class="font-bold text-slate-700 block mb-1">Konfirmasi Alergi & Kondisi Khusus</label>
          <input
            id="pio-allergy"
            type="text"
            bind:value={state.pioForm.allergyNote}
            class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2"
          />
        </div>
        <div>
          <label for="pio-points" class="font-bold text-slate-700 block mb-1">Materi Edukasi PIO (Aturan Pakai, Efek Samping, Penyimpanan)</label>
          <textarea
            id="pio-points"
            rows="3"
            bind:value={state.pioForm.pioPoints}
            class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2"
          ></textarea>
        </div>
        <div>
          <label for="pio-apt" class="font-bold text-slate-700 block mb-1">Apoteker Penyerah</label>
          <input
            id="pio-apt"
            type="text"
            bind:value={state.pioForm.pharmacistName}
            class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-bold"
          />
        </div>
      </div>

      <div class="border-t border-slate-100 pt-4 flex items-center justify-end gap-2">
        <button
          type="button"
          onclick={() => (state.isPioModalOpen = false)}
          class="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 font-bold text-xs hover:bg-slate-50"
        >
          Batal
        </button>
        <button
          type="button"
          disabled={state.isSubmittingPio}
          onclick={state.submitPioHandover}
          class="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-bold text-xs shadow-sm"
        >
          {state.isSubmittingPio ? "Menyimpan..." : "Selesaikan & Simpan PIO"}
        </button>
      </div>
    </div>
  </div>
{/if}
