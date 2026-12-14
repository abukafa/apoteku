<script lang="ts">
  import {
    AlertCircle,
    ArrowLeft,
    CheckCircle2,
    Clock,
    Edit3,
    Layers,
    MapPin,
    Phone,
    Plus,
    Save,
    ShieldCheck,
    Star,
    Store,
    Trash2,
    UploadCloud
  } from "lucide-svelte";
  import type { PengaturanState } from "../pengaturanController.svelte";
  import BranchShiftsSection from "../components/BranchShiftsSection.svelte";

  let { ctrl }: { ctrl: PengaturanState } = $props();

  let signatureFileInput = $state<HTMLInputElement | null>(null);
  let stampFileInput = $state<HTMLInputElement | null>(null);

  const showEditorCard = $derived(!ctrl.canViewBranchList || ctrl.isBranchModalOpen);
</script>

{#if showEditorCard}
  <!-- CARD INPUT / EDIT DATA CABANG & LOKASI PENYIMPANAN INLINE -->
  {#if !ctrl.canViewBranchList && !ctrl.editingBranchId}
    <div class="bg-white rounded-2xl border border-slate-100 shadow-sm p-8 text-center space-y-2">
      {#if ctrl.isLoading}
        <div class="w-6 h-6 border-2 border-brand-blue border-t-transparent rounded-full animate-spin mx-auto"></div>
        <p class="text-xs font-semibold text-slate-500">Memuat data cabang penugasan Anda...</p>
      {:else}
        <Store class="w-8 h-8 text-slate-300 mx-auto" />
        <p class="text-xs font-bold text-slate-700">Cabang penugasan tidak ditemukan</p>
        <p class="text-[11px] text-slate-500">
          Hubungi Owner atau Administrator untuk memastikan penugasan cabang akun Anda sudah tepat.
        </p>
      {/if}
    </div>
  {:else}
    <div class="bg-white rounded-2xl border border-slate-200/90 shadow-sm overflow-hidden animate-in fade-in duration-150">
      <!-- HEADER CARD INPUT / EDIT CABANG -->
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 sm:px-6 py-4 border-b border-slate-100 bg-slate-50/70">
        <div class="flex items-start sm:items-center gap-3 min-w-0">
          {#if ctrl.canViewBranchList}
            <button
              type="button"
              onclick={() => ctrl.closeBranchEditor()}
              class="p-2 rounded-xl bg-white border border-slate-200 text-slate-600 hover:text-brand-blue hover:border-brand-blue/40 transition-colors cursor-pointer shrink-0 shadow-2xs"
              title="Kembali ke Daftar Cabang"
            >
              <ArrowLeft class="w-4 h-4" />
            </button>
          {/if}
          <div class="w-10 h-10 rounded-xl bg-brand-blue text-white flex items-center justify-center shrink-0 shadow-xs">
            <Store class="w-5 h-5" />
          </div>
          <div class="min-w-0">
            <div class="flex items-center gap-2 flex-wrap">
              <h3 class="text-sm font-bold text-slate-800">
                {#if !ctrl.editingBranchId}
                  Tambah Cabang Apotek Baru
                {:else if ctrl.canViewBranchList}
                  Edit Data Cabang Apotek
                {:else}
                  Pengaturan Cabang Penugasan
                {/if}
              </h3>
              {#if ctrl.editingBranchId && ctrl.branchForm.code}
                <span class="px-2 py-0.5 rounded-lg bg-brand-blue/10 text-brand-blue-700 font-mono font-black text-[10px]">
                  #{ctrl.branchForm.code}
                </span>
              {/if}
            </div>
            <p class="text-[11px] text-slate-500 mt-0.5">
              {#if !ctrl.canViewBranchList}
                Anda hanya dapat mengelola profil, legalitas, dan lokasi penyimpanan pada cabang yang ditugaskan.
              {:else}
                Kelola informasi cabang (<code class="font-mono text-slate-600">branches</code>) beserta daftar lokasi penyimpanan (<code class="font-mono text-slate-600">inventory_locations</code>) dalam satu formulir.
              {/if}
            </p>
          </div>
        </div>
      </div>

      <!-- BODY FORM CARD -->
      <div class="p-4 sm:p-6 space-y-6 text-xs">
        {#if ctrl.branchModalError}
          <div class="p-3.5 bg-red-50 border border-red-200 text-red-700 font-bold rounded-xl flex items-start gap-2">
            <AlertCircle class="w-4 h-4 shrink-0 mt-0.5" />
            <span>{ctrl.branchModalError}</span>
          </div>
        {/if}

        <!-- 1. IDENTITAS & KONTAK CABANG -->
        <div class="space-y-3">
          <h4 class="font-bold text-slate-800 text-xs uppercase tracking-wider flex items-center gap-1.5">
            <Store class="w-4 h-4 text-brand-blue" />
            <span>Identitas &amp; Kontak Cabang</span>
          </h4>

          <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label for="bc-code" class="block font-bold text-slate-700 mb-1">Kode Cabang *</label>
              <input
                id="bc-code"
                type="text"
                bind:value={ctrl.branchForm.code}
                placeholder="HF1 / PUSAT / GUDANG"
                class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-mono font-bold text-brand-blue-700 uppercase focus:bg-white focus:ring-2 focus:ring-brand-blue/25 focus:border-brand-blue outline-none"
              />
            </div>
            <div class="sm:col-span-2">
              <label for="bc-name" class="block font-bold text-slate-700 mb-1">Nama Cabang / Outlet *</label>
              <input
                id="bc-name"
                type="text"
                bind:value={ctrl.branchForm.name}
                placeholder="Contoh: Apotek Hafidz Farma - Cabang 2"
                class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-bold text-slate-900 focus:bg-white focus:ring-2 focus:ring-brand-blue/25 focus:border-brand-blue outline-none"
              />
            </div>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label for="bc-phone" class="block font-bold text-slate-700 mb-1">Nomor Telepon / WhatsApp</label>
              <input
                id="bc-phone"
                type="text"
                bind:value={ctrl.branchForm.phone}
                placeholder="0812xxxxxxxx"
                class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-mono focus:bg-white focus:ring-2 focus:ring-brand-blue/25 focus:border-brand-blue outline-none"
              />
            </div>
            <div class="sm:col-span-2">
              <label for="bc-address" class="block font-bold text-slate-700 mb-1">Alamat Lengkap Cabang</label>
              <input
                id="bc-address"
                type="text"
                bind:value={ctrl.branchForm.address}
                placeholder="Jl. Raya Utama No. 12, Kota..."
                class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs focus:bg-white focus:ring-2 focus:ring-brand-blue/25 focus:border-brand-blue outline-none"
              />
            </div>
          </div>
        </div>

        <!-- 2. LOKASI PENYIMPANAN INLINE EDITABLE LIST -->
        <div class="pt-5 border-t border-slate-200 space-y-3">
          <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h4 class="font-bold text-emerald-700 text-xs uppercase tracking-wider flex items-center gap-1.5">
                <MapPin class="w-4 h-4" />
                <span>Lokasi Penyimpanan Stok ({ctrl.branchForm.locations.length})</span>
              </h4>
              <p class="text-[11px] text-slate-500 mt-0.5">
                Kelola titik penyimpanan (<code class="font-mono text-slate-600">inventory_locations</code>) seperti Etalase Depan, Gudang Obat, atau Lemari Narkotika langsung di sini.
              </p>
            </div>
            <button
              type="button"
              onclick={() => ctrl.addBranchLocationRow()}
              class="shrink-0 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-600 text-emerald-700 hover:text-white border border-emerald-200 font-bold text-[11px] transition-colors cursor-pointer"
            >
              <Plus class="w-3.5 h-3.5" />
              <span>Tambah Lokasi</span>
            </button>
          </div>

          {#if ctrl.branchForm.locations.length === 0}
            <div class="p-4 rounded-xl bg-amber-50/70 border border-amber-200 text-amber-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div class="text-xs font-semibold">
                Belum ada lokasi penyimpanan di cabang ini. Tambahkan minimal 1 lokasi utama agar stok &amp; POS berjalan optimal.
              </div>
              <button
                type="button"
                onclick={() => ctrl.addBranchLocationRow()}
                class="shrink-0 inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold text-[11px] cursor-pointer"
              >
                <Plus class="w-3.5 h-3.5" />
                <span>Buat Lokasi Utama</span>
              </button>
            </div>
          {:else}
            <div class="space-y-2">
              {#each ctrl.branchForm.locations as loc, idx}
                <div
                  class="p-3 rounded-xl border transition-colors {loc.isDefault
                    ? 'bg-emerald-50/40 border-emerald-200'
                    : loc.isActive
                      ? 'bg-slate-50/80 border-slate-200'
                      : 'bg-slate-100/70 border-slate-200 opacity-75'}"
                >
                  <div class="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-end">
                    <div class="md:col-span-3">
                      <label for={`bc-loc-code-${idx}`} class="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                        Kode Lokasi *
                      </label>
                      <input
                        id={`bc-loc-code-${idx}`}
                        type="text"
                        bind:value={loc.code}
                        placeholder="ETALASE / GUDANG"
                        class="w-full bg-white border border-slate-200 rounded-xl px-2.5 py-1.5 font-mono font-bold text-brand-blue-700 uppercase text-xs focus:ring-2 focus:ring-emerald-500/25 focus:border-emerald-500 outline-none"
                      />
                    </div>

                    <div class="md:col-span-4">
                      <label for={`bc-loc-name-${idx}`} class="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                        Nama Lokasi Penyimpanan *
                      </label>
                      <input
                        id={`bc-loc-name-${idx}`}
                        type="text"
                        bind:value={loc.name}
                        placeholder="Contoh: Rak Etalase Depan"
                        class="w-full bg-white border border-slate-200 rounded-xl px-2.5 py-1.5 font-semibold text-slate-900 text-xs focus:ring-2 focus:ring-emerald-500/25 focus:border-emerald-500 outline-none"
                      />
                    </div>

                    <div class="md:col-span-5 flex items-center justify-between md:justify-end gap-2 flex-wrap pt-1 md:pt-0">
                      <button
                        type="button"
                        onclick={() => ctrl.setBranchLocationDefault(idx)}
                        class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-bold border transition-colors cursor-pointer {loc.isDefault
                          ? 'bg-emerald-600 text-white border-emerald-600 shadow-2xs'
                          : 'bg-white text-slate-600 border-slate-200 hover:border-emerald-400 hover:text-emerald-700'}"
                        title="Jadikan lokasi pemotongan stok POS & penerimaan barang default cabang"
                      >
                        <Star class="w-3 h-3 {loc.isDefault ? 'fill-white' : ''}" />
                        <span>{loc.isDefault ? "Lokasi Utama" : "Set Utama"}</span>
                      </button>

                      <label
                        class="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-white border border-slate-200 text-[11px] font-bold text-slate-700 select-none {loc.isDefault ? 'opacity-70 cursor-not-allowed' : 'cursor-pointer hover:border-slate-300'}"
                        title={loc.isDefault ? "Lokasi Utama harus tetap aktif" : "Aktifkan atau nonaktifkan lokasi ini"}
                      >
                        <input
                          type="checkbox"
                          bind:checked={loc.isActive}
                          disabled={loc.isDefault}
                          class="rounded border-slate-300 text-brand-blue focus:ring-brand-blue disabled:opacity-60"
                        />
                        <span>Aktif</span>
                      </label>

                      {#if !loc.id}
                        <button
                          type="button"
                          onclick={() => ctrl.removeBranchLocationRow(idx)}
                          class="p-1.5 rounded-xl text-slate-400 hover:text-red-600 hover:bg-red-50 border border-transparent hover:border-red-200 transition-colors cursor-pointer"
                          title="Hapus baris lokasi baru ini"
                        >
                          <Trash2 class="w-3.5 h-3.5" />
                        </button>
                      {:else}
                        <span
                          class="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-100 text-slate-500 text-[10px] font-semibold"
                          title="Sudah tersimpan di database (gunakan checkbox Aktif untuk menonaktifkan)"
                        >
                          <CheckCircle2 class="w-3 h-3 text-emerald-600" />
                          <span>Tersimpan</span>
                        </span>
                      {/if}
                    </div>
                  </div>
                </div>
              {/each}
            </div>
          {/if}
        </div>

        <!-- 2B. JADWAL SHIFT KASIR PER CABANG -->
        <BranchShiftsSection
          branchId={ctrl.editingBranchId}
          branches={ctrl.branches}
          canEdit={ctrl.canEditTenant}
          bind:draftShifts={ctrl.draftBranchShifts}
          onShiftsChanged={() => ctrl.loadMasterFoundationData()}
        />

        <!-- 3. LEGALITAS FARMASI & SIPA CABANG -->
        <div class="pt-5 border-t border-slate-200 space-y-3">
          <div class="flex items-center justify-between gap-2">
            <div>
              <h4 class="font-bold text-brand-blue-700 text-xs uppercase tracking-wider flex items-center gap-1.5">
                <ShieldCheck class="w-4 h-4" />
                <span>Legalitas Farmasi &amp; SIPA Kemenkes / BPOM</span>
              </h4>
              <p class="text-[11px] text-slate-500 mt-0.5">
                Data perizinan khusus cabang ini. Dapat menambahkan lebih dari 1 Apoteker &amp; SIPA.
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
              <div class="p-3 rounded-xl bg-slate-50 border border-slate-200/90 space-y-2">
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
                    <label for={`bc-apa-${idx}`} class="block font-bold text-slate-700 mb-1">Nama Apoteker</label>
                    <input
                      id={`bc-apa-${idx}`}
                      type="text"
                      bind:value={ph.name}
                      placeholder="apt. Ghina Nadhifah, S.Farm."
                      class="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 font-semibold text-slate-800 focus:ring-2 focus:ring-brand-blue/30 focus:border-brand-blue outline-none"
                    />
                  </div>
                  <div>
                    <label for={`bc-sipa-${idx}`} class="block font-bold text-slate-700 mb-1">Nomor SIPA Resmi</label>
                    <input
                      id={`bc-sipa-${idx}`}
                      type="text"
                      bind:value={ph.sipa}
                      placeholder="500.16.7.2/0289/SIPA/DPMPTSP/II/2026"
                      class="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 font-mono text-slate-800 focus:ring-2 focus:ring-brand-blue/30 focus:border-brand-blue outline-none"
                    />
                  </div>
                </div>
              </div>
            {/each}
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label for="bc-sipa-exp" class="block font-bold text-slate-700 mb-1">Masa Berlaku SIPA</label>
              <input
                id="bc-sipa-exp"
                type="text"
                bind:value={ctrl.branchForm.sipaExpiry}
                placeholder="YYYY-MM-DD (2029-12-31)"
                class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-mono text-slate-800 focus:bg-white focus:ring-2 focus:ring-brand-blue/30 focus:border-brand-blue outline-none"
              />
            </div>

            <div>
              <label for="bc-sia" class="block font-bold text-slate-700 mb-1">Surat Izin Apotek (SIA)</label>
              <input
                id="bc-sia"
                type="text"
                bind:value={ctrl.branchForm.siaNumber}
                placeholder="503/0124/SIA/DPMPTSP/2024"
                class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-mono text-slate-800 focus:bg-white focus:ring-2 focus:ring-brand-blue/30 focus:border-brand-blue outline-none"
              />
            </div>

            <div>
              <label for="bc-nib" class="block font-bold text-slate-700 mb-1">Nomor Induk Berusaha (NIB)</label>
              <input
                id="bc-nib"
                type="text"
                bind:value={ctrl.branchForm.nib}
                placeholder="1234000567891"
                class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-mono text-slate-800 focus:bg-white focus:ring-2 focus:ring-brand-blue/30 focus:border-brand-blue outline-none"
              />
            </div>

            <div>
              <label for="bc-npwp" class="block font-bold text-slate-700 mb-1">NPWP Cabang / Apotek</label>
              <input
                id="bc-npwp"
                type="text"
                bind:value={ctrl.branchForm.npwp}
                placeholder="01.234.567.8-123.000"
                class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-mono text-slate-800 focus:bg-white focus:ring-2 focus:ring-brand-blue/30 focus:border-brand-blue outline-none"
              />
            </div>
          </div>
        </div>

        <!-- 4. TANDA TANGAN DIGITAL & CAP/STEMPEL CABANG -->
        <div class="pt-5 border-t border-slate-200 space-y-3">
          <div>
            <h4 class="font-bold text-brand-blue-700 text-xs uppercase tracking-wider">
              Tanda Tangan Digital Dokumen
            </h4>
            <p class="text-[11px] text-slate-500 mt-0.5">
              TTD Digital Apoteker dan Cap / Stempel cabang ini untuk Surat Pesanan &amp; dokumen resmi.
            </p>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <!-- TTD DIGITAL APOTEKER -->
            <div class="bg-slate-50/90 p-3.5 rounded-2xl border border-slate-200 flex flex-col justify-between gap-2">
              <div>
                <div class="flex items-start justify-between gap-2 mb-2">
                  <div>
                    <label for="bc-sig" class="font-bold text-slate-800 block text-xs">TTD Digital Apoteker (APA)</label>
                    <p class="text-[10px] text-slate-500">PNG transparan disarankan</p>
                  </div>
                  <div class="w-16 h-11 rounded-lg bg-white border border-slate-200 flex items-center justify-center p-1 shrink-0 overflow-hidden shadow-2xs">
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
                  disabled={ctrl.isUploadingSignature || !ctrl.canAccessBranchTab}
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
                  id="bc-sig"
                  type="text"
                  bind:value={ctrl.branchForm.signatureUrl}
                  placeholder="/uploads/signatures/..."
                  class="w-full bg-white border border-slate-200 rounded-lg px-2.5 py-1 font-mono text-[10px] text-slate-700 focus:ring-1 focus:ring-brand-blue outline-none"
                />
              </div>
            </div>

            <!-- CAP / STEMPEL CABANG -->
            <div class="bg-slate-50/90 p-3.5 rounded-2xl border border-slate-200 flex flex-col justify-between gap-2">
              <div>
                <div class="flex items-start justify-between gap-2 mb-2">
                  <div>
                    <label for="bc-stamp" class="font-bold text-slate-800 block text-xs">Cap / Stempel Resmi Cabang</label>
                    <p class="text-[10px] text-slate-500">PNG transparan disarankan</p>
                  </div>
                  <div class="w-16 h-11 rounded-lg bg-white border border-slate-200 flex items-center justify-center p-1 shrink-0 overflow-hidden shadow-2xs">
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
                  disabled={ctrl.isUploadingStamp || !ctrl.canAccessBranchTab}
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
                  id="bc-stamp"
                  type="text"
                  bind:value={ctrl.branchForm.stampUrl}
                  placeholder="/uploads/branding/..."
                  class="w-full bg-white border border-slate-200 rounded-lg px-2.5 py-1 font-mono text-[10px] text-slate-700 focus:ring-1 focus:ring-brand-blue outline-none"
                />
              </div>
            </div>
          </div>
        </div>

        <!-- FOOTER ACTIONS -->
        <div class="flex justify-end gap-2 pt-4 border-t border-slate-100">
          {#if ctrl.canViewBranchList}
            <button
              type="button"
              onclick={() => ctrl.closeBranchEditor()}
              class="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 font-bold hover:bg-slate-50 cursor-pointer"
            >
              Batal
            </button>
          {/if}
          <button
            type="button"
            disabled={ctrl.isSavingBranch}
            onclick={() => ctrl.handleSaveBranch()}
            class="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-brand-blue hover:bg-brand-blue-700 text-white font-bold disabled:opacity-50 cursor-pointer shadow-sm"
          >
            <Save class="w-3.5 h-3.5" />
            <span>
              {ctrl.isSavingBranch
                ? "Menyimpan..."
                : ctrl.editingBranchId
                  ? "Simpan Perubahan Cabang"
                  : "Tambah Cabang"}
            </span>
          </button>
        </div>
      </div>
    </div>
  {/if}
{:else}
  <!-- CARD UTAMA: DAFTAR CABANG & LOKASI PENYIMPANAN (HANYA UNTUK USER PENUGASAN ALL / SEMUA CABANG) -->
  <div class="bg-white rounded-2xl border border-slate-100 shadow-sm p-4 sm:p-6 space-y-5">
    <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
      <div class="flex items-start sm:items-center gap-3">
        <div class="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
          <Store class="w-5 h-5" />
        </div>
        <div>
          <div class="flex items-center gap-2 flex-wrap">
            <h3 class="text-sm font-bold text-slate-800">Daftar Cabang &amp; Penyimpanan Stok</h3>
            <span class="px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-100 text-emerald-800">
              {ctrl.branches.length} Cabang
            </span>
          </div>
          <p class="text-xs text-slate-500 mt-0.5">
            Kelola cabang (<code class="text-[11px] font-mono text-slate-600">branches</code>), legalitas Apoteker/SIPA/SIA per cabang, dan titik penyimpanan fisik (<code class="text-[11px] font-mono text-slate-600">inventory_locations</code>).
          </p>
        </div>
      </div>

      {#if ctrl.canCreateBranch}
        <div class="grid grid-cols-1 sm:flex items-center gap-2 w-full sm:w-auto">
          <button
            type="button"
            onclick={() => ctrl.openAddBranchModal()}
            class="justify-center inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-2 rounded-xl bg-brand-blue hover:bg-brand-blue-700 text-white text-xs font-bold transition-all shadow-sm cursor-pointer"
          >
            <Plus class="w-3.5 h-3.5 shrink-0" />
            <span>Tambah Cabang</span>
          </button>
        </div>
      {/if}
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
                  <div class="flex items-center gap-1.5 flex-wrap mt-0.5">
                    <span class="text-[10px] text-slate-400 font-mono" title={b.id}>
                      ID: {b.id.slice(0, 8)}...
                    </span>
                    <span
                      class="inline-flex items-center gap-1 px-1.5 py-0.2 rounded-md text-[10px] font-bold {(b.shiftCount || 0) > 0 ? 'bg-indigo-50 text-indigo-700 border border-indigo-200/70' : 'bg-amber-50 text-amber-700 border border-amber-200/70'}"
                    >
                      <Clock class="w-2.5 h-2.5" />
                      <span>{(b.shiftCount || 0) > 0 ? `${b.shiftCount} Shift` : "Belum ada shift"}</span>
                    </span>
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
                <div class="text-[10px] font-bold uppercase text-slate-400">Kontak &amp; Alamat</div>
                <div class="font-mono text-slate-700 font-semibold flex items-center gap-1">
                  <Phone class="w-3 h-3 text-slate-400 shrink-0" />
                  <span>{b.phone || "-"}</span>
                </div>
                <div class="text-slate-500 leading-snug">{b.address || "Alamat belum diisi"}</div>
              </div>

              <div class="bg-white rounded-xl p-2.5 border border-slate-100 space-y-1">
                <div class="text-[10px] font-bold uppercase text-slate-400">Legalitas &amp; Apoteker</div>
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
                  onclick={() => ctrl.openEditBranchModal(b, { appendNewLocation: true })}
                  class="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 hover:text-emerald-800 cursor-pointer"
                >
                  <Plus class="w-3 h-3" />
                  <span>Tambah Lokasi</span>
                </button>
              </div>

              {#if b.locations && b.locations.length > 0}
                <div class="flex flex-wrap gap-1.5">
                  {#each b.locations as loc}
                    <button
                      type="button"
                      onclick={() => ctrl.openEditBranchModal(b)}
                      class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl border text-[11px] transition-colors cursor-pointer {loc.isActive ? 'bg-slate-50 border-slate-200 hover:border-brand-blue text-slate-800' : 'bg-slate-100 border-slate-200 text-slate-400 line-through'}"
                      title="Klik untuk mengedit lokasi pada Card Edit Cabang"
                    >
                      <Layers class="w-3 h-3 shrink-0 {loc.isDefault ? 'text-emerald-600' : 'text-slate-400'}" />
                      <span class="font-mono font-bold text-[10px] text-brand-blue-700">[{loc.code}]</span>
                      <span class="font-semibold">{loc.name}</span>
                      {#if loc.isDefault}
                        <span class="px-1.5 py-0.2 rounded bg-emerald-100 text-emerald-800 text-[9px] font-black uppercase">
                          Utama
                        </span>
                      {/if}
                    </button>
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
            <th class="py-3 px-4">Kode &amp; Nama Cabang</th>
            <th class="py-3 px-4">Kontak &amp; Alamat</th>
            <th class="py-3 px-4">Legalitas &amp; Apoteker</th>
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
                      <div class="flex items-center gap-1.5 flex-wrap mt-0.5">
                        <span class="text-[10px] text-slate-400 font-mono" title={b.id}>
                          ID: {b.id.slice(0, 8)}...
                        </span>
                        <span
                          class="inline-flex items-center gap-1 px-1.5 py-0.2 rounded-md text-[10px] font-bold {(b.shiftCount || 0) > 0 ? 'bg-indigo-50 text-indigo-700 border border-indigo-200/70' : 'bg-amber-50 text-amber-700 border border-amber-200/70'}"
                        >
                          <Clock class="w-2.5 h-2.5" />
                          <span>{(b.shiftCount || 0) > 0 ? `${b.shiftCount} Shift` : "0 Shift"}</span>
                        </span>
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
                          <button
                            type="button"
                            onclick={() => ctrl.openEditBranchModal(b)}
                            class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl border text-[11px] transition-colors cursor-pointer {loc.isActive ? 'bg-slate-50 border-slate-200 hover:border-brand-blue text-slate-800' : 'bg-slate-100 border-slate-200 text-slate-400 line-through'}"
                            title="Klik untuk mengedit lokasi pada Card Edit Cabang"
                          >
                            <Layers class="w-3 h-3 {loc.isDefault ? 'text-emerald-600' : 'text-slate-400'}" />
                            <span class="font-mono font-bold text-[10px] text-brand-blue-700">[{loc.code}]</span>
                            <span class="font-semibold">{loc.name}</span>
                            {#if loc.isDefault}
                              <span class="px-1.5 py-0.2 rounded bg-emerald-100 text-emerald-800 text-[9px] font-black uppercase">
                                Utama
                              </span>
                            {/if}
                          </button>
                        {/each}
                      </div>
                    {:else}
                      <div class="text-[11px] text-amber-600 font-semibold">
                        Belum ada lokasi penyimpanan
                      </div>
                    {/if}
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
{/if}
