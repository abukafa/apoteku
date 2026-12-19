<script lang="ts">
  import { onMount } from "svelte";
  import { page } from "$app/stores";
  import { goto } from "$app/navigation";
  import { authStore } from "$lib/stores/authStore.svelte";
  import { tenantStore } from "$lib/stores/tenantStore.svelte";
  import { notificationStore } from "$lib/stores/notificationStore.svelte";
  import Sidebar from "$lib/components/Sidebar.svelte";
  import Navbar from "$lib/components/Navbar.svelte";
  import SupportModeBanner from "$lib/components/SupportModeBanner.svelte";
  import BlockedSubdomainScreen from "$lib/components/ui/BlockedSubdomainScreen.svelte";
  import OfflineRestrictedScreen from "$lib/components/ui/OfflineRestrictedScreen.svelte";
  import { networkStore } from "$lib/stores/networkStore.svelte";
  import { preSyncOfflineReadSnapshots } from "$lib/stores/readSnapshotCache";
  import { ensureOfflineCatalogPreSynced } from "./pos/catalogSync";
  import {
    canAccessRoute,
    evaluateOfflineRouteAccess,
    parseHostContext,
    type UserRole as CoreUserRole
  } from "@apoteku/core";

  let { children } = $props();
  let isMobileOpen = $state(false);
  let isDesktopOpen = $state(true);

  const initialHostCtx =
    typeof window !== "undefined" ? parseHostContext(window.location.host) : null;
  const initialHandoffCode =
    typeof window !== "undefined"
      ? new URLSearchParams(window.location.search).get("handoff")
      : null;

  let isExchangingHandoff = $state(Boolean(initialHandoffCode));
  let blockedDomain = $state<{
    blocked: boolean;
    subdomain: string | null;
    rootDomain: string;
    rootOrigin: string;
  }>({
    blocked: false,
    subdomain: initialHostCtx?.subdomain || null,
    rootDomain: initialHostCtx?.rootDomain || "apoteku.id",
    rootOrigin: initialHostCtx?.rootOrigin || "https://apoteku.id"
  });

  function handleToggleSidebar() {
    if (typeof window !== "undefined" && window.innerWidth < 1024) {
      isMobileOpen = !isMobileOpen;
    } else {
      isDesktopOpen = !isDesktopOpen;
      if (typeof localStorage !== "undefined") {
        localStorage.setItem("apoteku_sidebar_open", String(isDesktopOpen));
      }
    }
  }

  onMount(() => {
    if (typeof localStorage !== "undefined") {
      const saved = localStorage.getItem("apoteku_sidebar_open");
      if (saved !== null) {
        isDesktopOpen = saved === "true";
      }
    }

    if (typeof window !== "undefined") {
      const hostCtx = parseHostContext(window.location.host);
      if (hostCtx.isSubdomain) {
        import("$lib/stores/domainCache")
          .then(({ resolveDomainContextWithFallback }) =>
            resolveDomainContextWithFallback(window.location.host)
          )
          .then((outcome) => {
            if (outcome.status === "blocked") {
              blockedDomain = {
                blocked: true,
                subdomain: outcome.data.subdomain || hostCtx.subdomain,
                rootDomain: outcome.data.rootDomain || hostCtx.rootDomain,
                rootOrigin: outcome.data.rootOrigin || hostCtx.rootOrigin
              };
            }
          })
          .catch(() => {});
      }
    }

    const bootstrapStoreSession = () => {
      if (networkStore.effectiveOnline) {
        tenantStore.fetchTenant(true);
        if (authStore.user) {
          authStore.syncUserSession();
          notificationStore.fetchNotifications();
          const branchId = authStore.getInitialBranchId({ allowAll: false, fallback: "" });
          if (authStore.canAny(["pos:access", "pos:checkout", "inventory:read"])) {
            ensureOfflineCatalogPreSynced(branchId || undefined);
          }
          void preSyncOfflineReadSnapshots({
            tenantId: authStore.user.tenantId,
            branchId,
            isAllBranches: authStore.isAllBranches,
            canReadSales: authStore.canAny(["sales:read", "sales:refund", "sales:void"]),
            canReadInventory: authStore.canAny(["inventory:read", "inventory:opname", "inventory:adjust", "inventory:fefo"]),
            canReadPrescription: authStore.canAny(["prescription:read", "prescription:create", "prescription:verify", "prescription:compound"])
          });
        }
      }
      if (authStore.user) {
        notificationStore.startPolling(60000);
      }
    };

    if (initialHandoffCode) {
      authStore
        .exchangeHandoff(initialHandoffCode)
        .then((res) => {
          if (typeof window !== "undefined") {
            const url = new URL(window.location.href);
            url.searchParams.delete("handoff");
            url.searchParams.delete("support_mode");
            window.history.replaceState({}, "", url.pathname + url.search + url.hash);
          }
          if (res.success) {
            bootstrapStoreSession();
          }
        })
        .finally(() => {
          isExchangingHandoff = false;
        });
    } else {
      bootstrapStoreSession();
    }

    const onFocus = () => {
      if (authStore.user && networkStore.effectiveOnline) {
        authStore.syncUserSession();
      }
    };
    const onBackOnline = () => {
      if (authStore.user && networkStore.effectiveOnline) {
        tenantStore.fetchTenant(true);
        notificationStore.fetchNotifications(true);
        authStore.syncUserSession();
        const branchId = authStore.getInitialBranchId({ allowAll: false, fallback: "" });
        if (authStore.canAny(["pos:access", "pos:checkout", "inventory:read"])) {
          ensureOfflineCatalogPreSynced(branchId || undefined);
        }
        void preSyncOfflineReadSnapshots({
          tenantId: authStore.user.tenantId,
          branchId,
          isAllBranches: authStore.isAllBranches,
          canReadSales: authStore.canAny(["sales:read", "sales:refund", "sales:void"]),
          canReadInventory: authStore.canAny(["inventory:read", "inventory:opname", "inventory:adjust", "inventory:fefo"]),
          canReadPrescription: authStore.canAny(["prescription:read", "prescription:create", "prescription:verify", "prescription:compound"]),
          force: true
        });
      }
    };
    window.addEventListener("focus", onFocus);
    window.addEventListener("online", onBackOnline);
    window.addEventListener("apoteku:connection-restored", onBackOnline);

    return () => {
      notificationStore.stopPolling();
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("online", onBackOnline);
      window.removeEventListener("apoteku:connection-restored", onBackOnline);
    };
  });

  // Evaluasi kebijakan akses offline terpusat (@apoteku/core)
  let offlineAccess = $derived(
    evaluateOfflineRouteAccess($page.url.pathname, networkStore.effectiveOnline)
  );

  // Standalone routes without sidebar and top navbar inside /store: /store/stok/opname and /store/pos (if permitted)
  let isStandaloneRoute = $derived(
    !authStore.user ||
    $page.url.pathname.startsWith("/store/stok/opname") ||
    ($page.url.pathname.startsWith("/store/pos") && authStore.canAny(["pos:access", "pos:checkout", "pos:shift:open", "pos:shift:close"]))
  );

  // ACCESS CONTROL GUARD (Sentralisasi @apoteku/core untuk namespace /store/*):
  // - Unauthenticated users on /store/* -> redirect to /login
  // - Evaluasi rute berdasarkan wewenang peran (canAccessRoute)
  $effect(() => {
    if (typeof window !== "undefined") {
      if (isExchangingHandoff || blockedDomain.blocked) return;

      const pathname = $page.url.pathname;

      if (!authStore.user) {
        goto("/login", { replaceState: true });
        return;
      }

      const role = (authStore.user.role === "INVENTORY_STAFF"
        ? "INVENTORY"
        : authStore.user.role || "GUEST") as CoreUserRole;

      const access = canAccessRoute(role, pathname, authStore.activeCustomPermissions);
      if (!access.allowed) {
        goto(access.redirectTo || authStore.getDefaultRoute(), { replaceState: true });
      }
    }
  });
