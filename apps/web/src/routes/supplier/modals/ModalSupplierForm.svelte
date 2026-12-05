<script lang="ts">
  import { Building2, X } from "lucide-svelte";
  import { portal } from "$lib/actions/portal";
  import type { SupplierState } from "../supplierController.svelte";

  let { ctrl }: { ctrl: SupplierState } = $props();
</script>

{#if ctrl.isSupplierModalOpen}
  <div
    use:portal
    data-modal-overlay
    class="modal-overlay fixed inset-0 top-0 left-0 right-0 bottom-0 !m-0 !mt-0 !p-4 bg-[#0a192f]/50 backdrop-blur-md z-[100] flex items-center justify-center overflow-y-auto w-screen h-screen"
    onclick={(e) => {
      if (e.target === e.currentTarget) ctrl.isSupplierModalOpen = false;
    }}
    role="presentation"
  >
    <div class="bg-white/95 backdrop-blur-xl rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-white/80 space-y-4 animate-in fade-in zoom-in-95 duration-150 my-auto">
      <div class="flex items-center justify-between border-b border-slate-100 pb-3">
        <div class="flex items-center gap-2 text-slate-900 font-bold">
          <Building2 class="w-5 h-5 text-brand-blue" />
          <span>{ctrl.editingSupplierId ? "Edit Distributor PBF" : "Tambah Distributor / PBF Baru"}</span>
        </div>
        <button
          onclick={() => (ctrl.isSupplierModalOpen = false)}
          class="p-1 text-slate-400 hover:text-slate-600 rounded-lg"
          aria-label="Tutup"
        >
          <X class="w-5 h-5" />
        </button>
      </div>

      <div class="grid grid-cols-2 gap-3 text-xs">
        <div class="col-span-2 sm:col-span-1">
          <label for="sup-code" class="font-bold text-slate-700 block mb-1">Kode Distributor</label>
          <input
            id="sup-code"
            type="text"
            bind:value={ctrl.supplierForm.code}
            placeholder="PBF-001"
            class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-mono"
          />
        </div>
        <div class="col-span-2 sm:col-span-1">
          <label for="sup-term" class="font-bold text-slate-700 block mb-1">Termin TOP (Hari)</label>
          <input
            id="sup-term"
            type="number"
            min="0"
            max="180"
            bind:value={ctrl.supplierForm.paymentTermDays}
            class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-mono"
          />
        </div>
        <div class="col-span-2">
          <label for="sup-name" class="font-bold text-slate-700 block mb-1">Nama Perusahaan PBF *</label>
          <input
            id="sup-name"
            type="text"
            bind:value={ctrl.supplierForm.name}
            placeholder="Contoh: PT. Parit Padang Global"
            class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-medium"
            required
          />
        </div>
        <div>
          <label for="sup-phone" class="font-bold text-slate-700 block mb-1">No. Telepon / Sales Rep</label>
          <input
            id="sup-phone"
            type="tel"
            bind:value={ctrl.supplierForm.phone}
            placeholder="(0265) 334455 / 08123456789"
            class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-mono"
          />
        </div>
        <div>
          <label for="sup-email" class="font-bold text-slate-700 block mb-1">Email Resmi (Opsional)</label>
          <input
            id="sup-email"
            type="email"
            bind:value={ctrl.supplierForm.email}
            placeholder="order@distributor.com"
            class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-mono"
          />
        </div>
        <div class="col-span-2">
          <label for="sup-pic" class="font-bold text-slate-700 block mb-1">Contact Person / Nama Sales</label>
          <input
            id="sup-pic"
            type="text"
            bind:value={ctrl.supplierForm.contactPerson}
            placeholder="Bapak Hendra (Sales Representative)"
            class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2"
          />
        </div>
        <div class="col-span-2">
          <label for="sup-addr" class="font-bold text-slate-700 block mb-1">Alamat Kantor / Depo Distribusi</label>
          <input
            id="sup-addr"
            type="text"
            bind:value={ctrl.supplierForm.address}
            placeholder="Jl. Perintis Kemerdekaan No. 88, Tasikmalaya"
            class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2"
          />
        </div>
        <div class="col-span-2 bg-purple-50/70 border border-purple-200 rounded-xl p-3 flex items-start gap-2.5">
          <input
            id="sup-consign"
            type="checkbox"
            bind:checked={ctrl.supplierForm.isConsignment}
            class="w-4 h-4 rounded text-purple-600 mt-0.5"
          />
          <label for="sup-consign" class="select-none cursor-pointer">
            <div class="font-bold text-purple-900">Vendor / Mitra Konsinyasi</div>
            <div class="text-[11px] text-purple-700">Centang jika distributor ini menitipkan produk dan pembayaran dihitung berdasarkan hasil penjualan berkala.</div>
          </label>
        </div>
        <div class="col-span-2 flex items-center gap-2">
          <input
            id="sup-active"
            type="checkbox"
            bind:checked={ctrl.supplierForm.isActive}
            class="w-4 h-4 rounded text-brand-blue"
          />
          <label for="sup-active" class="font-bold text-slate-700 select-none cursor-pointer">
            Status Kerjasama Aktif (Bisa dipesan dan menerima faktur masuk)
          </label>
        </div>
      </div>

      <div class="border-t border-slate-100 pt-3 flex items-center justify-end gap-2">
        <button
          type="button"
          onclick={() => (ctrl.isSupplierModalOpen = false)}
          disabled={ctrl.isSavingSupplier}
          class="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 font-bold text-xs hover:bg-slate-50"
        >
          Batal
        </button>
        <button
          type="button"
          onclick={() => ctrl.handleSaveSupplier()}
          disabled={ctrl.isSavingSupplier}
          class="px-4 py-2 rounded-xl bg-brand-blue-700 hover:bg-brand-blue-800 text-white font-bold text-xs shadow-sm disabled:opacity-50 inline-flex items-center gap-1.5"
        >
          {#if ctrl.isSavingSupplier}
            <div class="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
            <span>Menyimpan...</span>
          {:else}
            <span>{ctrl.editingSupplierId ? "Simpan Perubahan" : "Simpan Distributor"}</span>
          {/if}
        </button>
      </div>
    </div>
  </div>
{/if}
