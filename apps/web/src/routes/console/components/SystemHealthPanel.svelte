<script lang="ts">
  import type { ConsoleSystemHealth } from "../types";

  interface Props {
    systemHealth: ConsoleSystemHealth;
    quickActionBusy: string | null;
    onToggleMaintenance: () => void;
    onQuickAction: (action: "docker-check" | "backup-db" | "clear-cache") => void;
  }

  let { systemHealth, quickActionBusy, onToggleMaintenance, onQuickAction }: Props = $props();

  const chartGeometry = $derived.by(() => {
    const pts = systemHealth.traffic.series || [];
    const width = 300;
    const height = 74;
    if (pts.length < 2) {
      return {
        line: `M 0 ${height - 14} L ${width} ${height - 14}`,
        area: `M 0 ${height} L 0 ${height - 14} L ${width} ${height - 14} L ${width} ${height} Z`
      };
    }

    const maxRps = Math.max(10, ...pts.map((p) => p.rps));
    const coords = pts.map((p, idx) => {
      const x = (idx / (pts.length - 1)) * width;
      const y = height - 8 - (p.rps / maxRps) * (height - 18);
      return { x: Number(x.toFixed(1)), y: Number(y.toFixed(1)) };
    });

    const line = coords.map((c, i) => `${i === 0 ? "M" : "L"} ${c.x} ${c.y}`).join(" ");
    const area = `${line} L ${width} ${height} L 0 ${height} Z`;
    return { line, area };
  });

  function serviceBadgeClass(tone: string): string {
    if (tone === "emerald") return "bg-emerald-50 text-emerald-700 border-emerald-200";
    if (tone === "rose") return "bg-rose-50 text-rose-700 border-rose-200";
    return "bg-amber-50 text-amber-700 border-amber-200";
  }
</script>

<div class="bg-white rounded-xl border border-slate-200/90 shadow-sm p-4 sm:p-5 flex flex-col gap-4">
  <div>
    <h2 class="text-sm sm:text-base font-bold text-slate-900">
      System Health & Maintenance Panel
    </h2>
    <div class="mt-2 flex items-baseline justify-between">
      <span class="text-xs font-semibold text-slate-700">Server Traffic (Live)</span>
      <span class="text-[11px] text-slate-500">
        {systemHealth.traffic.reqPerSec} req/sec, avg response {systemHealth.traffic.avgResponseMs}ms
      </span>
    </div>

    <!-- MINI SVG AREA CHART -->
    <div class="mt-2 rounded-lg bg-slate-50/70 border border-slate-100 p-2 overflow-hidden">
      <svg viewBox="0 0 300 74" class="w-full h-16 overflow-visible">
        <defs>
          <linearGradient id="consoleTrafficGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#6366F1" stop-opacity="0.35" />
            <stop offset="100%" stop-color="#6366F1" stop-opacity="0.02" />
          </linearGradient>
        </defs>
        <path d={chartGeometry.area} fill="url(#consoleTrafficGrad)" />
        <path d={chartGeometry.line} fill="none" stroke="#4F46E5" stroke-width="2" stroke-linecap="round" />
      </svg>
    </div>
  </div>

  <!-- SERVICE STATUS LIST -->
  <div class="space-y-2.5">
    {#each systemHealth.services as svc (svc.key)}
      <div class="flex items-center justify-between text-xs">
        <span class="text-slate-700 font-medium">{svc.label}</span>
        <span class="px-2 py-0.5 rounded-md text-[11px] font-semibold border {serviceBadgeClass(svc.tone)}">
          {svc.statusText}
        </span>
      </div>
    {/each}
  </div>

  <!-- MAINTENANCE MODE SCHEDULER -->
  <div class="rounded-xl bg-slate-50 border border-slate-200/80 p-3.5">
    <p class="text-xs font-bold text-slate-800">Maintenance Mode Scheduler</p>
    <div class="mt-2 flex items-center justify-between gap-3">
      <div>
        <p class="text-xs font-semibold text-slate-900">Aktifkan Mode Maintenance</p>
        <p class="text-[11px] text-slate-500">
          Status: {systemHealth.maintenance.maintenanceMode ? "ON (Maintenance)" : "OFF (Normal)"}
        </p>
        <p class="text-[11px] text-slate-400">
          Next schedule: {systemHealth.maintenance.maintenanceScheduledAt
            ? new Date(systemHealth.maintenance.maintenanceScheduledAt).toLocaleString("id-ID")
            : "Tidak ada jadwal"}
        </p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={systemHealth.maintenance.maintenanceMode}
        aria-label="Toggle Mode Maintenance"
        onclick={onToggleMaintenance}
        class="relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 {systemHealth.maintenance.maintenanceMode
          ? 'bg-amber-500'
          : 'bg-slate-300'}"
      >
        <span
          class="pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 {systemHealth.maintenance.maintenanceMode
            ? 'translate-x-5'
            : 'translate-x-0'}"
        ></span>
      </button>
    </div>
  </div>

  <!-- QUICK ACTIONS FOOTER -->
  <div>
    <p class="text-xs font-bold text-slate-800 mb-2">Quick Actions</p>
    <div class="flex flex-wrap gap-2">
      <button
        type="button"
        disabled={quickActionBusy !== null}
        onclick={() => onQuickAction("docker-check")}
        class="px-2.5 py-1.5 rounded-lg text-[11px] font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 disabled:opacity-50"
      >
        {quickActionBusy === "docker-check" ? "Memeriksa..." : "Cek Docker Containers"}
      </button>
      <button
        type="button"
        disabled={quickActionBusy !== null}
        onclick={() => onQuickAction("backup-db")}
        class="px-2.5 py-1.5 rounded-lg text-[11px] font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 disabled:opacity-50"
      >
        {quickActionBusy === "backup-db" ? "Memproses..." : "Backup DB Sekarang"}
      </button>
      <button
        type="button"
        disabled={quickActionBusy !== null}
        onclick={() => onQuickAction("clear-cache")}
        class="px-2.5 py-1.5 rounded-lg text-[11px] font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 disabled:opacity-50"
      >
        {quickActionBusy === "clear-cache" ? "Membersihkan..." : "Clear Cache"}
      </button>
    </div>
  </div>
</div>
