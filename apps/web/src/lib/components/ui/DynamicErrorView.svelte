<script lang="ts">
  import { onMount } from "svelte";
  import { page } from "$app/stores";
  import { goto } from "$app/navigation";
  import {
    AlertOctagon,
    ArrowLeft,
    Clock,
    CreditCard,
    Database,
    FileSearch,
    Globe,
    LayoutDashboard,
    Lock,
    LogIn,
    LogOut,
    RefreshCw,
    ServerCrash,
    ShieldAlert,
    ShoppingCart,
    WifiOff,
    Wrench
  } from "lucide-svelte";
  import {
    detectErrorZone,
    parseHostContext,
    resolveDynamicError,
    type DynamicErrorInput,
    type ErrorTone,
    type ErrorZone
  } from "@apoteku/core";
  import { authStore } from "$lib/stores/authStore.svelte";
  import { networkStore } from "$lib/stores/networkStore.svelte";
  import { systemErrorStore } from "$lib/stores/systemErrorStore.svelte";
  import { alertStore } from "$lib/stores/alertStore.svelte";
  import DynamicErrorDiagnostics from "./DynamicErrorDiagnostics.svelte";

  interface Props {
    errorInput: DynamicErrorInput;
    zone?: ErrorZone;
    fullscreen?: boolean;
    onRetry?: () => void;
    onLogout?: () => void;
  }

  let { errorInput, zone, fullscreen = true, onRetry, onLogout }: Props = $props();

  const hostCtx = $derived(
    typeof window !== "undefined" ? parseHostContext(window.location.host) : null
  );

  const resolvedZone = $derived<ErrorZone>(
    zone || errorInput.zone || detectErrorZone(errorInput.path || $page.url.pathname)
  );

  const effectiveInput = $derived<DynamicErrorInput>({
    ...errorInput,
    zone: resolvedZone,
    path: errorInput.path || $page.url.pathname,
    userRole: errorInput.userRole || authStore.user?.role || undefined,
    subdomain: errorInput.subdomain ?? hostCtx?.subdomain ?? null,
    rootDomain: errorInput.rootDomain ?? hostCtx?.rootDomain ?? "apoteku.id",
    rootOrigin: errorInput.rootOrigin ?? hostCtx?.rootOrigin ?? "https://apoteku.id",
    browserOnline: errorInput.browserOnline ?? networkStore.effectiveOnline,
    healthProbe: errorInput.healthProbe ?? systemErrorStore.healthProbe
  });

  const resolved = $derived(resolveDynamicError(effectiveInput));
  const isDarkTheme = $derived(resolvedZone === "console" || resolvedZone === "public");
  const isOwnerOrSuper = $derived(
    authStore.user?.role === "OWNER" || authStore.user?.role === "SUPERADMIN"
  );

  function getToneStyles(tone: ErrorTone, dark: boolean) {
    if (dark) {
      if (tone === "indigo") return { iconWrap: "bg-indigo-500/15 border-indigo-400/30 text-indigo-300", badge: "bg-indigo-500/15 border-indigo-400/30 text-indigo-200", code: "text-indigo-300" };
      if (tone === "amber") return { iconWrap: "bg-amber-500/15 border-amber-400/30 text-amber-300", badge: "bg-amber-500/15 border-amber-400/30 text-amber-200", code: "text-amber-300" };
      if (tone === "blue") return { iconWrap: "bg-blue-500/15 border-blue-400/30 text-blue-300", badge: "bg-blue-500/15 border-blue-400/30 text-blue-200", code: "text-blue-300" };
      return { iconWrap: "bg-rose-500/15 border-rose-400/30 text-rose-300", badge: "bg-rose-500/15 border-rose-400/30 text-rose-200", code: "text-rose-300" };
    }
    if (tone === "indigo") return { iconWrap: "bg-indigo-50 border-indigo-200 text-indigo-600", badge: "bg-indigo-50 border-indigo-200 text-indigo-700", code: "text-indigo-700" };
    if (tone === "amber") return { iconWrap: "bg-amber-50 border-amber-200 text-amber-600", badge: "bg-amber-50 border-amber-200 text-amber-800", code: "text-amber-700" };
    if (tone === "blue") return { iconWrap: "bg-blue-50 border-blue-200 text-[#1d63d8]", badge: "bg-blue-50 border-blue-200 text-[#0c2e7a]", code: "text-[#0c2e7a]" };
    return { iconWrap: "bg-rose-50 border-rose-200 text-rose-600", badge: "bg-rose-50 border-rose-200 text-rose-700", code: "text-rose-700" };
  }

  const toneStyles = $derived(getToneStyles(resolved.tone, isDarkTheme));

  onMount(() => {
    if (resolved.showHealthStatus && networkStore.effectiveOnline) {
      void systemErrorStore.probeBackendHealth(false);
    }
  });

  async function handleRetryAction() {
    if (resolved.showHealthStatus) {
      const probe = await systemErrorStore.probeBackendHealth(true);
      if (probe.status === "ok" && probe.db === "connected") {
        alertStore.toast("Layanan server sudah kembali normal.", "success");
        if (onRetry) {
          onRetry();
          return;
        }
        if (typeof window !== "undefined") window.location.reload();
        return;
      }
      if (probe.maintenance?.active) {
        alertStore.toast("Sistem masih dalam Mode Pemeliharaan.", "info");
        return;
      }
      if (!probe.reachable) {
        alertStore.toast("Server backend masih belum dapat dijangkau.", "warning");
        return;
      }
      if (probe.db === "disconnected") {
        alertStore.toast("Server aktif, namun database PostgreSQL masih terputus.", "warning");
        return;
      }
    }

    if (onRetry) {
      onRetry();
      return;
    }
    systemErrorStore.clear(true);
    if (typeof window !== "undefined") window.location.reload();
  }

  function handleLogoutAction() {
    systemErrorStore.clear(true);
    if (onLogout) {
      onLogout();
      return;
    }
    authStore.clearSession();
    goto("/login", { replaceState: true });
  }

  function handleBackNavigation() {
    systemErrorStore.clear(false);
    if (typeof window !== "undefined" && window.history.length > 1) {
      window.history.back();
      return;
    }
    const target =
      errorInput.redirectTo ||
      (resolvedZone === "console"
        ? "/console"
        : resolvedZone === "store"
          ? authStore.getDefaultRoute()
          : "/");
    goto(target);
  }
