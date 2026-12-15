<script lang="ts">
  import { ExternalLink, Paperclip, X } from "lucide-svelte";
  import { portal } from "$lib/actions/portal";
  import { formatRupiah } from "@apoteku/core";
  import type { PelayananState } from "../pelayananController.svelte";

  let { state }: { state: PelayananState } = $props();
</script>

{#if state.isDetailModalOpen && state.selectedPrescription}
  <div
    use:portal
    data-modal-overlay
    class="modal-overlay print:!hidden fixed inset-0 top-0 left-0 right-0 bottom-0 !m-0 !mt-0 !p-4 bg-[#0a192f]/50 backdrop-blur-md z-[100] flex items-center justify-center overflow-y-auto w-screen h-screen"
    onclick={(e) => {
      if (e.target === e.currentTarget) state.isDetailModalOpen = false;
    }}
    role="presentation"
  >
    <div class="bg-white/95 backdrop-blur-xl rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-white/80 space-y-4 animate-in fade-in zoom-in-95 duration-150 my-auto">
      <div class="flex items-center justify-between border-b border-slate-100 pb-3">
        <div>
          <div class="font-mono font-bold text-brand-blue text-xs">{state.selectedPrescription.recipeNumber}</div>
          <div class="text-slate-900 font-bold text-sm">{state.selectedPrescription.patientName}</div>
        </div>
        <button
          onclick={() => (state.isDetailModalOpen = false)}
          class="p-1 text-slate-400 hover:text-slate-600 rounded-lg"
          aria-label="Tutup"
        >
          <X class="w-5 h-5" />
        </button>
      </div>

      <div class="grid grid-cols-2 gap-2 bg-slate-50 p-3 rounded-xl border border-slate-200 text-xs">
        <div>Dokter: <strong>{state.selectedPrescription.doctorName}</strong></div>
        <div>Tipe: <strong>{state.selectedPrescription.type} ({state.selectedPrescription.rCount} R/)</strong></div>
        <div>Signa: <strong>{state.selectedPrescription.signa}</strong></div>
        <div>BUD: <strong class="font-mono">{state.selectedPrescription.budDate}</strong></div>
        <div class="col-span-2">Alergi: <strong>{state.selectedPrescription.clinicalScreening.allergyHistory}</strong></div>
        <div class="col-span-2 flex flex-wrap gap-2 pt-1 text-[11px]">
          <span class="px-2 py-0.5 rounded font-semibold {state.selectedPrescription.clinicalScreening.adminComplete ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-200 text-slate-600'}">
            Administratif: {state.selectedPrescription.clinicalScreening.adminComplete ? "Lolos" : "Belum"}
          </span>
          <span class="px-2 py-0.5 rounded font-semibold {state.selectedPrescription.clinicalScreening.doseVerified ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-200 text-slate-600'}">
            Dosis: {state.selectedPrescription.clinicalScreening.doseVerified ? "Terverifikasi" : "Belum"}
          </span>
          <span class="px-2 py-0.5 rounded font-semibold {state.selectedPrescription.clinicalScreening.noInteraction ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-200 text-slate-600'}">
            Bebas Interaksi: {state.selectedPrescription.clinicalScreening.noInteraction ? "Aman" : "Perlu Cek"}
          </span>
        </div>
      </div>

      {#if state.selectedPrescription.prescriptionImageUrl}
        <div class="flex items-center justify-between bg-blue-50/60 p-2.5 rounded-xl border border-blue-100 text-xs">
          <span class="font-semibold text-slate-700 flex items-center gap-1.5">
            <Paperclip class="w-4 h-4 text-brand-blue" />
            Lampiran Resep Fisik Tersedia
          </span>
          <a
            href={state.selectedPrescription.prescriptionImageUrl}
            target="_blank"
            rel="noopener noreferrer"
            class="inline-flex items-center gap-1 font-bold text-brand-blue hover:underline"
          >
            <span>Lihat Berkas</span>
            <ExternalLink class="w-3.5 h-3.5" />
          </a>
        </div>
      {/if}

      <div class="space-y-2 text-xs">
        <div class="font-bold text-slate-800">Daftar Komposisi Obat (R/)</div>
        <div class="divide-y divide-slate-100 border border-slate-200 rounded-xl">
          {#each state.selectedPrescription.items as item, i}
            <div class="p-2.5 flex items-center justify-between">
              <div>
                <div class="font-bold text-slate-800">R/{i + 1} {item.productName}</div>
                <div class="text-[11px] text-slate-500">{item.dosageNote}</div>
              </div>
              <div class="text-right font-mono">
                <div>{item.qty} {item.unit} &times; {formatRupiah(item.unitPrice)}</div>
                <div class="font-bold text-slate-900">{formatRupiah(item.qty * item.unitPrice)}</div>
              </div>
            </div>
          {/each}
        </div>
      </div>

      <div class="flex items-center justify-between pt-2 border-t border-slate-100 text-xs">
        <span class="text-slate-500">
          Tuslah {formatRupiah(state.selectedPrescription.tuslah)} + Embalase {formatRupiah(state.selectedPrescription.embalase)}
        </span>
        <span class="font-mono font-black text-brand-blue text-sm">
          Total: {formatRupiah(state.selectedPrescription.totalPrice)}
        </span>
      </div>
    </div>
  </div>
{/if}
