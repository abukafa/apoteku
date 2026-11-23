<script lang="ts">
  import { goto } from "$app/navigation";
  import { onMount } from "svelte";
  import {
    User,
    Lock,
    ArrowRight,
    ShieldCheck,
    CheckCircle2,
    AlertCircle,
    Eye,
    EyeOff
  } from "lucide-svelte";
  import { authStore } from "$lib/stores/authStore.svelte";
  import { api } from "$lib/services/api";

  let domainInfo = $state<{ domain: string; website: string; pharmacyName: string; logoUrl?: string }>({
    domain: "hafidzfarma.com",
    website: "https://hafidzfarma.com",
    pharmacyName: "Apotek Hafidz Farma"
  });

  // Account Form State
  let inputIdentifier = $state("");
  let inputPassword = $state("");
  let showPassword = $state(false);

  // Status & Alerts
  let errorMessage = $state("");
  let successMessage = $state("");
  let isSubmitting = $state(false);

  onMount(async () => {
    // Check if already authenticated
    if (authStore.user) {
      goto(authStore.user.role === "GUEST" ? "/pengaturan?tab=profil" : "/", { replaceState: true });
      return;
    }

    try {
      const domainRes = await api.auth.getDomainInfo().catch(() => null);
      if (domainRes?.success && domainRes.data) {
        domainInfo = domainRes.data;
      }
    } catch (e) {
      console.warn("Gagal memuat domain apotek:", e);
    }
  });

  // Handler Login Standar (Username/Email + Password)
  async function handleLogin(e: SubmitEvent) {
    e.preventDefault();
    errorMessage = "";
    successMessage = "";

    const identifier = inputIdentifier.trim();
    const secret = inputPassword.trim();

    if (!identifier) {
      errorMessage = "Username atau email resmi wajib diisi";
      return;
    }

    if (!secret) {
      errorMessage = "Password wajib diisi";
      return;
    }

    isSubmitting = true;

    try {
      const res = await authStore.loginWithApi(identifier, secret);
      isSubmitting = false;

      if (res.success) {
        successMessage = `Berhasil masuk! Selamat bertugas, ${authStore.user?.fullName || identifier}`;
        setTimeout(() => {
          if (authStore.user?.role === "GUEST") {
            goto("/pengaturan?tab=profil", { replaceState: true });
          } else if (authStore.user?.role === "CASHIER") {
            goto("/pos", { replaceState: true });
          } else {
            goto("/", { replaceState: true });
          }
        }, 300);
      } else {
        errorMessage = res.error || "Username atau password salah. Silakan periksa kembali.";
      }
    } catch (err: any) {
      isSubmitting = false;
      errorMessage = err.message || "Terjadi kesalahan saat menghubungi server apotek";
    }
  }
</script>

<svelte:head>
  <title>Masuk &bull; {domainInfo.pharmacyName}</title>
</svelte:head>

