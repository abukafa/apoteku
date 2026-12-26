<script lang="ts">
  import { onDestroy, onMount } from "svelte";
  import { page } from "$app/stores";
  import { ConsoleController } from "./consoleController.svelte";
  import ConsoleKpiGrid from "./components/ConsoleKpiGrid.svelte";
  import DashboardTenantSummary from "./components/DashboardTenantSummary.svelte";
  import SystemHealthPanel from "./components/SystemHealthPanel.svelte";
  import ModalMaintenanceScheduler from "./modals/ModalMaintenanceScheduler.svelte";

  const ctrl = new ConsoleController();

  onMount(() => {
    void ctrl.init();
    if ($page.url.searchParams.get("maintenance") === "1" && ctrl.isSuperAdmin) {
      ctrl.showMaintenanceModal = true;
    }
  });

  onDestroy(() => {
    ctrl.destroy();
  });
</script>

<div class="space-y-5">
  <!-- MINI STATUS CARD -->
  <div class="bg-white rounded-xl border border-slate-200/90 px-3 sm:px-4 py-2 sm:py-2.5 shadow-sm flex flex-wrap items-center justify-between gap-2 sm:gap-3 text-[11px] sm:text-xs text-slate-600">
    <div class="flex flex-wrap items-center gap-2 sm:gap-3">
      <span class="inline-flex items-center gap-1.5">
        <span class="w-2 h-2 rounded-full bg-emerald-500"></span>
        API: <strong class="text-emerald-600 font-semibold">{ctrl.systemHealth.traffic.uptimePercent}%</strong>
      </span>
      <span class="text-slate-300">•</span>
      <span class="inline-flex items-center gap-1.5">
        <span class="w-2 h-2 rounded-full {ctrl.systemHealth.dbConnected ? 'bg-emerald-500' : 'bg-rose-500'}"></span>
        DB: <strong class={ctrl.systemHealth.dbConnected ? "text-cyan-600 font-semibold" : "text-rose-600 font-semibold"}>
          {ctrl.systemHealth.dbConnected ? "OK" : "Off"}
        </strong>
      </span>
      <span class="hidden sm:inline text-slate-300">•</span>
      <span class="hidden sm:inline">CPU: <strong class="text-slate-900 font-semibold">{ctrl.systemHealth.cpuPercent}%</strong></span>
      <span class="hidden sm:inline text-slate-300">•</span>
      <span class="hidden sm:inline">Disk: <strong class="text-slate-900 font-semibold">{ctrl.systemHealth.diskPercent}%</strong></span>
    </div>
    <span class="text-[10px] sm:text-[11px] text-slate-400 truncate max-w-[140px] sm:max-w-none">
      {ctrl.systemHealth.status}
    </span>
  </div>

  <!-- HEADER -->
  <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 sm:gap-4">
    <div class="min-w-0">
      <h1 class="text-lg sm:text-2xl font-bold text-slate-900 tracking-tight truncate">
        <span class="sm:hidden">Console Apoteku</span>
        <span class="hidden sm:inline">Console Platform Apoteku.id</span>
      </h1>
      <p class="text-[11px] sm:text-sm text-slate-500 mt-0.5 line-clamp-1 sm:line-clamp-none">
        {ctrl.isSuperAdmin
          ? "Kendali Multi-Tenant, Billing & Server Maintenance"
          : "Ringkasan Tenant, Cabang & Langganan Apotek Anda"}
      </p>
    </div>

    {#if ctrl.isSuperAdmin}
      <div class="flex flex-wrap items-center gap-2 shrink-0">
        <button
          type="button"
          onclick={() => (ctrl.showMaintenanceModal = true)}
          class="px-3 sm:px-3.5 py-1.5 sm:py-2 rounded-lg text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 shadow-sm transition-colors"
        >
          🔧 <span class="sm:hidden">Maintenance</span><span class="hidden sm:inline">Atur Maintenance</span>
        </button>
      </div>
    {/if}
  </div>

  <!-- TOP 4 METRIC CARDS -->
  <ConsoleKpiGrid
    kpis={ctrl.kpis}
    systemHealth={ctrl.systemHealth}
    isSuperAdmin={ctrl.isSuperAdmin}
  />

  <!-- MAIN TWO-COLUMN SECTION (70% LEFT SUMMARY / 30% RIGHT SYSTEM HEALTH) -->
  <div class="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
    <div class={ctrl.isSuperAdmin ? "xl:col-span-8" : "xl:col-span-12"}>
      <DashboardTenantSummary
        tenants={ctrl.tenants}
        total={ctrl.totalTenantsCount}
        isSuperAdmin={ctrl.isSuperAdmin}
      />
    </div>

    {#if ctrl.isSuperAdmin}
      <div class="xl:col-span-4">
        <SystemHealthPanel
          systemHealth={ctrl.systemHealth}
          quickActionBusy={ctrl.quickActionBusy}
          onToggleMaintenance={() => ctrl.toggleMaintenanceQuick()}
          onQuickAction={(act) => ctrl.runQuickAction(act)}
        />
      </div>
    {/if}
  </div>
</div>

<ModalMaintenanceScheduler
  open={ctrl.showMaintenanceModal}
  maintenance={ctrl.systemHealth.maintenance}
  onClose={() => (ctrl.showMaintenanceModal = false)}
  onUpdated={(next) => {
    ctrl.systemHealth.maintenance = next;
  }}
/>
