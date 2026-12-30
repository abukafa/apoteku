<script lang="ts">
  import { onDestroy, onMount } from "svelte";
  import { Activity, Cpu, Database, HardDrive, Pause, Play, RefreshCw, Server } from "lucide-svelte";
  import { api } from "$lib/services/api";
  import { alertStore } from "$lib/stores/alertStore.svelte";
  import TaskManagerAreaChart from "../../components/TaskManagerAreaChart.svelte";

  let health = $state<any>(null);
  let isLoading = $state(true);
  let livePolling = $state(true);
  let lastUpdated = $state<string>("-");
  let pollTimer: ReturnType<typeof setInterval> | null = null;

  function formatUptime(seconds: number): string {
    const s = Math.max(0, Math.floor(seconds || 0));
    const d = Math.floor(s / 86400);
    const h = Math.floor((s % 86400) / 3600);
    const m = Math.floor((s % 3600) / 60);
    if (d > 0) return `${d}h ${h}j ${m}m`;
    if (h > 0) return `${h}j ${m}m`;
    return `${m}m ${s % 60}d`;
  }

  async function fetchHealth(silent = false) {
    if (!silent) isLoading = true;
    try {
      const res = await api.console.getSystemHealth();
      if (res?.success && res.data) {
        health = res.data;
        lastUpdated = new Date().toLocaleTimeString("id-ID");
      }
    } catch (err: any) {
      if (!silent) alertStore.danger("Gagal memuat status server", err?.message || "Terjadi kesalahan");
    } finally {
      isLoading = false;
    }
  }

  function startTimer() {
    if (pollTimer) clearInterval(pollTimer);
    if (!livePolling) return;
    pollTimer = setInterval(() => {
      void fetchHealth(true);
    }, 3000);
  }

  function toggleLive() {
    livePolling = !livePolling;
    if (livePolling) {
      void fetchHealth(true);
      startTimer();
    } else if (pollTimer) {
      clearInterval(pollTimer);
      pollTimer = null;
    }
  }

  onMount(async () => {
    await fetchHealth(false);
    startTimer();
  });

  onDestroy(() => {
    if (pollTimer) clearInterval(pollTimer);
  });

  const cpuPoints = $derived(
    (health?.resourceSeries || []).map((p: any) => ({ label: p.label, value: p.cpuPercent }))
  );
  const ramPoints = $derived(
    (health?.resourceSeries || []).map((p: any) => ({ label: p.label, value: p.ramPercent }))
  );
  const rpsPoints = $derived(
    (health?.traffic?.series || []).map((p: any) => ({ label: p.label, value: p.rps }))
  );
  const latencyPoints = $derived(
    (health?.traffic?.series || []).map((p: any) => ({ label: p.label, value: p.avgMs }))
  );
</script>

