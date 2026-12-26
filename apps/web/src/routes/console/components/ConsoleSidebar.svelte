<script lang="ts">
  import { page } from "$app/stores";
  import { goto } from "$app/navigation";
  import {
    LayoutDashboard,
    Building2,
    UserPlus,
    CreditCard,
    GitBranch,
    Activity,
    ScrollText,
    Wrench,
    Eye,
    Users,
    Settings
  } from "lucide-svelte";

  interface Props {
    totalTenants: number;
    isSuperAdmin: boolean;
    isMobileOpen: boolean;
    isDesktopOpen: boolean;
    onCloseMobile: () => void;
  }

  let {
    totalTenants,
    isSuperAdmin,
    isMobileOpen,
    isDesktopOpen,
    onCloseMobile
  }: Props = $props();

  const currentPath = $derived($page.url.pathname);

  const platformMenu = $derived([
    { id: "overview", href: "/console", label: "Dashboard", sub: "Overview", badge: null, icon: LayoutDashboard },
    { id: "tenants", href: "/console/tenants", label: "Management Tenant", sub: `${totalTenants} Apotek`, badge: totalTenants, icon: Building2 },
    { id: "onboarding", href: "/console/onboarding", label: "Onboarding", sub: "Tenant Accounts", badge: null, icon: UserPlus },
    { id: "billing", href: "/console/billing", label: "Billing & Subscriptions", sub: "Midtrans/Xendit", badge: null, icon: CreditCard },
    { id: "branches", href: "/console/branches", label: "Cabang & Kuota", sub: "Branch Limits", badge: null, icon: GitBranch }
  ]);

  const systemMenu = [
    { id: "health", href: "/console/system/health", label: "Server Health & VPS Status", sub: "CPU, RAM, Disk", icon: Activity },
    { id: "logs", href: "/console/system/logs", label: "Traffic & API Request Logs", sub: "Live HTTP & Audit", icon: ScrollText },
    { id: "maintenance", href: "/console/system/maintenance", label: "Maintenance Mode", sub: "Toggle / Backup", icon: Wrench },
    { id: "impersonation", href: "/console/system/impersonation", label: "Support & Impersonation", sub: "Masuk ke Store", icon: Eye }
  ];

  const settingsMenu = [
    { id: "rbac", href: "/console/settings/rbac", label: "Tim & RBAC", sub: "Hak Akses", icon: Users },
    { id: "config", href: "/console/settings/config", label: "Platform Config", sub: "Global SaaS", icon: Settings }
  ];

  function isActive(id: string): boolean {
    if (id === "overview") return currentPath === "/console";
    if (id === "tenants") return currentPath.startsWith("/console/tenants");
    if (id === "onboarding") return currentPath.startsWith("/console/onboarding");
    if (id === "billing") return currentPath.startsWith("/console/billing");
    if (id === "branches") return currentPath.startsWith("/console/branches");
    if (id === "health") return currentPath.startsWith("/console/system/health");
    if (id === "logs") return currentPath.startsWith("/console/system/logs");
    if (id === "maintenance") return currentPath.startsWith("/console/system/maintenance");
    if (id === "impersonation") return currentPath.startsWith("/console/system/impersonation");
    if (id === "rbac") return currentPath.startsWith("/console/settings/rbac");
    if (id === "config") return currentPath.startsWith("/console/settings/config");
    return false;
  }

  function handleNav(href: string) {
    onCloseMobile();
    goto(href);
  }
</script>

{#if isMobileOpen}
  <button
    type="button"
    class="fixed inset-0 bg-slate-950/60 z-40 lg:hidden"
    onclick={onCloseMobile}
    aria-label="Tutup Menu"
  ></button>
{/if}

<aside
  class="fixed inset-y-0 left-0 z-50 w-[260px] bg-[#161B2E] border-r border-slate-800/70 text-slate-300 flex flex-col justify-between transition-transform duration-200 {isMobileOpen
    ? 'translate-x-0'
    : isDesktopOpen
      ? '-translate-x-full lg:translate-x-0'
      : '-translate-x-full'}"
