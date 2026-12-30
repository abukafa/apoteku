<script lang="ts">
  import { Stethoscope, X, Plus, ArrowLeft, RefreshCw, Check, Search } from "lucide-svelte";
  import { portal } from "$lib/actions/portal";
  import type { Doctor } from "../types";

  let {
    open = $bindable(false),
    doctors = [],
    isLoadingDoctors = false,
    selectedDoctorIndex = 0,
    onSelect,
    onSaveNewDoctor,
    onClose
  }: {
    open?: boolean;
    doctors: Doctor[];
    isLoadingDoctors?: boolean;
    selectedDoctorIndex?: number;
    onSelect: (doctor: Doctor) => void;
    onSaveNewDoctor: (data: {
      name: string;
      sip: string;
      specialization: string;
      hospital: string;
      phone: string;
    }) => Promise<void> | void;
    onClose: () => void;
  } = $props();

  let doctorSearchQuery = $state("");
  let doctorSearchInputEl: HTMLInputElement | null = $state(null);
  let highlightedIndex = $state(0);

  let showAddDoctorForm = $state(false);
  let newDoctorName = $state("");
  let newDoctorSip = $state("");
  let newDoctorSpecialization = $state("");
  let newDoctorHospital = $state("");
  let newDoctorPhone = $state("");
  let isSavingDoctor = $state(false);

  let filteredDoctors = $derived(
    doctors.filter(
      (d) =>
        d.name.toLowerCase().includes(doctorSearchQuery.toLowerCase()) ||
        (d.sip && d.sip.toLowerCase().includes(doctorSearchQuery.toLowerCase())) ||
        (d.specialization && d.specialization.toLowerCase().includes(doctorSearchQuery.toLowerCase())) ||
        (d.hospital && d.hospital.toLowerCase().includes(doctorSearchQuery.toLowerCase()))
    )
  );

  function resetForm() {
    newDoctorName = "";
    newDoctorSip = "";
    newDoctorSpecialization = "";
    newDoctorHospital = "";
    newDoctorPhone = "";
    showAddDoctorForm = false;
  }

  async function handleFormSubmit() {
    if (!newDoctorName.trim()) return;
    isSavingDoctor = true;
    try {
      await onSaveNewDoctor({
        name: newDoctorName.trim(),
        sip: newDoctorSip.trim(),
        specialization: newDoctorSpecialization.trim(),
        hospital: newDoctorHospital.trim(),
        phone: newDoctorPhone.trim()
      });
      resetForm();
    } finally {
      isSavingDoctor = false;
    }
  }

  $effect(() => {
    if (open) {
      highlightedIndex = 0;
      doctorSearchQuery = "";
      setTimeout(() => {
        if (!showAddDoctorForm) {
          doctorSearchInputEl?.focus();
          doctorSearchInputEl?.select();
        }
      }, 50);
    }
  });

  function handleModalKeydown(e: KeyboardEvent) {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      if (showAddDoctorForm) {
        showAddDoctorForm = false;
      } else {
        onClose();
      }
      return;
    }

    if (!showAddDoctorForm) {
      if (e.key === "ArrowDown") {
        if (filteredDoctors.length > 0) {
          e.preventDefault();
          e.stopPropagation();
          highlightedIndex = (highlightedIndex + 1) % filteredDoctors.length;
        }
        return;
      }

      if (e.key === "ArrowUp") {
        if (filteredDoctors.length > 0) {
          e.preventDefault();
          e.stopPropagation();
          highlightedIndex = (highlightedIndex - 1 + filteredDoctors.length) % filteredDoctors.length;
        }
        return;
      }

      if (e.key === "Enter") {
        if (filteredDoctors.length > 0 && filteredDoctors[highlightedIndex]) {
          e.preventDefault();
          e.stopPropagation();
          onSelect(filteredDoctors[highlightedIndex]);
        }
        return;
      }
    }
  }
</script>

