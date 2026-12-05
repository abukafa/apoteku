<script lang="ts">
  import { Edit3, Layers, MapPin, Phone, Plus, Store } from "lucide-svelte";
  import type { PengaturanState } from "../pengaturanController.svelte";

  let { ctrl }: { ctrl: PengaturanState } = $props();
</script>

<div class="bg-white rounded-2xl border border-slate-100 shadow-sm p-4 sm:p-6 space-y-5">
  <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
    <div class="flex items-start sm:items-center gap-3">
      <div class="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
        <Store class="w-5 h-5" />
      </div>
      <div>
        <div class="flex items-center gap-2 flex-wrap">
          <h3 class="text-sm font-bold text-slate-800">Daftar Cabang & Penyimpanan Stok</h3>
          <span class="px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-100 text-emerald-800">
            {ctrl.branches.length} Cabang
          </span>
        </div>
        <p class="text-xs text-slate-500 mt-0.5">
          Kelola cabang (<code class="text-[11px] font-mono text-slate-600">branches</code>), legalitas Apoteker/SIPA/SIA per cabang, dan titik penyimpanan fisik (<code class="text-[11px] font-mono text-slate-600">inventory_locations</code>).
        </p>
      </div>
    </div>

    <div class="grid grid-cols-2 sm:flex items-center gap-2 w-full sm:w-auto">
      <button
        type="button"
        onclick={() => ctrl.openAddLocationModal()}
        class="justify-center inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-2 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-bold transition-all cursor-pointer"
      >
        <MapPin class="w-3.5 h-3.5 shrink-0" />
        <span>Tambah Lokasi</span>
      </button>

      <button
        type="button"
        onclick={() => ctrl.openAddBranchModal()}
        class="justify-center inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-2 rounded-xl bg-brand-blue hover:bg-brand-blue-700 text-white text-xs font-bold transition-all shadow-sm cursor-pointer"
      >
        <Plus class="w-3.5 h-3.5 shrink-0" />
        <span>Tambah Cabang</span>
      </button>
    </div>
  </div>

  <!-- MOBILE CARD VIEW (< md) UNTUK CABANG & LOKASI PENYIMPANAN -->
  <div class="md:hidden space-y-3">
    {#if ctrl.branches.length === 0}
      <div class="py-8 text-center text-xs text-slate-400">
        Belum ada data cabang terdaftar.
      </div>
    {:else}
      {#each ctrl.branches as b}
        <div class="rounded-2xl border border-slate-200/80 bg-slate-50/40 p-4 space-y-3 text-xs">
          <div class="flex items-start justify-between gap-2 border-b border-slate-200/70 pb-3">
            <div class="flex items-start gap-2.5 min-w-0">
              <span class="px-2 py-0.5 rounded-lg bg-brand-blue/10 text-brand-blue-700 font-mono font-black text-[11px] shrink-0">
                #{b.code}
              </span>
              <div class="min-w-0">
                <div class="font-bold text-slate-900 text-xs leading-snug">{b.name}</div>
                <div class="text-[10px] text-slate-400 font-mono mt-0.5" title={b.id}>
                  ID: {b.id.slice(0, 8)}...
                </div>
              </div>
            </div>
            <button
              type="button"
              onclick={() => ctrl.openEditBranchModal(b)}
              class="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white border border-slate-200 hover:bg-brand-blue hover:text-white text-slate-700 font-bold text-[11px] transition-colors cursor-pointer shadow-2xs"
            >
              <Edit3 class="w-3 h-3" />
              <span>Edit</span>
            </button>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-[11px]">
            <div class="bg-white rounded-xl p-2.5 border border-slate-100 space-y-1">
              <div class="text-[10px] font-bold uppercase text-slate-400">Kontak & Alamat</div>
              <div class="font-mono text-slate-700 font-semibold flex items-center gap-1">
                <Phone class="w-3 h-3 text-slate-400 shrink-0" />
                <span>{b.phone || "-"}</span>
              </div>
              <div class="text-slate-500 leading-snug">{b.address || "Alamat belum diisi"}</div>
            </div>

            <div class="bg-white rounded-xl p-2.5 border border-slate-100 space-y-1">
              <div class="text-[10px] font-bold uppercase text-slate-400">Legalitas & Apoteker</div>
              <div class="text-slate-800 font-semibold leading-snug">
                {#if Array.isArray(b.pharmacistName) && b.pharmacistName.length > 0}
                  {b.pharmacistName[0]}{#if b.pharmacistName.length > 1} <span class="text-[10px] text-brand-blue font-bold">(+{b.pharmacistName.length - 1})</span>{/if}
                {:else}
                  <span class="text-slate-400 italic">Apoteker belum diisi</span>
                {/if}
              </div>
              <div class="text-[10px] text-slate-500 font-mono">SIA: {b.siaNumber || b.sia || "-"}</div>
              {#if b.sipaExpiry}
                <div class="text-[10px] text-slate-400 font-mono">SIPA Exp: {b.sipaExpiry}</div>
              {/if}
            </div>
          </div>

          <div class="bg-white rounded-xl p-3 border border-slate-100 space-y-2">
            <div class="flex items-center justify-between gap-2">
              <span class="text-[10px] font-bold uppercase text-slate-400">Lokasi Penyimpanan</span>
              <button
                type="button"
                onclick={() => ctrl.openAddLocationModal(b.id)}
                class="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 hover:text-emerald-800 cursor-pointer"
              >
                <Plus class="w-3 h-3" />
                <span>Tambah Lokasi</span>
              </button>
            </div>

            {#if b.locations && b.locations.length > 0}
              <div class="flex flex-wrap gap-1.5">
                {#each b.locations as loc}
                  <div class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl border text-[11px] {loc.isActive ? 'bg-slate-50 border-slate-200 text-slate-800' : 'bg-slate-100 border-slate-200 text-slate-400 line-through'}">
                    <Layers class="w-3 h-3 shrink-0 {loc.isDefault ? 'text-emerald-600' : 'text-slate-400'}" />
                    <span class="font-mono font-bold text-[10px] text-brand-blue-700">[{loc.code}]</span>
                    <span class="font-semibold">{loc.name}</span>
                    {#if loc.isDefault}
                      <span class="px-1.5 py-0.2 rounded bg-emerald-100 text-emerald-800 text-[9px] font-black uppercase">
                        Utama
                      </span>
                    {/if}
                    <button
                      type="button"
                      onclick={() => ctrl.openEditLocationModal(loc)}
                      class="ml-0.5 p-0.5 text-slate-400 hover:text-brand-blue-700 transition-colors cursor-pointer"
                      title="Edit Lokasi Penyimpanan"
                    >
                      <Edit3 class="w-3 h-3" />
                    </button>
                  </div>
                {/each}
              </div>
            {:else}
              <div class="text-[11px] text-amber-600 font-semibold">
                Belum ada lokasi penyimpanan di cabang ini
              </div>
            {/if}
          </div>
        </div>
      {/each}
    {/if}
  </div>

  <!-- DESKTOP TABLE VIEW (md+) UNTUK CABANG & LOKASI PENYIMPANAN -->
  <div class="hidden md:block overflow-x-auto scrollbar-thin">
    <table class="w-full text-left text-xs border-collapse">
      <thead>
        <tr class="bg-slate-50 text-slate-500 font-bold uppercase tracking-wider text-[11px] border-b border-slate-100">
          <th class="py-3 px-4">Kode & Nama Cabang</th>
          <th class="py-3 px-4">Kontak & Alamat</th>
          <th class="py-3 px-4">Legalitas & Apoteker</th>
          <th class="py-3 px-4">Lokasi Penyimpanan</th>
          <th class="py-3 px-4 text-center">Aksi</th>
        </tr>
      </thead>
      <tbody class="divide-y divide-slate-100">
        {#if ctrl.branches.length === 0}
          <tr>
            <td colspan="5" class="py-8 text-center text-slate-400">
              Belum ada data cabang terdaftar.
            </td>
          </tr>
        {:else}
          {#each ctrl.branches as b}
            <tr class="hover:bg-slate-50/80 transition-colors align-top">
              <td class="py-3.5 px-4">
                <div class="flex items-start gap-2.5">
                  <span class="px-2 py-0.5 rounded-lg bg-brand-blue/10 text-brand-blue-700 font-mono font-black text-[11px]">
                    #{b.code}
                  </span>
                  <div>
                    <div class="font-bold text-slate-900 text-xs">{b.name}</div>
                    <div class="text-[10px] text-slate-400 font-mono mt-0.5" title={b.id}>
                      ID: {b.id.slice(0, 8)}...
                    </div>
                  </div>
                </div>
              </td>

              <td class="py-3.5 px-4 max-w-xs">
                <div class="font-mono text-slate-700 font-semibold flex items-center gap-1">
                  <Phone class="w-3 h-3 text-slate-400 flex-shrink-0" />
                  <span>{b.phone || "-"}</span>
                </div>
                <div class="text-[11px] text-slate-500 mt-1 leading-snug">
                  {b.address || "Alamat belum diisi"}
                </div>
              </td>

              <td class="py-3.5 px-4 max-w-xs">
                <div class="space-y-1">
                  {#if Array.isArray(b.pharmacistName) && b.pharmacistName.length > 0}
                    {#each b.pharmacistName as phName, idx}
                      <div class="text-[11px] leading-snug">
                        <span class="font-bold text-slate-800">{phName}</span>
                        {#if Array.isArray(b.sipaNumber) && b.sipaNumber[idx]}
                          <div class="text-[10px] text-slate-500 font-mono">{b.sipaNumber[idx]}</div>
                        {/if}
                      </div>
                    {/each}
                  {:else}
                    <div class="text-[11px] text-slate-400 italic">Apoteker belum diatur</div>
                  {/if}
                  <div class="text-[10px] text-slate-500 font-mono border-t pt-0.5">
                    SIA: {b.siaNumber || b.sia || "-"}
                  </div>
                </div>
              </td>

              <td class="py-3.5 px-4">
                <div class="space-y-1.5">
                  {#if b.locations && b.locations.length > 0}
                    <div class="flex flex-wrap gap-1.5">
                      {#each b.locations as loc}
                        <div class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl border text-[11px] {loc.isActive ? 'bg-slate-50 border-slate-200 text-slate-800' : 'bg-slate-100 border-slate-200 text-slate-400 line-through'}">
                          <Layers class="w-3 h-3 {loc.isDefault ? 'text-emerald-600' : 'text-slate-400'}" />
                          <span class="font-mono font-bold text-[10px] text-brand-blue-700">[{loc.code}]</span>
                          <span class="font-semibold">{loc.name}</span>
                          {#if loc.isDefault}
                            <span class="px-1.5 py-0.2 rounded bg-emerald-100 text-emerald-800 text-[9px] font-black uppercase">
                              Utama
                            </span>
                          {/if}
                          <button
                            type="button"
                            onclick={() => ctrl.openEditLocationModal(loc)}
                            class="ml-0.5 p-0.5 text-slate-400 hover:text-brand-blue-700 transition-colors cursor-pointer"
                            title="Edit Lokasi Penyimpanan"
                          >
                            <Edit3 class="w-3 h-3" />
                          </button>
                        </div>
                      {/each}
                    </div>
                  {:else}
                    <div class="text-[11px] text-amber-600 font-semibold">
                      Belum ada lokasi penyimpanan
                    </div>
                  {/if}

                  <div>
                    <button
                      type="button"
                      onclick={() => ctrl.openAddLocationModal(b.id)}
                      class="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 hover:text-emerald-800 mt-1 cursor-pointer"
                    >
                      <Plus class="w-3 h-3" />
                      <span>Tambah Lokasi</span>
                    </button>
                  </div>
                </div>
              </td>

              <td class="py-3.5 px-4 text-center">
                <button
                  type="button"
                  onclick={() => ctrl.openEditBranchModal(b)}
                  class="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-brand-blue hover:text-white text-slate-700 font-bold text-[11px] transition-colors cursor-pointer"
                >
                  <Edit3 class="w-3 h-3" />
                  <span>Edit Cabang</span>
                </button>
              </td>
            </tr>
          {/each}
        {/if}
      </tbody>
    </table>
  </div>
</div>