<div class="space-y-5">
  <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
    <div class="min-w-0">
      <h1 class="text-lg sm:text-2xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
        <Activity class="w-5 h-5 text-indigo-600 shrink-0" />
        <span class="sm:hidden">Server Health</span>
        <span class="hidden sm:inline">Server Health &amp; VPS Status</span>
      </h1>
      <p class="text-[11px] sm:text-sm text-slate-500 mt-0.5 line-clamp-1 sm:line-clamp-none">
        Real-time CPU, RAM, Traffic API &amp; DB ({lastUpdated})
      </p>
    </div>

    <div class="flex items-center gap-2 shrink-0">
      <button
        type="button"
        onclick={toggleLive}
        class="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-lg text-xs font-semibold border shadow-xs {livePolling
          ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'}"
      >
        {#if livePolling}
          <Pause class="w-3.5 h-3.5" />
          <span class="sm:hidden">Live</span>
          <span class="hidden sm:inline">Live (3 dtk)</span>
        {:else}
          <Play class="w-3.5 h-3.5" />
          <span class="sm:hidden">Jeda</span>
          <span class="hidden sm:inline">Jeda (Resume)</span>
        {/if}
      </button>
      <button
        type="button"
        disabled={isLoading}
        onclick={() => void fetchHealth(false)}
        class="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-lg text-xs font-semibold text-white bg-[#4F46E5] hover:bg-[#4338CA] shadow-xs disabled:opacity-60"
      >
        <RefreshCw class="w-3.5 h-3.5 {isLoading ? 'animate-spin' : ''}" />
        <span>Refresh</span>
      </button>
    </div>
  </div>

  {#if health}
    <!-- 4 Task-Manager Style Area Charts -->
    <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
      <TaskManagerAreaChart
        title="CPU Utilization"
        subtitle="{health.vps?.cpuModel || 'CPU'} • {health.vps?.cpuCores || 1} Core"
        unit="%"
        currentValue={health.cpuPercent ?? 0}
        color="indigo"
        maxDomain={100}
        points={cpuPoints}
      />
      <TaskManagerAreaChart
        title="Memory / RAM Usage"
        subtitle="{health.ramUsedGb} GB terpakai dari {health.ramTotalGb} GB"
        unit="%"
        currentValue={health.ramPercent ?? 0}
        color="sky"
        maxDomain={100}
        points={ramPoints}
      />
      <TaskManagerAreaChart
        title="Live API Traffic"
        subtitle="Total {health.traffic?.totalRequests ?? 0} request • Uptime {health.traffic?.uptimePercent ?? 99.98}%"
        unit=" req/s"
        currentValue={health.traffic?.reqPerSec ?? 0}
        color="emerald"
        maxDomain={15}
        points={rpsPoints}
      />
      <TaskManagerAreaChart
        title="Average API Response Latency"
        subtitle="Waktu respons rata-rata endpoint Elysia"
        unit=" ms"
        currentValue={health.traffic?.avgResponseMs ?? 0}
        color="amber"
        maxDomain={100}
        points={latencyPoints}
      />
    </div>

    <!-- VPS Specs + Database & Services Grid -->
    <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
      <!-- VPS Specs -->
      <div class="bg-white rounded-xl border border-slate-200/90 p-3.5 sm:p-5 shadow-sm space-y-3.5 sm:space-y-4">
        <div class="flex items-center justify-between gap-2">
          <h2 class="text-sm font-bold text-slate-900 flex items-center gap-2 min-w-0">
            <Server class="w-4 h-4 text-indigo-600 shrink-0" />
            <span class="truncate">Spesifikasi VPS</span>
          </h2>
          <span class="px-2 py-0.5 rounded-full text-[10px] sm:text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 max-w-[120px] sm:max-w-none truncate shrink-0">
            {health.status}
          </span>
        </div>

        <div class="grid grid-cols-2 gap-3 text-xs">
          <div class="p-3 rounded-lg bg-slate-50 border border-slate-100">
            <div class="text-slate-500 text-[11px]">Hostname</div>
            <div class="font-bold font-mono text-slate-900 mt-0.5 truncate">{health.vps?.hostname || "-"}</div>
          </div>
          <div class="p-3 rounded-lg bg-slate-50 border border-slate-100">
            <div class="text-slate-500 text-[11px]">OS &amp; Arsitektur</div>
            <div class="font-bold text-slate-900 mt-0.5">{health.vps?.osType} ({health.vps?.arch})</div>
          </div>
          <div class="p-3 rounded-lg bg-slate-50 border border-slate-100">
            <div class="text-slate-500 text-[11px]">Uptime OS / Proses Bun</div>
            <div class="font-bold text-slate-900 mt-0.5">
              {formatUptime(health.vps?.uptimeSeconds)} / {formatUptime(health.vps?.processUptimeSeconds)}
            </div>
          </div>
          <div class="p-3 rounded-lg bg-slate-50 border border-slate-100">
            <div class="text-slate-500 text-[11px]">Bun &amp; Memory Proses</div>
            <div class="font-bold font-mono text-slate-900 mt-0.5">
              v{health.vps?.bunVersion} • {health.vps?.processRssMb} MB RSS
            </div>
          </div>
          <div class="p-3 rounded-lg bg-slate-50 border border-slate-100 col-span-2 flex items-center justify-between">
            <div>
              <div class="text-slate-500 text-[11px]">Load Average (1m / 5m / 15m)</div>
              <div class="font-bold font-mono text-slate-900 mt-0.5">
                {health.vps?.loadAvg1m} / {health.vps?.loadAvg5m} / {health.vps?.loadAvg15m}
              </div>
            </div>
            <Cpu class="w-5 h-5 text-slate-400" />
          </div>
        </div>
      </div>

      <!-- Database & Services -->
      <div class="bg-white rounded-xl border border-slate-200/90 p-3.5 sm:p-5 shadow-sm space-y-3.5 sm:space-y-4">
        <div class="flex items-center justify-between gap-2">
          <h2 class="text-sm font-bold text-slate-900 flex items-center gap-2 min-w-0">
            <Database class="w-4 h-4 text-indigo-600 shrink-0" />
            <span class="truncate">Database &amp; Layanan</span>
          </h2>
          <span class="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-600 shrink-0">
            <HardDrive class="w-3.5 h-3.5" />
            Disk {health.diskPercent}%
          </span>
        </div>

        <div class="grid grid-cols-3 gap-2 sm:gap-2.5 text-xs">
          <div class="p-2 sm:p-2.5 rounded-lg bg-indigo-50/60 border border-indigo-100 min-w-0">
            <div class="text-[10px] text-indigo-600 font-semibold">Engine</div>
            <div class="font-bold text-slate-900 mt-0.5 truncate">{health.database?.version || "-"}</div>
          </div>
          <div class="p-2 sm:p-2.5 rounded-lg bg-indigo-50/60 border border-indigo-100 min-w-0">
            <div class="text-[10px] text-indigo-600 font-semibold truncate">Ukuran DB</div>
            <div class="font-bold font-mono text-slate-900 mt-0.5 truncate">{health.database?.sizePretty || "-"}</div>
          </div>
          <div class="p-2 sm:p-2.5 rounded-lg bg-indigo-50/60 border border-indigo-100 min-w-0">
            <div class="text-[10px] text-indigo-600 font-semibold truncate">Koneksi</div>
            <div class="font-bold font-mono text-slate-900 mt-0.5">{health.database?.activeConnections ?? 0}</div>
          </div>
        </div>

        <div class="space-y-2 pt-1">
          {#each health.services || [] as svc (svc.key)}
            <div class="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-slate-50 border border-slate-100 text-xs">
              <span class="font-semibold text-slate-700 truncate">{svc.label}</span>
              <span
                class="px-2 py-0.5 rounded-md text-[10px] sm:text-[11px] font-bold border shrink-0 {svc.tone === 'emerald'
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : svc.tone === 'rose'
                    ? 'bg-rose-50 text-rose-700 border-rose-200'
                    : 'bg-amber-50 text-amber-700 border-amber-200'}"
              >
                {svc.statusText}
              </span>
            </div>
          {/each}
        </div>
      </div>
    </div>
  {:else if isLoading}
    <div class="bg-white rounded-xl border border-slate-200 p-10 text-center text-xs text-slate-500">
      Memuat metrik server &amp; VPS...
    </div>
  {/if}
</div>
