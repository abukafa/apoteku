<script lang="ts">
  import { Stethoscope, X, Check } from "lucide-svelte";
  import { portal } from "$lib/actions/portal";
  import type { ClinicService } from "../types";

  let {
    open = $bindable(false),
    clinicServices = [],
    serviceFee = 0,
    modalSelectedServiceId = $bindable(null),
    modalServiceFee = $bindable(0),
    modalServiceFeeNote = $bindable(""),
    onApply,
    onRemove,
    onClose
  }: {
    open?: boolean;
    clinicServices: ClinicService[];
    serviceFee?: number;
    modalSelectedServiceId?: string | null;
    modalServiceFee?: number;
    modalServiceFeeNote?: string;
    onApply: () => void;
    onRemove: () => void;
    onClose: () => void;
  } = $props();

  let modalFeeAmountInputEl: HTMLInputElement | null = $state(null);
  let selectedServiceIndex = $state(0);

  let activeServices = $derived(clinicServices.filter((s) => s.isActive !== false));

  function selectPresetService(srv: ClinicService) {
    modalSelectedServiceId = srv.id;
    modalServiceFee = Number(srv.tariff ?? srv.fee ?? 0);
    modalServiceFeeNote = srv.name || srv.serviceName || "Layanan Apotek";
  }

  function handleModalKeydown(e: KeyboardEvent) {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      onClose();
      return;
    }
    if (e.key === "ArrowDown") {
      if (activeServices.length > 0) {
        e.preventDefault();
        e.stopPropagation();
        selectedServiceIndex = (selectedServiceIndex + 1) % activeServices.length;
        selectPresetService(activeServices[selectedServiceIndex]);
      }
      return;
    }
    if (e.key === "ArrowUp") {
      if (activeServices.length > 0) {
        e.preventDefault();
        e.stopPropagation();
        selectedServiceIndex = (selectedServiceIndex - 1 + activeServices.length) % activeServices.length;
        selectPresetService(activeServices[selectedServiceIndex]);
      }
      return;
    }
    if (e.key === "Enter") {
      e.preventDefault();
      e.stopPropagation();
      onApply();
    }
  }

  $effect(() => {
    if (open) {
      setTimeout(() => {
        modalFeeAmountInputEl?.focus();
        modalFeeAmountInputEl?.select();
      }, 50);
    }
  });
</script>

