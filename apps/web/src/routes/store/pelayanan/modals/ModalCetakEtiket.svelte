<script lang="ts">
  import { Printer, X } from "lucide-svelte";
  import { portal } from "$lib/actions/portal";
  import Select from "$lib/components/ui/Select.svelte";
  import type { PelayananState } from "../pelayananController.svelte";

  let { state }: { state: PelayananState } = $props();
</script>

{#if state.isEtiketModalOpen}
  <div
    use:portal
    data-modal-overlay
    class="modal-overlay print:!hidden fixed inset-0 top-0 left-0 right-0 bottom-0 !m-0 !mt-0 !p-4 bg-[#0a192f]/50 backdrop-blur-md z-[100] flex items-center justify-center overflow-y-auto w-screen h-screen"
    onclick={(e) => {
      if (e.target === e.currentTarget) state.isEtiketModalOpen = false;
    }}
    role="presentation"
  >
    <div class="bg-white/95 backdrop-blur-xl rounded-2xl {state.etiketModalLabels.length > 1 ? 'max-w-2xl' : 'max-w-md'} w-full p-6 shadow-2xl border border-white/80 space-y-4 animate-in fade-in zoom-in-95 duration-150 my-auto max-h-[92vh] overflow-y-auto scrollbar-minimalist">
      <div class="flex items-center justify-between border-b border-slate-100 pb-3">
        <div class="flex items-center gap-2 text-slate-900 font-bold">
          <Printer class="w-5 h-5 text-brand-blue" />
          <span>Cetak Etiket Obat</span>
          {#if state.etiketModalLabels.length > 1}
            <span class="px-2 py-0.5 rounded-full text-[11px] font-bold bg-blue-50 text-brand-blue border border-blue-200">
              {state.enabledEtiketLabels.length}/{state.etiketModalLabels.length} Etiket Dipilih
            </span>
          {/if}
        </div>
        <button
          onclick={() => (state.isEtiketModalOpen = false)}
          class="p-1 text-slate-400 hover:text-slate-600 rounded-lg"
          aria-label="Tutup"
        >
          <X class="w-5 h-5" />
        </button>
      </div>

      {#if state.etiketSourcePrescription && state.etiketSourcePrescription.items.length > 1}
        <div class="flex flex-wrap items-center justify-between gap-2 bg-slate-50 p-2.5 rounded-xl border border-slate-200 text-xs">
          <span class="font-semibold text-slate-600">
            Resep memuat {state.etiketSourcePrescription.items.length} item obat:
          </span>
          <div class="inline-flex rounded-lg bg-white border border-slate-200 p-0.5 gap-1">
            <button
              type="button"
              onclick={() => state.toggleEtiketSplitMode("per_item")}
              class="px-2.5 py-1 rounded-md font-bold text-[11px] transition-colors {state.etiketSplitMode === 'per_item' ? 'bg-brand-blue-700 text-white' : 'text-slate-600 hover:bg-slate-50'}"
            >
              Per Obat ({state.etiketSourcePrescription.items.length} Etiket)
            </button>
            <button
              type="button"
              onclick={() => state.toggleEtiketSplitMode("combined")}
              class="px-2.5 py-1 rounded-md font-bold text-[11px] transition-colors {state.etiketSplitMode === 'combined' ? 'bg-brand-blue-700 text-white' : 'text-slate-600 hover:bg-slate-50'}"
            >
              Gabung 1 Etiket
            </button>
          </div>
        </div>
      {/if}

      <div class="space-y-4">
        {#each state.etiketModalLabels as label, idx (label.id)}
          <div class="rounded-2xl border p-4 space-y-3 transition-opacity {label.enabled ? 'bg-white border-slate-200 shadow-2xs' : 'bg-slate-50/70 border-slate-200/70 opacity-60'}">
            <div class="flex items-center justify-between gap-2 pb-2 border-b border-slate-100">
              <label class="inline-flex items-center gap-2 cursor-pointer text-xs font-bold text-slate-800">
                <input
                  type="checkbox"
                  bind:checked={label.enabled}
                  class="w-4 h-4 rounded border-slate-300 text-brand-blue focus:ring-brand-blue"
                />
                <span class="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-mono text-[11px]">
                  {label.labelTag}
                </span>
                <span>Etiket #{idx + 1}</span>
              </label>
              <span class="text-[11px] font-mono text-slate-400">{label.recipeNumber || "-"}</span>
            </div>

            <div class="grid grid-cols-2 gap-2.5 text-xs">
              <div class="col-span-2 sm:col-span-1">
                <label for="mdl-etk-type-{idx}" class="font-bold text-slate-700 block mb-1">Jenis Etiket</label>
                <Select
                  id="mdl-etk-type-{idx}"
                  value={label.type}
                  onchange={(val) => (label.type = val as "PUTIH" | "BIRU")}
                  options={[
                    { value: "PUTIH", label: "Etiket Putih (Obat Dalam)" },
                    { value: "BIRU", label: "Etiket Biru (Obat Luar)" }
                  ]}
                />
              </div>
              <div class="col-span-2 sm:col-span-1">
                <label for="mdl-etk-patient-{idx}" class="font-bold text-slate-700 block mb-1">Pasien</label>
                <input
                  id="mdl-etk-patient-{idx}"
                  type="text"
                  bind:value={label.patientName}
                  placeholder="Nama pasien..."
                  class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5 font-bold"
                />
              </div>
              <div>
                <label for="mdl-etk-signa-{idx}" class="font-bold text-slate-700 block mb-1">Signa</label>
                <input
                  id="mdl-etk-signa-{idx}"
                  type="text"
                  bind:value={label.signa}
                  placeholder="3 x Sehari 1..."
                  class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5 font-bold text-brand-blue"
                />
              </div>
              <div>
                <label for="mdl-etk-inst-{idx}" class="font-bold text-slate-700 block mb-1">Instruksi</label>
                <input
                  id="mdl-etk-inst-{idx}"
                  type="text"
                  bind:value={label.instruction}
                  placeholder="Sesudah Makan..."
                  class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5"
                />
              </div>
              <div class="col-span-2">
                <label for="mdl-etk-drug-{idx}" class="font-bold text-slate-700 block mb-1">Nama Obat & Jumlah</label>
                <input
                  id="mdl-etk-drug-{idx}"
                  type="text"
                  bind:value={label.drugName}
                  placeholder="Nama obat..."
                  class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5"
                />
              </div>
            </div>

            <div class="p-3.5 border-2 rounded-xl text-center space-y-1.5 text-xs {label.type === 'BIRU' ? 'bg-blue-50/80 border-blue-400 text-blue-950' : 'bg-white border-slate-300 text-slate-900'}">
              <div class="font-extrabold uppercase text-[11px]">{label.branchName}</div>
              <div class="text-[10px] opacity-75">
                No: <strong>{label.recipeNumber || "-"}</strong> • Pasien: <strong>{label.patientName || "-"}</strong>
              </div>
              <div class="p-2 rounded-lg font-black {label.type === 'BIRU' ? 'bg-white text-blue-900 border border-blue-200' : 'bg-blue-50 text-brand-blue'}">
                {label.signa || "-"}
                <div class="text-[10px] font-semibold opacity-80">{label.instruction || "-"}</div>
              </div>
              <div class="text-[11px] font-semibold">{label.drugName || "-"}</div>
              {#if label.type === "BIRU"}
                <div class="text-[10px] font-black text-brand-red-600 uppercase pt-1 border-t border-blue-200">
                  OBAT LUAR - TIDAK BOLEH DITELAN
                </div>
              {/if}
            </div>
          </div>
        {/each}
      </div>

      <div class="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
        <button
          type="button"
          onclick={() => (state.isEtiketModalOpen = false)}
          class="px-3 py-1.5 rounded-xl border border-slate-200 text-slate-600 font-bold text-xs hover:bg-slate-50"
        >
          Batal
        </button>
        <button
          type="button"
          disabled={state.enabledEtiketLabels.length === 0}
          onclick={state.handlePrintEtiket}
          class="px-4 py-1.5 rounded-xl bg-brand-blue-700 hover:bg-brand-blue-800 disabled:bg-slate-300 disabled:cursor-not-allowed text-white font-bold text-xs shadow-sm"
        >
          {state.enabledEtiketLabels.length > 1 ? `Cetak ${state.enabledEtiketLabels.length} Etiket` : "Cetak Sekarang"}
        </button>
      </div>
    </div>
  </div>
{/if}

<!-- LEMBAR CETAK KHUSUS LABEL ETIKET (58mm x 40mm PER LABEL, HANYA TAMPIL SAAT PRINT) -->
{#if state.isPrintingEtiket}
  <div
    use:portal
    id="etiket-print-sheet"
    class="etiket-print-sheet hidden print:block"
    aria-hidden="true"
  >
    {#each state.enabledEtiketLabels as label (label.id)}
      <div class="etiket-print-card text-[10px] leading-tight">
        <div class="text-center border-b border-black pb-1 mb-1">
          <div class="font-bold text-[10px] uppercase">{label.branchName}</div>
          {#if label.branchAddress}
            <div class="text-[8px]">{label.branchAddress}</div>
          {/if}
          <div class="text-[8px]">Apoteker: {label.pharmacistName}</div>
        </div>

        <div class="flex justify-between text-[8.5px] border-b border-dashed border-black pb-0.5 mb-1">
          <span>No: <strong>{label.recipeNumber || "-"}</strong></span>
          <span>Tgl: {label.date}</span>
        </div>

        <div class="text-[9.5px] mb-1">
          Pasien: <strong>{label.patientName || "-"}</strong>
        </div>

        <div class="text-center border border-black py-1 px-1 mb-1 font-bold text-[10.5px]">
          <div>{label.signa || "-"}</div>
          <div class="text-[8.5px] font-semibold">{label.instruction || "-"}</div>
        </div>

        <div class="text-[9px] font-semibold break-words">
          {label.drugName || "-"}
        </div>

        <div class="flex justify-between items-center text-[8px] pt-1 mt-1 border-t border-black">
          <span>BUD: {label.budDate}</span>
          <span class="font-bold uppercase">
            {label.type === "BIRU" ? "OBAT LUAR" : "OBAT DALAM"}
          </span>
        </div>
      </div>
    {/each}
  </div>
{/if}
