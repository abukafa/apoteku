<script lang="ts">
  import {
    CheckCircle2,
    Clock,
    Lock,
    Mail,
    Save,
    Shield,
    ShieldAlert,
    ShieldCheck,
    Store,
    X
  } from "lucide-svelte";
  import { authStore } from "$lib/stores/authStore.svelte";
  import { networkStore } from "$lib/stores/networkStore.svelte";
  import type { PengaturanState } from "../pengaturanController.svelte";

  let { ctrl }: { ctrl: PengaturanState } = $props();
</script>

<div class="space-y-6">
  <!-- GUEST ALERT BANNER -->
  {#if authStore.user?.role === "GUEST"}
    <div class="p-4 bg-amber-50 border-2 border-amber-300 text-amber-900 rounded-2xl flex items-start gap-3.5 shadow-sm">
      <div class="p-2.5 bg-amber-100 rounded-xl text-amber-700 flex-shrink-0 mt-0.5">
        <ShieldAlert class="w-5 h-5" />
      </div>
      <div class="space-y-1">
        <h4 class="text-xs font-black uppercase tracking-wide text-amber-900">Perhatian: Akun Anda Berstatus Tamu (GUEST)</h4>
        <p class="text-xs text-amber-800 leading-relaxed">
          Pendaftaran akun apotek Anda telah berhasil. Namun demi keamanan data apotek, Anda <strong>belum memiliki hak akses ke kasir POS dan data apotek</strong>.
          Silahkan lengkapi nama dan password akun Anda di formulir bawah ini, lalu hubungi <strong>Superadmin</strong> atau <strong>Owner</strong> untuk mengaktifkan hak akses penugasan kerja.
        </p>
      </div>
    </div>
  {/if}

  <!-- HERO IDENTITAS AKUN & ROLE -->
  <div class="bg-white rounded-2xl border border-slate-100 shadow-sm p-4 sm:p-6">
    <div class="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
      <div class="flex items-start sm:items-center gap-3.5 sm:gap-4 w-full sm:w-auto">
        {#if authStore.user?.avatarUrl}
          <img
            src={authStore.user.avatarUrl}
            alt={authStore.user.fullName}
            class="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl object-cover border-2 border-brand-blue/20 shadow-sm shrink-0"
            onerror={(e) => ((e.currentTarget as HTMLElement).style.display = "none")}
          />
        {:else}
          <div class="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-gradient-to-br from-brand-blue to-brand-blue-700 text-white font-black text-lg sm:text-xl flex items-center justify-center shadow-md shadow-blue-500/20 shrink-0">
            {(authStore.user?.fullName || "HF").slice(0, 2).toUpperCase()}
          </div>
        {/if}
        <div class="min-w-0 flex-1">
          <div class="flex items-center gap-2 flex-wrap">
            <h3 class="text-sm sm:text-base font-bold text-slate-800">{authStore.user?.fullName || "Pengguna Apotek"}</h3>
            <span class="px-2.5 py-0.5 rounded-full text-[10px] font-black tracking-wide {authStore.user?.role === 'SUPERADMIN' ? 'bg-blue-100 text-blue-800' : authStore.user?.role === 'OWNER' ? 'bg-amber-100 text-amber-800' : authStore.user?.role === 'GUEST' ? 'bg-amber-100 text-amber-900 border border-amber-300' : authStore.user?.role === 'PHARMACIST' ? 'bg-purple-100 text-purple-800' : 'bg-emerald-100 text-emerald-800'}">
              {authStore.user?.role === "GUEST" ? "GUEST (Menunggu Akses)" : authStore.user?.role || "GUEST"}
            </span>
          </div>
          <div class="text-xs text-slate-500 mt-1.5 flex items-center gap-x-2 gap-y-1 flex-wrap">
            <span class="font-mono text-slate-600">@{authStore.user?.username || "user"}</span>
            <span class="hidden sm:inline">&bull;</span>
            <span class="flex items-center gap-1 text-slate-600 break-all sm:break-normal">
              <Mail class="w-3 h-3 text-slate-400 shrink-0" />
              {authStore.user?.email || "-"}
            </span>
            <span class="hidden sm:inline">&bull;</span>
            <span class="flex items-center gap-1 text-brand-blue-700 font-semibold">
              <Store class="w-3 h-3 text-brand-blue-600 shrink-0" />
              {authStore.user?.branchName || "Cabang Pusat"}
            </span>
          </div>
        </div>
      </div>

      <div class="text-xs text-slate-500 bg-slate-50 border border-slate-200/80 rounded-xl p-3 w-full sm:w-auto sm:max-w-xs">
        <div class="font-bold text-slate-700 flex items-center gap-1 mb-1">
          <ShieldCheck class="w-3.5 h-3.5 text-emerald-600" />
          <span>Autentikasi Terverifikasi</span>
        </div>
        <p class="text-[11px] leading-relaxed">
          Akun Anda terdaftar pada sistem Apoteku. Wewenang & penugasan ditentukan oleh Owner / Superadmin.
        </p>
      </div>
    </div>
  </div>

  <!-- FORM UBAH PROFIL & PASSWORD -->
  <div class="grid grid-cols-1 lg:grid-cols-3 gap-6">
    <!-- KOLOM 1 & 2: DATA PROFIL & PASSWORD -->
    <div class="lg:col-span-2 bg-white rounded-2xl border border-slate-100 shadow-sm p-4 sm:p-6 space-y-6">
      <div>
        <h4 class="text-sm font-bold text-slate-800">Ubah Data Diri & Password Akun</h4>
        <p class="text-xs text-slate-500 mt-0.5">Perbarui nama pengguna, nomor kontak, serta password akun apotek Anda.</p>
      </div>

      {#if ctrl.myProfileError}
        <div class="p-3 bg-red-50 border border-red-200 text-red-700 text-xs font-semibold rounded-xl flex items-center gap-2">
          <X class="w-4 h-4 text-red-500 flex-shrink-0" />
          <span>{ctrl.myProfileError}</span>
        </div>
      {/if}

      <form onsubmit={(e) => { e.preventDefault(); ctrl.handleSaveMyProfile(); }} class="space-y-4">
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label for="prof-fullname" class="block text-xs font-bold text-slate-700 mb-1">Nama Lengkap</label>
            <input
              id="prof-fullname"
              type="text"
              bind:value={ctrl.myProfileForm.fullName}
              disabled={!networkStore.effectiveOnline}
              class="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 focus:ring-2 focus:ring-brand-blue/30 focus:border-brand-blue disabled:opacity-60 disabled:cursor-not-allowed"
              placeholder="Nama Lengkap Anda"
            />
          </div>

          <div>
            <label for="prof-phone" class="block text-xs font-bold text-slate-700 mb-1">Nomor WhatsApp / Telepon</label>
            <input
              id="prof-phone"
              type="text"
              bind:value={ctrl.myProfileForm.phone}
              disabled={!networkStore.effectiveOnline}
              class="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 focus:ring-2 focus:ring-brand-blue/30 focus:border-brand-blue disabled:opacity-60 disabled:cursor-not-allowed"
              placeholder="08xxxxxxxxxx"
            />
          </div>

          <div>
            <label for="prof-email" class="block text-xs font-bold text-slate-700 mb-1">Email Resmi (Self-Domain)</label>
            <input
              id="prof-email"
              type="text"
              value={authStore.user?.email || ""}
              disabled
              class="w-full px-3 py-2 bg-slate-100 border border-slate-200 rounded-xl text-xs font-mono font-medium text-slate-500 cursor-not-allowed"
            />
            <span class="text-[10px] text-slate-400 mt-0.5 block">Terkunci sesuai domain resmi website apotek</span>
          </div>

          <div>
            <label for="prof-user" class="block text-xs font-bold text-slate-700 mb-1">Username Sistem</label>
            <input
              id="prof-user"
              type="text"
              value={authStore.user?.username || ""}
              disabled
              class="w-full px-3 py-2 bg-slate-100 border border-slate-200 rounded-xl text-xs font-mono font-medium text-slate-500 cursor-not-allowed"
            />
            <span class="text-[10px] text-slate-400 mt-0.5 block">Identitas username unik di database</span>
          </div>
        </div>

        <!-- PASSWORD SECTION -->
        <div class="pt-4 border-t border-slate-100 space-y-3">
          <div class="flex items-center gap-2">
            <div class="w-7 h-7 rounded-lg bg-blue-50 text-brand-blue flex items-center justify-center shrink-0">
              <Lock class="w-4 h-4" />
            </div>
            <div>
              <div class="text-xs font-bold text-slate-800">Ubah Password Akun</div>
              <div class="text-[10px] text-slate-500">Biarkan kosong jika tidak ingin mengubah</div>
            </div>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label for="prof-oldpwd" class="block text-xs font-bold text-slate-700 mb-1">Password Saat Ini</label>
              <input
                id="prof-oldpwd"
                type="password"
                bind:value={ctrl.myProfileForm.oldPassword}
                disabled={!networkStore.effectiveOnline}
                class="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 focus:ring-2 focus:ring-brand-blue/30 focus:border-brand-blue disabled:opacity-60 disabled:cursor-not-allowed"
                placeholder="Password lama"
              />
            </div>

            <div>
              <label for="prof-newpwd" class="block text-xs font-bold text-slate-700 mb-1">Password Baru</label>
              <input
                id="prof-newpwd"
                type="password"
                bind:value={ctrl.myProfileForm.newPassword}
                disabled={!networkStore.effectiveOnline}
                class="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 focus:ring-2 focus:ring-brand-blue/30 focus:border-brand-blue disabled:opacity-60 disabled:cursor-not-allowed"
                placeholder="Minimal 6 karakter"
              />
            </div>

            <div>
              <label for="prof-confirmpwd" class="block text-xs font-bold text-slate-700 mb-1">Ulangi Password Baru</label>
              <input
                id="prof-confirmpwd"
                type="password"
                bind:value={ctrl.myProfileForm.confirmPassword}
                disabled={!networkStore.effectiveOnline}
                class="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 focus:ring-2 focus:ring-brand-blue/30 focus:border-brand-blue disabled:opacity-60 disabled:cursor-not-allowed"
                placeholder="Konfirmasi password"
              />
            </div>
          </div>
        </div>

        <div class="pt-4 flex justify-end">
          <button
            type="submit"
            disabled={ctrl.isSavingMyProfile || !networkStore.effectiveOnline}
            title={networkStore.effectiveOnline ? "Simpan Profil & Password" : "Mode read-only saat perangkat offline"}
            class="w-full sm:w-auto justify-center px-5 py-2.5 bg-brand-blue hover:bg-brand-blue-700 text-white text-xs font-bold rounded-xl shadow-md shadow-blue-500/20 flex items-center gap-2 transition-all disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
          >
            {#if !networkStore.effectiveOnline}
              <Lock class="w-3.5 h-3.5" />
              <span>Read-Only (Offline)</span>
            {:else if ctrl.isSavingMyProfile}
              <div class="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
              <span>Menyimpan...</span>
            {:else}
              <Save class="w-3.5 h-3.5" />
              <span>Simpan Profil & Password</span>
            {/if}
          </button>
        </div>
      </form>
    </div>

    <!-- KOLOM 3: KETERANGAN HAK AKSES & INFORMASI -->
    <div class="space-y-4">
      <div class="bg-white rounded-2xl border border-slate-100 shadow-sm p-4 sm:p-5 space-y-3">
        <h5 class="text-xs font-bold text-slate-800 flex items-center gap-2">
          <Shield class="w-4 h-4 text-brand-blue" />
          <span>Hak Akses Anda Saat Ini</span>
        </h5>
        <div class="p-3 bg-slate-50 border border-slate-200/60 rounded-xl space-y-2 text-xs">
          <div class="flex items-center justify-between">
            <span class="text-slate-500">Peran:</span>
            <span class="font-bold text-slate-800">{authStore.user?.role}</span>
          </div>
          <div class="flex items-center justify-between">
            <span class="text-slate-500">Cabang Tugas:</span>
            <span class="font-semibold text-slate-700">{authStore.user?.branchName || "Pusat"}</span>
          </div>
          <div class="flex items-center justify-between">
            <span class="text-slate-500">Status Akun:</span>
            {#if authStore.user?.role === "GUEST"}
              <span class="font-bold text-amber-600 flex items-center gap-1">
                <Clock class="w-3.5 h-3.5 text-amber-600" />
                PENDING
              </span>
            {:else}
              <span class="font-bold text-emerald-600 flex items-center gap-1">
                <CheckCircle2 class="w-3.5 h-3.5" />
                Aktif
              </span>
            {/if}
          </div>
        </div>
        <p class="text-[11px] text-slate-500 leading-relaxed">
          Jika Anda memerlukan akses ke modul lain (Apoteker PJ, Laporan Keuangan, Stok Gudang), silakan mengajukan permohonan ke Superadmin atau Pemilik Apotek (Owner).
        </p>
      </div>

      <div class="bg-blue-50 border border-blue-200/60 rounded-2xl p-4 sm:p-5 space-y-2">
        <h5 class="text-xs font-bold text-blue-900 flex items-center gap-1.5">
          <ShieldCheck class="w-4 h-4 text-blue-600" />
          <span>Keamanan Password Apotek</span>
        </h5>
        <ul class="text-[11px] text-blue-800 space-y-1.5 list-disc list-inside leading-relaxed">
          <li><strong>Enkripsi Argon2id:</strong> Password Anda terlindungi dengan standar enkripsi kriptografi tinggi.</li>
          <li><strong>Buka Kunci Kasir (F12):</strong> Kunci terminal kasir dibuka menggunakan password akun Anda.</li>
          <li><strong>Mandiri & Aman:</strong> Sistem autentikasi mandiri self-domain tanpa ketergantungan pihak ketiga.</li>
        </ul>
      </div>
    </div>
  </div>
</div>
