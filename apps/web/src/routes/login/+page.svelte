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
    ShieldAlert,
    Eye,
    EyeOff,
    BookOpen,
    Building2,
    AlertTriangle
  } from "lucide-svelte";
  import { buildRootDomainUrl, parseHostContext, resolveSafeBillingRedirect } from "@apoteku/core";
  import { authStore } from "$lib/stores/authStore.svelte";
  import { resolveDomainContextWithFallback, type ResolvedDomainInfo } from "$lib/stores/domainCache";
  import { api } from "$lib/services/api";
  import BlockedSubdomainScreen from "$lib/components/ui/BlockedSubdomainScreen.svelte";
  import PwaInstallPrompt from "$lib/components/ui/PwaInstallPrompt.svelte";
  import RegisterForm from "./RegisterForm.svelte";
  import TenantRegisterForm from "./TenantRegisterForm.svelte";
  import type { PricingPlanItem } from "$lib/components/SubscriptionPricingCards.svelte";

  type AuthMode = "login" | "register" | "register-tenant";
  type LoginDomainInfo = ResolvedDomainInfo;

  const initialHostCtx =
    typeof window !== "undefined" ? parseHostContext(window.location.host) : null;

  let domainInfo = $state<LoginDomainInfo>({
    isRootDomain: initialHostCtx ? initialHostCtx.isRootDomain : true,
    isSubdomain: initialHostCtx ? initialHostCtx.isSubdomain : false,
    isValidTenant: initialHostCtx ? !initialHostCtx.isSubdomain : true,
    isBlocked: false,
    subdomain: initialHostCtx?.subdomain || null,
    rootDomain: initialHostCtx?.rootDomain || "apoteku.id",
    rootOrigin: initialHostCtx?.rootOrigin || "https://apoteku.id",
    tenantId: null,
    domain: initialHostCtx?.isSubdomain
      ? initialHostCtx.hostname
      : initialHostCtx?.rootDomain || "apoteku.id",
    website: initialHostCtx?.origin || "https://apoteku.id",
    pharmacyName: initialHostCtx?.isSubdomain ? "Memuat Apotek..." : "apoteku.id",
    logoUrl: initialHostCtx?.isSubdomain ? "" : "/img/apoteku-logo.png",
    branches: []
  });

  let isResolvingDomain = $state(Boolean(initialHostCtx?.isSubdomain));
  let isBackendUnreachable = $state(false);
  let backendUnreachableDetail = $state("");
  let isOfflineCachedDomain = $state(false);
  let logoLoadFailed = $state(false);
  let mode = $state<AuthMode>("login");

  // Login Form State
  let inputIdentifier = $state("");
  let inputPassword = $state("");
  let showLoginPassword = $state(false);
  let pendingBranchSelection = $state(false);
  let availableLoginBranches = $state<
    Array<{
      id: string;
      code: string;
      name: string;
      isDefault?: boolean;
      hasOpenShift?: boolean;
      openShiftByMe?: boolean;
      openShiftCashierName?: string | null;
    }>
  >([]);
  let selectedLoginBranchId = $state("");
  let loginUserPreview = $state<{ fullName?: string; role?: string } | null>(null);

  let branches = $state<any[]>([]);
  let authStatus = $state<{ userCount: number; isInitialized: boolean } | null>(null);
  let publicPlans = $state<PricingPlanItem[]>([]);

  const activeTrialPlan = $derived(
    publicPlans.find((p) => String(p.billingCycle || "").toUpperCase() === "TRIAL") || null
  );
  const activeTrialDays = $derived(
    activeTrialPlan?.trialDays && Number(activeTrialPlan.trialDays) > 0
      ? Number(activeTrialPlan.trialDays)
      : 0
  );

  // Status & Alerts
  let errorMessage = $state("");
  let successMessage = $state("");
  let isSubmitting = $state(false);

  let requestedParamMode = $derived(
    $page.url.searchParams.get("mode")?.toLowerCase() || ""
  );
  let requestedRegisterMode = $derived(requestedParamMode === "register");
  let requestedTenantRegisterMode = $derived(requestedParamMode === "register-tenant");
  let rawRedirectParam = $derived($page.url.searchParams.get("redirect"));
  let safeRedirectTarget = $derived(
    rawRedirectParam ? resolveSafeBillingRedirect(rawRedirectParam, "") : ""
  );
  let selectedPlanParam = $derived.by(() => {
    const directPlan = $page.url.searchParams.get("plan");
    if (directPlan) return directPlan.trim().toUpperCase();
    if (safeRedirectTarget) {
      try {
        const parsed = new URL(safeRedirectTarget, "https://apoteku.id");
        const p = parsed.searchParams.get("plan");
        if (p) return p.trim().toUpperCase();
      } catch {
        // ignore invalid redirect parse
      }
    }
    return null;
  });

  let isSubdomainTenant = $derived(
    !domainInfo.isRootDomain && domainInfo.isSubdomain && domainInfo.isValidTenant && !domainInfo.isBlocked
  );
  let isRegisterBlockedOnRoot = $derived(
    !isResolvingDomain && domainInfo.isRootDomain && requestedRegisterMode
  );

  let homeLink = $derived(
    domainInfo.isSubdomain ? buildRootDomainUrl("/", domainInfo.rootOrigin) : "/"
  );
  let manualLink = $derived(
    domainInfo.isSubdomain ? buildRootDomainUrl("/#manual", domainInfo.rootOrigin) : "/#manual"
  );

  $effect(() => {
    if (isSubdomainTenant && requestedRegisterMode) {
      mode = "register";
    } else if (!isResolvingDomain && domainInfo.isRootDomain && requestedTenantRegisterMode) {
      mode = "register-tenant";
    } else {
      mode = "login";
    }
  });

  function switchMode(nextMode: AuthMode) {
    if (nextMode === "register" && !isSubdomainTenant) return;
    if (nextMode === "register-tenant" && !domainInfo.isRootDomain) return;
    mode = nextMode;
    errorMessage = "";
    successMessage = "";
    const params = new URLSearchParams($page.url.searchParams);
    if (nextMode === "login") {
      params.delete("mode");
    } else {
      params.set("mode", nextMode);
    }
    const qs = params.toString();
    goto(qs ? `/login?${qs}` : "/login", { replaceState: true, keepFocus: true, noScroll: true });
  }

  async function loadDomainMetadata() {
    if (typeof window === "undefined") return;
    const hostCtx = parseHostContext(window.location.host);
    isResolvingDomain = hostCtx.isSubdomain;
    isBackendUnreachable = false;
    backendUnreachableDetail = "";
    isOfflineCachedDomain = false;
    logoLoadFailed = false;

    try {
      const [outcome, statusRes] = await Promise.all([
        resolveDomainContextWithFallback(window.location.host),
        api.auth.getStatus().catch(() => null)
      ]);

      domainInfo = outcome.data;
      if (outcome.status === "unreachable") {
        isBackendUnreachable = true;
        backendUnreachableDetail = outcome.errorMessage;
        return;
      }

      if (outcome.status === "offline_cached") {
        isOfflineCachedDomain = true;
      }

      if (Array.isArray(outcome.data.branches)) {
        branches = outcome.data.branches;
      }

      // Hanya ambil cabang tambahan bila online pada subdomain tenant valid dan daftar belum terisi
      if (
        outcome.status === "online" &&
        !domainInfo.isBlocked &&
        !domainInfo.isRootDomain &&
        domainInfo.isValidTenant &&
        branches.length === 0
      ) {
        const branchRes = await api.branches.list().catch(() => null);
        if (branchRes?.success && Array.isArray(branchRes.data)) {
          branches = branchRes.data;
        }
      }

      if (statusRes?.success && statusRes.data) {
        authStatus = statusRes.data;
      }

      if (outcome.status === "online" && domainInfo.isRootDomain) {
        const plansRes = await api.auth.getPublicPlans().catch(() => null);
        if (plansRes?.success && Array.isArray(plansRes.data)) {
          publicPlans = plansRes.data;
        }
      }
    } catch (e) {
      console.warn("Gagal memuat metadata autentikasi:", e);
    } finally {
      isResolvingDomain = false;
    }

    // Pengguna yang sudah login langsung diarahkan ke workspace kecuali subdomain diblokir / backend unreachable
    if (!domainInfo.isBlocked && !isBackendUnreachable && authStore.user) {
      goto(safeRedirectTarget || authStore.getDefaultRoute(), { replaceState: true });
    }
  }

  onMount(async () => {
    await loadDomainMetadata();
  });

  async function handleLogin(e: SubmitEvent) {
    e.preventDefault();
    if (isSubmitting) return;
    errorMessage = "";
    successMessage = "";

    const identifier = inputIdentifier.trim();
    const secret = inputPassword.trim();

    if (!identifier) {
      errorMessage = domainInfo.isRootDomain
        ? "Email resmi apotek wajib diisi"
        : "Username atau email resmi wajib diisi";
      return;
    }
    if (domainInfo.isRootDomain && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(identifier)) {
      errorMessage = `Di domain utama, login wajib menggunakan email resmi lengkap (contoh: abukafa@namatoko.${domainInfo.rootDomain}).`;
      return;
    }
    if (!secret) {
      errorMessage = "Password wajib diisi";
      return;
    }

    if (pendingBranchSelection && !selectedLoginBranchId) {
      errorMessage = "Silakan pilih salah satu cabang penugasan Anda.";
      return;
    }

    isSubmitting = true;
    try {
      const res = await authStore.loginWithApi(
        identifier,
        secret,
        pendingBranchSelection ? selectedLoginBranchId : undefined,
        safeRedirectTarget || undefined
      );

      if (res.requiresBranchSelection && res.availableBranches && res.availableBranches.length > 0) {
        isSubmitting = false;
        pendingBranchSelection = true;
        availableLoginBranches = res.availableBranches;
        loginUserPreview = res.userPreview || null;
        const def = res.availableBranches.find((b) => b.isDefault) || res.availableBranches[0];
        selectedLoginBranchId = def.id;
        return;
      }

      if (res.success) {
        if (res.redirectUrl) {
          successMessage = `Berhasil masuk! Mengalihkan ke portal ${res.fullName || "apotek"}...`;
          setTimeout(() => {
            window.location.href = res.redirectUrl!;
          }, 250);
        } else {
          successMessage = `Berhasil masuk! Selamat bertugas, ${res.fullName || authStore.user?.fullName || identifier}`;
          setTimeout(() => {
            goto(safeRedirectTarget || authStore.getDefaultRoute(), { replaceState: true });
          }, 300);
        }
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
  <title>{isRegisterBlockedOnRoot ? "Pendaftaran Diblokir" : mode === "register" ? "Daftar Akun" : "Masuk"} &bull; {domainInfo.pharmacyName}</title>
</svelte:head>

{#if isResolvingDomain}
  <div class="min-h-screen bg-slate-900 flex flex-col items-center justify-center p-6 text-white">
    <div class="w-10 h-10 border-4 border-white/20 border-t-emerald-400 rounded-full animate-spin mb-3"></div>
    <p class="text-xs font-medium text-slate-300">Memverifikasi subdomain apotek...</p>
  </div>
{:else if isBackendUnreachable}
  <BlockedSubdomainScreen
    variant="unreachable"
    subdomain={domainInfo.subdomain}
    rootDomain={domainInfo.rootDomain}
    rootOrigin={domainInfo.rootOrigin}
    errorDetail={backendUnreachableDetail}
    onRetry={loadDomainMetadata}
  />
{:else if domainInfo.isBlocked}
  <BlockedSubdomainScreen
    variant="blocked"
    subdomain={domainInfo.subdomain}
    rootDomain={domainInfo.rootDomain}
    rootOrigin={domainInfo.rootOrigin}
  />
{:else}
<div class="min-h-screen bg-slate-900 flex flex-col justify-center items-center p-4 sm:p-6 relative overflow-hidden select-none">
  <div class="absolute -top-32 -left-32 w-96 h-96 bg-blue-600/20 rounded-full blur-3xl pointer-events-none"></div>
  <div class="absolute -bottom-32 -right-32 w-96 h-96 bg-emerald-600/15 rounded-full blur-3xl pointer-events-none"></div>

  {#if domainInfo.isRootDomain}
    <div class="relative z-10 w-full {mode === 'register' ? 'max-w-lg' : 'max-w-md'} mb-3 flex items-center justify-between text-xs">
      <a
        href={homeLink}
        class="inline-flex items-center gap-1.5 text-slate-300 hover:text-white font-semibold transition-colors"
      >
        <ArrowLeft class="w-3.5 h-3.5" />
        <span>Kembali ke Beranda</span>
      </a>
      <a
        href={manualLink}
        class="inline-flex items-center gap-1.5 text-sky-300 hover:text-sky-200 font-semibold transition-colors"
      >
        <BookOpen class="w-3.5 h-3.5" />
        <span>Panduan Aplikasi</span>
      </a>
    </div>
  {/if}

  <div class="relative z-10 w-full {mode === 'register' || mode === 'register-tenant' ? 'max-w-lg' : 'max-w-md'} bg-white rounded-3xl shadow-2xl p-6 sm:p-8 border border-slate-100 flex flex-col gap-5 transition-all">
    <div class="text-center space-y-1.5">
      <div class="w-14 h-14 rounded-2xl bg-white text-white flex items-center justify-center font-bold text-xl mx-auto shadow-lg shadow-blue-600/20 ring-4 ring-blue-50 overflow-hidden mb-3">
        {#if domainInfo.isRootDomain}
          <img
            src="/img/apoteku-logo.png"
            alt="apoteku.id"
            class="w-full h-full object-contain p-1.5"
          />
        {:else if domainInfo.logoUrl && !logoLoadFailed}
          <img
            src={domainInfo.logoUrl}
            alt={domainInfo.pharmacyName}
            class="w-full h-full object-cover"
            onerror={() => (logoLoadFailed = true)}
          />
        {:else}
          <span class="text-[#0c2e7a] font-black">
            {(domainInfo.pharmacyName || "AP").slice(0, 2).toUpperCase()}
          </span>
        {/if}
      </div>
      <div>
        <h2 class="text-xl font-black text-slate-900 tracking-tight">
          {#if domainInfo.isRootDomain}
            <span class="text-[#023075]">apoteku</span><span class="text-[#10b981]">.id</span>
          {:else}
            {domainInfo.pharmacyName || "ApotekKu"}
          {/if}
        </h2>
        <p class="text-xs text-slate-500 font-medium">
          {#if isRegisterBlockedOnRoot}
            Akses Pendaftaran Terbatas pada Subdomain Apotek
          {:else if mode === "register-tenant"}
            {#if activeTrialPlan && activeTrialDays > 0}
              Daftarkan apotek Anda &amp; uji coba gratis {activeTrialDays} hari
            {:else if activeTrialPlan}
              Daftarkan apotek Anda &amp; mulai {activeTrialPlan.name}
            {:else}
              Daftarkan apotek Anda &amp; pilih paket langganan
            {/if}
          {:else if mode === "register"}
            Domain email @{domainInfo.domain}
          {:else}
            Sistem Manajemen &amp; Pelayanan Farmasi
          {/if}
        </p>
      </div>
    </div>

    {#if domainInfo.isRootDomain && !isRegisterBlockedOnRoot}
      <div class="grid grid-cols-2 p-1 rounded-2xl bg-slate-100 border border-slate-200/70 text-xs font-bold">
        <button
          type="button"
          onclick={() => switchMode("login")}
          class="py-2 rounded-xl transition-all cursor-pointer {mode === 'login'
            ? 'bg-white text-[#0c2e7a] shadow-xs'
            : 'text-slate-500 hover:text-slate-700'}"
        >
          Masuk Apotek
        </button>
        <button
          type="button"
          onclick={() => switchMode("register-tenant")}
          class="py-2 rounded-xl transition-all cursor-pointer {mode === 'register-tenant'
            ? 'bg-white text-[#0c2e7a] shadow-xs'
            : 'text-slate-500 hover:text-slate-700'}"
        >
          Daftar Apotek Baru
        </button>
      </div>
    {/if}

    {#if isSubdomainTenant}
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
    {/if}

    {#if errorMessage}
      <div class="bg-rose-50 text-rose-800 border border-rose-200 text-xs p-3 rounded-2xl flex items-center gap-2.5 animate-in fade-in duration-200">
        <AlertCircle class="w-4 h-4 text-rose-600 flex-shrink-0" />
        <span>{errorMessage}</span>
      </div>
    {:else if successMessage}
      <div class="bg-emerald-50 text-emerald-800 border border-emerald-200 text-xs p-3 rounded-2xl flex items-center gap-2.5 animate-in fade-in duration-200">
        <CheckCircle2 class="w-4 h-4 text-emerald-600 flex-shrink-0" />
        <span>{successMessage}</span>
      </div>
    {:else if isOfflineCachedDomain}
      <div class="bg-amber-50 text-amber-800 border border-amber-200 text-[11px] p-2.5 rounded-xl flex items-center gap-2">
        <AlertCircle class="w-4 h-4 text-amber-600 shrink-0" />
        <span class="font-bold">Mode Offline:</span> Memakai data browser untuk login.
      </div>
    {/if}

    {#if isRegisterBlockedOnRoot}
      <div class="rounded-2xl bg-rose-50 border border-rose-200 p-4 text-center space-y-3">
        <div class="w-11 h-11 rounded-xl bg-white border border-rose-200 text-rose-600 flex items-center justify-center mx-auto">
          <ShieldAlert class="w-5 h-5" />
        </div>
        <div class="space-y-1">
          <div class="text-xs font-bold text-rose-900">Pendaftaran Akun Diblokir di Domain Utama</div>
          <p class="text-[11px] text-rose-700 leading-relaxed">
            Pendaftaran akun baru hanya diizinkan melalui subdomain resmi apotek Anda (contoh: <span class="font-mono font-bold">namatoko.{domainInfo.rootDomain}/login?mode=register</span>).
          </p>
        </div>
        <button
          type="button"
          onclick={() => switchMode("login")}
          class="w-full py-2.5 px-4 rounded-xl bg-[#1d63d8] hover:bg-blue-700 text-white text-xs font-bold transition-all cursor-pointer"
        >
          Masuk ke Portal Akun
        </button>
      </div>
    {:else if mode === "login"}
      <form onsubmit={handleLogin} class="space-y-4">
        {#if pendingBranchSelection}
          {@const otherOpenShifts = availableLoginBranches.filter(
            (b) => b.id !== selectedLoginBranchId && b.hasOpenShift
          )}
          <div class="rounded-2xl bg-blue-50/70 border border-blue-200 p-3 text-xs space-y-1">
            <div class="font-bold text-slate-900 flex items-center gap-1.5">
              <Building2 class="w-4 h-4 text-[#1d63d8]" />
              <span>Pilih Cabang Bertugas</span>
            </div>
            <p class="text-[11px] text-slate-600">
              Halo <strong>{loginUserPreview?.fullName || inputIdentifier}</strong>, akun Anda ditugaskan di {availableLoginBranches.length} cabang. Pilih cabang untuk sesi ini:
            </p>
          </div>

          <div class="space-y-2">
            {#each availableLoginBranches as br (br.id)}
              <button
                type="button"
                onclick={() => (selectedLoginBranchId = br.id)}
                class="w-full text-left p-3 rounded-xl border transition-all cursor-pointer flex items-center justify-between {selectedLoginBranchId === br.id
                  ? 'border-[#1d63d8] bg-blue-50/70 ring-2 ring-[#1d63d8]/20'
                  : 'border-slate-200 bg-slate-50 hover:bg-white'}"
              >
                <div>
                  <div class="text-xs font-bold text-slate-900">
                    <span class="font-mono text-[#1d63d8] mr-1">{br.code}</span>
                    {br.name}
                  </div>
                  {#if br.hasOpenShift}
                    <div class="text-[10px] text-amber-700 font-semibold mt-0.5">
                      Shift aktif: {br.openShiftCashierName || "Kasir"}
                    </div>
                  {/if}
                </div>
                <span
                  class="w-4 h-4 rounded-full border-2 flex items-center justify-center {selectedLoginBranchId === br.id
                    ? 'border-[#1d63d8]'
                    : 'border-slate-300'}"
                >
                  {#if selectedLoginBranchId === br.id}
                    <span class="w-2 h-2 rounded-full bg-[#1d63d8]"></span>
                  {/if}
                </span>
              </button>
            {/each}
          </div>

          <div class="flex gap-2 pt-1">
            <button
              type="button"
              onclick={() => {
                pendingBranchSelection = false;
                availableLoginBranches = [];
                selectedLoginBranchId = "";
                errorMessage = "";
              }}
              class="px-3.5 py-2.5 rounded-xl border border-slate-200 text-slate-600 text-xs font-bold hover:bg-slate-50 cursor-pointer flex items-center gap-1"
            >
              <ArrowLeft class="w-3.5 h-3.5" />
              <span>Ganti Akun</span>
            </button>
            <button
              type="submit"
              disabled={isSubmitting || !selectedLoginBranchId}
              class="flex-1 flex items-center justify-center gap-2 py-2.5 px-4 bg-[#1d63d8] hover:bg-blue-700 disabled:opacity-50 text-white font-bold rounded-xl text-xs transition-all shadow-md shadow-blue-600/25 cursor-pointer"
            >
              {#if isSubmitting}
                <span class="inline-block w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin"></span>
                <span>Memasuki Cabang...</span>
              {:else}
                <span>Masuk ke Cabang Terpilih</span>
                <ArrowRight class="w-4 h-4" />
              {/if}
            </button>
          </div>
        {:else}
        <div>
          <label for="login-identifier" class="block text-xs font-semibold text-slate-700 mb-1.5">
            {domainInfo.isRootDomain ? "Email Resmi Apotek" : "Username atau Email Apotek"}
          </label>
          <div class="relative">
            <User class="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              id="login-identifier"
              type={domainInfo.isRootDomain ? "email" : "text"}
              bind:value={inputIdentifier}
              placeholder={domainInfo.isRootDomain
                ? `Contoh: abukafa@namatoko.${domainInfo.rootDomain}`
                : `Contoh: abukafa atau abukafa@${domainInfo.domain}`}
              required
              autocomplete="username"
              class="w-full pl-10 pr-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 placeholder-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1d63d8]/20 focus:border-[#1d63d8] transition-all"
            />
          </div>
          {#if domainInfo.isRootDomain}
            <p class="text-[11px] text-slate-400 mt-1">
              Login wajib menggunakan <strong>email lengkap</strong>.
            </p>
          {/if}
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
        {/if}
      </form>
    {:else if mode === "register-tenant" && domainInfo.isRootDomain}
      <TenantRegisterForm
        rootDomain={domainInfo.rootDomain}
        plans={publicPlans}
        selectedPlanCode={selectedPlanParam}
        redirectTarget={safeRedirectTarget || undefined}
        bind:errorMessage
        bind:successMessage
      />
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

  {#if isSubdomainTenant}
    <PwaInstallPrompt variant="login-card" />
  {/if}

  <div class="relative z-10 mt-6 text-center text-xs text-white/70">
    <div>&copy; 2026 {domainInfo.isRootDomain ? "apoteku.id" : domainInfo.pharmacyName} &bull; Powered by <a href="http://semangkamedia.github.io" target="_blank" class="text-blue-400 hover:underline">Semangkamedia</a></div>
  </div>
</div>
{/if}
