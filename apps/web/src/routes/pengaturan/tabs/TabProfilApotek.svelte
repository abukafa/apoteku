<script lang="ts">
  import {
    AlertCircle,
    Building2,
    CheckCircle2,
    CreditCard,
    Edit3,
    Percent,
    Plus,
    Save,
    ShieldAlert,
    Trash2,
    UploadCloud,
    X
  } from "lucide-svelte";
  import type { PengaturanState } from "../pengaturanController.svelte";

  let { ctrl }: { ctrl: PengaturanState } = $props();

  let logoFileInput = $state<HTMLInputElement | null>(null);
</script>

<div class="space-y-6">
  <!-- FORM EDIT DATA TENANT (tenants) -->
  <div class="bg-white rounded-2xl border border-slate-100 shadow-sm p-4 sm:p-6 space-y-5">
    <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
      <div class="flex items-start sm:items-center gap-3">
        <div class="w-10 h-10 rounded-xl bg-brand-blue/10 text-brand-blue-700 flex items-center justify-center shrink-0">
          <Building2 class="w-5 h-5" />
        </div>
        <div>
          <div class="flex items-center gap-2 flex-wrap">
            <h3 class="text-sm font-bold text-slate-800">Profil Apotek</h3>
            <span class="px-2 py-0.5 rounded-full text-[10px] font-black bg-amber-100 text-amber-800 uppercase">
              Khusus Owner
            </span>
          </div>
          <p class="text-xs text-slate-500 mt-0.5">
            Data induk perusahaan (<code class="text-[11px] font-mono text-slate-600">tenants</code>), rekening operasional, pajak PPN standar, dan dokumen cetak.
          </p>
        </div>
      </div>

      <button
        type="button"
        onclick={() => ctrl.handleSaveTenant()}
        disabled={ctrl.isSavingTenant}
        class="w-full sm:w-auto justify-center inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-brand-blue hover:bg-brand-blue-700 text-white text-xs font-bold transition-all shadow-sm disabled:opacity-50 cursor-pointer shrink-0"
      >
        {#if ctrl.isSavingTenant}
          <div class="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
          <span>Menyimpan...</span>
        {:else}
          <Save class="w-3.5 h-3.5" />
          <span>Simpan Data</span>
        {/if}
      </button>
    </div>

    {#if ctrl.tenantError}
      <div class="p-3 bg-red-50 border border-red-200 text-red-700 text-xs font-semibold rounded-xl flex items-center gap-2">
        <X class="w-4 h-4 text-red-500 flex-shrink-0" />
        <span>{ctrl.tenantError}</span>
      </div>
    {/if}

    <div class="space-y-6 text-xs">
      <!-- 1. IDENTITAS & BRANDING -->
      <div>
        <h4 class="font-bold text-slate-900 mb-3 text-xs uppercase tracking-wider flex items-center gap-1.5 text-brand-blue-700">
          <span>1. Identitas & Informasi Bisnis Apotek</span>
        </h4>
        <div class="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
          <div class="sm:col-span-2">
            <label for="tn-name" class="font-bold text-slate-700 block mb-1">Nama Merek / Entitas Apotek</label>
            <input
              id="tn-name"
              type="text"
              bind:value={ctrl.tenantForm.name}
              placeholder="Contoh: Apotek Hafidz Farma"
              class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-bold text-slate-900 focus:ring-2 focus:ring-brand-blue/30 focus:border-brand-blue"
            />
          </div>

          <div class="sm:col-span-2">
            <label for="tn-legal" class="font-bold text-slate-700 block mb-1">Nama Badan Usaha (PT / CV)</label>
            <input
              id="tn-legal"
              type="text"
              bind:value={ctrl.tenantForm.legalName}
              placeholder="PT Hafidz Farma Medika"
              class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-800 focus:ring-2 focus:ring-brand-blue/30 focus:border-brand-blue"
            />
          </div>

          <div class="sm:col-span-2">
            <label for="tn-code" class="font-bold text-slate-700 block mb-1">Kode Tenant Unik</label>
            <input
              id="tn-code"
              type="text"
              bind:value={ctrl.tenantForm.code}
              placeholder="AHF"
              class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-mono font-bold text-brand-blue-700 uppercase focus:ring-2 focus:ring-brand-blue/30 focus:border-brand-blue"
            />
          </div>

          <div class="sm:col-span-2">
            <label for="tn-tagline" class="font-bold text-slate-700 block mb-1">Semboyan / Tagline Apotek</label>
            <input
              id="tn-tagline"
              type="text"
              bind:value={ctrl.tenantForm.tagline}
              placeholder="Ikhtiar Sehat Keluarga"
              class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-800 focus:ring-2 focus:ring-brand-blue/30 focus:border-brand-blue"
            />
          </div>

          <!-- UPLOAD & PENGATURAN LOGO APOTEK -->
          <div class="sm:col-span-4 bg-slate-50/90 p-4 rounded-2xl border border-slate-200">
            <div class="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div class="flex items-center gap-4">
                <div class="relative group w-20 h-20 rounded-2xl bg-white border border-slate-200 shadow-xs flex items-center justify-center p-2 overflow-hidden shrink-0">
                  <img
                    src={ctrl.tenantForm.logoUrl || "/img/brand.png"}
                    alt="Logo Apotek"
                    class="w-full h-full object-contain"
                    onerror={(e) => {
                      (e.currentTarget as HTMLImageElement).src = "/img/brand.png";
                    }}
                  />
                  {#if ctrl.isUploadingLogo}
                    <div class="absolute inset-0 bg-white/80 backdrop-blur-xs flex items-center justify-center">
                      <div class="w-5 h-5 border-2 border-brand-blue border-t-transparent rounded-full animate-spin"></div>
                    </div>
                  {/if}
                </div>

                <div>
                  <h5 class="text-xs font-bold text-slate-800">Logo Resmi Apotek</h5>
                  <p class="text-[11px] text-slate-500 mt-0.5 max-w-md leading-relaxed">
                    Logo ini otomatis ditampilkan di Sidebar navigasi, halaman Login, Dokumen Resmi, dan Struk Kasir. Gunakan gambar PNG transparan dengan rasio 1:1
                  </p>
                  {#if ctrl.logoUploadError}
                    <p class="text-[11px] font-semibold text-red-600 mt-1 flex items-center gap-1">
                      <AlertCircle class="w-3.5 h-3.5 shrink-0" />
                      <span>{ctrl.logoUploadError}</span>
                    </p>
                  {/if}
                </div>
              </div>

              <div class="flex items-center gap-2 w-full sm:w-auto">
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/svg+xml"
                  bind:this={logoFileInput}
                  onchange={(e) => ctrl.handleLogoUpload(e)}
                  class="hidden"
                />

                <button
                  type="button"
                  disabled={ctrl.isUploadingLogo || !ctrl.isSuperOrOwner}
                  onclick={() => logoFileInput?.click()}
                  class="px-3.5 py-2 rounded-xl bg-white border border-slate-300 hover:border-brand-blue hover:text-brand-blue text-slate-700 text-xs font-bold transition-all shadow-xs inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  {#if ctrl.isUploadingLogo}
                    <div class="w-3.5 h-3.5 border-2 border-brand-blue border-t-transparent rounded-full animate-spin"></div>
                    <span>Mengupload...</span>
                  {:else}
                    <UploadCloud class="w-3.5 h-3.5 text-brand-blue" />
                    <span>Upload / Ganti Logo</span>
                  {/if}
                </button>

                {#if ctrl.tenantForm.logoUrl && ctrl.tenantForm.logoUrl !== "/img/brand.png"}
                  <button
                    type="button"
                    disabled={ctrl.isUploadingLogo || !ctrl.isSuperOrOwner}
                    onclick={() => {
                      ctrl.tenantForm.logoUrl = "/img/brand.png";
                    }}
                    title="Kembalikan ke logo default"
                    class="px-2.5 py-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-100 text-slate-500 hover:text-red-600 text-xs font-semibold transition-all shadow-xs cursor-pointer"
                  >
                    Reset Default
                  </button>
                {/if}
              </div>
            </div>

            <div class="mt-3 pt-3 border-t border-slate-200/60 flex items-center gap-2">
              <span class="text-[10px] font-mono font-medium text-slate-400 shrink-0">Path / URL Logo:</span>
              <input
                id="tn-logo"
                type="text"
                bind:value={ctrl.tenantForm.logoUrl}
                placeholder="/img/brand.png atau https://..."
                class="w-full bg-transparent border-0 px-1 py-0.5 font-mono text-[11px] text-slate-600 focus:ring-0 focus:outline-none"
              />
            </div>
          </div>
        </div>
      </div>

      <!-- 2. ALAMAT & KONTAK -->
      <div class="pt-4 border-t border-slate-100">
        <h4 class="font-bold text-slate-900 mb-3 text-xs uppercase tracking-wider flex items-center gap-1.5 text-brand-blue-700">
          <span>2. Domisili Alamat & Kontak Resmi</span>
        </h4>
        <div class="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
          <div class="sm:col-span-2">
            <label for="tn-addr" class="font-bold text-slate-700 block mb-1">Alamat Lengkap Apotek</label>
            <input
              id="tn-addr"
              type="text"
              bind:value={ctrl.tenantForm.address}
              placeholder="Jl. Raya Cirebon - Kuningan No. 45"
              class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-800 focus:ring-2 focus:ring-brand-blue/30 focus:border-brand-blue"
            />
          </div>

          <div>
            <label for="tn-city" class="font-bold text-slate-700 block mb-1">Kota / Kabupaten</label>
            <input
              id="tn-city"
              type="text"
              bind:value={ctrl.tenantForm.city}
              placeholder="Kuningan"
              class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-800 focus:ring-2 focus:ring-brand-blue/30 focus:border-brand-blue"
            />
          </div>

          <div>
            <label for="tn-post" class="font-bold text-slate-700 block mb-1">Kode Pos</label>
            <input
              id="tn-post"
              type="text"
              bind:value={ctrl.tenantForm.postalCode}
              placeholder="45553"
              class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-mono text-slate-800 focus:ring-2 focus:ring-brand-blue/30 focus:border-brand-blue"
            />
          </div>

          <div>
            <label for="tn-phone" class="font-bold text-slate-700 block mb-1">Nomor Telepon Kantor</label>
            <input
              id="tn-phone"
              type="text"
              bind:value={ctrl.tenantForm.phone}
              placeholder="(0232) 876543"
              class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-800 focus:ring-2 focus:ring-brand-blue/30 focus:border-brand-blue"
            />
          </div>

          <div>
            <label for="tn-wa" class="font-bold text-slate-700 block mb-1">Nomor WhatsApp CS</label>
            <input
              id="tn-wa"
              type="text"
              bind:value={ctrl.tenantForm.whatsapp}
              placeholder="0812-3456-7890"
              class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-800 focus:ring-2 focus:ring-brand-blue/30 focus:border-brand-blue"
            />
          </div>

          <div>
            <label for="tn-email" class="font-bold text-slate-700 block mb-1">Email Resmi</label>
            <input
              id="tn-email"
              type="email"
              bind:value={ctrl.tenantForm.email}
              placeholder="info@hafidzfarma.com"
              class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-800 focus:ring-2 focus:ring-brand-blue/30 focus:border-brand-blue"
            />
          </div>

          <div>
            <label for="tn-web" class="font-bold text-slate-700 block mb-1">Website Aplikasi</label>
            <input
              id="tn-web"
              type="text"
              bind:value={ctrl.tenantForm.website}
              placeholder="https://abukafa.apoteku.id"
              class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-800 focus:ring-2 focus:ring-brand-blue/30 focus:border-brand-blue"
            />
          </div>
        </div>
      </div>

      <!-- 3. REKENING BANK & PAJAK -->
      <div class="pt-4 border-t border-slate-100 space-y-4">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h4 class="font-bold text-slate-900 text-xs uppercase tracking-wider flex items-center gap-1.5 text-brand-blue-700">
              <CreditCard class="w-4 h-4" />
              <span>3. Multi-Akun Rekening Bank Operasional & Pajak</span>
            </h4>
            <p class="text-[11px] text-slate-500 mt-0.5">
              Kelola daftar rekening bank penampung transfer pasien, pembayaran supplier, dan auto-sweep settlement QRIS.
            </p>
          </div>

          {#if ctrl.canEditTenant}
            <button
              type="button"
              onclick={() => ctrl.openAddBankModal()}
              class="inline-flex items-center gap-1.5 px-3 py-1.5 bg-brand-blue text-white rounded-xl text-xs font-bold hover:bg-brand-blue-700 shadow-xs transition-colors cursor-pointer self-start sm:self-auto"
            >
              <Plus class="w-3.5 h-3.5" />
              Tambah Akun Bank
            </button>
          {/if}
        </div>

        <!-- GRID REKENING BANK MULTI-ACCOUNT -->
        <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {#each ctrl.tenantForm.bankAccounts || [] as acc, idx}
            <div
              class="p-4 rounded-2xl border transition-all relative {acc.isDefault
                ? 'border-brand-blue/50 bg-blue-50/50 shadow-xs ring-1 ring-brand-blue/20'
                : 'border-slate-200 bg-white hover:border-slate-300'}"
            >
              <div class="flex items-center justify-between gap-2 mb-2">
                <div class="flex items-center gap-1.5">
                  <span
                    class="px-2.5 py-0.5 text-xs font-black rounded-lg {acc.bank.toUpperCase().includes('BRI')
                      ? 'bg-[#00529C] text-white'
                      : acc.bank.toUpperCase().includes('MANDIRI')
                      ? 'bg-[#003d79] text-[#f7b731]'
                      : acc.bank.toUpperCase().includes('BSI')
                      ? 'bg-[#00A39D] text-white'
                      : acc.bank.toUpperCase().includes('BNI')
                      ? 'bg-[#F15A22] text-white'
                      : 'bg-slate-800 text-white'}"
                  >
                    {acc.bank}
                  </span>
                  {#if acc.isDefault}
                    <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
                      <CheckCircle2 class="w-3 h-3 text-emerald-600" /> Utama
                    </span>
                  {/if}
                </div>

                {#if ctrl.canEditTenant}
                  <div class="flex items-center gap-1">
                    {#if !acc.isDefault}
                      <button
                        type="button"
                        onclick={() => ctrl.handleSetDefaultBank(idx)}
                        title="Jadikan Rekening Utama"
                        class="text-[11px] font-bold text-brand-blue hover:text-brand-blue-700 px-2 py-0.5 rounded hover:bg-blue-100/60 transition-colors cursor-pointer"
                      >
                        Set Utama
                      </button>
                    {/if}
                    <button
                      type="button"
                      onclick={() => ctrl.openEditBankModal(idx)}
                      title="Edit Rekening"
                      class="p-1 rounded-lg text-slate-500 hover:text-brand-blue hover:bg-slate-100 transition-colors cursor-pointer"
                    >
                      <Edit3 class="w-3.5 h-3.5" />
                    </button>
                    {#if (ctrl.tenantForm.bankAccounts || []).length > 1}
                      <button
                        type="button"
                        onclick={() => ctrl.handleDeleteBank(idx)}
                        title="Hapus Rekening"
                        class="p-1 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                      >
                        <Trash2 class="w-3.5 h-3.5" />
                      </button>
                    {/if}
                  </div>
                {/if}
              </div>

              <div class="font-mono font-bold text-slate-900 text-base tracking-wide mb-1 select-all">
                {acc.accountNumber}
              </div>
              <div class="text-xs text-slate-600 truncate">
                Atas Nama: <strong class="text-slate-800">{acc.accountHolder}</strong>
              </div>
            </div>
          {/each}
        </div>

        <!-- TARIF PPN DEFAULT -->
        <div class="bg-slate-50/80 p-3.5 rounded-2xl border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <label for="tn-tax" class="font-bold text-slate-800 text-xs block">Tarif PPN Standar Apotek (%)</label>
            <p class="text-[11px] text-slate-500">
              Diterapkan otomatis untuk faktur pembelian SP/PBF dan penjualan POS bila PPN aktif.
            </p>
          </div>
          <div class="relative w-36 self-end sm:self-auto">
            <input
              id="tn-tax"
              type="number"
              step="0.01"
              min="0"
              max="100"
              bind:value={ctrl.tenantForm.taxPercent}
              class="w-full bg-white border border-slate-200 rounded-xl pl-3 pr-8 py-1.5 font-mono font-bold text-slate-900 text-sm focus:ring-2 focus:ring-brand-blue/30 focus:border-brand-blue"
            />
            <Percent class="w-3.5 h-3.5 text-slate-400 absolute right-3 top-2.5" />
          </div>
        </div>

        <!-- TARIF TUSLAH & EMBALASE RESEP DEFAULT -->
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
          <div class="bg-slate-50/80 p-3.5 rounded-2xl border border-slate-200 flex flex-col justify-between gap-2">
            <div>
              <label for="tn-tuslah" class="font-bold text-slate-800 text-xs block">Tarif Bawaan Tuslah Resep (Rp)</label>
              <p class="text-[11px] text-slate-500">
                Jasa peracikan/dispensing otomatis per nomor R/ resep dokter di POS.
              </p>
            </div>
            <div class="relative w-full">
              <span class="absolute left-3 top-2 text-xs font-mono text-slate-400">Rp</span>
              <input
                id="tn-tuslah"
                type="number"
                step="500"
                min="0"
                bind:value={ctrl.tenantForm.defaultTuslah}
                class="w-full bg-white border border-slate-200 rounded-xl pl-9 pr-3 py-1.5 font-mono font-bold text-slate-900 text-sm focus:ring-2 focus:ring-brand-blue/30 focus:border-brand-blue"
              />
            </div>
          </div>

          <div class="bg-slate-50/80 p-3.5 rounded-2xl border border-slate-200 flex flex-col justify-between gap-2">
            <div>
              <label for="tn-embalase" class="font-bold text-slate-800 text-xs block">Tarif Bawaan Embalase Resep (Rp)</label>
              <p class="text-[11px] text-slate-500">
                Biaya wadah, klip plastik, botol, atau pot salep per nomor R/ di POS.
              </p>
            </div>
            <div class="relative w-full">
              <span class="absolute left-3 top-2 text-xs font-mono text-slate-400">Rp</span>
              <input
                id="tn-embalase"
                type="number"
                step="500"
                min="0"
                bind:value={ctrl.tenantForm.defaultEmbalase}
                class="w-full bg-white border border-slate-200 rounded-xl pl-9 pr-3 py-1.5 font-mono font-bold text-slate-900 text-sm focus:ring-2 focus:ring-brand-blue/30 focus:border-brand-blue"
              />
            </div>
          </div>
        </div>
      </div>
    </div>

    <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-3 border-t border-slate-100 text-[11px] text-slate-500">
      <div class="flex items-center gap-2 flex-wrap">
        <span>ID Tenant Database:</span>
        <code class="px-2 py-0.5 bg-slate-100 rounded text-slate-700 font-mono break-all">{ctrl.tenantForm.id || "-"}</code>
      </div>
      <label class="inline-flex items-center gap-2 font-bold text-slate-700 cursor-pointer">
        <input
          type="checkbox"
          bind:checked={ctrl.tenantForm.isActive}
          class="rounded border-slate-300 text-brand-blue focus:ring-brand-blue"
        />
        <span>Status Entitas Tenant Aktif</span>
      </label>
    </div>
  </div>

  <!-- KARTU KEBIJAKAN TRANSAKSI KASIR SAAT STOK 0 (CONTROLLED NEGATIVE STOCK) -->
  <div class="bg-white rounded-2xl border border-slate-100 shadow-sm p-4 sm:p-6 space-y-5">
    <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
      <div class="flex items-start sm:items-center gap-3">
        <div class="w-10 h-10 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
          <ShieldAlert class="w-5 h-5" />
        </div>
        <div>
          <div class="flex items-center gap-2 flex-wrap">
            <h3 class="text-sm font-bold text-slate-800">Kebijakan Transaksi Penjualan Kasir Saat Stok 0 (Stok Minus)</h3>
            <span class="px-2 py-0.5 rounded-full text-[10px] font-black bg-amber-100 text-amber-800 uppercase tracking-wide">
              Superadmin & Owner
            </span>
          </div>
          <p class="text-xs text-slate-500 mt-0.5">
            Mengontrol perizinan kasir memasukkan obat yang stok sistemnya tercatat 0 melalui <strong>Menu F3 (Cek Katalog & Harga Obat)</strong>
          </p>
        </div>
      </div>

      <button
        type="button"
        onclick={() => ctrl.handleSaveTenant()}
        disabled={ctrl.isSavingTenant}
        class="w-full sm:w-auto justify-center inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold transition-all shadow-sm disabled:opacity-50 cursor-pointer shrink-0"
      >
        {#if ctrl.isSavingTenant}
          <div class="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
          <span>Menyimpan...</span>
        {:else}
          <Save class="w-3.5 h-3.5" />
          <span>Simpan Kebijakan Stok</span>
        {/if}
      </button>
    </div>

    <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
      <!-- TOGGLE 1: NON-SIPNAP -->
      <div class="p-4 rounded-xl border transition-all {ctrl.tenantForm.allowZeroStockNonSipnap ? 'bg-emerald-50/50 border-emerald-300 ring-1 ring-emerald-400/30' : 'bg-slate-50 border-slate-200'}">
        <div class="flex items-start justify-between gap-3">
          <div class="space-y-1">
            <div class="flex items-center gap-2">
              <span class="text-xs font-bold text-slate-900">Izinkan Stok 0 untuk Obat Bebas & Non-SIPNAP</span>
              <span class="px-2 py-0.5 rounded-full text-[9px] font-black {ctrl.tenantForm.allowZeroStockNonSipnap ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-600'}">
                {ctrl.tenantForm.allowZeroStockNonSipnap ? "AKTIF" : "NONAKTIF"}
              </span>
            </div>
            <p class="text-[11px] text-slate-600 leading-relaxed">
              Mencakup: <strong>Obat Bebas (Hijau), Bebas Terbatas (Biru), Obat Keras Non-SIPNAP, Jamu / Herbal, Kosmetik, & Alkes</strong>.
              Kasir dapat memilih obat melalui menu F3 meskipun stok 0. Transaksi akan dicatat ke daftar <strong>Rekonsiliasi Stok Minus</strong> dan otomatis lunas saat diselesaikan melalui Input Faktur PBF, Adjust/Opname, Tukar Stok, Retur, maupun Transfer Cabang.
            </p>
          </div>

          <button
            type="button"
            role="switch"
            aria-label="Izinkan Transaksi Stok 0 Non-SIPNAP"
            aria-checked={ctrl.tenantForm.allowZeroStockNonSipnap}
            onclick={() => {
              ctrl.tenantForm.allowZeroStockNonSipnap = !ctrl.tenantForm.allowZeroStockNonSipnap;
            }}
            class="relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-hidden {ctrl.tenantForm.allowZeroStockNonSipnap ? 'bg-emerald-600' : 'bg-slate-300'}"
          >
            <span
              class="pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-sm ring-0 transition duration-200 ease-in-out {ctrl.tenantForm.allowZeroStockNonSipnap ? 'translate-x-5' : 'translate-x-0'}"
            ></span>
          </button>
        </div>
      </div>

      <!-- TOGGLE 2: SIPNAP -->
      <div class="p-4 rounded-xl border transition-all {ctrl.tenantForm.allowZeroStockSipnap ? 'bg-red-50/70 border-red-300 ring-1 ring-red-400/30' : 'bg-slate-50 border-slate-200'}">
        <div class="flex items-start justify-between gap-3">
          <div class="space-y-1">
            <div class="flex items-center gap-2">
              <span class="text-xs font-bold text-slate-900">Izinkan Stok 0 untuk Golongan SIPNAP</span>
              <span class="px-2 py-0.5 rounded-full text-[9px] font-black {ctrl.tenantForm.allowZeroStockSipnap ? 'bg-red-100 text-red-800' : 'bg-slate-200 text-slate-600'}">
                {ctrl.tenantForm.allowZeroStockSipnap ? "AKTIF (PERINGATAN)" : "NONAKTIF (DIANJURKAN)"}
              </span>
            </div>
            <p class="text-[11px] text-slate-600 leading-relaxed">
              Mencakup: <strong>Narkotika, Psikotropika, & Prekursor Farmasi</strong>.
            </p>
            <div class="p-2 bg-amber-50 rounded-lg border border-amber-200 text-[10px] text-amber-900 flex items-start gap-1.5 mt-1.5">
              <ShieldAlert class="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
              <span><strong>Peringatan Regulasi BPOM:</strong> Stok minus pada obat SIPNAP dapat memicu selisih kartu stok pada saat pelaporan SIPNAP berkala. Aktifkan hanya jika benar-benar darurat dan faktur akan segera diinput hari yang sama.</span>
            </div>
          </div>

          <button
            type="button"
            role="switch"
            aria-label="Izinkan Transaksi Stok 0 SIPNAP"
            aria-checked={ctrl.tenantForm.allowZeroStockSipnap}
            onclick={() => {
              if (!ctrl.tenantForm.allowZeroStockSipnap) {
                ctrl.isConfirmingSipnapModal = true;
              } else {
                ctrl.tenantForm.allowZeroStockSipnap = false;
              }
            }}
            class="relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-hidden {ctrl.tenantForm.allowZeroStockSipnap ? 'bg-red-600' : 'bg-slate-300'}"
          >
            <span
              class="pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-sm ring-0 transition duration-200 ease-in-out {ctrl.tenantForm.allowZeroStockSipnap ? 'translate-x-5' : 'translate-x-0'}"
            ></span>
          </button>
        </div>
      </div>
    </div>
  </div>
</div>
