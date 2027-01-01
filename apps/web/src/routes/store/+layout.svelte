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
  import DynamicErrorView from "$lib/components/ui/DynamicErrorView.svelte";
  import PwaInstallPrompt from "$lib/components/ui/PwaInstallPrompt.svelte";
  import { systemErrorStore } from "$lib/stores/systemErrorStore.svelte";
  import { networkStore } from "$lib/stores/networkStore.svelte";
  import { api } from "$lib/services/api";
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

  let billingGuard = $state<{
    lockState: "NORMAL" | "DUE_REMINDER" | "GRACE_WARNING" | "LOCKED";
    daysOverdue: number;
    graceRemainingDays: number;
    daysUntilDue?: number | null;
    dueDate?: string | null;
    warnings: string[];
  }>({
    lockState: "NORMAL",
    daysOverdue: 0,
    graceRemainingDays: 3,
    daysUntilDue: null,
    dueDate: null,
    warnings: []
  });

  function formatDueDateId(iso?: string | null): string {
    if (!iso) return "";
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "";
    return d.toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" });
  }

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
          api.console
            .getBillingGuardStatus()
            .then((res) => {
              if (res?.success && res.data) {
                billingGuard = res.data;
              }
            })
            .catch(() => {});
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

  // Evaluasi RBAC rute secara reaktif: tampilkan halaman 403 dinamis (bukan silent redirect)
  let routeAccess = $derived.by(() => {
    if (!authStore.user) return { allowed: true as const };
    const role = (authStore.user.role === "INVENTORY_STAFF"
      ? "INVENTORY"
      : authStore.user.role || "GUEST") as CoreUserRole;
    return canAccessRoute(role, $page.url.pathname, authStore.activeCustomPermissions);
  });

  // ACCESS CONTROL GUARD (Sentralisasi @apoteku/core untuk namespace /store/*):
  // - Unauthenticated users on /store/* -> redirect to /login
  $effect(() => {
    if (typeof window !== "undefined") {
      if (isExchangingHandoff || blockedDomain.blocked) return;

      if (!authStore.user) {
        goto("/login", { replaceState: true });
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
{:else if systemErrorStore.activeError}
  <DynamicErrorView
    zone="store"
    errorInput={systemErrorStore.activeError}
    onRetry={() => {
      systemErrorStore.clear(true);
      if (typeof window !== "undefined") window.location.reload();
    }}
  />
{:else if tenantStore.suspended}
  <DynamicErrorView
    zone="store"
    errorInput={{
      status: 403,
      code: tenantStore.suspendedCode || "TENANT_SUSPENDED",
      message: tenantStore.suspendedMessage,
      path: $page.url.pathname
    }}
    onRetry={async () => {
      await tenantStore.fetchTenant(true);
    }}
    onLogout={() => {
      tenantStore.suspended = false;
      authStore.clearSession();
      goto("/login", { replaceState: true });
    }}
  />
{:else if isStandaloneRoute}
  <!-- UNBOUND STANDALONE FULLSCREEN LAYOUT (POS KASIR FULL SCREEN & OPNAME QR) -->
  {#if !routeAccess.allowed}
    <DynamicErrorView
      zone="store"
      errorInput={{
        status: 403,
        code: "FORBIDDEN",
        message: routeAccess.reason,
        requiredPermission: routeAccess.requiredPermission,
        redirectTo: routeAccess.redirectTo,
        path: $page.url.pathname
      }}
    />
  {:else if !offlineAccess.allowed}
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

      <PwaInstallPrompt variant="banner" />

      {#if authStore.subscriptionInfo?.status === "TRIAL" && authStore.subscriptionInfo?.trialInfo && authStore.user?.role !== "SUPERADMIN"}
        {@const tInfo = authStore.subscriptionInfo.trialInfo}
        <div class="bg-gradient-to-r from-amber-50 via-indigo-50 to-amber-50 border-b border-amber-200/80 px-4 py-2 text-xs flex flex-wrap items-center justify-between gap-2">
          <div class="text-slate-700 font-medium">
            <span class="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 font-bold text-[10px] mr-1.5">UJI COBA 3 HARI</span>
            {#if tInfo.isExpired}
              <span class="text-rose-700 font-semibold">Masa uji coba gratis telah berakhir. Aktifkan paket untuk terus menggunakan operasional toko.</span>
            {:else}
              <span>Sisa waktu akses penuh: <strong class="text-indigo-700">{tInfo.label}</strong></span>
            {/if}
          </div>
          {#if authStore.user?.role === "OWNER"}
            <a
              href="/console/billing"
              class="px-3 py-1 rounded-lg bg-[#4F46E5] hover:bg-[#4338CA] text-white font-bold text-[11px] transition-colors shrink-0"
            >
              Pilih Paket &amp; Bayar
            </a>
          {/if}
        </div>
      {/if}

      {#if billingGuard.lockState === "GRACE_WARNING"}
        <div class="bg-amber-50 border-b border-amber-200 px-4 py-2 text-xs text-amber-900 flex flex-wrap items-center justify-between gap-2">
          <span>
            <strong>Peringatan Tagihan:</strong> Tagihan langganan telah jatuh tempo. Sisa masa tenggang <strong>{billingGuard.graceRemainingDays} hari</strong> sebelum akses Store dikunci.
          </span>
          <a href="/console/billing" class="px-2.5 py-1 rounded bg-amber-600 text-white font-semibold hover:bg-amber-700 text-[11px]">
            Bayar Sekarang
          </a>
        </div>
      {:else if billingGuard.lockState === "DUE_REMINDER"}
        <div class="bg-sky-50 border-b border-sky-200 px-4 py-2 text-xs text-sky-900 flex flex-wrap items-center justify-between gap-2">
          <span>
            <strong>Pengingat Tagihan:</strong>
            {#if (billingGuard.daysUntilDue ?? 0) <= 1}
              Tagihan langganan akan jatuh tempo {#if billingGuard.dueDate}pada <strong>{formatDueDateId(billingGuard.dueDate)}</strong>{:else}segera{/if}.
            {:else}
              Tagihan langganan akan jatuh tempo dalam <strong>{billingGuard.daysUntilDue} hari</strong>{#if billingGuard.dueDate} ({formatDueDateId(billingGuard.dueDate)}){/if}.
            {/if}
          </span>
          <a href="/console/billing" class="px-2.5 py-1 rounded bg-sky-600 text-white font-semibold hover:bg-sky-700 text-[11px]">
            Lihat Tagihan
          </a>
        </div>
      {:else if billingGuard.warnings.length > 0}
        <div class="bg-indigo-50 border-b border-indigo-200 px-4 py-2 text-xs text-indigo-900 flex flex-wrap items-center justify-between gap-2">
          <span>{billingGuard.warnings[0]}</span>
          <a href="/console/billing" class="px-2.5 py-1 rounded bg-indigo-600 text-white font-semibold hover:bg-indigo-700 text-[11px]">
            Lihat Paket
          </a>
        </div>
      {/if}

      <!-- STANDARD DASHBOARD / ERP PADDING -->
      <main class="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1600px] w-full mx-auto">
        {#if billingGuard.lockState === "LOCKED" && !authStore.getSupportMode()}
          <div class="max-w-lg mx-auto my-12 bg-white rounded-2xl border border-rose-200 shadow-lg p-6 text-center space-y-3">
            <div class="w-12 h-12 rounded-full bg-rose-100 text-rose-600 flex items-center justify-center mx-auto font-bold text-lg">!</div>
            <h2 class="text-lg font-bold text-slate-900">Akses Store Dikunci Sementara</h2>
            <p class="text-xs text-slate-600">
              Langganan apotek Anda melewati masa tenggang pembayaran (H+3). Silakan selesaikan tagihan untuk membuka kembali operasional kasir &amp; inventori.
            </p>
            <div class="pt-2 flex justify-center gap-2">
              <a href="/console/billing" class="px-4 py-2 rounded-lg bg-[#4F46E5] hover:bg-[#4338CA] text-white text-xs font-semibold">
                Bayar Tagihan di Console
              </a>
            </div>
          </div>
        {:else if !routeAccess.allowed}
          <DynamicErrorView
            zone="store"
            fullscreen={false}
            errorInput={{
              status: 403,
              code: "FORBIDDEN",
              message: routeAccess.reason,
              requiredPermission: routeAccess.requiredPermission,
              redirectTo: routeAccess.redirectTo,
              path: $page.url.pathname
            }}
          />
        {:else if !offlineAccess.allowed}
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