>
  <!-- BRAND HEADER IN SIDEBAR -->
  <div class="h-16 px-4 border-b border-slate-800/70 flex items-center gap-3 shrink-0">
    <a href="/console" class="flex items-center gap-2.5 min-w-0">
      <div class="w-9 h-9 rounded-xl bg-white/95 p-1 flex items-center justify-center shrink-0 shadow-sm">
        <img src="/img/apoteku-logo.png" alt="Apoteku" class="w-full h-full object-contain" />
      </div>
      <div class="leading-tight min-w-0">
        <div class="flex items-center gap-1.5">
          <span class="font-bold tracking-tight text-white text-sm">APOTEKU.ID</span>
        </div>
        <p class="text-[11px] text-slate-400 truncate">Platform Management</p>
      </div>
    </a>
  </div>

  <!-- NAVIGATION (NO VISIBLE SCROLLBAR) -->
  <div class="flex-1 p-3.5 space-y-5 overflow-y-auto [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden">
    <!-- SECTION 1: PLATFORM & TENANTS -->
    <div>
      <p class="px-2.5 text-[10px] font-bold uppercase tracking-wider text-slate-400/80 mb-2">
        PLATFORM & TENANTS
      </p>
      <nav class="space-y-1">
        {#each platformMenu as item}
          {@const active = isActive(item.id)}
          {@const Icon = item.icon}
          <button
            type="button"
            onclick={() => handleNav(item.href)}
            class="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-left text-xs transition-colors {active
              ? 'bg-[#4F46E5]/30 text-white border border-indigo-400/35'
              : 'text-slate-300 hover:bg-white/5 hover:text-white border border-transparent'}"
          >
            <div class="flex items-center gap-2.5 min-w-0">
              <Icon class="w-4 h-4 shrink-0 {active ? 'text-indigo-300' : 'text-slate-400'}" />
              <div class="min-w-0">
                <div class="font-medium truncate">{item.label}</div>
                {#if item.sub}
                  <div class="text-[10px] text-slate-400 truncate">{item.sub}</div>
                {/if}
              </div>
            </div>
            {#if item.badge !== null}
              <span class="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-indigo-500/25 text-indigo-200 border border-indigo-400/30 shrink-0">
                {item.badge}
              </span>
            {/if}
          </button>
        {/each}
      </nav>
    </div>

    <!-- SECTION 2: SYSTEM & MAINTENANCE (SUPERADMIN ONLY) -->
    {#if isSuperAdmin}
      <div>
        <p class="px-2.5 text-[10px] font-bold uppercase tracking-wider text-slate-400/80 mb-2">
          SYSTEM MAINTENANCE
        </p>
        <nav class="space-y-1">
          {#each systemMenu as item}
            {@const active = isActive(item.id)}
            {@const Icon = item.icon}
            <button
              type="button"
              onclick={() => handleNav(item.href)}
              class="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-left text-xs transition-colors {active
                ? 'bg-[#4F46E5]/30 text-white border border-indigo-400/35'
                : 'text-slate-300 hover:bg-white/5 hover:text-white border border-transparent'}"
            >
              <Icon class="w-4 h-4 shrink-0 {active ? 'text-indigo-300' : 'text-slate-400'}" />
              <div class="min-w-0">
                <div class="font-medium truncate">{item.label}</div>
                {#if item.sub}
                  <div class="text-[10px] text-slate-400 truncate">{item.sub}</div>
                {/if}
              </div>
            </button>
          {/each}
        </nav>
      </div>

      <!-- SECTION 3: SETTINGS -->
      <div>
        <p class="px-2.5 text-[10px] font-bold uppercase tracking-wider text-slate-400/80 mb-2">
          SETTINGS
        </p>
        <nav class="space-y-1">
          {#each settingsMenu as item}
            {@const active = isActive(item.id)}
            {@const Icon = item.icon}
            <button
              type="button"
              onclick={() => handleNav(item.href)}
              class="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-left text-xs transition-colors {active
                ? 'bg-[#4F46E5]/30 text-white border border-indigo-400/35'
                : 'text-slate-300 hover:bg-white/5 hover:text-white border border-transparent'}"
            >
              <Icon class="w-4 h-4 shrink-0 {active ? 'text-indigo-300' : 'text-slate-400'}" />
              <div class="min-w-0">
                <div class="font-medium truncate">{item.label}</div>
                {#if item.sub}
                  <div class="text-[10px] text-slate-400 truncate">{item.sub}</div>
                {/if}
              </div>
            </button>
          {/each}
        </nav>
      </div>
    {/if}
  </div>

  <!-- SIDEBAR FOOTER -->
  <div class="px-4 py-3 border-t border-slate-800/70 text-[11px] text-slate-400 shrink-0">
    v2.4.1-stable • VPS Node 01
  </div>
</aside>