<div class="min-h-screen bg-slate-900 flex flex-col justify-center items-center p-4 relative overflow-hidden select-none">
  <!-- Glowing Background Accents -->
  <div class="absolute -top-32 -left-32 w-96 h-96 bg-blue-600/20 rounded-full blur-3xl pointer-events-none"></div>
  <div class="absolute -bottom-32 -right-32 w-96 h-96 bg-emerald-600/15 rounded-full blur-3xl pointer-events-none"></div>

  <!-- Login Card Container -->
  <div class="relative z-10 w-full max-w-md bg-white rounded-3xl shadow-2xl p-6 sm:p-8 border border-slate-100 flex flex-col gap-5">
    
    <!-- Pharmacy Header -->
    <div class="text-center space-y-1.5">
      <div class="w-14 h-14 rounded-2xl text-white flex items-center justify-center font-bold text-xl mx-auto shadow-lg shadow-blue-600/30 ring-4 ring-blue-50 overflow-hidden mb-4">
        {#if domainInfo.logoUrl}
          <img
            src={domainInfo.logoUrl}
            alt={domainInfo.pharmacyName}
            class="w-full h-full object-cover"
            onerror={(e) => ((e.currentTarget as HTMLElement).style.display = 'none')}
          />
        {:else}
          <span>HF</span>
        {/if}
      </div>
      <div>
        <h2 class="text-xl font-black text-slate-900 tracking-tight">{domainInfo.pharmacyName || "ApotekKu"}</h2>
        <p class="text-xs text-slate-500 font-medium">Sistem Manajemen & Pelayanan Farmasi</p>
      </div>
    </div>

    <!-- Alert Error / Success -->
    {#if errorMessage}
      <div class="bg-rose-50 text-rose-800 border border-rose-200 text-xs p-3 rounded-2xl flex items-center gap-2.5 animate-in fade-in duration-200">
        <AlertCircle class="w-4 h-4 text-rose-600 flex-shrink-0" />
        <span>{errorMessage}</span>
      </div>
    {/if}

    {#if successMessage}
      <div class="bg-emerald-50 text-emerald-800 border border-emerald-200 text-xs p-3 rounded-2xl flex items-center gap-2.5 animate-in fade-in duration-200">
        <CheckCircle2 class="w-4 h-4 text-emerald-600 flex-shrink-0" />
        <span>{successMessage}</span>
      </div>
    {/if}

    <!-- FORM LOGIN MANDIRI (USERNAME/EMAIL + PASSWORD) -->
    <form onsubmit={handleLogin} class="space-y-4">
      <!-- Input Identifier (Username / Email Resmi) -->
      <div>
        <label for="login-identifier" class="block text-xs font-semibold text-slate-700 mb-1.5">
          Username atau Email Resmi Apotek
        </label>
        <div class="relative">
          <User class="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            id="login-identifier"
            type="text"
            bind:value={inputIdentifier}
            placeholder={`Contoh: abukafa atau abukafa@${domainInfo.domain}`}
            required
            autocomplete="username"
            class="w-full pl-10 pr-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 placeholder-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1d63d8]/20 focus:border-[#1d63d8] transition-all"
          />
        </div>
      </div>

      <!-- Input Password -->
      <div>
        <div class="flex items-center justify-between mb-1.5">
          <label for="login-password" class="block text-xs font-semibold text-slate-700">
            Password Akun
          </label>
        </div>
        <div class="relative">
          <Lock class="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            id="login-password"
            type={showPassword ? "text" : "password"}
            bind:value={inputPassword}
            placeholder="Masukkan password Anda"
            required
            autocomplete="current-password"
            class="w-full pl-10 pr-9 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 placeholder-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1d63d8]/20 focus:border-[#1d63d8] transition-all"
          />
          <button
            type="button"
            onclick={() => (showPassword = !showPassword)}
            class="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-1"
            title={showPassword ? "Sembunyikan password" : "Lihat password"}
          >
            {#if showPassword}
              <EyeOff class="w-3.5 h-3.5" />
            {:else}
              <Eye class="w-3.5 h-3.5" />
            {/if}
          </button>
        </div>
      </div>

      <!-- Tombol Masuk -->
      <button
        type="submit"
        disabled={isSubmitting}
        class="w-full flex items-center justify-center gap-2 py-3 px-4 bg-[#1d63d8] hover:bg-blue-700 active:bg-blue-800 disabled:opacity-50 text-white font-bold rounded-xl text-xs transition-all shadow-md shadow-blue-600/25 cursor-pointer mt-2"
      >
        {#if isSubmitting}
          <span class="inline-block w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin"></span>
          <span>Memverifikasi Masuk...</span>
        {:else}
          <span>Masuk ke Sistem Apotek</span>
          <ArrowRight class="w-4 h-4" />
        {/if}
      </button>
    </form>

    <!-- Link ke Pendaftaran Pegawai Baru -->
    <div class="pt-3 border-t border-slate-100 text-center text-xs text-slate-500">
      Belum memiliki akun apotek?
      <a href="/register" class="font-bold text-[#1d63d8] hover:text-blue-800 ml-1 transition-colors">
        Daftar Akun Baru
      </a>
    </div>
  </div>

  <!-- Bottom Copyright -->
  <div class="relative z-10 mt-6 text-center text-xs text-white/70">
    <div>&copy; 2026 {domainInfo.pharmacyName} &bull; Powered by <a href="http://semangkamedia.github.io" target="_blank" class="text-blue-400 hover:underline">Semangkamedia</a></div>
  </div>
</div>
