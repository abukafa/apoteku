<script lang="ts">
  import {
    Layers,
    ArrowUpDown,
    Package,
    AlertTriangle,
    ClipboardCheck,
    Boxes,
    Lock
  } from "lucide-svelte";
  import { isOfflineTabAllowed } from "@apoteku/core";

  export type StokTabKey =
    | "katalog"
    | "kartu_stok"
    | "riwayat_opname"
    | "ed_defekta"
    | "paket"
    | "rekonsiliasi_minus";

  interface Props {
    activeTab: StokTabKey;
    isOnline: boolean;
    canPerformOpname: boolean;
    catalogCount: number;
    bundlesCount: number;
    edDefektaCount: number;
    pendingOpnameCount: number;
    opnameHistoryCount: number;
    deficitCount: number;
    onSelectTab: (tab: StokTabKey) => void;
  }

  let {
    activeTab,
    isOnline,
    canPerformOpname,
    catalogCount,
    bundlesCount,
    edDefektaCount,
    pendingOpnameCount,
    opnameHistoryCount,
    deficitCount,
    onSelectTab
  }: Props = $props();
</script>

{#if deficitCount > 0}
  <div class="p-3.5 sm:p-4 bg-rose-50/80 border-2 border-rose-300 rounded-2xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-xs">
    <div class="flex items-start gap-3">
      <div class="p-2 bg-rose-100 rounded-xl text-rose-700 shrink-0 mt-0.5">
        <AlertTriangle class="w-5 h-5 animate-pulse text-rose-600" />
      </div>
      <div>
        <h4 class="text-xs font-black uppercase tracking-wide text-rose-900 flex items-center gap-2 flex-wrap">
          <span>Perhatian: Terdapat {deficitCount} Obat dengan Saldo Minus</span>
          <span class="px-2 py-0.5 rounded-full text-[9px] bg-rose-200 text-rose-900 font-black border border-rose-300">
            REKONSILIASI STOK MINUS
          </span>
        </h4>
        <p class="text-xs text-rose-800 mt-0.5 leading-relaxed">
          Barang terjual saat saldo sistem 0. Segera <strong>Input Faktur PBF</strong>, atau <strong>Adjust / Opname</strong>, atau <strong>Tukar Stok (Salah SKU)</strong>, <strong>Retur / Transfer Masuk</strong>.
        </p>
      </div>
    </div>

    <div class="flex items-center gap-2 shrink-0 w-full sm:w-auto">
      <button
        type="button"
        onclick={() => onSelectTab("rekonsiliasi_minus")}
        class="flex-1 sm:flex-initial px-3.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold transition-colors shadow-xs cursor-pointer"
      >
        Rekonsiliasi ({deficitCount})
      </button>
    </div>
  </div>
{/if}

<div class="flex items-center gap-2 border-b border-slate-200 text-xs font-bold overflow-x-auto no-scrollbar">
  <button
    type="button"
    onclick={() => onSelectTab("katalog")}
    class="pb-3 px-3 transition-colors relative whitespace-nowrap {activeTab === 'katalog' ? 'text-brand-blue-700' : 'text-slate-500 hover:text-slate-800'}"
  >
    <div class="flex items-center gap-2">
      <Layers class="w-4 h-4" />
      <span>Katalog</span>
      <span class="px-2 py-0.5 rounded-full text-[10px] {activeTab === 'katalog' ? 'bg-brand-blue-50 text-brand-blue-700' : 'bg-slate-100 text-slate-500'}">
        {catalogCount}
      </span>
    </div>
    {#if activeTab === "katalog"}
      <div class="absolute bottom-0 left-0 right-0 h-0.5 bg-brand-blue-700 rounded-full"></div>
    {/if}
  </button>

  <button
    type="button"
    onclick={() => onSelectTab("kartu_stok")}
    class="pb-3 px-3 transition-colors relative whitespace-nowrap {activeTab === 'kartu_stok' ? 'text-brand-blue-700' : 'text-slate-500 hover:text-slate-800'} {!isOfflineTabAllowed('/store/stok', 'kartu_stok', isOnline) ? 'opacity-50' : ''}"
  >
    <div class="flex items-center gap-2">
      <ArrowUpDown class="w-4 h-4" />
      <span>Kartu Stok</span>
      {#if !isOfflineTabAllowed('/store/stok', 'kartu_stok', isOnline)}
        <Lock class="w-3 h-3 text-amber-500" />
      {/if}
    </div>
    {#if activeTab === "kartu_stok"}
      <div class="absolute bottom-0 left-0 right-0 h-0.5 bg-brand-blue-700 rounded-full"></div>
    {/if}
  </button>

  <button
    type="button"
    onclick={() => onSelectTab("paket")}
    class="pb-3 px-3 transition-colors relative whitespace-nowrap {activeTab === 'paket' ? 'text-brand-blue-700' : 'text-slate-500 hover:text-slate-800'} {!isOfflineTabAllowed('/store/stok', 'paket', isOnline) ? 'opacity-50' : ''}"
  >
    <div class="flex items-center gap-2">
      <Package class="w-4 h-4 text-purple-600" />
      <span>Bundling</span>
      {#if !isOfflineTabAllowed('/store/stok', 'paket', isOnline)}
        <Lock class="w-3 h-3 text-amber-500" />
      {:else}
        <span class="px-2 py-0.5 rounded-full text-[10px] {activeTab === 'paket' ? 'bg-purple-100 text-purple-800' : 'bg-slate-100 text-slate-500'}">
          {bundlesCount}
        </span>
      {/if}
    </div>
    {#if activeTab === "paket"}
      <div class="absolute bottom-0 left-0 right-0 h-0.5 bg-brand-blue-700 rounded-full"></div>
    {/if}
  </button>

  <button
    type="button"
    onclick={() => onSelectTab("ed_defekta")}
    class="pb-3 px-3 transition-colors relative whitespace-nowrap {activeTab === 'ed_defekta' ? 'text-brand-blue-700' : 'text-slate-500 hover:text-slate-800'}"
  >
    <div class="flex items-center gap-2">
      <AlertTriangle class="w-4 h-4 text-amber-500" />
      <span>ED &amp; Defekta</span>
      <span class="px-2 py-0.5 rounded-full text-[10px] bg-red-100 text-brand-red-700 font-bold">
        {edDefektaCount}
      </span>
    </div>
    {#if activeTab === "ed_defekta"}
      <div class="absolute bottom-0 left-0 right-0 h-0.5 bg-brand-blue-700 rounded-full"></div>
    {/if}
  </button>

  {#if canPerformOpname}
    <button
      type="button"
      onclick={() => onSelectTab("riwayat_opname")}
      class="pb-3 px-3 transition-colors relative whitespace-nowrap {activeTab === 'riwayat_opname' ? 'text-brand-blue-700' : 'text-slate-500 hover:text-slate-800'} {!isOfflineTabAllowed('/store/stok', 'riwayat_opname', isOnline) ? 'opacity-50' : ''}"
    >
      <div class="flex items-center gap-2">
        <ClipboardCheck class="w-4 h-4 text-emerald-600" />
        <span>Opname</span>
        {#if !isOfflineTabAllowed('/store/stok', 'riwayat_opname', isOnline)}
          <Lock class="w-3 h-3 text-amber-500" />
        {:else if pendingOpnameCount > 0}
          <span class="px-2 py-0.5 rounded-full text-[10px] bg-amber-500 text-white font-black animate-pulse">
            {pendingOpnameCount} Pending
          </span>
        {:else}
          <span class="px-2 py-0.5 rounded-full text-[10px] bg-slate-100 text-slate-600 font-bold">
            {opnameHistoryCount}
          </span>
        {/if}
      </div>
      {#if activeTab === "riwayat_opname"}
        <div class="absolute bottom-0 left-0 right-0 h-0.5 bg-brand-blue-700 rounded-full"></div>
      {/if}
    </button>
  {/if}

  <button
    type="button"
    onclick={() => onSelectTab("rekonsiliasi_minus")}
    class="pb-3 px-3 transition-colors relative whitespace-nowrap {activeTab === 'rekonsiliasi_minus' ? 'text-brand-blue-700' : 'text-slate-500 hover:text-slate-800'} {!isOfflineTabAllowed('/store/stok', 'rekonsiliasi_minus', isOnline) ? 'opacity-50' : ''}"
  >
    <div class="flex items-center gap-2">
      <Boxes class="w-4 h-4 text-rose-600" />
      <span>Rekonsiliasi Stok Minus</span>
      {#if !isOfflineTabAllowed('/store/stok', 'rekonsiliasi_minus', isOnline)}
        <Lock class="w-3 h-3 text-amber-500" />
      {:else if deficitCount > 0}
        <span class="px-2 py-0.5 rounded-full text-[10px] bg-rose-600 text-white font-black animate-pulse">
          {deficitCount}
        </span>
      {:else}
        <span class="px-2 py-0.5 rounded-full text-[10px] bg-slate-100 text-slate-500 font-bold">
          0
        </span>
      {/if}
    </div>
    {#if activeTab === "rekonsiliasi_minus"}
      <div class="absolute bottom-0 left-0 right-0 h-0.5 bg-brand-blue-700 rounded-full"></div>
    {/if}
  </button>
</div>
