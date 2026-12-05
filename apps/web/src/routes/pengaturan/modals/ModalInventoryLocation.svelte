<script lang="ts">
  import { MapPin, X } from "lucide-svelte";
  import Select from "$lib/components/ui/Select.svelte";
  import { portal } from "$lib/actions/portal";
  import type { PengaturanState } from "../pengaturanController.svelte";

  let { ctrl }: { ctrl: PengaturanState } = $props();
</script>

{#if ctrl.isLocationModalOpen}
  <div use:portal class="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs">
    <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden animate-in fade-in zoom-in-95 duration-150">
      <div class="flex items-center justify-between px-5 py-4 border-b border-slate-100 bg-slate-50">
        <div class="flex items-center gap-2.5">
          <div class="w-8 h-8 rounded-xl bg-emerald-600 text-white flex items-center justify-center">
            <MapPin class="w-4 h-4" />
          </div>
          <div>
            <h4 class="text-sm font-bold text-slate-800">
              {ctrl.editingLocationId ? "Edit Lokasi Penyimpanan" : "Tambah Lokasi Penyimpanan Stok"}
            </h4>
            <p class="text-[11px] text-slate-500">
              Tabel Master Fondasi: <code class="font-mono">inventory_locations</code>
            </p>
          </div>
        </div>
        <button
          type="button"
          onclick={() => (ctrl.isLocationModalOpen = false)}
          class="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 transition-colors cursor-pointer"
        >
          <X class="w-4 h-4" />
        </button>
      </div>

      <div class="p-5 space-y-4 text-xs">
        {#if ctrl.locationModalError}
          <div class="p-3 bg-red-50 border border-red-200 text-red-700 font-bold rounded-xl">
            {ctrl.locationModalError}
          </div>
        {/if}

        <div>
          <label for="lm-branch" class="block font-bold text-slate-700 mb-1">Cabang Apotek *</label>
          <Select
            id="lm-branch"
            bind:value={ctrl.locationForm.branchId}
            options={ctrl.branches.map((b: any) => ({
              value: b.id,
              label: `${b.code} - ${b.name}`
            }))}
          />
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label for="lm-code" class="block font-bold text-slate-700 mb-1">Kode Lokasi *</label>
            <input
              id="lm-code"
              type="text"
              bind:value={ctrl.locationForm.code}
              placeholder="ETALASE / GUDANG"
              class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-mono font-bold text-brand-blue-700 uppercase"
            />
          </div>
          <div class="sm:col-span-2">
            <label for="lm-name" class="block font-bold text-slate-700 mb-1">Nama Lokasi Simpan *</label>
            <input
              id="lm-name"
              type="text"
              bind:value={ctrl.locationForm.name}
              placeholder="Contoh: Rak Etalase Depan / Lemari Narkotika"
              class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-bold text-slate-900"
            />
          </div>
        </div>

        <div class="p-3 bg-slate-50 border border-slate-200/80 rounded-xl space-y-2.5">
          <label class="flex items-center gap-2 font-bold text-slate-800 cursor-pointer">
            <input
              type="checkbox"
              bind:checked={ctrl.locationForm.isDefault}
              class="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
            />
            <span>Jadikan Lokasi Utama (Default) di Cabang Ini</span>
          </label>
          <p class="text-[11px] text-slate-500 pl-6">
            Lokasi utama dipakai sebagai titik pemotongan stok kasir POS dan penerimaan barang default cabang.
          </p>

          <label class="flex items-center gap-2 font-bold text-slate-800 cursor-pointer pt-1 border-t border-slate-200/60">
            <input
              type="checkbox"
              bind:checked={ctrl.locationForm.isActive}
              class="rounded border-slate-300 text-brand-blue focus:ring-brand-blue"
            />
            <span>Status Lokasi Penyimpanan Aktif</span>
          </label>
        </div>

        <div class="flex justify-end gap-2 pt-3 border-t border-slate-100">
          <button
            type="button"
            onclick={() => (ctrl.isLocationModalOpen = false)}
            class="px-3.5 py-2 rounded-xl border border-slate-200 text-slate-600 font-bold hover:bg-slate-50 cursor-pointer"
          >
            Batal
          </button>
          <button
            type="button"
            disabled={ctrl.isSavingLocation}
            onclick={() => ctrl.handleSaveLocation()}
            class="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold disabled:opacity-50 cursor-pointer"
          >
            {ctrl.isSavingLocation ? "Menyimpan..." : ctrl.editingLocationId ? "Simpan Lokasi" : "Tambah Lokasi"}
          </button>
        </div>
      </div>
    </div>
  </div>
{/if}
