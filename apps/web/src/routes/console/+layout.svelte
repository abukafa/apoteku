<script lang="ts">
  import { onMount } from "svelte";
  import { goto } from "$app/navigation";
  import { authStore } from "$lib/stores/authStore.svelte";
  import { networkStore } from "$lib/stores/networkStore.svelte";
  import { api } from "$lib/services/api";
  import OfflineRestrictedScreen from "$lib/components/ui/OfflineRestrictedScreen.svelte";
  import { canAccessRoute, parseHostContext, ROLE_DEFAULT_ROUTES, type UserRole as CoreUserRole } from "@apoteku/core";
  import ConsoleSidebar from "./components/ConsoleSidebar.svelte";
  import ConsoleTopBar from "./components/ConsoleTopBar.svelte";

  let { children } = $props();
  let authorized = $state(false);
  let isMobileSidebarOpen = $state(false);
  let isDesktopSidebarOpen = $state(true);
  let totalTenants = $state(0);

  const isSuperAdmin = $derived(authStore.user?.role === "SUPERADMIN");

  function handleToggleSidebar() {
    if (typeof window !== "undefined" && window.innerWidth < 1024) {
      isMobileSidebarOpen = !isMobileSidebarOpen;
    } else {
      isDesktopSidebarOpen = !isDesktopSidebarOpen;
    }
  }

  onMount(async () => {
    const user = authStore.user;
    if (!user) {
      goto("/login");
      return;
    }

    const role = (user.role || "GUEST") as CoreUserRole;
    const access = canAccessRoute(role, "/console", user.customPermissions || []);
    if (!access.allowed) {
      goto(ROLE_DEFAULT_ROUTES[role] || "/store");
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
      // ignore badge count fetch failure
    }
  });
</script>

{#if authorized}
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
      <main class="flex-1 min-w-0 p-4 sm:p-6 lg:p-7">
        {#if !networkStore.effectiveOnline}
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
{:else}
  <div class="min-h-screen bg-[#0F172A] flex items-center justify-center text-slate-300 text-xs">
    Memverifikasi akses Apoteku Console...
  </div>
{/if}
