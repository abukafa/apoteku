<script lang="ts">
  import { Activity, Edit3, Pill, Plus, Save, Trash2, Truck } from "lucide-svelte";
  import { formatRupiah } from "@apoteku/core";
  import DataTable from "$lib/components/ui/DataTable.svelte";
  import type { PengaturanState } from "../pengaturanController.svelte";

  let { ctrl }: { ctrl: PengaturanState } = $props();
</script>

<div class="space-y-8">
  <!-- 0. STANDAR BIAYA RESEP DOKTER (TUSLAH & EMBALASE) -->
  <div class="bg-gradient-to-r from-blue-50/80 via-white to-emerald-50/80 border border-blue-200/80 rounded-2xl p-4 sm:p-5 shadow-xs">
    <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-blue-100/80 pb-3 mb-4">
      <div class="flex items-center gap-2.5">
        <div class="w-9 h-9 rounded-xl bg-blue-600 text-white flex items-center justify-center shadow-xs">
          <Pill class="w-5 h-5" />
        </div>
        <div>
          <h3 class="text-sm font-bold text-slate-900">Standar Biaya Resep Dokter (Tuslah & Embalase)</h3>
          <p class="text-[11px] text-slate-500">Tarif otomatis per item R/ yang diterapkan di kasir POS saat mode Resep Dokter aktif.</p>
        </div>
      </div>
      <button
        type="button"
        onclick={() => ctrl.handleSaveTenant()}
        disabled={ctrl.isSavingTenant}
        class="inline-flex items-center gap-1.5 px-4 py-2 bg-brand-blue hover:bg-blue-700 text-white text-xs font-bold rounded-xl shadow-xs transition-all disabled:opacity-50 cursor-pointer self-end sm:self-auto"
      >
        {#if ctrl.isSavingTenant}
          <div class="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
          <span>Menyimpan...</span>
        {:else}
          <Save class="w-3.5 h-3.5" />
          <span>Simpan Tarif Resep</span>
        {/if}
      </button>
    </div>

    <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
      <div class="bg-white p-3.5 rounded-xl border border-blue-100 shadow-2xs space-y-1.5">
        <label for="quick-tuslah" class="block text-xs font-bold text-slate-800">Tuslah Standar (Jasa Peracikan R/)</label>
        <p class="text-[11px] text-slate-500">Otomatis terisi di kolom Tuslah kasir POS untuk setiap item resep.</p>
        <div class="relative pt-1">
          <span class="absolute left-3 top-3 text-xs font-mono text-slate-400">Rp</span>
          <input
            id="quick-tuslah"
            type="number"
            min="0"
            step="500"
            bind:value={ctrl.tenantForm.defaultTuslah}
            class="w-full pl-9 pr-3 py-2 text-xs font-mono font-bold text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:ring-2 focus:ring-blue-500/20 focus:border-brand-blue"
          />
        </div>
      </div>

      <div class="bg-white p-3.5 rounded-xl border border-blue-100 shadow-2xs space-y-1.5">
        <label for="quick-embalase" class="block text-xs font-bold text-slate-800">Embalase Standar (Wadah/Plastik R/)</label>
        <p class="text-[11px] text-slate-500">Biaya wadah klip obat, botol, atau pot salep per R/ di kasir POS.</p>
        <div class="relative pt-1">
          <span class="absolute left-3 top-3 text-xs font-mono text-slate-400">Rp</span>
          <input
            id="quick-embalase"
            type="number"
            min="0"
            step="500"
            bind:value={ctrl.tenantForm.defaultEmbalase}
            class="w-full pl-9 pr-3 py-2 text-xs font-mono font-bold text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:ring-2 focus:ring-blue-500/20 focus:border-brand-blue"
          />
        </div>
      </div>
    </div>
  </div>

  <!-- 1. TABEL MASTER LAYANAN KLINIS & APOTEK -->
  <DataTable
    title="Tarif Layanan & Tindakan Apotek / Klinik"
    subtitle="Kelola tarif cek lab sederhana (gula darah, kolesterol, asam urat), tensi, injeksi, dan konsultasi PIO"
    totalCount={ctrl.filteredServices.length}
    bind:searchValue={ctrl.serviceSearch}
    searchPlaceholder="Cari kode layanan, nama tindakan, kategori..."
    emptyText="Belum ada layanan/tindakan klinis yang didaftarkan."
  >
    {#snippet badgeContent()}
      <span class="px-2.5 py-0.5 rounded-full text-[11px] font-black bg-blue-50 text-brand-blue border border-blue-100">
        {ctrl.filteredServices.length} Layanan
      </span>
    {/snippet}

    {#snippet actions()}
      <button
        type="button"
        onclick={() => ctrl.openNewServiceModal()}
        class="w-full sm:w-auto justify-center inline-flex items-center gap-1.5 px-3.5 py-2 sm:py-1.5 rounded-xl bg-brand-blue hover:bg-blue-700 text-white text-xs font-bold transition-all shadow-xs cursor-pointer shrink-0"
      >
        <Plus class="w-3.5 h-3.5" />
        <span>Tambah Layanan Baru</span>
      </button>
    {/snippet}

    {#snippet header()}
      <th class="py-3 px-4 text-left">Kode</th>
      <th class="py-3 px-4 text-left">Nama Layanan / Tindakan</th>
      <th class="py-3 px-4 text-left">Kategori</th>
      <th class="py-3 px-4 text-right">Tarif Biaya (Rp)</th>
      <th class="py-3 px-4 text-center">Status</th>
      <th class="py-3 px-4 text-center">Aksi</th>
    {/snippet}

    {#snippet rows()}
      {#if ctrl.filteredServices.length === 0}
        <tr>
          <td colspan="6" class="py-12 text-center text-xs text-slate-400">
            <div class="flex flex-col items-center justify-center gap-2">
              <Activity class="w-8 h-8 text-slate-300" />
              <span class="font-bold">Belum ada layanan/tindakan klinis yang didaftarkan</span>
            </div>
          </td>
        </tr>
      {:else}
        {#each ctrl.filteredServices as s}
          <tr class="hover:bg-slate-50/80 transition-colors">
            <td class="py-3 px-4">
              <span class="font-mono font-bold text-xs bg-slate-100 px-2 py-0.5 rounded text-slate-700">
                {s.code}
              </span>
            </td>
            <td class="py-3 px-4">
              <div class="font-bold text-slate-800 text-xs">{s.name}</div>
              {#if s.description}
                <div class="text-[11px] text-slate-500 line-clamp-1">{s.description}</div>
              {/if}
            </td>
            <td class="py-3 px-4">
              <span class="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold {s.category === 'PEMERIKSAAN' ? 'bg-indigo-50 text-indigo-700 border border-indigo-200' : s.category === 'TINDAKAN' ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-amber-50 text-amber-700 border border-amber-200'}">
                {s.category}
              </span>
            </td>
            <td class="py-3 px-4 text-right font-mono font-bold text-xs text-slate-900">
              {formatRupiah(s.tariff)}
            </td>
            <td class="py-3 px-4 text-center">
              {#if s.isActive}
                <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                  <span class="w-1.5 h-1.5 rounded-full bg-emerald-500"></span> Aktif
                </span>
              {:else}
                <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-500 border border-slate-200">
                  Nonaktif
                </span>
              {/if}
            </td>
            <td class="py-3 px-4 text-center">
              <div class="flex items-center justify-center gap-1">
                <button
                  type="button"
                  onclick={() => ctrl.openEditServiceModal(s)}
                  title="Edit Layanan"
                  class="p-1 rounded-lg text-slate-400 hover:text-brand-blue hover:bg-blue-50 transition-colors"
                >
                  <Edit3 class="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onclick={() => ctrl.handleDeleteService(s)}
                  title="Hapus Layanan"
                  class="p-1 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                >
                  <Trash2 class="w-4 h-4" />
                </button>
              </div>
            </td>
          </tr>
        {/each}
      {/if}
    {/snippet}
  </DataTable>

  <!-- 2. TABEL MASTER KURIR & JASA PENGIRIMAN -->
  <DataTable
    title="Ekspedisi & Jasa Kirim (Delivery Pasien)"
    subtitle="Kelola opsi kurir pengantaran obat pesanan pelanggan dan tarif standar ongkir"
    totalCount={ctrl.filteredCouriers.length}
    bind:searchValue={ctrl.courierSearch}
    searchPlaceholder="Cari kode kurir, nama ekspedisi..."
    emptyText="Belum ada ekspedisi / kurir yang didaftarkan."
  >
    {#snippet badgeContent()}
      <span class="px-2.5 py-0.5 rounded-full text-[11px] font-black bg-orange-50 text-orange-700 border border-orange-100">
        {ctrl.filteredCouriers.length} Kurir
      </span>
    {/snippet}

    {#snippet actions()}
      <button
        type="button"
        onclick={() => ctrl.openNewCourierModal()}
        class="w-full sm:w-auto justify-center inline-flex items-center gap-1.5 px-3.5 py-2 sm:py-1.5 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-bold transition-all shadow-xs cursor-pointer shrink-0"
      >
        <Plus class="w-3.5 h-3.5" />
        <span>Tambah Kurir Baru</span>
      </button>
    {/snippet}

    {#snippet header()}
      <th class="py-3 px-4 text-left">Kode</th>
      <th class="py-3 px-4 text-left">Nama Kurir / Ekspedisi</th>
      <th class="py-3 px-4 text-right">Tarif Standar Ongkir (Rp)</th>
      <th class="py-3 px-4 text-center">Status</th>
      <th class="py-3 px-4 text-center">Aksi</th>
    {/snippet}

    {#snippet rows()}
      {#if ctrl.filteredCouriers.length === 0}
        <tr>
          <td colspan="5" class="py-12 text-center text-xs text-slate-400">
            <div class="flex flex-col items-center justify-center gap-2">
              <Truck class="w-8 h-8 text-slate-300" />
              <span class="font-bold">Belum ada kurir delivery yang didaftarkan</span>
            </div>
          </td>
        </tr>
      {:else}
        {#each ctrl.filteredCouriers as c}
          <tr class="hover:bg-slate-50/80 transition-colors">
            <td class="py-3 px-4">
              <span class="font-mono font-bold text-xs bg-slate-100 px-2 py-0.5 rounded text-slate-700">
                {c.code}
              </span>
            </td>
            <td class="py-3 px-4">
              <div class="font-bold text-slate-800 text-xs">{c.name}</div>
            </td>
            <td class="py-3 px-4 text-right font-mono font-bold text-xs text-slate-900">
              {formatRupiah(c.defaultFee)}
            </td>
            <td class="py-3 px-4 text-center">
              {#if c.isActive}
                <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                  <span class="w-1.5 h-1.5 rounded-full bg-emerald-500"></span> Aktif
                </span>
              {:else}
                <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-500 border border-slate-200">
                  Nonaktif
                </span>
              {/if}
            </td>
            <td class="py-3 px-4 text-center">
              <div class="flex items-center justify-center gap-1">
                <button
                  type="button"
                  onclick={() => ctrl.openEditCourierModal(c)}
                  title="Edit Kurir"
                  class="p-1 rounded-lg text-slate-400 hover:text-brand-blue hover:bg-blue-50 transition-colors"
                >
                  <Edit3 class="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onclick={() => ctrl.handleDeleteCourier(c)}
                  title="Hapus Kurir"
                  class="p-1 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                >
                  <Trash2 class="w-4 h-4" />
                </button>
              </div>
            </td>
          </tr>
        {/each}
      {/if}
    {/snippet}
  </DataTable>
</div>