{#if open}
  <div
    use:portal
    data-modal-overlay
    class="modal-overlay print:!hidden fixed inset-0 bg-[#0a192f]/60 backdrop-blur-md z-[110] flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
    tabindex="-1"
    onkeydown={handleModalKeydown}
    role="presentation"
  >
    <div class="bg-white rounded-2xl max-w-lg w-full p-5 shadow-2xl border border-slate-200 flex flex-col max-h-[90vh] my-auto animate-fadeIn">
      <!-- Modal Header -->
      <div class="flex items-center justify-between pb-3 border-b border-slate-100 flex-shrink-0">
        <div class="flex items-center gap-2.5">
          <div class="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center border border-emerald-100 shadow-2xs">
            <Stethoscope class="w-5 h-5" />
          </div>
          <div>
            <h3 class="text-sm font-bold text-slate-900 flex items-center gap-2">
              <span>Biaya Jasa & Tindakan Klinik</span>
            </h3>
            <p class="text-[11px] text-slate-500">
              Pilih layanan standar apotek atau input biaya tindakan manual.
            </p>
          </div>
        </div>
        <button
          type="button"
          onclick={onClose}
          class="text-slate-400 hover:text-slate-600 p-1.5 rounded-lg hover:bg-slate-100 cursor-pointer transition-colors"
          title="Tutup (Esc)"
        >
          <X class="w-5 h-5" />
        </button>
      </div>

      <!-- Presets from clinicServices -->
      <div class="py-3 flex-1 overflow-y-auto space-y-3">
        {#if clinicServices.some((s) => s.isActive !== false)}
          <div>
            <div class="flex items-center justify-between mb-2">
              <span class="text-[11px] font-bold text-slate-700">Layanan & Tindakan Standar:</span>
              <span class="text-[10px] text-slate-400 font-medium">Klik untuk memilih tarif preset</span>
            </div>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-60 overflow-y-auto pr-0.5">
              {#each clinicServices.filter((s) => s.isActive !== false) as srv}
                {@const isSelected = modalSelectedServiceId === srv.id}
                {@const srvName = srv.name || srv.serviceName || srv.code || "Layanan Apotek"}
                {@const srvTariff = Number(srv.tariff ?? srv.fee ?? 0)}
                {@const cat = (srv.category || "TINDAKAN").toUpperCase()}
                {@const badgeClass =
                  cat.includes("PEMERIKSAAN") || cat.includes("LAB")
                    ? "bg-sky-50 text-sky-700 border-sky-200/80"
                    : cat.includes("KONSULTASI")
                    ? "bg-indigo-50 text-indigo-700 border-indigo-200/80"
                    : "bg-emerald-50 text-emerald-700 border-emerald-200/80"}
                <button
                  type="button"
                  onclick={() => selectPresetService(srv)}
                  class="text-left p-2.5 rounded-xl border transition-all cursor-pointer flex flex-col justify-between gap-1.5 {isSelected ? 'bg-emerald-50/90 border-emerald-500 ring-2 ring-emerald-500/20 shadow-xs' : 'bg-white hover:bg-slate-50/80 border-slate-200 hover:border-emerald-300'}"
                >
                  <div>
                    <div class="flex items-start justify-between gap-1.5">
                      <span class="text-xs font-bold text-slate-800 leading-snug">{srvName}</span>
                      {#if srv.category}
                        <span class="text-[9px] px-1.5 py-0.5 rounded border font-semibold shrink-0 uppercase {badgeClass}">
                          {srv.category}
                        </span>
                      {/if}
                    </div>
                    {#if srv.description}
                      <p class="text-[10px] text-slate-500 line-clamp-1 mt-0.5 leading-tight">{srv.description}</p>
                    {/if}
                  </div>
                  <div class="pt-1.5 border-t border-slate-100 flex items-center justify-between mt-auto">
                    <span class="font-mono text-xs font-bold text-emerald-700">Rp {srvTariff.toLocaleString("id-ID")}</span>
                    {#if isSelected}
                      <span class="text-[10px] text-emerald-700 font-bold flex items-center gap-0.5 bg-emerald-100/80 px-1.5 py-0.5 rounded-md">
                        <Check class="w-3 h-3" /> Dipilih
                      </span>
                    {/if}
                  </div>
                </button>
              {/each}
            </div>
          </div>
        {/if}

        <!-- Custom / Edit Inputs -->
        <div class="bg-slate-50/80 p-3.5 rounded-xl border border-slate-200 space-y-2.5">
          <span class="text-[11px] font-bold text-slate-700 block">Keterangan & Nominal Jasa:</span>
          <div>
            <label for="pos-modal-fee-note" class="text-[10px] text-slate-500 font-semibold block mb-0.5">Nama / Catatan Tindakan:</label>
            <input
              id="pos-modal-fee-note"
              type="text"
              bind:value={modalServiceFeeNote}
              placeholder="Contoh: Cek Gula Darah Puasa, Injeksi Obat..."
              class="w-full px-2.5 py-1.5 text-xs bg-white rounded-lg border border-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 text-slate-800 font-medium"
            />
          </div>
          <div>
            <label for="pos-modal-fee-amount" class="text-[10px] text-slate-500 font-semibold block mb-0.5">Nominal Biaya Jasa (Rp):</label>
            <div class="relative">
              <span class="absolute left-2.5 top-1.5 text-xs text-slate-400 font-mono">Rp</span>
              <input
                bind:this={modalFeeAmountInputEl}
                id="pos-modal-fee-amount"
                type="number"
                min="0"
                step="1000"
                bind:value={modalServiceFee}
                placeholder="0"
                class="w-full pl-8 pr-2.5 py-1.5 text-xs font-mono font-bold text-slate-800 bg-white rounded-lg border border-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
              />
            </div>
          </div>
        </div>
      </div>

      <!-- Modal Footer -->
      <div class="flex items-center justify-between pt-3 border-t border-slate-100 flex-shrink-0">
        {#if serviceFee > 0 || modalServiceFee > 0}
          <button
            type="button"
            onclick={onRemove}
            class="px-3 py-1.5 text-xs font-bold text-red-600 hover:text-red-800 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
          >
            Hapus Jasa
          </button>
        {:else}
          <div></div>
        {/if}
        <div class="flex items-center gap-2">
          <button
            type="button"
            onclick={onClose}
            class="px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
          >
            Batal
          </button>
          <button
            type="button"
            onclick={onApply}
            class="px-4 py-1.5 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg shadow-sm transition-colors cursor-pointer"
          >
            Terapkan Jasa
          </button>
        </div>
      </div>
    </div>
  </div>
{/if}
