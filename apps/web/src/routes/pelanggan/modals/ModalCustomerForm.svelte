<script lang="ts">
  import { Users, X } from "lucide-svelte";
  import { portal } from "$lib/actions/portal";
  import type { CustomerState } from "../customerController.svelte";

  let { ctrl }: { ctrl: CustomerState } = $props();
</script>

{#if ctrl.isCustomerModalOpen}
  <div
    use:portal
    data-modal-overlay
    class="modal-overlay fixed inset-0 top-0 left-0 right-0 bottom-0 !m-0 !mt-0 !p-4 bg-[#0a192f]/50 backdrop-blur-md z-[100] flex items-center justify-center overflow-y-auto w-screen h-screen"
    onclick={(e) => {
      if (e.target === e.currentTarget) ctrl.isCustomerModalOpen = false;
    }}
    role="presentation"
  >
    <div class="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-100 space-y-4 animate-in fade-in zoom-in-95 duration-150 my-auto">
      <div class="flex items-center justify-between border-b border-slate-100 pb-3">
        <div class="flex items-center gap-2 text-slate-900 font-bold">
          <Users class="w-5 h-5 text-brand-blue" />
          <span>{ctrl.editingCustomerId ? "Edit Data Pelanggan / Pasien" : "Tambah Pelanggan / Pasien Baru"}</span>
        </div>
        <button
          onclick={() => (ctrl.isCustomerModalOpen = false)}
          class="p-1 text-slate-400 hover:text-slate-600 rounded-lg cursor-pointer"
          aria-label="Tutup"
        >
          <X class="w-5 h-5" />
        </button>
      </div>

      {#if ctrl.customerModalError}
        <div class="p-3 bg-red-50 border border-red-200 text-red-700 text-xs font-bold rounded-xl">
          {ctrl.customerModalError}
        </div>
      {/if}

      <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
        <div class="sm:col-span-2">
          <label for="cust-name" class="font-bold text-slate-700 block mb-1">Nama Lengkap Pasien *</label>
          <input
            id="cust-name"
            type="text"
            bind:value={ctrl.customerForm.name}
            placeholder="Contoh: Ibu Rina Marlina"
            class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-bold text-slate-900 focus:ring-2 focus:ring-brand-blue/30 focus:border-brand-blue"
          />
        </div>

        <div>
          <label for="cust-code" class="font-bold text-slate-700 block mb-1">Kode Member (Opsional)</label>
          <input
            id="cust-code"
            type="text"
            bind:value={ctrl.customerForm.code}
            placeholder="Otomatis jika kosong"
            class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-mono uppercase"
          />
        </div>

        <div>
          <label for="cust-phone" class="font-bold text-slate-700 block mb-1">Nomor WhatsApp / HP</label>
          <input
            id="cust-phone"
            type="tel"
            bind:value={ctrl.customerForm.phone}
            placeholder="08xxxxxxxxxx"
            class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-mono"
          />
        </div>

        <div>
          <label for="cust-tier" class="font-bold text-slate-700 block mb-1">Kategori Tingkat Harga</label>
          <select
            id="cust-tier"
            bind:value={ctrl.customerForm.customerType}
            class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-bold text-slate-800 cursor-pointer"
          >
            <option value="UMUM">UMUM (Harga Reguler)</option>
            <option value="MEMBER">MEMBER (Diskon Khusus Pelanggan Setia)</option>
            <option value="RESEP">RESEP (Pasien Resep Dokter)</option>
            <option value="GROSIR">GROSIR (Bidan / Klinik / Partai Besar)</option>
          </select>
        </div>

        <div>
          <label for="cust-points" class="font-bold text-slate-700 block mb-1">Saldo Poin Loyalitas</label>
          <input
            id="cust-points"
            type="number"
            min="0"
            bind:value={ctrl.customerForm.pointBalance}
            class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-mono"
          />
        </div>

        <div class="sm:col-span-2">
          <label for="cust-addr" class="font-bold text-slate-700 block mb-1">Alamat Domisili</label>
          <textarea
            id="cust-addr"
            rows="2"
            bind:value={ctrl.customerForm.address}
            placeholder="Alamat tempat tinggal pasien..."
            class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2"
          ></textarea>
        </div>

        <div class="sm:col-span-2 flex items-center gap-2 pt-1">
          <input
            type="checkbox"
            id="cust-active"
            bind:checked={ctrl.customerForm.isActive}
            class="rounded border-slate-300 text-brand-blue focus:ring-brand-blue cursor-pointer"
          />
          <label for="cust-active" class="font-bold text-slate-700 text-xs cursor-pointer">
            Akun Pasien Aktif (Dapat melakukan transaksi & mengumpulkan poin)
          </label>
        </div>
      </div>

      <div class="border-t border-slate-100 pt-3 flex items-center justify-end gap-2">
        <button
          type="button"
          onclick={() => (ctrl.isCustomerModalOpen = false)}
          class="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 font-bold text-xs hover:bg-slate-50 cursor-pointer"
        >
          Batal
        </button>
        <button
          type="button"
          disabled={ctrl.isSavingCustomer}
          onclick={ctrl.handleSaveCustomerSubmit}
          class="px-4 py-2 rounded-xl bg-brand-blue-700 hover:bg-brand-blue-800 text-white font-bold text-xs shadow-sm disabled:opacity-50 cursor-pointer"
        >
          {ctrl.isSavingCustomer ? "Menyimpan..." : ctrl.editingCustomerId ? "Simpan Perubahan" : "Simpan Pelanggan"}
        </button>
      </div>
    </div>
  </div>
{/if}
