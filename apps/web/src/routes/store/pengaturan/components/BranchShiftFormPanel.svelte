<script lang="ts">
  import { Check, Download, X } from "lucide-svelte";
  import Select from "$lib/components/ui/Select.svelte";

  let {
    mode = "none",
    isEditing = false,
    isSubmitting = false,
    isImporting = false,
    formName = $bindable(""),
    formStartTime = $bindable("07:00"),
    formEndTime = $bindable("14:00"),
    formSortOrder = $bindable(1),
    formIsActive = $bindable(true),
    importSourceBranchId = $bindable(""),
    otherBranchOptions = [],
    onSaveForm,
    onImport,
    onClose
  }: {
    mode: "none" | "form" | "import";
    isEditing?: boolean;
    isSubmitting?: boolean;
    isImporting?: boolean;
    formName?: string;
    formStartTime?: string;
    formEndTime?: string;
    formSortOrder?: number;
    formIsActive?: boolean;
    importSourceBranchId?: string;
    otherBranchOptions?: Array<{ value: string; label: string; sublabel?: string }>;
    onSaveForm: () => void | Promise<void>;
    onImport: () => void | Promise<void>;
    onClose: () => void;
  } = $props();
</script>

{#if mode === "import"}
  <div class="p-3.5 rounded-xl bg-indigo-50/60 border border-indigo-200 space-y-2.5">
    <div class="flex items-center justify-between gap-2">
      <span class="text-[11px] font-bold text-indigo-900">Import Jadwal Shift dari Cabang Lain</span>
      <button
        type="button"
        onclick={onClose}
        class="p-1 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
        title="Tutup panel import"
      >
        <X class="w-3.5 h-3.5" />
      </button>
    </div>
    <div class="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
      <div class="sm:col-span-8">
        <Select
          bind:value={importSourceBranchId}
          options={otherBranchOptions}
          placeholder="Pilih cabang sumber jadwal shift..."
          size="sm"
          variant="white"
        />
      </div>
      <div class="sm:col-span-4 flex justify-end">
        <button
          type="button"
          disabled={!importSourceBranchId || isImporting}
          onclick={onImport}
          class="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-bold text-[11px] transition-colors cursor-pointer"
        >
          <Download class="w-3.5 h-3.5" />
          <span>{isImporting ? "Mengimpor..." : "Salin Shift"}</span>
        </button>
      </div>
    </div>
    <p class="text-[10px] text-indigo-700/80">
      Mode gabung (merge): shift yang namanya sudah ada di cabang ini akan otomatis dilewati.
    </p>
  </div>
{:else if mode === "form"}
  <div class="p-3.5 rounded-xl bg-slate-50 border border-indigo-200/80 space-y-3">
    <div class="flex items-center justify-between gap-2">
      <span class="text-[11px] font-bold text-slate-800">
        {isEditing ? "Edit Jadwal Shift" : "Tambah Jadwal Shift Baru"}
      </span>
      <button
        type="button"
        onclick={onClose}
        class="p-1 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
        title="Batal"
      >
        <X class="w-3.5 h-3.5" />
      </button>
    </div>

    <div class="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
      <div class="sm:col-span-5">
        <label for="bs-name" class="block text-[10px] font-bold uppercase text-slate-500 mb-1">
          Nama Shift *
        </label>
        <input
          id="bs-name"
          type="text"
          bind:value={formName}
          placeholder="Contoh: Shift Pagi / Shift Sore"
          class="w-full bg-white border border-slate-200 rounded-xl px-3 py-1.5 text-xs font-semibold text-slate-800 focus:ring-2 focus:ring-indigo-500/25 focus:border-indigo-500 outline-none"
        />
      </div>
      <div class="sm:col-span-2">
        <label for="bs-start" class="block text-[10px] font-bold uppercase text-slate-500 mb-1">
          Jam Mulai *
        </label>
        <input
          id="bs-start"
          type="time"
          bind:value={formStartTime}
          class="w-full bg-white border border-slate-200 rounded-xl px-2.5 py-1.5 text-xs font-mono font-semibold text-slate-800 focus:ring-2 focus:ring-indigo-500/25 focus:border-indigo-500 outline-none"
        />
      </div>
      <div class="sm:col-span-2">
        <label for="bs-end" class="block text-[10px] font-bold uppercase text-slate-500 mb-1">
          Jam Selesai *
        </label>
        <input
          id="bs-end"
          type="time"
          bind:value={formEndTime}
          class="w-full bg-white border border-slate-200 rounded-xl px-2.5 py-1.5 text-xs font-mono font-semibold text-slate-800 focus:ring-2 focus:ring-indigo-500/25 focus:border-indigo-500 outline-none"
        />
      </div>
      <div class="sm:col-span-1">
        <label for="bs-order" class="block text-[10px] font-bold uppercase text-slate-500 mb-1">
          Urutan
        </label>
        <input
          id="bs-order"
          type="number"
          min="1"
          bind:value={formSortOrder}
          class="w-full bg-white border border-slate-200 rounded-xl px-2 py-1.5 text-xs font-mono text-center font-bold text-slate-800 focus:ring-2 focus:ring-indigo-500/25 focus:border-indigo-500 outline-none"
        />
      </div>
      <div class="sm:col-span-2 flex items-end pb-1">
        <label class="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-700 cursor-pointer select-none">
          <input type="checkbox" bind:checked={formIsActive} class="rounded text-indigo-600 focus:ring-indigo-500" />
          <span>Aktif</span>
        </label>
      </div>
    </div>

    <div class="flex items-center justify-end gap-2 pt-1">
      <button
        type="button"
        onclick={onClose}
        class="px-3 py-1.5 rounded-xl bg-white border border-slate-200 text-slate-600 hover:bg-slate-100 font-bold text-[11px] cursor-pointer"
      >
        Batal
      </button>
      <button
        type="button"
        disabled={isSubmitting}
        onclick={onSaveForm}
        class="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-bold text-[11px] cursor-pointer"
      >
        <Check class="w-3.5 h-3.5" />
        <span>{isSubmitting ? "Menyimpan..." : isEditing ? "Simpan Perubahan" : "Simpan Shift"}</span>
      </button>
    </div>
  </div>
{/if}
