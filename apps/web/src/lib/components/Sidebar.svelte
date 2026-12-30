<script lang="ts">
  import { page } from "$app/stores";
  import {
    LayoutDashboard,
    ShoppingCart,
    ShoppingBag,
    Package,
    FileText,
    RotateCcw,
    Users,
    Truck,
    ArrowLeftRight,
    Building2,
    BarChart3,
    Settings,
    LogOut,
    Menu,
    X,
    Monitor,
    Receipt,
    Wifi,
    Cloud,
    ShieldCheck,
    ShieldAlert,
    User,
    Lock
  } from "lucide-svelte";
  import { authStore } from "$lib/stores/authStore.svelte";
  import { alertStore } from "$lib/stores/alertStore.svelte";
  import { networkStore } from "$lib/stores/networkStore.svelte";
  import { tenantStore } from "$lib/stores/tenantStore.svelte";
  import {
    evaluateOfflineRouteAccess,
    filterNavigationGroups,
    type PermissionKey,
    type UserRole as CoreUserRole
  } from "@apoteku/core";
    import { CircleRupiahSign } from "./icons";

  interface Props {
    isMobileOpen?: boolean;
    isDesktopOpen?: boolean;
  }

  let { isMobileOpen = $bindable(false), isDesktopOpen = true }: Props = $props();

  interface MenuItem {
    name: string;
    href: string;
    icon: any;
    permission?: PermissionKey | readonly PermissionKey[];
    badge?: string;
    badgeVariant?: "offline" | "cloud" | "kiosk";
  }

  interface MenuGroup {
    title: string;
    type: "offline" | "online" | "first";
    typeLabel: string;
    items: MenuItem[];
  }

  const menuGroups: MenuGroup[] = [
    {
      title: "",
      type: "first",
      typeLabel: "",
      items: [
        {
          name: "Dashboard Utama",
          href: "/store",
          permission: "dashboard:view",
          icon: LayoutDashboard
        },
        {
          name: "Audit & Selisih",
          href: "/store/audit",
          permission: ["reports:view", "reports:inventory:view", "reports:financial:view"] as const,
          icon: ShieldAlert,
          badgeVariant: "cloud"
        },
      ]
    },
    {
      title: "OPERASIONAL",
      type: "offline",
      typeLabel: "OFFLINE-FIRST",
      items: [
        {
          name: "Terminal Kasir",
          href: "/store/pos",
          permission: ["pos:access", "pos:checkout", "pos:shift:open", "pos:shift:close"] as const,
          icon: Monitor,
          badge: "POS",
          badgeVariant: "kiosk"
        },
        {
          name: "Riwayat Penjualan",
          href: "/store/penjualan",
          permission: ["sales:read", "sales:refund", "sales:void"] as const,
          icon: Receipt
        },
        {
          name: "Pelayanan & Resep",
          href: "/store/pelayanan",
          permission: ["prescription:read", "prescription:create", "prescription:verify", "prescription:compound"] as const,
          icon: FileText
        },
        {
          name: "Stok Obat Depo",
          href: "/store/stok",
          permission: ["inventory:read", "inventory:opname", "inventory:adjust", "inventory:fefo"] as const,
          icon: Package
        }
      ]
    },
    {
      title: "LOGISTIK",
      type: "online",
      typeLabel: "ONLINE ERP",
      items: [
        {
          name: "Pembelian & PBF",
          href: "/store/pembelian",
          permission: ["purchase:read", "purchase:order:create", "purchase:invoice:receive"] as const,
          icon: ShoppingBag
        },
        {
          name: "Mutasi Antar Cabang",
          href: "/store/pengiriman",
          permission: ["inventory:transfer", "inventory:fefo"] as const,
          icon: ArrowLeftRight
        },
        {
          name: "Retur Barang",
          href: "/store/retur",
          permission: ["returns:read", "returns:customer:process", "returns:supplier:process"] as const,
          icon: RotateCcw
        },
        {
          name: "Distributor / PBF",
          href: "/store/supplier",
          permission: "supplier:manage",
          icon: Building2
        }
      ]
    },
    {
      title: "MANAJEMEN",
      type: "online",
      typeLabel: "BACK-OFFICE",
      items: [
        {
          name: "Pelanggan & Piutang",
          href: "/store/pelanggan",
          permission: ["customer:read", "customer:manage", "finance:receivable:collect"] as const,
          icon: Users
        },
        {
          name: "Keuangan & Kas",
          href: "/store/keuangan",
          permission: ["finance:read", "finance:cashflow:manage", "finance:debt:pay"] as const,
          icon: CircleRupiahSign
        },
        {
          name: "Laporan & SIPNAP",
          href: "/store/laporan",
          permission: ["reports:view", "reports:sales:view", "reports:inventory:view", "reports:financial:view", "reports:sipnap:export"] as const,
          icon: BarChart3
        },
        {
          name: "Pengaturan",
          href: "/store/pengaturan",
          permission: "settings:view",
          icon: Settings
        }
      ]
    }
  ];

  let userRole = $derived(
    (authStore.user?.role === "INVENTORY_STAFF"
      ? "INVENTORY"
      : authStore.user?.role || "GUEST") as CoreUserRole
  );

  let activeMenuGroups = $derived(
    filterNavigationGroups(userRole, menuGroups, authStore.activeCustomPermissions)
  );
  let totalActiveMenuItems = $derived(
    activeMenuGroups.reduce((acc, g) => acc + g.items.length, 0)
  );

  function isActive(href: string) {
    if (href === "/store") return $page.url.pathname === "/store";
    return ($page.url.pathname === href || $page.url.pathname.startsWith(href + "/")) && href !== "/store";
  }
