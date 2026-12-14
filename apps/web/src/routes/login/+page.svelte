<script lang="ts">
  import { goto } from "$app/navigation";
  import { page } from "$app/stores";
  import { onMount } from "svelte";
  import {
    User,
    Lock,
    ArrowRight,
    ArrowLeft,
    CheckCircle2,
    AlertCircle,
    Eye,
    EyeOff,
    BookOpen
  } from "lucide-svelte";
  import { authStore } from "$lib/stores/authStore.svelte";
  import { api } from "$lib/services/api";
  import RegisterForm from "./RegisterForm.svelte";

  type AuthMode = "login" | "register";

  let domainInfo = $state<{ domain: string; website: string; pharmacyName: string; logoUrl?: string }>({
    domain: "hafidzfarma.com",
    website: "https://hafidzfarma.com",
    pharmacyName: "Apotek Hafidz Farma"
  });

  let mode = $state<AuthMode>("login");

  // Login Form State
  let inputIdentifier = $state("");
  let inputPassword = $state("");
  let showLoginPassword = $state(false);

  let branches = $state<any[]>([]);
  let authStatus = $state<{ userCount: number; isInitialized: boolean } | null>(null);

  // Status & Alerts
  let errorMessage = $state("");
  let successMessage = $state("");
  let isSubmitting = $state(false);

  $effect(() => {
    const paramMode = $page.url.searchParams.get("mode")?.toLowerCase();
    mode = paramMode === "register" ? "register" : "login";
  });

  function switchMode(nextMode: AuthMode) {
    if (mode === nextMode) return;
    mode = nextMode;
    errorMessage = "";
    successMessage = "";
    const targetUrl = nextMode === "register" ? "/login?mode=register" : "/login";
    goto(targetUrl, { replaceState: true, keepFocus: true, noScroll: true });
  }

  onMount(async () => {
    if (authStore.user) {
      goto(authStore.getDefaultRoute(), { replaceState: true });
      return;
    }

    try {
      const [domainRes, branchRes, statusRes] = await Promise.all([
        api.auth.getDomainInfo().catch(() => null),
        api.branches.list().catch(() => null),
        api.auth.getStatus().catch(() => null)
      ]);

      if (domainRes?.success && domainRes.data) {
        domainInfo = domainRes.data;
      }
      if (branchRes?.success && Array.isArray(branchRes.data) && branchRes.data.length > 0) {
        branches = branchRes.data;
      }
      if (statusRes?.success && statusRes.data) {
        authStatus = statusRes.data;
      }
    } catch (e) {
      console.warn("Gagal memuat metadata autentikasi:", e);
    }
  });

  async function handleLogin(e: SubmitEvent) {
    e.preventDefault();
    if (isSubmitting) return;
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

      if (res.success) {
        successMessage = `Berhasil masuk! Selamat bertugas, ${authStore.user?.fullName || identifier}`;
        setTimeout(() => {
          goto(authStore.getDefaultRoute(), { replaceState: true });
        }, 300);
      } else {
        isSubmitting = false;
        errorMessage = res.error || "Username atau password salah. Silakan periksa kembali.";
      }
    } catch (err: any) {
      isSubmitting = false;
      errorMessage = err.message || "Terjadi kesalahan saat menghubungi server apotek";
    }
  }
</script>

<svelte:head>
  <title>{mode === "register" ? "Daftar Akun" : "Masuk"} &bull; {domainInfo.pharmacyName}</title>
</svelte:head>

