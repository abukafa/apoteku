<script lang="ts">
  import { formatRupiah } from "@apoteku/core";
  import type { ConsoleOverviewKpis, ConsoleSystemHealth } from "../types";

  interface Props {
    kpis: ConsoleOverviewKpis;
    systemHealth: ConsoleSystemHealth;
    isSuperAdmin: boolean;
  }

  let { kpis, systemHealth, isSuperAdmin }: Props = $props();
</script>

<div class="grid grid-cols-2 xl:grid-cols-4 gap-2.5 sm:gap-4">
  <!-- CARD 1: TOTAL TENANT -->
  <div class="bg-white rounded-xl border border-slate-200/90 p-3 sm:p-4 shadow-sm flex flex-col justify-between min-w-0">
    <div class="flex items-center justify-between text-[11px] sm:text-xs font-semibold text-slate-600 gap-1">
      <span class="truncate">
        <span class="sm:hidden">Tenant</span>
        <span class="hidden sm:inline">{isSuperAdmin ? "Total Tenant" : "Status Tenant Anda"}</span>
      </span>
      <span class="hidden sm:inline text-slate-400">→</span>
    </div>
    <div class="mt-1.5 sm:mt-2">
      <div class="text-lg sm:text-2xl font-bold text-slate-900 tracking-tight truncate">
        {kpis.activeTenants} <span class="text-xs sm:text-xl font-bold"><span class="hidden sm:inline">Apotek </span>Aktif</span>
      </div>
      <div class="text-[10px] sm:text-xs font-medium text-emerald-600 mt-0.5 truncate">
        +{kpis.newThisWeek} <span class="hidden sm:inline">minggu ini</span><span class="sm:hidden">baru</span>
      </div>
    </div>
    <div class="mt-2.5 sm:mt-3">
      <div class="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
        <div
          class="h-full rounded-full bg-emerald-500 transition-all"
          style="width: {kpis.totalTenants > 0 ? Math.round((kpis.activeTenants / kpis.totalTenants) * 100) : 100}%"
        ></div>
      </div>
      <p class="text-[10px] sm:text-[11px] text-slate-500 mt-1.5 truncate">
        {kpis.totalTenants} <span class="sm:hidden">Total</span><span class="hidden sm:inline">Subdomain Terdaftar</span>
      </p>
    </div>
  </div>

  <!-- CARD 2: MRR -->
  <div class="bg-white rounded-xl border border-slate-200/90 p-3 sm:p-4 shadow-sm flex flex-col justify-between min-w-0">
    <div class="flex items-center justify-between text-[11px] sm:text-xs font-semibold text-slate-600 gap-1">
      <span class="truncate">
        <span class="sm:hidden">{isSuperAdmin ? "MRR" : "Langganan"}</span>
        <span class="hidden sm:inline">{isSuperAdmin ? "Monthly Recurring Revenue" : "Komitmen Langganan"}</span>
      </span>
      <span class="hidden sm:inline text-slate-400">→</span>
    </div>
    <div class="mt-1.5 sm:mt-2">
      <div class="text-base sm:text-2xl font-bold text-slate-900 tracking-tight truncate">
        {formatRupiah(kpis.mrr)}
      </div>
      <div class="text-[10px] sm:text-xs text-slate-500 mt-0.5 truncate">Midtrans/Xendit</div>
    </div>
    <div class="mt-2.5 sm:mt-3">
      <div class="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
        <div
          class="h-full rounded-full bg-indigo-600 transition-all"
          style="width: {Math.min(100, kpis.paidRatioPercent)}%"
        ></div>
      </div>
      <p class="text-[10px] sm:text-[11px] text-slate-500 mt-1.5 truncate">
        <span class="sm:hidden">{kpis.paidRatioPercent}% Lunas</span>
        <span class="hidden sm:inline">Target {kpis.paidRatioPercent}% Lunas</span>
      </p>
    </div>
  </div>

  <!-- CARD 3: SESI KASIR AKTIF -->
  <div class="bg-white rounded-xl border border-slate-200/90 p-3 sm:p-4 shadow-sm flex flex-col justify-between min-w-0">
    <div class="flex items-center justify-between text-[11px] sm:text-xs font-semibold text-slate-600 gap-1">
      <span class="truncate">
        <span class="sm:hidden">Kasir POS</span>
        <span class="hidden sm:inline">Sesi Kasir Aktif (POS)</span>
      </span>
      <span class="hidden sm:inline text-slate-400">→</span>
    </div>
    <div class="mt-1.5 sm:mt-2">
      <div class="text-lg sm:text-2xl font-bold text-slate-900 tracking-tight truncate">
        {kpis.activeCashierSessions} <span class="text-xs sm:text-xl font-bold"><span class="hidden sm:inline">Kasir </span>Online</span>
      </div>
      <div class="text-[10px] sm:text-xs text-slate-500 mt-0.5 truncate">
        <span class="sm:hidden">Queue: {kpis.syncQueuePending}</span>
        <span class="hidden sm:inline">Sync queue: {kpis.syncQueuePending} pending</span>
      </div>
    </div>
    <div class="mt-2.5 sm:mt-3">
      <div class="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
        <div class="h-full rounded-full bg-cyan-500 w-full"></div>
      </div>
      <p class="text-[10px] sm:text-[11px] text-slate-500 mt-1.5 truncate">
        <span class="sm:hidden">Sync: Normal</span>
        <span class="hidden sm:inline">Offline Cache Sync: Normal</span>
      </p>
    </div>
  </div>

  <!-- CARD 4: VPS HEALTH STATUS -->
  <div class="bg-white rounded-xl border border-slate-200/90 p-3 sm:p-4 shadow-sm flex flex-col justify-between min-w-0">
    <div class="flex items-center justify-between text-[11px] sm:text-xs font-semibold text-slate-600 gap-1">
      <span class="truncate">
        <span class="sm:hidden">VPS Health</span>
        <span class="hidden sm:inline">VPS Health Status</span>
      </span>
      <span class="w-2 h-2 rounded-full shrink-0 {systemHealth.dbConnected ? 'bg-emerald-500' : 'bg-rose-500'}"></span>
    </div>
    <div class="mt-1.5 sm:mt-2">
      <div class="text-base sm:text-xl font-bold text-slate-900 tracking-tight truncate">
        {systemHealth.status}
      </div>
    </div>
    <div class="mt-2.5 sm:mt-3">
      <div class="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
        <div
          class="h-full rounded-full bg-emerald-500 transition-all"
          style="width: {systemHealth.ramPercent}%"
        ></div>
      </div>
      <p class="text-[10px] sm:text-[11px] text-slate-500 mt-1.5 truncate">
        <span class="sm:hidden">RAM {systemHealth.ramPercent}% • CPU {systemHealth.cpuPercent}%</span>
        <span class="hidden sm:inline">
          RAM {systemHealth.ramUsedGb} / {systemHealth.ramTotalGb} GB ({systemHealth.ramPercent}%) • CPU {systemHealth.cpuPercent}% • Disk {systemHealth.diskPercent}%
        </span>
      </p>
    </div>
  </div>
</div>
