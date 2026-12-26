<script lang="ts">
  import { onMount } from "svelte";
  import { page } from "$app/stores";
  import { goto } from "$app/navigation";
  import { authStore } from "$lib/stores/authStore.svelte";
  import { networkStore } from "$lib/stores/networkStore.svelte";
  import { systemErrorStore } from "$lib/stores/systemErrorStore.svelte";
  import { api } from "$lib/services/api";
  import OfflineRestrictedScreen from "$lib/components/ui/OfflineRestrictedScreen.svelte";
  import DynamicErrorView from "$lib/components/ui/DynamicErrorView.svelte";
  import {
    canAccessRoute,
    parseHostContext,
    ROLE_DEFAULT_ROUTES,
    type DynamicErrorInput,
    type UserRole as CoreUserRole
  } from "@apoteku/core";
  import ConsoleSidebar from "./components/ConsoleSidebar.svelte";
  import ConsoleTopBar from "./components/ConsoleTopBar.svelte";

  let { children } = $props();
  let authorized = $state(false);
  let accessDeniedError = $state<DynamicErrorInput | null>(null);
  let isMobileSidebarOpen = $state(false);
  let isDesktopSidebarOpen = $state(true);
  let totalTenants = $state(0);
  let isExchangingHandoff = $state(
    typeof window !== "undefined" && Boolean(new URLSearchParams(window.location.search).get("handoff"))
  );

  const isSuperAdmin = $derived(authStore.user?.role === "SUPERADMIN");

  // Evaluasi ulang hak akses rute Console secara reaktif setiap kali pathname berubah (navigasi SPA)
  $effect(() => {
    if (!authorized) return;
    const user = authStore.user;
    if (!user) return;
    const currentPath = $page.url.pathname || "/console";
    const role = (user.role || "GUEST") as CoreUserRole;
    const access = canAccessRoute(role, currentPath, user.customPermissions || []);
    if (!access.allowed) {
      accessDeniedError = {
        status: 403,
        code: "FORBIDDEN",
        message: access.reason,
        requiredPermission: access.requiredPermission,
        redirectTo: access.redirectTo || ROLE_DEFAULT_ROUTES[role] || "/store",
        path: currentPath,
        userRole: role
      };
    } else {
      accessDeniedError = null;
    }
  });

  function handleToggleSidebar() {
    if (typeof window !== "undefined" && window.innerWidth < 1024) {
      isMobileSidebarOpen = !isMobileSidebarOpen;
    } else {
      isDesktopSidebarOpen = !isDesktopSidebarOpen;
    }
  }

  onMount(async () => {
    if (typeof window !== "undefined") {
      const handoffCode = new URLSearchParams(window.location.search).get("handoff");
      if (handoffCode) {
        try {
          await authStore.exchangeHandoff(handoffCode);
          const url = new URL(window.location.href);
          url.searchParams.delete("handoff");
          url.searchParams.delete("support_mode");
          window.history.replaceState({}, "", url.pathname + url.search + url.hash);
        } finally {
          isExchangingHandoff = false;
        }
      }
    }

    const user = authStore.user;
    if (!user) {
      goto("/login");
      return;
    }

    const role = (user.role || "GUEST") as CoreUserRole;
    const access = canAccessRoute(role, $page.url.pathname || "/console", user.customPermissions || []);
    if (!access.allowed) {
      accessDeniedError = {
        status: 403,
        code: "FORBIDDEN",
        message: access.reason,
        requiredPermission: access.requiredPermission,
        redirectTo: access.redirectTo || ROLE_DEFAULT_ROUTES[role] || "/store",
        path: $page.url.pathname,
        userRole: role
      };
      return;
    }

    if (typeof window !== "undefined" && role === "SUPERADMIN") {
      const hostCtx = parseHostContext(window.location.host);
      if (hostCtx.isSubdomain) {
        window.location.href = `${hostCtx.rootOrigin}/console`;
        return;
      }
    }

    authorized = true;
    try {
      const res = await api.console.getOverview();
      if (res?.success && res.data?.kpis) {
        totalTenants = res.data.kpis.totalTenants || 0;
      }
    } catch {
      // ignore badge count fetch failure (5xx ditangani oleh api interceptor -> systemErrorStore)
    }
  });
</script>

{#if isExchangingHandoff}
  <div class="min-h-screen bg-slate-900 flex flex-col items-center justify-center p-6 text-white">
    <div class="w-10 h-10 border-4 border-white/20 border-t-emerald-400 rounded-full animate-spin mb-3"></div>
    <p class="text-xs font-medium text-slate-300">Menyiapkan sesi Console Billing...</p>
  </div>
{:else if accessDeniedError}
  <DynamicErrorView zone="console" errorInput={accessDeniedError} />
{:else if authorized}
  <div class="min-h-screen bg-[#F8FAFC] text-slate-900 font-sans antialiased flex">
    <ConsoleSidebar
      {totalTenants}
      {isSuperAdmin}
      isMobileOpen={isMobileSidebarOpen}
      isDesktopOpen={isDesktopSidebarOpen}
      onCloseMobile={() => (isMobileSidebarOpen = false)}
    />

    <div class="flex-1 flex flex-col min-w-0 transition-all duration-200 {isDesktopSidebarOpen ? 'lg:pl-[260px]' : 'lg:pl-0'}">
      <ConsoleTopBar onToggleSidebar={handleToggleSidebar} />
      <main class="flex-1 min-w-0 p-3 sm:p-6 lg:p-7">
        {#if systemErrorStore.activeError}
          <DynamicErrorView
            zone="console"
            fullscreen={false}
            errorInput={systemErrorStore.activeError}
            onRetry={() => {
              systemErrorStore.clear(true);
              if (typeof window !== "undefined") window.location.reload();
            }}
          />
        {:else if !networkStore.effectiveOnline}
          <OfflineRestrictedScreen
            title="Apoteku Console Membutuhkan Koneksi Internet"
            reason="Manajemen tenant, billing, dan pemeliharaan server hanya dapat diakses secara online. Mode offline-first hanya tersedia untuk operasional /store/*."
          />
        {:else}
          {@render children()}
        {/if}
      </main>
    </div>
  </div>
{:else if systemErrorStore.activeError}
  <DynamicErrorView zone="console" errorInput={systemErrorStore.activeError} />
{:else}
  <div class="min-h-screen bg-[#0F172A] flex items-center justify-center text-slate-300 text-xs">
    Memverifikasi akses Apoteku Console...
  </div>
{/if}
