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

<div class="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
  <!-- CARD 1: TOTAL TENANT -->
  <div class="bg-white rounded-xl border border-slate-200/90 p-4 shadow-sm flex flex-col justify-between">
    <div class="flex items-center justify-between text-xs font-semibold text-slate-600">
      <span>{isSuperAdmin ? "Total Tenant" : "Status Tenant Anda"}</span>
      <span class="text-slate-400">→</span>
    </div>
    <div class="mt-2">
      <div class="text-2xl font-bold text-slate-900 tracking-tight">
        {kpis.activeTenants} Apotek Aktif
      </div>
      <div class="text-xs font-medium text-emerald-600 mt-0.5">
        +{kpis.newThisWeek} minggu ini
      </div>
    </div>
    <div class="mt-3">
      <div class="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
        <div
          class="h-full rounded-full bg-emerald-500 transition-all"
          style="width: {kpis.totalTenants > 0 ? Math.round((kpis.activeTenants / kpis.totalTenants) * 100) : 100}%"
        ></div>
      </div>
      <p class="text-[11px] text-slate-500 mt-1.5">{kpis.totalTenants} Subdomain Terdaftar</p>
    </div>
  </div>

  <!-- CARD 2: MRR -->
  <div class="bg-white rounded-xl border border-slate-200/90 p-4 shadow-sm flex flex-col justify-between">
    <div class="flex items-center justify-between text-xs font-semibold text-slate-600">
      <span>{isSuperAdmin ? "Monthly Recurring Revenue" : "Komitmen Langganan"}</span>
      <span class="text-slate-400">→</span>
    </div>
    <div class="mt-2">
      <div class="text-2xl font-bold text-slate-900 tracking-tight">
        {formatRupiah(kpis.mrr)}
      </div>
      <div class="text-xs text-slate-500 mt-0.5">Midtrans/Xendit</div>
    </div>
    <div class="mt-3">
      <div class="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
        <div
          class="h-full rounded-full bg-indigo-600 transition-all"
          style="width: {Math.min(100, kpis.paidRatioPercent)}%"
        ></div>
      </div>
      <p class="text-[11px] text-slate-500 mt-1.5">Target {kpis.paidRatioPercent}% Lunas</p>
    </div>
  </div>

  <!-- CARD 3: SESI KASIR AKTIF -->
  <div class="bg-white rounded-xl border border-slate-200/90 p-4 shadow-sm flex flex-col justify-between">
    <div class="flex items-center justify-between text-xs font-semibold text-slate-600">
      <span>Sesi Kasir Aktif (POS)</span>
      <span class="text-slate-400">→</span>
    </div>
    <div class="mt-2">
      <div class="text-2xl font-bold text-slate-900 tracking-tight">
        {kpis.activeCashierSessions} Kasir Online
      </div>
      <div class="text-xs text-slate-500 mt-0.5">Sync queue: {kpis.syncQueuePending} pending</div>
    </div>
    <div class="mt-3">
      <div class="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
        <div class="h-full rounded-full bg-cyan-500 w-full"></div>
      </div>
      <p class="text-[11px] text-slate-500 mt-1.5">Offline Cache Sync: Normal</p>
    </div>
  </div>

  <!-- CARD 4: VPS HEALTH STATUS -->
  <div class="bg-white rounded-xl border border-slate-200/90 p-4 shadow-sm flex flex-col justify-between">
    <div class="flex items-center justify-between text-xs font-semibold text-slate-600">
      <span>VPS Health Status</span>
      <span class="w-2 h-2 rounded-full {systemHealth.dbConnected ? 'bg-emerald-500' : 'bg-rose-500'}"></span>
    </div>
    <div class="mt-2">
      <div class="text-xl font-bold text-slate-900 tracking-tight truncate">
        {systemHealth.status}
      </div>
    </div>
    <div class="mt-3">
      <div class="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
        <div
          class="h-full rounded-full bg-emerald-500 transition-all"
          style="width: {systemHealth.ramPercent}%"
        ></div>
      </div>
      <p class="text-[11px] text-slate-500 mt-1.5 truncate">
        RAM {systemHealth.ramUsedGb} / {systemHealth.ramTotalGb} GB ({systemHealth.ramPercent}%) • CPU {systemHealth.cpuPercent}% • Disk {systemHealth.diskPercent}%
      </p>
    </div>
  </div>
</div>
