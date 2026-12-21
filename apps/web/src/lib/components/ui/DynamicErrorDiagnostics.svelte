<script lang="ts">
  import { ChevronDown, ChevronUp, Copy, Database, Server, Wifi, WifiOff } from "lucide-svelte";
  import {
    buildDiagnosticReportText,
    type HealthProbeSnapshot,
    type ResolvedDynamicError
  } from "@apoteku/core";
  import { alertStore } from "$lib/stores/alertStore.svelte";

  interface Props {
    resolved: ResolvedDynamicError;
    isDarkTheme: boolean;
    browserOnline: boolean;
    healthProbe: HealthProbeSnapshot | null;
    isCheckingHealth: boolean;
  }

  let { resolved, isDarkTheme, browserOnline, healthProbe, isCheckingHealth }: Props = $props();

  let showDetails = $state(false);
  let copiedReport = $state(false);

  async function handleCopyReport() {
    const text = buildDiagnosticReportText(resolved, healthProbe);
    try {
      await navigator.clipboard.writeText(text);
      copiedReport = true;
      alertStore.toast("Laporan diagnostik error berhasil disalin.", "success");
      setTimeout(() => (copiedReport = false), 2500);
    } catch {
      alertStore.toast("Gagal menyalin laporan ke clipboard.", "warning");
    }
  }
</script>

<!-- LIVE SYSTEM HEALTH BAR (UNTUK 5xx, MAINTENANCE, DB DOWN, OFFLINE) -->
{#if resolved.showHealthStatus}
  <div class="rounded-2xl border p-3.5 space-y-2 {isDarkTheme ? 'bg-slate-950/60 border-slate-800' : 'bg-slate-50 border-slate-200/80'}">
    <div class="flex items-center justify-between gap-2 text-[11px] font-bold {isDarkTheme ? 'text-slate-400' : 'text-slate-600'}">
      <span>Status Layanan Real-Time</span>
      {#if healthProbe?.checkedAt}
        <span class="font-mono font-normal text-[10px]">
          Diperiksa: {new Date(healthProbe.checkedAt).toLocaleTimeString("id-ID")}
          {#if healthProbe.latencyMs !== undefined} ({healthProbe.latencyMs}ms){/if}
        </span>
      {/if}
    </div>
    <div class="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11px]">
      <div class="flex items-center gap-2 px-2.5 py-2 rounded-xl border {isDarkTheme ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'}">
        {#if browserOnline}
          <Wifi class="w-3.5 h-3.5 text-emerald-500 shrink-0" />
          <span class="font-semibold">Jaringan: <span class="text-emerald-500">Online</span></span>
        {:else}
          <WifiOff class="w-3.5 h-3.5 text-amber-500 shrink-0" />
          <span class="font-semibold">Jaringan: <span class="text-amber-500">Offline</span></span>
        {/if}
      </div>
      <div class="flex items-center gap-2 px-2.5 py-2 rounded-xl border {isDarkTheme ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'}">
        <Server class="w-3.5 h-3.5 shrink-0 {healthProbe?.reachable ? (healthProbe.status === 'maintenance' ? 'text-indigo-400' : 'text-emerald-500') : 'text-rose-500'}" />
        <span class="font-semibold truncate">
          API:
          {#if isCheckingHealth}
            <span class="text-slate-400">Memeriksa...</span>
          {:else if healthProbe?.reachable}
            <span class={healthProbe.status === "maintenance" ? "text-indigo-400" : "text-emerald-500"}>
              {healthProbe.status === "maintenance" ? "Maintenance" : "Aktif"}
            </span>
          {:else}
            <span class="text-rose-500">Terputus</span>
          {/if}
        </span>
      </div>
      <div class="flex items-center gap-2 px-2.5 py-2 rounded-xl border {isDarkTheme ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'}">
        <Database class="w-3.5 h-3.5 shrink-0 {healthProbe?.db === 'connected' ? 'text-emerald-500' : healthProbe?.db === 'disconnected' ? 'text-rose-500' : 'text-slate-400'}" />
        <span class="font-semibold truncate">
          Database:
          {#if healthProbe?.db === "connected"}
            <span class="text-emerald-500">Terhubung</span>
          {:else if healthProbe?.db === "disconnected"}
            <span class="text-rose-500">Terputus</span>
          {:else}
            <span class="text-slate-400">Tidak Diketahui</span>
          {/if}
        </span>
      </div>
    </div>
  </div>
{/if}

<!-- DETAIL TEKNIS & TOMBOL SALIN LAPORAN ERROR -->
<div class="pt-3 border-t {isDarkTheme ? 'border-slate-800' : 'border-slate-100'}">
  <div class="flex items-center justify-between gap-2">
    <button
      type="button"
      onclick={() => (showDetails = !showDetails)}
      class="inline-flex items-center gap-1.5 text-[11px] font-semibold cursor-pointer {isDarkTheme ? 'text-slate-400 hover:text-slate-200' : 'text-slate-500 hover:text-slate-800'}"
    >
      {#if showDetails}
        <ChevronUp class="w-3.5 h-3.5" />
      {:else}
        <ChevronDown class="w-3.5 h-3.5" />
      {/if}
      <span>Detail Teknis &amp; Diagnostik ({resolved.technicalSummary.errorId})</span>
    </button>

    <button
      type="button"
      onclick={handleCopyReport}
      class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-bold transition-colors cursor-pointer {isDarkTheme ? 'border-slate-700 bg-slate-800/80 hover:bg-slate-800 text-slate-300' : 'border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-600'}"
    >
      <Copy class="w-3 h-3" />
      <span>{copiedReport ? "Tersalin" : "Salin Laporan"}</span>
    </button>
  </div>

  {#if showDetails}
    {@const t = resolved.technicalSummary}
    <div class="mt-2.5 rounded-xl p-3 font-mono text-[11px] grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1.5 {isDarkTheme ? 'bg-slate-950 text-slate-300 border border-slate-800' : 'bg-slate-50 text-slate-700 border border-slate-200'}">
      <div><span class="opacity-60">Error ID:</span> {t.errorId}</div>
      <div><span class="opacity-60">Kode:</span> {t.code} ({resolved.statusLabel})</div>
      <div class="truncate" title={t.path}><span class="opacity-60">URL:</span> {t.path}</div>
      <div class="truncate" title={t.endpoint}><span class="opacity-60">Endpoint:</span> {t.endpoint}</div>
      <div><span class="opacity-60">Peran:</span> {t.userRole}</div>
      <div><span class="opacity-60">Izin:</span> {t.requiredPermission}</div>
      <div><span class="opacity-60">Subdomain:</span> {t.subdomain}</div>
      <div><span class="opacity-60">Waktu:</span> {new Date(t.timestamp).toLocaleString("id-ID")}</div>
      {#if t.rawMessage && t.rawMessage !== "-"}
        <div class="sm:col-span-2 pt-1 border-t {isDarkTheme ? 'border-slate-800' : 'border-slate-200'} break-words">
          <span class="opacity-60">Pesan Asli:</span> {t.rawMessage}
        </div>
      {/if}
    </div>
  {/if}
</div>