</script>

<svelte:head>
  {#if tenantStore.suspended}
    <title>Langganan Ditangguhkan &bull; apoteku.id</title>
  {/if}
</svelte:head>

{#if isExchangingHandoff}
  <div class="min-h-screen bg-slate-900 flex flex-col items-center justify-center p-6 text-white">
    <div class="w-10 h-10 border-4 border-white/20 border-t-emerald-400 rounded-full animate-spin mb-3"></div>
    <p class="text-xs font-medium text-slate-300">Menyiapkan sesi ruang kerja apotek...</p>
  </div>
{:else if blockedDomain.blocked}
  <BlockedSubdomainScreen
    subdomain={blockedDomain.subdomain}
    rootDomain={blockedDomain.rootDomain}
    rootOrigin={blockedDomain.rootOrigin}
  />
{:else if tenantStore.suspended}
  <div class="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-6">
    <div class="max-w-lg w-full rounded-2xl bg-slate-900 border border-amber-500/30 p-7 shadow-2xl space-y-5">
      <div class="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-500/10 border border-amber-500/30 text-amber-300 text-xs font-semibold">
        {tenantStore.suspendedCode === "TENANT_INACTIVE" ? "APOTEK NONAKTIF" : "LANGGANAN DITANGGUHKAN (SUSPENDED)"}
      </div>
      <div class="space-y-2">
        <h1 class="text-xl font-bold text-white">
          Akses Operasional Apotek Dibekukan Sementara
        </h1>
        <p class="text-sm text-slate-300 leading-relaxed">
          {tenantStore.suspendedMessage ||
            "Langganan apotek sedang ditangguhkan sehingga seluruh modul kasir, stok, pembelian, dan laporan tidak dapat diakses."}
        </p>
      </div>
      <div class="flex flex-wrap items-center gap-3 pt-2">
        {#if (authStore.user?.role === "OWNER" || authStore.user?.role === "SUPERADMIN") && tenantStore.suspendedCode !== "TENANT_INACTIVE"}
          <a
            href="/console/billing"
            class="inline-flex items-center justify-center px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-sm transition-colors"
          >
            Buka Billing Console
          </a>
        {/if}
        <button
          type="button"
          onclick={() => {
            tenantStore.suspended = false;
            authStore.clearSession();
            goto("/login", { replaceState: true });
          }}
          class="inline-flex items-center justify-center px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-medium text-sm transition-colors"
        >
          Keluar Akun
        </button>
      </div>
    </div>
  </div>
{:else if isStandaloneRoute}
  <!-- UNBOUND STANDALONE FULLSCREEN LAYOUT (POS KASIR FULL SCREEN & OPNAME QR) -->
  {#if !offlineAccess.allowed}
    <div class="min-h-screen bg-[#f0f4f9] flex items-center justify-center p-4">
      <OfflineRestrictedScreen
        title={offlineAccess.policy.offlineNoticeTitle}
        reason={offlineAccess.policy.offlineNoticeReason}
      />
    </div>
  {:else}
    {@render children()}
  {/if}
{:else}
  <!-- AUTHENTICATED STORE APPLICATION SHELL -->
  {@const sm = authStore.getSupportMode()}
  <SupportModeBanner />
  <div class="min-h-screen bg-[#f0f4f9] text-slate-800 font-sans flex {sm ? 'pt-8' : ''}">
    <!-- LEFT FIXED SIDEBAR -->
    <Sidebar bind:isMobileOpen {isDesktopOpen} />

    <!-- MAIN APP CONTAINER -->
    <div class="flex-1 flex flex-col {isDesktopOpen ? 'lg:pl-64' : 'lg:pl-0'} min-w-0 transition-all duration-300">
      <!-- TOPBAR NAVBAR -->
      <Navbar
        onToggleSidebar={handleToggleSidebar}
        onToggleMobileMenu={() => (isMobileOpen = !isMobileOpen)}
        isSidebarOpen={isDesktopOpen}
      />

      <!-- STANDARD DASHBOARD / ERP PADDING -->
      <main class="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1600px] w-full mx-auto">
        {#if !offlineAccess.allowed}
          <OfflineRestrictedScreen
            title={offlineAccess.policy.offlineNoticeTitle}
            reason={offlineAccess.policy.offlineNoticeReason}
          />
        {:else}
          {@render children()}
        {/if}
      </main>
    </div>
  </div>
{/if}