</script>

<svelte:head>
  <title>{resolved.statusLabel} &bull; {resolved.title} &bull; apoteku.id</title>
</svelte:head>

<div
  class="{fullscreen ? 'min-h-screen' : 'min-h-[60vh]'} flex flex-col items-center justify-center p-3 sm:p-6 relative overflow-hidden {resolvedZone === 'console'
    ? 'bg-[#0F172A] text-slate-100'
    : resolvedZone === 'public'
      ? 'bg-slate-900 text-slate-100'
      : 'bg-[#f0f4f9] text-slate-800'}"
>
  {#if isDarkTheme}
    <div class="absolute -top-32 -left-32 w-72 sm:w-96 h-72 sm:h-96 bg-blue-600/15 rounded-full blur-3xl pointer-events-none"></div>
    <div class="absolute -bottom-32 -right-32 w-72 sm:w-96 h-72 sm:h-96 bg-indigo-600/15 rounded-full blur-3xl pointer-events-none"></div>
  {/if}

  <div
    class="relative z-10 w-full max-w-2xl rounded-2xl sm:rounded-3xl p-4 sm:p-8 shadow-xl border space-y-4 sm:space-y-5 {isDarkTheme
      ? 'bg-slate-900/95 border-slate-800 text-slate-100'
      : 'bg-white border-slate-200/80 text-slate-800'}"
  >
    <!-- HEADER: ICON, STATUS CODE, ZONE & TITLE -->
    <div class="flex items-start gap-3 sm:gap-4">
      <div class="w-11 h-11 sm:w-14 sm:h-14 rounded-xl sm:rounded-2xl border flex items-center justify-center shrink-0 {toneStyles.iconWrap}">
        {#if resolved.kind === "MAINTENANCE_MODE"}
          <Wrench class="w-5 h-5 sm:w-7 sm:h-7" />
        {:else if resolved.kind === "NOT_FOUND"}
          <FileSearch class="w-5 h-5 sm:w-7 sm:h-7" />
        {:else if resolved.kind === "FORBIDDEN" || resolved.kind === "BLOCKED_SUBDOMAIN" || resolved.kind === "TENANT_MISMATCH"}
          <ShieldAlert class="w-5 h-5 sm:w-7 sm:h-7" />
        {:else if resolved.kind === "UNAUTHORIZED" || resolved.kind === "ACCOUNT_INACTIVE" || resolved.kind === "TENANT_SUSPENDED" || resolved.kind === "TENANT_INACTIVE"}
          <Lock class="w-5 h-5 sm:w-7 sm:h-7" />
        {:else if resolved.kind === "OFFLINE"}
          <WifiOff class="w-5 h-5 sm:w-7 sm:h-7" />
        {:else if resolved.kind === "REQUEST_TIMEOUT" || resolved.kind === "TOO_MANY_REQUESTS" || resolved.kind === "GATEWAY_TIMEOUT"}
          <Clock class="w-5 h-5 sm:w-7 sm:h-7" />
        {:else if resolved.kind === "DB_DISCONNECTED"}
          <Database class="w-5 h-5 sm:w-7 sm:h-7" />
        {:else if resolved.statusCode >= 500}
          <ServerCrash class="w-5 h-5 sm:w-7 sm:h-7" />
        {:else}
          <AlertOctagon class="w-5 h-5 sm:w-7 sm:h-7" />
        {/if}
      </div>

      <div class="flex-1 min-w-0 space-y-1 sm:space-y-1.5">
        <div class="flex flex-wrap items-center gap-1.5 sm:gap-2">
          <span class="inline-flex items-center px-2 sm:px-2.5 py-0.5 rounded-full text-[10px] sm:text-[11px] font-bold border {toneStyles.badge}">
            {resolved.badge}
          </span>
          <span class="font-mono text-[11px] sm:text-xs font-black tracking-wider {toneStyles.code}">
            HTTP {resolved.statusLabel}
          </span>
          <span class="hidden sm:inline-block text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full {isDarkTheme ? 'bg-slate-800 text-slate-400' : 'bg-slate-100 text-slate-500'}">
            {resolvedZone === "console" ? "Apoteku Console" : resolvedZone === "store" ? "Portal Apotek" : "Apoteku.id"}
          </span>
        </div>

        <h1 class="text-base sm:text-2xl font-black tracking-tight leading-snug {isDarkTheme ? 'text-white' : 'text-slate-900'}">
          {resolved.title}
        </h1>
        <p class="text-xs sm:text-sm leading-relaxed break-words {isDarkTheme ? 'text-slate-300' : 'text-slate-600'}">
          {resolved.description}
        </p>
      </div>
    </div>

    <!-- JADWAL PEMELIHARAAN (KHUSUS MAINTENANCE MODE) -->
    {#if resolved.showMaintenanceSchedule && resolved.scheduledAtFormatted}
      <div class="rounded-xl sm:rounded-2xl border p-3 sm:p-3.5 flex items-center gap-2.5 sm:gap-3 {isDarkTheme ? 'bg-indigo-500/10 border-indigo-400/30 text-indigo-200' : 'bg-indigo-50 border-indigo-200 text-indigo-900'}">
        <Clock class="w-4 h-4 sm:w-5 sm:h-5 shrink-0 {isDarkTheme ? 'text-indigo-300' : 'text-indigo-600'}" />
        <div class="text-[11px] sm:text-xs min-w-0">
          <div class="font-bold">Jadwal Pemeliharaan</div>
          <div class="font-mono font-semibold mt-0.5 truncate">{resolved.scheduledAtFormatted}</div>
        </div>
      </div>
    {/if}

    <!-- PENYEBAB & SARAN PENANGANAN -->
    {#if resolved.causes.length > 0 || resolved.tips.length > 0}
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-3 text-[11px] sm:text-xs">
        {#if resolved.causes.length > 0}
          <div class="rounded-xl sm:rounded-2xl border p-3 sm:p-3.5 space-y-1.5 {isDarkTheme ? 'bg-slate-950/40 border-slate-800' : 'bg-slate-50/80 border-slate-200/70'}">
            <div class="font-bold text-[10px] sm:text-[11px] uppercase tracking-wider {isDarkTheme ? 'text-slate-400' : 'text-slate-500'}">
              Kemungkinan Penyebab
            </div>
            <ul class="space-y-1 list-disc list-inside leading-relaxed {isDarkTheme ? 'text-slate-300' : 'text-slate-600'}">
              {#each resolved.causes as cause}
                <li>{cause}</li>
              {/each}
            </ul>
          </div>
        {/if}
        {#if resolved.tips.length > 0}
          <div class="rounded-xl sm:rounded-2xl border p-3 sm:p-3.5 space-y-1.5 {isDarkTheme ? 'bg-slate-950/40 border-slate-800' : 'bg-slate-50/80 border-slate-200/70'}">
            <div class="font-bold text-[10px] sm:text-[11px] uppercase tracking-wider {isDarkTheme ? 'text-slate-400' : 'text-slate-500'}">
              Langkah Penanganan
            </div>
            <ul class="space-y-1 list-disc list-inside leading-relaxed {isDarkTheme ? 'text-slate-300' : 'text-slate-600'}">
              {#each resolved.tips as tip}
                <li>{tip}</li>
              {/each}
            </ul>
          </div>
        {/if}
      </div>
    {/if}

    <!-- TOMBOL AKSI KONTEKSTUAL -->
    <div class="flex flex-wrap items-center gap-2 sm:gap-2.5 pt-1">
      {#if resolved.retryable}
        <button
          type="button"
          onclick={handleRetryAction}
          disabled={systemErrorStore.isCheckingHealth}
          class="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 sm:gap-2 px-3.5 sm:px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#0b409c] to-[#1d63d8] hover:opacity-95 text-white text-xs font-bold shadow-sm transition-all cursor-pointer disabled:opacity-60"
        >
          <RefreshCw class="w-3.5 h-3.5 sm:w-4 sm:h-4 {systemErrorStore.isCheckingHealth ? 'animate-spin' : ''}" />
          <span class="sm:hidden">Coba Lagi</span>
          <span class="hidden sm:inline">
            {resolved.kind === "MAINTENANCE_MODE"
              ? "Cek Status Pemeliharaan"
              : resolved.showHealthStatus
                ? "Cek Status & Coba Lagi"
                : "Coba Lagi"}
          </span>
        </button>
      {/if}

      {#if resolved.kind === "TENANT_SUSPENDED" && isOwnerOrSuper}
        <a
          href="/console/billing"
          class="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 sm:gap-2 px-3.5 sm:px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold transition-colors"
        >
          <CreditCard class="w-3.5 h-3.5 sm:w-4 sm:h-4" />
          <span class="sm:hidden">Billing</span>
          <span class="hidden sm:inline">Buka Billing Console</span>
        </a>
      {/if}

      {#if resolved.kind === "BLOCKED_SUBDOMAIN"}
        <a
          href={effectiveInput.rootOrigin || "https://apoteku.id"}
          class="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 sm:gap-2 px-3.5 sm:px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#0b409c] to-[#1d63d8] hover:opacity-95 text-white text-xs font-bold transition-all"
        >
          <Globe class="w-3.5 h-3.5 sm:w-4 sm:h-4" />
          <span class="sm:hidden">Beranda</span>
          <span class="hidden sm:inline">Ke Beranda {effectiveInput.rootDomain || "apoteku.id"}</span>
        </a>
      {:else if resolved.kind === "UNAUTHORIZED" || resolved.kind === "ACCOUNT_INACTIVE" || resolved.kind === "TENANT_MISMATCH"}
        <button
          type="button"
          onclick={handleLogoutAction}
          class="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 sm:gap-2 px-3.5 sm:px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#0b409c] to-[#1d63d8] hover:opacity-95 text-white text-xs font-bold transition-all cursor-pointer"
        >
          <LogIn class="w-3.5 h-3.5 sm:w-4 sm:h-4" />
          <span class="sm:hidden">Masuk</span>
          <span class="hidden sm:inline">Masuk Kembali</span>
        </button>
      {:else if resolved.kind === "TENANT_SUSPENDED" || resolved.kind === "TENANT_INACTIVE"}
        <button
          type="button"
          onclick={handleLogoutAction}
          class="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 sm:gap-2 px-3.5 sm:px-4 py-2.5 rounded-xl border text-xs font-bold transition-colors cursor-pointer {isDarkTheme ? 'border-slate-700 bg-slate-800 hover:bg-slate-700 text-slate-200' : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-700'}"
        >
          <LogOut class="w-3.5 h-3.5 sm:w-4 sm:h-4" />
          <span class="sm:hidden">Keluar</span>
          <span class="hidden sm:inline">Keluar Akun</span>
        </button>
      {:else if resolvedZone === "console"}
        <a
          href="/console"
          onclick={() => systemErrorStore.clear(true)}
          class="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 sm:gap-2 px-3.5 sm:px-4 py-2.5 rounded-xl border border-slate-700 bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs font-bold transition-colors"
        >
          <LayoutDashboard class="w-3.5 h-3.5 sm:w-4 sm:h-4" />
          <span class="sm:hidden">Console</span>
          <span class="hidden sm:inline">Overview Console</span>
        </a>
        {#if resolved.kind === "FORBIDDEN" && authStore.user}
          <a
            href={errorInput.redirectTo || authStore.getDefaultRoute()}
            onclick={() => systemErrorStore.clear(true)}
            class="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 sm:gap-2 px-3.5 sm:px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold transition-colors"
          >
            <ArrowLeft class="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            <span class="sm:hidden">Store</span>
            <span class="hidden sm:inline">Kembali ke Portal Apotek</span>
          </a>
        {/if}
      {:else if resolvedZone === "store"}
        {#if resolved.kind !== "MAINTENANCE_MODE"}
          <a
            href={errorInput.redirectTo || authStore.getDefaultRoute()}
            onclick={() => systemErrorStore.clear(true)}
            class="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 sm:gap-2 px-3.5 sm:px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold transition-colors"
          >
            <LayoutDashboard class="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            <span class="sm:hidden">Dashboard</span>
            <span class="hidden sm:inline">Dashboard Toko</span>
          </a>
          {#if (resolved.kind === "OFFLINE" || resolved.kind === "BAD_GATEWAY" || resolved.kind === "GATEWAY_TIMEOUT") && authStore.canAny(["pos:access", "pos:checkout"])}
            <a
              href="/store/pos"
              onclick={() => systemErrorStore.clear(true)}
              class="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 sm:gap-2 px-3.5 sm:px-4 py-2.5 rounded-xl border border-blue-200 bg-blue-50 hover:bg-blue-100 text-[#0c2e7a] text-xs font-bold transition-colors"
            >
              <ShoppingCart class="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              <span class="sm:hidden">Kasir POS</span>
              <span class="hidden sm:inline">Buka Kasir POS (Offline)</span>
            </a>
          {/if}
        {:else if authStore.user?.role === "SUPERADMIN"}
          <a
            href="/console"
            onclick={() => systemErrorStore.clear(true)}
            class="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 sm:gap-2 px-3.5 sm:px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold transition-colors"
          >
            <LayoutDashboard class="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            <span class="sm:hidden">Console</span>
            <span class="hidden sm:inline">Buka Platform Console</span>
          </a>
        {/if}
      {:else}
        <a
          href="/"
          onclick={() => systemErrorStore.clear(true)}
          class="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 sm:gap-2 px-3.5 sm:px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#0b409c] to-[#1d63d8] hover:opacity-95 text-white text-xs font-bold transition-all"
        >
          <ArrowLeft class="w-3.5 h-3.5 sm:w-4 sm:h-4" />
          <span class="sm:hidden">Beranda</span>
          <span class="hidden sm:inline">Kembali ke Beranda</span>
        </a>
        <a
          href="/login"
          class="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 sm:gap-2 px-3.5 sm:px-4 py-2.5 rounded-xl border border-slate-700 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold transition-colors"
        >
          <LogIn class="w-3.5 h-3.5 sm:w-4 sm:h-4" />
          <span class="sm:hidden">Login</span>
          <span class="hidden sm:inline">Halaman Login</span>
        </a>
      {/if}

      {#if resolved.kind === "NOT_FOUND" || resolved.kind === "BAD_REQUEST" || resolved.kind === "FORBIDDEN"}
        <button
          type="button"
          onclick={handleBackNavigation}
          class="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-3 sm:px-3.5 py-2.5 rounded-xl border text-xs font-semibold transition-colors cursor-pointer {isDarkTheme ? 'border-slate-700 text-slate-300 hover:bg-slate-800' : 'border-slate-200 text-slate-600 hover:bg-slate-50'}"
        >
          <ArrowLeft class="w-3.5 h-3.5" />
          <span class="sm:hidden">Kembali</span>
          <span class="hidden sm:inline">Halaman Sebelumnya</span>
        </button>
      {/if}
    </div>

    <!-- LIVE HEALTH BAR & DIAGNOSTIK TEKNIS -->
    <DynamicErrorDiagnostics
      {resolved}
      {isDarkTheme}
      browserOnline={networkStore.effectiveOnline}
      healthProbe={systemErrorStore.healthProbe}
      isCheckingHealth={systemErrorStore.isCheckingHealth}
    />
  </div>
</div>