</script>

<!-- BACKDROP FOR MOBILE -->
{#if isMobileOpen}
  <div
    class="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-40 lg:hidden"
    onclick={() => (isMobileOpen = false)}
    role="presentation"
  ></div>
{/if}

<!-- SIDEBAR ASIDE -->
<aside
  class="fixed {authStore.getSupportMode() ? 'top-8' : 'top-0'} bottom-0 left-0 z-50 w-64 bg-gradient-to-b from-[#023075] via-[#2b5394] from-60% to-[#3f639b] text-white flex flex-col justify-between shadow-2xl transition-all duration-300 ease-in-out {isDesktopOpen ? 'lg:translate-x-0' : 'lg:-translate-x-full'} {isMobileOpen ? 'translate-x-0' : '-translate-x-full'}"
>
  <!-- TOP: BRAND LOGO CONTAINER -->
  <div class="flex flex-col items-center flex-shrink-0">
    <!-- Brand Logo in curved white container matching mockup -->
    <div class="w-full flex items-center justify-center relative">
      <img
        src="/img/backdrop-logo.png"
        alt="Backdrop Logo"
        class="w-full h-full"
      />
      <img
        src={tenantStore.current.logoUrl || "/img/brand.png"}
        alt={tenantStore.current.name || "Hafidz Farma Apotek"}
        class="absolute h-32 w-auto object-contain max-w-[200px]"
        onerror={(e) => {
          const img = e.currentTarget as HTMLImageElement;
          if (!img.dataset.fallbackApplied) {
            img.dataset.fallbackApplied = "1";
            img.src = "/img/brand.png";
          }
        }}
      />
      <!-- Close button on mobile -->
      <button
        onclick={() => (isMobileOpen = false)}
        class="absolute top-2 right-2 text-slate-400 hover:text-slate-600 lg:hidden"
        aria-label="Tutup Menu"
      >
        <X class="w-5 h-5" />
      </button>
    </div>
  </div>

  <!-- MIDDLE: VERTICAL MENU ITEMS GROUPED -->
  <nav class="flex-1 px-3 py-3 overflow-y-auto space-y-4 no-scrollbar">
    {#if authStore.user?.role === "GUEST" && totalActiveMenuItems <= 1}
      <div class="px-2 py-3 space-y-3">
        <a
          href="/store/pengaturan?tab=profil"
          onclick={() => (isMobileOpen = false)}
          class="flex items-center gap-3 px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#df1c2d] to-[#073e92] text-white text-xs font-bold shadow-md cursor-pointer"
        >
          <User class="w-4 h-4" />
          <span>Profil & Akun Saya</span>
        </a>
      </div>
    {:else}
      {#each activeMenuGroups as group}
        <div class="space-y-1">
          <!-- GROUP SECTION HEADER -->
          <div class="flex items-center justify-between px-3 pt-2 pb-1 text-[10px] font-bold uppercase tracking-wider text-slate-300/80">
            {#if group.type !== "first"}
            <span class="flex items-center gap-1.5">
              {#if group.type === "offline"}
                <span class="w-1.5 h-1.5 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.8)]"></span>
              {:else}
                <span class="w-1.5 h-1.5 rounded-full bg-sky-300"></span>
              {/if}
              {group.title}
            </span>
            <span class="text-[9px] px-1.5 py-0.5 rounded font-medium tracking-normal {group.type === 'offline' ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/30' : 'bg-white/10 text-slate-300'}">
              {group.typeLabel}
            </span>
            {/if}
          </div>

          <!-- MENU ITEMS IN GROUP -->
          {#each group.items as item}
            {@const active = isActive(item.href)}
            {@const offlineEval = evaluateOfflineRouteAccess(item.href, networkStore.effectiveOnline)}
            {@const isOfflineLocked = !offlineEval.allowed}
            {#if isOfflineLocked}
              <button
                type="button"
                onclick={() => {
                  isMobileOpen = false;
                  alertStore.toast({
                    title: "Butuh Koneksi Internet",
                    message: `Menu "${item.name}" dinonaktifkan sementara karena perangkat sedang offline.`,
                    type: "warning",
                    duration: 3000
                  });
                }}
                title={`${item.name} membutuhkan koneksi internet`}
                class="w-full flex items-center justify-between px-4 py-1.5 rounded-xl text-xs font-semibold tracking-wide transition-all duration-150 text-slate-300/50 hover:bg-white/[0.06] cursor-not-allowed"
              >
                <div class="flex items-center gap-3 min-w-0">
                  <item.icon class="w-4 h-4 flex-shrink-0 text-slate-400/60" />
                  <span class="truncate">{item.name}</span>
                </div>
                <span class="ml-2 inline-flex items-center gap-1 text-[9px] px-1.5 py-0.5 rounded-full text-amber-200 font-bold shrink-0">
                  <Lock class="w-2.5 h-2.5" />
                </span>
              </button>
            {:else}
              <a
                href={item.href}
                onclick={() => (isMobileOpen = false)}
                class="flex items-center justify-between px-3.5 py-2.2 rounded-xl text-xs font-semibold tracking-wide transition-all duration-150 {active
                  ? 'bg-gradient-to-r from-[#df1c2d] from-60% to-[#073e92] text-white px-4 py-2 rounded-lg shadow-md'
                  : 'text-slate-200/90 hover:bg-white/10 hover:text-white px-4 py-1'}"
              >
                <div class="flex items-center gap-3 min-w-0">
                  <item.icon class="w-4 h-4 flex-shrink-0 {active ? 'text-white' : 'text-slate-300'}" />
                  <span class="truncate">{item.name}</span>
                </div>
                {#if item.badge}
                  <span class="ml-2 text-[9px] px-1.5 py-0.5 rounded-full uppercase font-bold tracking-wider {item.badgeVariant === 'kiosk' ? 'bg-amber-400 text-slate-900 shadow-sm' : 'bg-white/20 text-white'}">
                    {item.badge}
                  </span>
                {/if}
              </a>
            {/if}
          {/each}
        </div>
      {/each}
    {/if}
  </nav>

  <!-- BOTTOM: SYSTEM STATUS PILL -->
  <div class="px-3 py-2.5 border-t border-white/10 bg-black/10 flex-shrink-0">
    <div class="flex items-center justify-between text-[11px] text-slate-300 px-2 py-1">
      <div class="flex items-center gap-2">
        <span class="w-2 h-2 rounded-full {networkStore.effectiveOnline ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'}"></span>
        <span class="font-medium text-slate-200">
          {networkStore.effectiveOnline ? "Online • Sync" : "Mode Offline"}
        </span>
      </div>
      {#if networkStore.pendingCount > 0}
        <span class="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-amber-400 text-slate-900">
          {networkStore.pendingCount} antre
        </span>
      {:else}
        <span class="text-[10px] text-slate-400">Multi-Cabang</span>
      {/if}
    </div>
  </div>
</aside>
