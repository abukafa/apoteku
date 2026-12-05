<script lang="ts">
  import { Activity, Truck, X } from "lucide-svelte";
  import Select from "$lib/components/ui/Select.svelte";
  import { portal } from "$lib/actions/portal";
  import type { PengaturanState } from "../pengaturanController.svelte";

  let { ctrl }: { ctrl: PengaturanState } = $props();
</script>

{#if ctrl.showServiceModal}
  <div use:portal data-modal-overlay class="modal-overlay fixed inset-0 bg-[#0a192f]/60 backdrop-blur-xs z-[99] flex items-center justify-center p-4">
    <div class="bg-white rounded-2xl max-w-md w-full p-5 space-y-4 shadow-xl border border-slate-100 animate-in fade-in zoom-in-95 duration-150">
      <div class="flex items-center justify-between border-b border-slate-100 pb-3">
        <h3 class="font-bold text-sm text-slate-800 flex items-center gap-2">
          <Activity class="w-4 h-4 text-brand-blue" />
          <span>{ctrl.editingService ? "Edit Layanan / Tindakan" : "Tambah Layanan Klinis Baru"}</span>
        </h3>
        <button type="button" onclick={() => (ctrl.showServiceModal = false)} class="p-1 rounded-lg text-slate-400 hover:text-slate-600">
          <X class="w-4 h-4" />
        </button>
      </div>

      <div class="space-y-3 text-xs">
        <div>
          <label for="service-form-code" class="block font-bold text-slate-700 mb-1">Kode Layanan <span class="text-rose-500">*</span></label>
          <input
            id="service-form-code"
            type="text"
            bind:value={ctrl.serviceForm.code}
            placeholder="misal: GULA_DARAH, TENSI"
            class="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono text-xs uppercase focus:ring-2 focus:ring-brand-blue"
          />
        </div>
        <div>
          <label for="service-form-name" class="block font-bold text-slate-700 mb-1">Nama Layanan / Tindakan <span class="text-rose-500">*</span></label>
          <input
            id="service-form-name"
            type="text"
            bind:value={ctrl.serviceForm.name}
            placeholder="misal: Cek Gula Darah Sewaktu (GDS)"
            class="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs focus:ring-2 focus:ring-brand-blue"
          />
        </div>
        <div>
          <label for="service-form-category" class="block font-bold text-slate-700 mb-1">Kategori Layanan</label>
          <Select
            id="service-form-category"
            bind:value={ctrl.serviceForm.category}
            options={[
              { value: "PEMERIKSAAN", label: "PEMERIKSAAN (Tes Lab Sederhana / Gula / Asam Urat / Tensi)" },
              { value: "TINDAKAN", label: "TINDAKAN (Injeksi, Perawatan Luka, Nebulizer, dll.)" },
              { value: "KONSULTASI", label: "KONSULTASI (Konseling Obat, PIO Apoteker)" }
            ]}
          />
        </div>
        <div>
          <label for="service-form-tariff" class="block font-bold text-slate-700 mb-1">Tarif Biaya Layanan (Rp) <span class="text-rose-500">*</span></label>
          <input
            id="service-form-tariff"
            type="number"
            bind:value={ctrl.serviceForm.tariff}
            min="0"
            step="1000"
            placeholder="0"
            class="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono text-xs focus:ring-2 focus:ring-brand-blue"
          />
        </div>
        <div>
          <label for="service-form-desc" class="block font-bold text-slate-700 mb-1">Deskripsi / SOP Pelayanan</label>
          <textarea
            id="service-form-desc"
            bind:value={ctrl.serviceForm.description}
            rows="2"
            placeholder="Keterangan alat strip tes, jarum steril, atau SOP..."
            class="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs focus:ring-2 focus:ring-brand-blue"
          ></textarea>
        </div>
        <label class="flex items-center gap-2 cursor-pointer pt-1">
          <input type="checkbox" bind:checked={ctrl.serviceForm.isActive} class="rounded border-slate-300 text-brand-blue" />
          <span class="font-bold text-slate-700">Layanan Aktif (Tersedia Dipilih di Kasir POS)</span>
        </label>
      </div>

      <div class="flex justify-end gap-2 pt-3 border-t border-slate-100">
        <button
          type="button"
          onclick={() => (ctrl.showServiceModal = false)}
          class="px-3.5 py-2 rounded-xl border border-slate-200 text-slate-600 font-bold hover:bg-slate-50 text-xs"
        >
          Batal
        </button>
        <button
          type="button"
          onclick={() => ctrl.handleSaveService()}
          class="px-4 py-2 rounded-xl bg-brand-blue hover:bg-blue-700 text-white font-bold text-xs"
        >
          Simpan Layanan
        </button>
      </div>
    </div>
  </div>
{/if}

{#if ctrl.showCourierModal}
  <div use:portal data-modal-overlay class="modal-overlay fixed inset-0 bg-[#0a192f]/60 backdrop-blur-xs z-[99] flex items-center justify-center p-4">
    <div class="bg-white rounded-2xl max-w-md w-full p-5 space-y-4 shadow-xl border border-slate-100 animate-in fade-in zoom-in-95 duration-150">
      <div class="flex items-center justify-between border-b border-slate-100 pb-3">
        <h3 class="font-bold text-sm text-slate-800 flex items-center gap-2">
          <Truck class="w-4 h-4 text-orange-600" />
          <span>{ctrl.editingCourier ? "Edit Ekspedisi / Kurir" : "Tambah Ekspedisi / Kurir Baru"}</span>
        </h3>
        <button type="button" onclick={() => (ctrl.showCourierModal = false)} class="p-1 rounded-lg text-slate-400 hover:text-slate-600">
          <X class="w-4 h-4" />
        </button>
      </div>

      <div class="space-y-3 text-xs">
        <div>
          <label for="courier-form-code" class="block font-bold text-slate-700 mb-1">Kode Kurir <span class="text-rose-500">*</span></label>
          <input
            id="courier-form-code"
            type="text"
            bind:value={ctrl.courierForm.code}
            placeholder="misal: GOJEK, JNT, KURIR_TOKO"
            class="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono text-xs uppercase focus:ring-2 focus:ring-brand-blue"
          />
        </div>
        <div>
          <label for="courier-form-name" class="block font-bold text-slate-700 mb-1">Nama Ekspedisi / Kurir <span class="text-rose-500">*</span></label>
          <input
            id="courier-form-name"
            type="text"
            bind:value={ctrl.courierForm.name}
            placeholder="misal: Gojek (Gosend Instant)"
            class="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs focus:ring-2 focus:ring-brand-blue"
          />
        </div>
        <div>
          <label for="courier-form-fee" class="block font-bold text-slate-700 mb-1">Tarif Standar Ongkir (Rp) <span class="text-rose-500">*</span></label>
          <input
            id="courier-form-fee"
            type="number"
            bind:value={ctrl.courierForm.defaultFee}
            min="0"
            step="1000"
            placeholder="0"
            class="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono text-xs focus:ring-2 focus:ring-brand-blue"
          />
          <p class="text-[10px] text-slate-400 mt-1">Tarif default yang otomatis terisi saat kurir dipilih di POS (dapat diedit kasir sesuai jarak).</p>
        </div>
        <label class="flex items-center gap-2 cursor-pointer pt-1">
          <input type="checkbox" bind:checked={ctrl.courierForm.isActive} class="rounded border-slate-300 text-brand-blue" />
          <span class="font-bold text-slate-700">Kurir Aktif (Tersedia Dipilih di Kasir POS)</span>
        </label>
      </div>

      <div class="flex justify-end gap-2 pt-3 border-t border-slate-100">
        <button
          type="button"
          onclick={() => (ctrl.showCourierModal = false)}
          class="px-3.5 py-2 rounded-xl border border-slate-200 text-slate-600 font-bold hover:bg-slate-50 text-xs"
        >
          Batal
        </button>
        <button
          type="button"
          onclick={() => ctrl.handleSaveCourier()}
          class="px-4 py-2 rounded-xl bg-orange-600 hover:bg-orange-700 text-white font-bold text-xs"
        >
          Simpan Kurir
        </button>
      </div>
    </div>
  </div>
{/if}