{#if open}
  <div
    use:portal
    data-modal-overlay
    onkeydown={handleModalKeydown}
    class="modal-overlay print:!hidden fixed inset-0 bg-[#0a192f]/50 backdrop-blur-md z-[100] flex items-center justify-center p-4 overflow-y-auto"
    role="presentation"
  >
    <div class="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-4 my-auto">
      <div class="flex items-center justify-between pb-3 border-b border-slate-100">
        <h3 class="text-sm font-bold text-slate-900 flex items-center gap-2">
          <Stethoscope class="w-4 h-4 text-blue-600" />
          <span>{showAddDoctorForm ? "Tambah Dokter Baru" : "Pilih Dokter Penulis Resep"}</span>
        </h3>
        <div class="flex items-center gap-2">
          <button
            type="button"
            onclick={() => {
              showAddDoctorForm = !showAddDoctorForm;
              if (showAddDoctorForm && doctorSearchQuery.trim() && !newDoctorName) {
                newDoctorName = doctorSearchQuery.trim();
              }
            }}
            class="flex items-center gap-1 px-2.5 py-1 text-xs font-bold rounded-lg transition-colors cursor-pointer {showAddDoctorForm
              ? 'bg-slate-100 text-slate-700 border border-slate-300 hover:bg-slate-200'
              : 'bg-blue-600 hover:bg-blue-700 text-white shadow-xs'}"
          >
            {#if showAddDoctorForm}
              <ArrowLeft class="w-3.5 h-3.5" />
              <span>Daftar</span>
            {:else}
              <Plus class="w-3.5 h-3.5" />
              <span>+ Tambah</span>
            {/if}
          </button>
          <button onclick={onClose} class="text-slate-400 hover:text-slate-600 p-1 cursor-pointer">
            <X class="w-4 h-4" />
          </button>
        </div>
      </div>

      {#if showAddDoctorForm}
        <!-- Form Tambah Dokter Baru -->
        <form onsubmit={(e) => { e.preventDefault(); handleFormSubmit(); }} class="space-y-3">
          <div>
            <label for="new-doc-name" class="block text-[11px] font-bold text-slate-700 mb-1">
              Nama Dokter <span class="text-red-500">*</span>
            </label>
            <input
              id="new-doc-name"
              type="text"
              bind:value={newDoctorName}
              placeholder="Contoh: dr. Andi Pratama, Sp.A"
              class="w-full px-3 py-2 text-xs font-medium rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-[#1d63d8] transition-all"
              required
            />
          </div>

          <div class="grid grid-cols-2 gap-2">
            <div>
              <label for="new-doc-sip" class="block text-[11px] font-bold text-slate-700 mb-1">
                No. SIP
              </label>
              <input
                id="new-doc-sip"
                type="text"
                bind:value={newDoctorSip}
                placeholder="503/SIP/2024 (opsional)"
                class="w-full px-3 py-2 text-xs font-medium rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-[#1d63d8] transition-all"
              />
            </div>
            <div>
              <label for="new-doc-spec" class="block text-[11px] font-bold text-slate-700 mb-1">
                Spesialisasi
              </label>
              <input
                id="new-doc-spec"
                type="text"
                bind:value={newDoctorSpecialization}
                placeholder="Dokter Umum / Spesialis"
                class="w-full px-3 py-2 text-xs font-medium rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-[#1d63d8] transition-all"
              />
            </div>
          </div>

          <div class="grid grid-cols-2 gap-2">
            <div>
              <label for="new-doc-hosp" class="block text-[11px] font-bold text-slate-700 mb-1">
                Rumah Sakit / Klinik
              </label>
              <input
                id="new-doc-hosp"
                type="text"
                bind:value={newDoctorHospital}
                placeholder="Praktik Mandiri / RSUD"
                class="w-full px-3 py-2 text-xs font-medium rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-[#1d63d8] transition-all"
              />
            </div>
            <div>
              <label for="new-doc-phone" class="block text-[11px] font-bold text-slate-700 mb-1">
                No. Telepon / HP
              </label>
              <input
                id="new-doc-phone"
                type="text"
                bind:value={newDoctorPhone}
                placeholder="08xxxxxxxxxx (opsional)"
                class="w-full px-3 py-2 text-xs font-medium rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-[#1d63d8] transition-all"
              />
            </div>
          </div>

          <div class="pt-3 border-t border-slate-100 flex items-center justify-end gap-2">
            <button
              type="button"
              onclick={resetForm}
              class="px-3 py-2 rounded-xl border border-slate-200 text-slate-600 text-xs font-bold hover:bg-slate-50 transition-colors cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={isSavingDoctor}
              class="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold transition-all shadow-sm flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
            >
              {#if isSavingDoctor}
                <RefreshCw class="w-3.5 h-3.5 animate-spin" />
                <span>Menyimpan...</span>
              {:else}
                <Check class="w-3.5 h-3.5" />
                <span>Simpan & Pilih Dokter</span>
              {/if}
            </button>
          </div>
        </form>
      {:else}
        <!-- Search Filter -->
        <div class="pb-1 flex-shrink-0">
          <div class="relative flex items-center">
            <Search class="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              bind:this={doctorSearchInputEl}
              type="text"
              bind:value={doctorSearchQuery}
              onkeydown={handleModalKeydown}
              placeholder="Cari nama dokter, SIP, spesialisasi, atau RS/klinik..."
              class="w-full pl-9 pr-8 py-2 text-xs font-medium rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-[#1d63d8] transition-all"
            />
            {#if doctorSearchQuery}
              <button
                type="button"
                onclick={() => { doctorSearchQuery = ""; doctorSearchInputEl?.focus(); }}
                class="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X class="w-4 h-4" />
              </button>
            {/if}
          </div>
        </div>

        {#if isLoadingDoctors && doctors.length === 0}
          <div class="py-12 flex flex-col items-center justify-center text-slate-400 text-xs space-y-2">
            <RefreshCw class="w-6 h-6 animate-spin text-blue-600" />
            <span>Memuat daftar dokter...</span>
          </div>
        {:else if filteredDoctors.length === 0}
          <div class="py-8 text-center text-slate-400 text-xs space-y-3">
            {#if doctors.length === 0}
              <p class="font-medium text-slate-600">Belum ada data dokter terdaftar di sistem.</p>
              <button
                type="button"
                onclick={() => {
                  showAddDoctorForm = true;
                }}
                class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-bold transition-colors shadow-xs cursor-pointer"
              >
                <Plus class="w-3.5 h-3.5" />
                Tambah Dokter Baru
              </button>
            {:else}
              <p>Tidak ada dokter yang cocok dengan pencarian "{doctorSearchQuery}".</p>
              {#if doctorSearchQuery.trim()}
                <button
                  type="button"
                  onclick={() => {
                    newDoctorName = doctorSearchQuery.trim();
                    showAddDoctorForm = true;
                  }}
                  class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 font-bold border border-blue-200 transition-colors cursor-pointer"
                >
                  <Plus class="w-3.5 h-3.5" />
                  Tambah "{doctorSearchQuery.trim()}" sebagai Dokter Baru
                </button>
              {/if}
            {/if}
          </div>
        {:else}
          <div class="space-y-2 max-h-80 overflow-y-auto text-xs">
            {#each filteredDoctors as doc, dIdx}
              <button
                type="button"
                onclick={() => onSelect(doc)}
                class="w-full p-3 rounded-xl border text-left transition-all flex items-center justify-between cursor-pointer {highlightedIndex === dIdx ? 'bg-blue-100 border-blue-400 ring-2 ring-blue-500/40 shadow-xs font-semibold' : 'bg-slate-50 border-slate-200 hover:bg-blue-50'}"
              >
                <div>
                  <div class="font-bold text-slate-900">{doc.name}</div>
                  <div class="text-[10px] text-slate-500 font-mono">SIP: {doc.sip || "-"}</div>
                  <div class="text-[10px] text-slate-400">{doc.specialization ? `${doc.specialization} • ` : ""}{doc.hospital || "Praktik Mandiri"}</div>
                </div>
                <span class="text-blue-700 font-bold text-xs">Pilih</span>
              </button>
            {/each}
          </div>
        {/if}

        <div class="pt-2 border-t border-slate-100 flex justify-between items-center">
          <span class="text-[11px] text-slate-400">{filteredDoctors.length} dokter terdaftar</span>
          <button
            type="button"
            onclick={onClose}
            class="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 text-xs font-bold hover:bg-slate-50 cursor-pointer"
          >
            Tutup (Esc)
          </button>
        </div>
      {/if}
    </div>
  </div>
{/if}
