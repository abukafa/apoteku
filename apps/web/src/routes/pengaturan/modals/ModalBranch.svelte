<script lang="ts">
  import { AlertCircle, Plus, ShieldCheck, Store, Trash2, UploadCloud, X } from "lucide-svelte";
  import { portal } from "$lib/actions/portal";
  import type { PengaturanState } from "../pengaturanController.svelte";

  let { ctrl }: { ctrl: PengaturanState } = $props();

  let signatureFileInput = $state<HTMLInputElement | null>(null);
  let stampFileInput = $state<HTMLInputElement | null>(null);
</script>

{#if ctrl.isBranchModalOpen}
  <div use:portal class="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs">
    <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
      <div class="flex items-center justify-between px-5 py-4 border-b border-slate-100 bg-slate-50">
        <div class="flex items-center gap-2.5">
          <div class="w-8 h-8 rounded-xl bg-brand-blue text-white flex items-center justify-center">
            <Store class="w-4 h-4" />
          </div>
          <div>
            <h4 class="text-sm font-bold text-slate-800">
              {ctrl.editingBranchId ? "Edit Data Cabang Apotek" : "Tambah Cabang Apotek Baru"}
            </h4>
            <p class="text-[11px] text-slate-500">
              Tabel Master Fondasi: <code class="font-mono">branches</code>
            </p>
          </div>
        </div>
        <button
          type="button"
          onclick={() => (ctrl.isBranchModalOpen = false)}
          class="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 transition-colors cursor-pointer"
        >
          <X class="w-4 h-4" />
        </button>
      </div>

      <div class="p-5 space-y-4 text-xs max-h-[80vh] overflow-y-auto no-scrollbar">
        {#if ctrl.branchModalError}
          <div class="p-3 bg-red-50 border border-red-200 text-red-700 font-bold rounded-xl">
            {ctrl.branchModalError}
          </div>
        {/if}

        <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label for="bm-code" class="block font-bold text-slate-700 mb-1">Kode Cabang *</label>
            <input
              id="bm-code"
              type="text"
              bind:value={ctrl.branchForm.code}
              placeholder="1 / PUSAT / GUDANG"
              class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-mono font-bold text-brand-blue-700 uppercase"
            />
          </div>
          <div class="sm:col-span-2">
            <label for="bm-name" class="block font-bold text-slate-700 mb-1">Nama Cabang / Outlet *</label>
            <input
              id="bm-name"
              type="text"
              bind:value={ctrl.branchForm.name}
              placeholder="Contoh: Apotek Hafidz Farma - Cabang 2"
              class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-bold text-slate-900"
            />
          </div>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label for="bm-phone" class="block font-bold text-slate-700 mb-1">Nomor Telepon / WhatsApp</label>
            <input
              id="bm-phone"
              type="text"
              bind:value={ctrl.branchForm.phone}
              placeholder="0812xxxxxxxx"
              class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-mono"
            />
          </div>
          <div class="sm:col-span-2">
            <label for="bm-address" class="block font-bold text-slate-700 mb-1">Alamat Lengkap Cabang</label>
            <input
              id="bm-address"
              type="text"
              bind:value={ctrl.branchForm.address}
              placeholder="Jl. Raya Utama No. 12, Kota..."
              class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs"
            />
          </div>
        </div>

        <!-- LEGALITAS FARMASI & SIPA CABANG -->
        <div class="pt-3 border-t border-slate-200 space-y-3">
          <div class="flex items-center justify-between gap-2">
            <div>
              <h5 class="font-bold text-brand-blue-700 text-xs uppercase tracking-wider flex items-center gap-1.5">
                <ShieldCheck class="w-4 h-4" />
                <span>Legalitas Farmasi & SIPA Kemenkes / BPOM</span>
              </h5>
              <p class="text-[11px] text-slate-500 mt-0.5">
                Data perizinan khusus cabang ini. Dapat menambahkan lebih dari 1 Apoteker & SIPA.
              </p>
            </div>
            <button
              type="button"
              onclick={() => ctrl.addBranchPharmacistRow()}
              class="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-brand-blue/10 hover:bg-brand-blue hover:text-white text-brand-blue-700 font-bold text-[11px] transition-colors cursor-pointer"
            >
              <Plus class="w-3.5 h-3.5" />
              <span>Tambah Apoteker</span>
            </button>
          </div>

          <div class="space-y-2">
            {#each ctrl.branchForm.pharmacists as ph, idx}
              <div class="p-2.5 rounded-xl bg-slate-50 border border-slate-200/90 space-y-2">
                <div class="flex items-center justify-between gap-2">
                  <span class="text-[10px] font-black uppercase tracking-wider text-slate-500">
                    {idx === 0 ? "Apoteker #1 (APA Utama)" : `Apoteker #${idx + 1} (Pendamping)`}
                  </span>
                  {#if ctrl.branchForm.pharmacists.length > 1 || ph.name || ph.sipa}
                    <button
                      type="button"
                      onclick={() => ctrl.removeBranchPharmacistRow(idx)}
                      class="p-1 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                      title={ctrl.branchForm.pharmacists.length > 1 ? "Hapus baris Apoteker" : "Kosongkan baris"}
                    >
                      <Trash2 class="w-3.5 h-3.5" />
                    </button>
                  {/if}
                </div>
                <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label for={`bm-apa-${idx}`} class="block font-bold text-slate-700 mb-1">Nama Apoteker</label>
                    <input
                      id={`bm-apa-${idx}`}
                      type="text"
                      bind:value={ph.name}
                      placeholder="apt. Ghina Nadhifah, S.Farm."
                      class="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 font-semibold text-slate-800 focus:ring-2 focus:ring-brand-blue/30 focus:border-brand-blue"
                    />
                  </div>
                  <div>
                    <label for={`bm-sipa-${idx}`} class="block font-bold text-slate-700 mb-1">Nomor SIPA Resmi</label>
                    <input
                      id={`bm-sipa-${idx}`}
                      type="text"
                      bind:value={ph.sipa}
                      placeholder="500.16.7.2/0289/SIPA/DPMPTSP/II/2026"
                      class="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 font-mono text-slate-800 focus:ring-2 focus:ring-brand-blue/30 focus:border-brand-blue"
                    />
                  </div>
                </div>
              </div>
            {/each}
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label for="bm-sipa-exp" class="block font-bold text-slate-700 mb-1">Masa Berlaku SIPA</label>
              <input
                id="bm-sipa-exp"
                type="text"
                bind:value={ctrl.branchForm.sipaExpiry}
                placeholder="YYYY-MM-DD (2029-12-31)"
                class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-mono text-slate-800 focus:ring-2 focus:ring-brand-blue/30 focus:border-brand-blue"
              />
            </div>

            <div>
              <label for="bm-sia" class="block font-bold text-slate-700 mb-1">Surat Izin Apotek (SIA)</label>
              <input
                id="bm-sia"
                type="text"
                bind:value={ctrl.branchForm.siaNumber}
                placeholder="503/0124/SIA/DPMPTSP/2024"
                class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-mono text-slate-800 focus:ring-2 focus:ring-brand-blue/30 focus:border-brand-blue"
              />
            </div>

            <div>
              <label for="bm-nib" class="block font-bold text-slate-700 mb-1">Nomor Induk Berusaha (NIB)</label>
              <input
                id="bm-nib"
                type="text"
                bind:value={ctrl.branchForm.nib}
                placeholder="1234000567891"
                class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-mono text-slate-800 focus:ring-2 focus:ring-brand-blue/30 focus:border-brand-blue"
              />
            </div>

            <div>
              <label for="bm-npwp" class="block font-bold text-slate-700 mb-1">NPWP Cabang / Apotek</label>
              <input
                id="bm-npwp"
                type="text"
                bind:value={ctrl.branchForm.npwp}
                placeholder="01.234.567.8-123.000"
                class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-mono text-slate-800 focus:ring-2 focus:ring-brand-blue/30 focus:border-brand-blue"
              />
            </div>
          </div>
        </div>

        <!-- LEGALITAS PERCETAKAN & TANDA TANGAN DIGITAL DOKUMEN CABANG -->
        <div class="pt-3 border-t border-slate-200 space-y-3">
          <div>
            <h5 class="font-bold text-brand-blue-700 text-xs uppercase tracking-wider">
              Tanda Tangan Digital Dokumen
            </h5>
            <p class="text-[11px] text-slate-500 mt-0.5">
              TTD Digital Apoteker dan Cap / Stempel cabang ini.
            </p>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <!-- TTD DIGITAL APOTEKER -->
            <div class="bg-slate-50/90 p-3 rounded-2xl border border-slate-200 flex flex-col justify-between gap-2">
              <div>
                <div class="flex items-start justify-between gap-2 mb-2">
                  <div>
                    <label for="bm-sig" class="font-bold text-slate-800 block text-xs">TTD Digital Apoteker (APA)</label>
                    <p class="text-[10px] text-slate-500">PNG transparan disarankan</p>
                  </div>
                  <div class="w-14 h-10 rounded-lg bg-white border border-slate-200 flex items-center justify-center p-1 shrink-0 overflow-hidden shadow-2xs">
                    {#if ctrl.branchForm.signatureUrl}
                      <img
                        src={ctrl.branchForm.signatureUrl}
                        alt="TTD APA"
                        class="max-w-full max-h-full object-contain"
                        onerror={(e) => {
                          (e.currentTarget as HTMLImageElement).style.display = "none";
                        }}
                      />
                    {:else}
                      <span class="text-[9px] text-slate-300">Belum ada</span>
                    {/if}
                  </div>
                </div>

                {#if ctrl.signatureUploadError}
                  <p class="text-[10px] font-semibold text-red-600 mb-1 flex items-center gap-1">
                    <AlertCircle class="w-3 h-3 shrink-0" />
                    <span>{ctrl.signatureUploadError}</span>
                  </p>
                {/if}
              </div>

              <div class="space-y-2 pt-2 border-t border-slate-200/60">
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  bind:this={signatureFileInput}
                  onchange={(e) => ctrl.handleSignatureUpload(e)}
                  class="hidden"
                />
                <button
                  type="button"
                  disabled={ctrl.isUploadingSignature || !ctrl.canEditTenant}
                  onclick={() => signatureFileInput?.click()}
                  class="w-full justify-center px-3 py-1.5 rounded-xl bg-white border border-slate-300 hover:border-brand-blue hover:text-brand-blue text-slate-700 text-[11px] font-bold transition-all shadow-2xs inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {#if ctrl.isUploadingSignature}
                    <div class="w-3 h-3 border-2 border-brand-blue border-t-transparent rounded-full animate-spin"></div>
                    <span>Mengupload TTD...</span>
                  {:else}
                    <UploadCloud class="w-3.5 h-3.5 text-brand-blue" />
                    <span>Upload File TTD</span>
                  {/if}
                </button>
                <input
                  id="bm-sig"
                  type="text"
                  bind:value={ctrl.branchForm.signatureUrl}
                  placeholder="/uploads/signatures/..."
                  class="w-full bg-white border border-slate-200 rounded-lg px-2.5 py-1 font-mono text-[10px] text-slate-700 focus:ring-1 focus:ring-brand-blue"
                />
              </div>
            </div>

            <!-- CAP / STEMPEL CABANG -->
            <div class="bg-slate-50/90 p-3 rounded-2xl border border-slate-200 flex flex-col justify-between gap-2">
              <div>
                <div class="flex items-start justify-between gap-2 mb-2">
                  <div>
                    <label for="bm-stamp" class="font-bold text-slate-800 block text-xs">Cap / Stempel Resmi Cabang</label>
                    <p class="text-[10px] text-slate-500">PNG transparan disarankan</p>
                  </div>
                  <div class="w-14 h-10 rounded-lg bg-white border border-slate-200 flex items-center justify-center p-1 shrink-0 overflow-hidden shadow-2xs">
                    {#if ctrl.branchForm.stampUrl}
                      <img
                        src={ctrl.branchForm.stampUrl}
                        alt="Stempel Cabang"
                        class="max-w-full max-h-full object-contain"
                        onerror={(e) => {
                          (e.currentTarget as HTMLImageElement).style.display = "none";
                        }}
                      />
                    {:else}
                      <span class="text-[9px] text-slate-300">Belum ada</span>
                    {/if}
                  </div>
                </div>

                {#if ctrl.stampUploadError}
                  <p class="text-[10px] font-semibold text-red-600 mb-1 flex items-center gap-1">
                    <AlertCircle class="w-3 h-3 shrink-0" />
                    <span>{ctrl.stampUploadError}</span>
                  </p>
                {/if}
              </div>

              <div class="space-y-2 pt-2 border-t border-slate-200/60">
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  bind:this={stampFileInput}
                  onchange={(e) => ctrl.handleStampUpload(e)}
                  class="hidden"
                />
                <button
                  type="button"
                  disabled={ctrl.isUploadingStamp || !ctrl.canEditTenant}
                  onclick={() => stampFileInput?.click()}
                  class="w-full justify-center px-3 py-1.5 rounded-xl bg-white border border-slate-300 hover:border-brand-blue hover:text-brand-blue text-slate-700 text-[11px] font-bold transition-all shadow-2xs inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {#if ctrl.isUploadingStamp}
                    <div class="w-3 h-3 border-2 border-brand-blue border-t-transparent rounded-full animate-spin"></div>
                    <span>Mengupload Cap...</span>
                  {:else}
                    <UploadCloud class="w-3.5 h-3.5 text-brand-blue" />
                    <span>Upload File Stempel</span>
                  {/if}
                </button>
                <input
                  id="bm-stamp"
                  type="text"
                  bind:value={ctrl.branchForm.stampUrl}
                  placeholder="/uploads/branding/..."
                  class="w-full bg-white border border-slate-200 rounded-lg px-2.5 py-1 font-mono text-[10px] text-slate-700 focus:ring-1 focus:ring-brand-blue"
                />
              </div>
            </div>
          </div>
        </div>

        {#if !ctrl.editingBranchId}
          <div class="p-3.5 bg-emerald-50/70 border border-emerald-200 rounded-xl space-y-3">
            <label class="flex items-center gap-2 font-bold text-emerald-900 cursor-pointer">
              <input
                type="checkbox"
                bind:checked={ctrl.branchForm.createDefaultLocation}
                class="rounded border-emerald-300 text-emerald-600 focus:ring-emerald-500"
              />
              <span>Buat Lokasi Penyimpanan Utama (<code class="font-mono">inventory_location</code>) Otomatis</span>
            </label>

            {#if ctrl.branchForm.createDefaultLocation}
              <div class="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
                <div>
                  <label for="bm-loc-code" class="block text-[11px] font-bold text-emerald-800 mb-1">Kode Lokasi</label>
                  <input
                    id="bm-loc-code"
                    type="text"
                    bind:value={ctrl.branchForm.defaultLocationCode}
                    placeholder="ETALASE"
                    class="w-full bg-white border border-emerald-200 rounded-lg px-2.5 py-1.5 font-mono font-bold uppercase text-xs"
                  />
                </div>
                <div class="sm:col-span-2">
                  <label for="bm-loc-name" class="block text-[11px] font-bold text-emerald-800 mb-1">Nama Lokasi Default</label>
                  <input
                    id="bm-loc-name"
                    type="text"
                    bind:value={ctrl.branchForm.defaultLocationName}
                    placeholder="Rak Etalase Utama"
                    class="w-full bg-white border border-emerald-200 rounded-lg px-2.5 py-1.5 font-semibold text-xs"
                  />
                </div>
              </div>
            {/if}
          </div>
        {/if}

        <div class="flex justify-end gap-2 pt-3 border-t border-slate-100">
          <button
            type="button"
            onclick={() => (ctrl.isBranchModalOpen = false)}
            class="px-3.5 py-2 rounded-xl border border-slate-200 text-slate-600 font-bold hover:bg-slate-50 cursor-pointer"
          >
            Batal
          </button>
          <button
            type="button"
            disabled={ctrl.isSavingBranch}
            onclick={() => ctrl.handleSaveBranch()}
            class="px-4 py-2 rounded-xl bg-brand-blue hover:bg-blue-700 text-white font-bold disabled:opacity-50 cursor-pointer"
          >
            {ctrl.isSavingBranch ? "Menyimpan..." : ctrl.editingBranchId ? "Simpan Perubahan Cabang" : "Tambah Cabang"}
          </button>
        </div>
      </div>
    </div>
  </div>
{/if}
