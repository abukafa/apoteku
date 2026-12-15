<script lang="ts">
  import { Lock, RefreshCw } from "lucide-svelte";
  import { networkStore } from "$lib/stores/networkStore.svelte";
  import type { PengaturanState } from "../pengaturanController.svelte";

  let { ctrl }: { ctrl: PengaturanState } = $props();
</script>

<div class="bg-white rounded-2xl border border-slate-100 shadow-sm p-6 space-y-6">
  <div class="border-b border-slate-100 pb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
    <div>
      <h3 class="text-sm font-bold text-slate-800">Status Penyimpanan Offline</h3>
      <p class="text-xs text-slate-500 mt-0.5">Database lokal di browser untuk menjamin kasir tetap dapat bertransaksi saat internet terputus</p>
    </div>
    <button
      type="button"
      onclick={() => ctrl.refreshOfflineDiagnostics()}
      class="px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50 flex items-center gap-1.5 cursor-pointer self-start sm:self-auto"
    >
      <RefreshCw class="w-3.5 h-3.5 text-slate-500" />
      <span>Refresh Data</span>
    </button>
  </div>

  <div class="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
    <div class="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-1">
      <span class="text-slate-400 font-bold uppercase text-[10px]">Ukuran Storage Lokal</span>
      <div class="text-base font-black text-slate-800">
        {ctrl.offlineDiagnostics.storageUsedMB} MB
      </div>
      <div class="text-[11px] text-slate-500">
        {ctrl.offlineDiagnostics.storageQuotaGB > 0 ? `Dari kuota browser: ${ctrl.offlineDiagnostics.storageQuotaGB} GB` : "Penyimpanan browser aktif"}
      </div>
    </div>
    <div class="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-1">
      <span class="text-slate-400 font-bold uppercase text-[10px]">Status Database Dexie</span>
      <div class="text-base font-black text-emerald-600 flex items-center gap-1.5">
        <span class="w-2 h-2 rounded-full bg-emerald-500"></span>
        <span>Tersambung (v4.0.10)</span>
      </div>
      <div class="text-[11px] text-slate-500">Schema IndexedDB ready</div>
    </div>
    <div class="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-1">
      <span class="text-slate-400 font-bold uppercase text-[10px]">Koneksi Server Cloud</span>
      {#if networkStore.effectiveOnline}
        <div class="text-base font-black text-brand-blue flex items-center gap-1.5">
          <span class="w-2 h-2 rounded-full bg-blue-500 animate-pulse"></span>
          <span>Online Sinkron</span>
        </div>
        <div class="text-[11px] text-slate-500">Auto-sync &amp; polling aktif</div>
      {:else}
        <div class="text-base font-black text-amber-600 flex items-center gap-1.5">
          <span class="w-2 h-2 rounded-full bg-amber-500"></span>
          <span>Mode Offline (Dexie)</span>
        </div>
        <div class="text-[11px] text-slate-500">Transaksi POS ditampung lokal</div>
      {/if}
    </div>
  </div>

  <div class="space-y-3 text-xs">
    <h4 class="font-bold text-slate-700">Tabel Cache Lokal Terpasang (Real-time):</h4>
    <div class="grid grid-cols-2 sm:grid-cols-4 gap-2">
      <div class="p-2.5 rounded-lg border border-slate-200 bg-white flex justify-between items-center">
        <span class="text-slate-600 font-medium">products</span>
        <span class="font-mono font-bold text-slate-800">{ctrl.offlineDiagnostics.productCount} <span class="hidden md:inline">record</span></span>
      </div>
      <div class="p-2.5 rounded-lg border border-slate-200 bg-white flex justify-between items-center">
        <span class="text-slate-600 font-medium">batchStocks</span>
        <span class="font-mono font-bold text-slate-800">{ctrl.offlineDiagnostics.batchCount} <span class="hidden md:inline">batch</span></span>
      </div>
      <div class="p-2.5 rounded-lg border border-slate-200 bg-white flex justify-between items-center">
        <span class="text-slate-600 font-medium">branchStocks</span>
        <span class="font-mono font-bold text-slate-800">{ctrl.offlineDiagnostics.branchStockCount} <span class="hidden md:inline">item</span></span>
      </div>
      <div class="p-2.5 rounded-lg border border-slate-200 bg-white flex justify-between items-center">
        <span class="text-slate-600 font-medium">pendingSales</span>
        <span class="font-mono font-bold {ctrl.offlineDiagnostics.pendingSaleCount > 0 ? 'text-amber-600' : 'text-emerald-600'}">
          {ctrl.offlineDiagnostics.pendingSaleCount} <span class="hidden md:inline">antrean</span>
        </span>
      </div>
    </div>
  </div>

  <div class="border-t border-slate-100 pt-4 flex items-center justify-start gap-3">
    <button
      type="button"
      disabled={!networkStore.effectiveOnline}
      title={networkStore.effectiveOnline ? "Sinkronkan ulang katalog & snapshot dari server" : "Membutuhkan koneksi internet"}
      onclick={() => ctrl.handleResyncMaster()}
      class="px-4 py-2 rounded-xl bg-brand-blue-700 hover:bg-brand-blue-800 text-white font-bold text-xs shadow-sm flex items-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
    >
      {#if !networkStore.effectiveOnline}
        <Lock class="w-4 h-4" />
      {:else}
        <RefreshCw class="w-4 h-4" />
      {/if}
      <span>Sinkronkan Ulang Katalog dari Cloud</span>
    </button>
  </div>
</div>
