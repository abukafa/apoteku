<script lang="ts">
  import { AlertTriangle, Filter, ShieldAlert } from "lucide-svelte";
  import type { TrafficAnomalyAlert, TrafficAnomalySeriesPoint } from "@apoteku/core";
  import TaskManagerAreaChart from "../../components/TaskManagerAreaChart.svelte";

  interface Props {
    anomalies: TrafficAnomalyAlert[];
    anomalySeries: TrafficAnomalySeriesPoint[];
    onFilterClient: (query: string) => void;
  }

  let { anomalies = [], anomalySeries = [], onFilterClient }: Props = $props();

  const errorPoints = $derived(
    anomalySeries.map((pt) => ({ label: pt.label, value: pt.errorCount }))
  );
  const scorePoints = $derived(
    anomalySeries.map((pt) => ({ label: pt.label, value: pt.anomalyScore }))
  );
  const latestErrorCount = $derived(
    anomalySeries.length > 0 ? anomalySeries[anomalySeries.length - 1].errorCount : 0
  );
  const latestScore = $derived(
    anomalySeries.length > 0 ? anomalySeries[anomalySeries.length - 1].anomalyScore : 0
  );

  function alertBoxClass(sev: string): string {
    if (sev === "CRITICAL") return "bg-rose-50 border-rose-300 text-rose-950";
    if (sev === "HIGH") return "bg-amber-50 border-amber-300 text-amber-950";
    return "bg-yellow-50 border-yellow-200 text-yellow-950";
  }

  function badgeClass(sev: string): string {
    if (sev === "CRITICAL") return "bg-rose-600 text-white";
    if (sev === "HIGH") return "bg-amber-600 text-white";
    return "bg-yellow-600 text-white";
  }
</script>

<div class="space-y-4">
  <!-- Panel Alert Aktivitas Anomali -->
  {#if anomalies.length > 0}
    <div class="rounded-xl border border-rose-200 bg-rose-50/50 p-3 sm:p-4 space-y-2.5">
      <div class="flex items-center justify-between gap-2">
        <div class="flex items-center gap-2 text-xs font-bold text-rose-900 min-w-0">
          <ShieldAlert class="w-4 h-4 text-rose-600 shrink-0" />
          <span class="sm:hidden truncate">{anomalies.length} Anomali Terdeteksi</span>
          <span class="hidden sm:inline">Terdeteksi {anomalies.length} Aktivitas Anomali (Jendela 5 Menit Terakhir)</span>
        </div>
      </div>

      <div class="grid grid-cols-1 md:grid-cols-2 gap-2.5">
        {#each anomalies as anomaly (anomaly.id)}
          {@const filterTarget = anomaly.ipAddress || anomaly.deviceId || ""}
          <div class="rounded-lg border p-3 text-xs flex flex-col justify-between gap-2 {alertBoxClass(anomaly.severity)}">
            <div class="space-y-1 min-w-0">
              <div class="flex items-center justify-between gap-2">
                <span class="font-bold flex items-center gap-1.5 min-w-0">
                  <AlertTriangle class="w-3.5 h-3.5 shrink-0" />
                  <span class="truncate">{anomaly.title}</span>
                </span>
                <span class="px-1.5 py-0.5 rounded text-[9px] font-black uppercase shrink-0 {badgeClass(anomaly.severity)}">
                  {anomaly.severity}
                </span>
              </div>
              <p class="text-[11px] opacity-90 line-clamp-2 sm:line-clamp-none">{anomaly.description}</p>
              <div class="flex flex-wrap gap-2 text-[10px] font-mono opacity-80 pt-0.5">
                {#if anomaly.ipAddress}
                  <span>IP: {anomaly.ipAddress}</span>
                {/if}
                {#if anomaly.deviceId}
                  <span class="hidden sm:inline">Device: {anomaly.deviceId}</span>
                {/if}
                <span>• {new Date(anomaly.lastSeenAt).toLocaleTimeString("id-ID")}</span>
              </div>
            </div>

            {#if filterTarget}
              <div class="flex justify-end">
                <button
                  type="button"
                  onclick={() => onFilterClient(filterTarget)}
                  class="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-white/90 hover:bg-white border border-current/20 text-[10px] font-bold"
                >
                  <Filter class="w-3 h-3" />
                  <span class="sm:hidden">Filter</span>
                  <span class="hidden sm:inline">Filter Log Pemicu</span>
                </button>
              </div>
            {/if}
          </div>
        {/each}
      </div>
    </div>
  {/if}

  <!-- Grafik Tren Error & Skor Anomali -->
  <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
    <TaskManagerAreaChart
      title="Tren Request Error (4xx / 5xx)"
      subtitle="Jumlah respons error per menit (15 menit terakhir)"
      unit=" err"
      currentValue={latestErrorCount}
      color="rose"
      maxDomain={5}
      points={errorPoints}
    />
    <TaskManagerAreaChart
      title="Skor Aktivitas Anomali"
      subtitle="Akumulasi bobot 401/403, 404 & 5xx per menit"
      unit=" pts"
      currentValue={latestScore}
      color="amber"
      maxDomain={50}
      points={scorePoints}
    />
  </div>
</div>
