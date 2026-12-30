<script lang="ts">
  import { CheckCircle2, FileText, Paperclip, Stethoscope, X } from "lucide-svelte";
  import { portal } from "$lib/actions/portal";
  import NumberInput from "$lib/components/ui/NumberInput.svelte";
  import SearchableSelect from "$lib/components/ui/SearchableSelect.svelte";
  import Select from "$lib/components/ui/Select.svelte";
  import DraftResepItemsSection from "./DraftResepItemsSection.svelte";
  import type { PelayananState } from "../pelayananController.svelte";

  let { state }: { state: PelayananState } = $props();
</script>

{#if state.isAddResepModalOpen}
  <div
    use:portal
    data-modal-overlay
    class="modal-overlay print:!hidden fixed inset-0 top-0 left-0 right-0 bottom-0 !m-0 !mt-0 !p-4 bg-[#0a192f]/50 backdrop-blur-md z-[100] flex items-center justify-center overflow-y-auto w-screen h-screen"
    onclick={(e) => {
      if (e.target === e.currentTarget) state.isAddResepModalOpen = false;
    }}
    role="presentation"
  >
    <div class="bg-white/95 backdrop-blur-xl rounded-2xl max-w-2xl w-full p-6 shadow-2xl border border-white/80 space-y-4 animate-in fade-in zoom-in-95 duration-150 my-auto max-h-[92vh] overflow-y-auto scrollbar-minimalist">
      <div class="flex items-center justify-between border-b border-slate-100 pb-3">
        <div class="flex items-center gap-2 text-slate-900 font-bold">
          <FileText class="w-5 h-5 text-brand-blue" />
          <span>Input Resep Dokter & Kalkulasi Racikan</span>
        </div>
        <button
          onclick={() => (state.isAddResepModalOpen = false)}
          class="p-1 text-slate-400 hover:text-slate-600 rounded-lg"
          aria-label="Tutup"
        >
          <X class="w-5 h-5" />
        </button>
      </div>

      {#if state.isPrivilegedBranchSwitcher && state.branches.length > 0}
        <div class="text-xs">
          <label for="rsp-branch" class="font-bold text-slate-700 block mb-1">Cabang Apotek Penerima Resep</label>
          <Select
            id="rsp-branch"
            value={state.newResepForm.branchId}
            onchange={(val) => state.handleModalBranchChange(val)}
            options={state.branches.map((b) => ({ value: b.id, label: b.name }))}
          />
        </div>
      {/if}

      <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
        <div>
          <div class="flex items-center justify-between mb-1">
            <label for="rsp-patient" class="font-bold text-slate-700">Nama Pasien</label>
            <button
              type="button"
              onclick={() => (state.patientInputMode = state.patientInputMode === "select" ? "manual" : "select")}
              class="text-[11px] font-bold text-brand-blue hover:underline"
            >
              {state.patientInputMode === "select" ? "Ketik Manual" : "Pilih dari Daftar"}
            </button>
          </div>
          {#if state.patientInputMode === "select"}
            <SearchableSelect
              id="rsp-patient"
              variant="default"
              value={state.selectedCustomerId}
              onchange={(val) => (state.selectedCustomerId = val)}
              placeholder="Pilih pasien terdaftar..."
              searchPlaceholder="Cari nama pasien atau kode..."
              options={state.customers.map((c) => ({
                value: c.id,
                label: `${c.name} (${c.code})`,
                sublabel: c.phone ? `${c.phone}${c.address ? ` • ${c.address}` : ""}` : c.address || "Pasien Terdaftar"
              }))}
            />
          {:else}
            <input
              id="rsp-patient"
              type="text"
              bind:value={state.manualPatientName}
              placeholder="Ketik nama pasien..."
              class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-bold"
            />
          {/if}
        </div>

        <div>
          <div class="flex items-center justify-between mb-1">
            <label for="rsp-doctor" class="font-bold text-slate-700">Dokter Penulis</label>
            <button
              type="button"
              onclick={() => (state.isQuickAddDoctorOpen = !state.isQuickAddDoctorOpen)}
              class="text-[11px] font-bold text-brand-blue hover:underline"
            >
              {state.isQuickAddDoctorOpen ? "Batal Tambah" : "+ Dokter Baru"}
            </button>
          </div>
          {#if state.doctors.length > 0}
            <SearchableSelect
              id="rsp-doctor"
              variant="default"
              value={state.selectedDoctorId}
              onchange={(val) => (state.selectedDoctorId = val)}
              placeholder="Pilih dokter perujuk..."
              searchPlaceholder="Cari nama dokter atau RS/klinik..."
              options={state.doctors.map((d) => ({
                value: d.id,
                label: `${d.name}${d.hospital ? ` (${d.hospital})` : ""}`,
                sublabel: `SIP: ${d.sip || "-"} • ${d.specialization}`
              }))}
            />
          {:else}
            <input
              id="rsp-doctor"
              type="text"
              bind:value={state.manualDoctorName}
              placeholder="Ketik nama dokter atau klik + Dokter Baru..."
              class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-bold"
            />
          {/if}
        </div>
      </div>

      {#if state.isQuickAddDoctorOpen}
        <div class="bg-blue-50/70 border border-blue-200 rounded-xl p-3 space-y-2.5 text-xs">
          <div class="font-bold text-slate-800 flex items-center gap-1.5">
            <Stethoscope class="w-4 h-4 text-brand-blue" />
            <span>Simpan Dokter Perujuk Baru ke Database</span>
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <input
              type="text"
              bind:value={state.quickDoctorForm.name}
              placeholder="Nama Lengkap Dokter (mis. dr. Budi, Sp.PD)"
              class="bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 font-semibold"
            />
            <input
              type="text"
              bind:value={state.quickDoctorForm.sip}
              placeholder="Nomor SIP (opsional)"
              class="bg-white border border-slate-200 rounded-lg px-2.5 py-1.5"
            />
            <input
              type="text"
              bind:value={state.quickDoctorForm.specialization}
              placeholder="Spesialisasi"
              class="bg-white border border-slate-200 rounded-lg px-2.5 py-1.5"
            />
            <input
              type="text"
              bind:value={state.quickDoctorForm.hospital}
              placeholder="RS / Klinik / Puskesmas"
              class="bg-white border border-slate-200 rounded-lg px-2.5 py-1.5"
            />
          </div>
          <div class="flex justify-end">
            <button
              type="button"
              disabled={state.isSavingDoctor}
              onclick={state.submitQuickDoctor}
              class="px-3 py-1.5 rounded-lg bg-brand-blue-700 hover:bg-brand-blue-800 disabled:opacity-60 text-white font-bold text-xs"
            >
              {state.isSavingDoctor ? "Menyimpan..." : "Simpan Dokter"}
            </button>
          </div>
        </div>
      {/if}

      <div class="grid grid-cols-2 gap-3 text-xs">
        <div>
          <label for="rsp-type" class="font-bold text-slate-700 block mb-1">Bentuk Resep</label>
          <Select
            id="rsp-type"
            value={state.newResepForm.type}
            onchange={(val) => (state.newResepForm.type = val as "RACIKAN" | "NON_RACIKAN")}
            options={[
              { value: "NON_RACIKAN", label: "Non-Racikan (Obat Jadi)" },
              ...(state.canCompound ? [{ value: "RACIKAN", label: "Racikan (Puyer / Kapsul / Salep)" }] : [])
            ]}
          />
        </div>

        <div>
          <label for="rsp-etiket" class="font-bold text-slate-700 block mb-1">Jenis Etiket</label>
          <Select
            id="rsp-etiket"
            value={state.newResepForm.etiketType}
            onchange={(val) => (state.newResepForm.etiketType = val as "PUTIH" | "BIRU")}
            options={[
              { value: "PUTIH", label: "Etiket Putih (Obat Dalam / Oral)" },
              { value: "BIRU", label: "Etiket Biru (Obat Luar / Topikal)" }
            ]}
          />
        </div>

        {#if state.newResepForm.type === "RACIKAN"}
          <div>
            <label for="rsp-compound-form" class="font-bold text-slate-700 block mb-1">Bentuk Sediaan Racikan</label>
            <Select
              id="rsp-compound-form"
              value={state.newResepForm.compoundForm}
              onchange={(val) => (state.newResepForm.compoundForm = val)}
              options={[
                { value: "KAPSUL", label: "Kapsul" },
                { value: "PUYER", label: "Puyer / Pulveres" },
                { value: "SALEP", label: "Salep / Krim" },
                { value: "SIRUP", label: "Sirup Racikan" }
              ]}
            />
          </div>
          <div>
            <label for="rsp-compound-qty" class="font-bold text-slate-700 block mb-1">Jumlah Sediaan Jadi</label>
            <input
              id="rsp-compound-qty"
              type="number"
              min="1"
              bind:value={state.newResepForm.compoundQty}
              class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-mono font-bold"
            />
          </div>
        {/if}

        <div>
          <label for="rsp-signa" class="font-bold text-slate-700 block mb-1">Aturan Pakai (Signa)</label>
          <input
            id="rsp-signa"
            type="text"
            bind:value={state.newResepForm.signa}
            placeholder="Contoh: 3 x Sehari 1 Kapsul"
            class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-bold"
          />
        </div>

        <div>
          <label for="rsp-inst" class="font-bold text-slate-700 block mb-1">Instruksi Waktu Minum</label>
          <input
            id="rsp-inst"
            type="text"
            bind:value={state.newResepForm.instruction}
            placeholder="Sesudah Makan / Habiskan"
            class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2"
          />
        </div>

        <div>
          <label for="rsp-tuslah" class="font-bold text-slate-700 block mb-1">Tuslah Jasa Apoteker (Rp)</label>
          <NumberInput
            id="rsp-tuslah"
            min={0}
            thousandSeparator="."
            bind:value={state.newResepForm.tuslah}
            class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-mono font-bold"
          />
        </div>

        <div>
          <label for="rsp-embalase" class="font-bold text-slate-700 block mb-1">Embalase Wadah/Kapsul (Rp)</label>
          <NumberInput
            id="rsp-embalase"
            min={0}
            thousandSeparator="."
            bind:value={state.newResepForm.embalase}
            class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-mono font-bold"
          />
        </div>

        <div class="col-span-2">
          <label for="rsp-bud" class="font-bold text-slate-700 block mb-1">Beyond Use Date (BUD / Batas Simpan)</label>
          <input
            id="rsp-bud"
            type="date"
            bind:value={state.newResepForm.budDate}
            class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-mono"
          />
        </div>
      </div>

      <DraftResepItemsSection {state} />

      <div class="grid grid-cols-2 gap-3 text-xs">
        <div>
          <label for="rsp-allergy" class="font-bold text-slate-700 block mb-1">Riwayat Alergi / Klinis Pasien</label>
          <input
            id="rsp-allergy"
            type="text"
            bind:value={state.newResepForm.allergyHistory}
            placeholder="Contoh: Tidak ada alergi"
            class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2"
          />
        </div>
        <div>
          <label for="rsp-desc" class="font-bold text-slate-700 block mb-1">Ringkasan Sediaan / Catatan Racikan</label>
          <input
            id="rsp-desc"
            type="text"
            bind:value={state.newResepForm.notes}
            placeholder="Contoh: Racikan kapsul batuk 10 kapsul"
            class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2"
          />
        </div>
      </div>

      <div class="bg-slate-50 p-3 rounded-xl border border-slate-200/80 text-xs space-y-2">
        <label for="rsp-file-upload" class="font-bold text-slate-700 flex items-center justify-between">
          <span class="flex items-center gap-1.5">
            <Paperclip class="w-4 h-4 text-brand-blue" />
            Foto Resep Fisik / Scan Dokter (Opsional)
          </span>
          {#if state.isUploadingPrescription}
            <span class="text-brand-blue animate-pulse text-[11px]">Mengunggah berkas...</span>
          {/if}
        </label>

        <input
          id="rsp-file-upload"
          type="file"
          accept="image/*,application/pdf"
          onchange={(e) => state.handlePrescriptionFileChange(e)}
          disabled={state.isUploadingPrescription}
          class="block w-full text-xs text-slate-500 file:mr-3 file:py-1.5 file:px-3 file:rounded-xl file:border-0 file:text-xs file:font-bold file:bg-blue-100 file:text-brand-blue hover:file:bg-blue-200 cursor-pointer"
        />

        {#if state.newResepForm.prescriptionImageUrl}
          <div class="flex items-center gap-2 text-emerald-700 bg-emerald-50 p-2 rounded-lg border border-emerald-200 text-[11px]">
            <CheckCircle2 class="w-3.5 h-3.5 text-emerald-600 flex-shrink-0" />
            <span class="truncate">Berkas tersimpan di server: {state.newResepForm.prescriptionImageUrl}</span>
          </div>
        {/if}

        {#if state.uploadError}
          <div class="text-red-600 text-[11px] font-semibold">{state.uploadError}</div>
        {/if}
      </div>

      <div class="border-t border-slate-100 pt-4 flex flex-wrap items-center justify-end gap-2">
        <button
          type="button"
          onclick={() => (state.isAddResepModalOpen = false)}
          class="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 font-bold text-xs hover:bg-slate-50"
        >
          Batal
        </button>
        <button
          type="button"
          disabled={state.isSubmittingResep}
          onclick={() => state.submitNewPrescription("DRAFT")}
          class="px-4 py-2 rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 disabled:opacity-60 text-amber-800 font-bold text-xs"
        >
          Simpan Draft Skrining
        </button>
        {#if state.canVerifyPrescription}
          <button
            type="button"
            disabled={state.isSubmittingResep}
            onclick={() => state.submitNewPrescription("VERIFIED")}
            class="px-4 py-2 rounded-xl bg-brand-blue-700 hover:bg-brand-blue-800 disabled:opacity-60 text-white font-bold text-xs shadow-sm"
          >
            {state.isSubmittingResep ? "Menyimpan..." : "Verifikasi & Simpan Resep"}
          </button>
        {/if}
      </div>
    </div>
  </div>
{/if}