<div class="min-h-screen bg-slate-900 flex flex-col justify-center items-center p-4 sm:p-6 relative overflow-hidden select-none">
  <div class="absolute -top-32 -left-32 w-96 h-96 bg-blue-600/20 rounded-full blur-3xl pointer-events-none"></div>
  <div class="absolute -bottom-32 -right-32 w-96 h-96 bg-emerald-600/15 rounded-full blur-3xl pointer-events-none"></div>

  <div class="relative z-10 w-full {mode === 'register' ? 'max-w-lg' : 'max-w-md'} mb-3 flex items-center justify-between text-xs">
    <a
      href="/"
      class="inline-flex items-center gap-1.5 text-slate-300 hover:text-white font-semibold transition-colors"
    >
      <ArrowLeft class="w-3.5 h-3.5" />
      <span>Kembali ke Beranda</span>
    </a>
    <a
      href="/#manual"
      class="inline-flex items-center gap-1.5 text-sky-300 hover:text-sky-200 font-semibold transition-colors"
    >
      <BookOpen class="w-3.5 h-3.5" />
      <span>Panduan Aplikasi</span>
    </a>
  </div>

  <div class="relative z-10 w-full {mode === 'register' ? 'max-w-lg' : 'max-w-md'} bg-white rounded-3xl shadow-2xl p-6 sm:p-8 border border-slate-100 flex flex-col gap-5 transition-all">
    <div class="text-center space-y-1.5">
      <div class="w-14 h-14 rounded-2xl text-white flex items-center justify-center font-bold text-xl mx-auto shadow-lg shadow-blue-600/30 ring-4 ring-blue-50 overflow-hidden mb-3">
        {#if domainInfo.logoUrl}
          <img
            src={domainInfo.logoUrl}
            alt={domainInfo.pharmacyName}
            class="w-full h-full object-cover"
            onerror={(e) => ((e.currentTarget as HTMLElement).style.display = "none")}
          />
        {:else}
          <span class="text-[#0c2e7a] font-black">HF</span>
        {/if}
      </div>
      <div>
        <h2 class="text-xl font-black text-slate-900 tracking-tight">{domainInfo.pharmacyName || "ApotekKu"}</h2>
        <p class="text-xs text-slate-500 font-medium">
          {mode === "register"
            ? `Buat akun dengan domain @${domainInfo.domain}`
            : "Sistem Manajemen & Pelayanan Farmasi"}
        </p>
      </div>
    </div>

    <div class="grid grid-cols-2 p-1 rounded-2xl bg-slate-100 border border-slate-200/70 text-xs font-bold">
      <button
        type="button"
        onclick={() => switchMode("login")}
        class="py-2 rounded-xl transition-all cursor-pointer {mode === 'login'
          ? 'bg-white text-[#0c2e7a] shadow-xs'
          : 'text-slate-500 hover:text-slate-700'}"
      >
        Masuk Sistem
      </button>
      <button
        type="button"
        onclick={() => switchMode("register")}
        class="py-2 rounded-xl transition-all cursor-pointer {mode === 'register'
          ? 'bg-white text-[#0c2e7a] shadow-xs'
          : 'text-slate-500 hover:text-slate-700'}"
      >
        Daftar Akun Baru
      </button>
    </div>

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

    {#if mode === "login"}
      <form onsubmit={handleLogin} class="space-y-4">
        <div>
          <label for="login-identifier" class="block text-xs font-semibold text-slate-700 mb-1.5">
            Username atau Email Apotek
          </label>
          <div class="relative">
            <User class="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              id="login-identifier"
              type="text"
              bind:value={inputIdentifier}
              placeholder={`Contoh: abukafa@${domainInfo.domain}`}
              required
              autocomplete="username"
              class="w-full pl-10 pr-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 placeholder-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1d63d8]/20 focus:border-[#1d63d8] transition-all"
            />
          </div>
        </div>

        <div>
          <label for="login-password" class="block text-xs font-semibold text-slate-700 mb-1.5">
            Password Akun
          </label>
          <div class="relative">
            <Lock class="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              id="login-password"
              type={showLoginPassword ? "text" : "password"}
              bind:value={inputPassword}
              placeholder="Masukkan password Anda"
              required
              autocomplete="current-password"
              class="w-full pl-10 pr-9 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 placeholder-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1d63d8]/20 focus:border-[#1d63d8] transition-all"
            />
            <button
              type="button"
              onclick={() => (showLoginPassword = !showLoginPassword)}
              class="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-1 cursor-pointer"
              title={showLoginPassword ? "Sembunyikan password" : "Lihat password"}
            >
              {#if showLoginPassword}
                <EyeOff class="w-3.5 h-3.5" />
              {:else}
                <Eye class="w-3.5 h-3.5" />
              {/if}
            </button>
          </div>
        </div>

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
    {:else}
      <RegisterForm
        {domainInfo}
        {branches}
        {authStatus}
        bind:errorMessage
        bind:successMessage
      />
    {/if}
  </div>

  <div class="relative z-10 mt-6 text-center text-xs text-white/70">
    <div>&copy; 2026 {domainInfo.pharmacyName} &bull; Powered by <a href="http://semangkamedia.github.io" target="_blank" class="text-blue-400 hover:underline">Semangkamedia</a></div>
  </div>
</div>
