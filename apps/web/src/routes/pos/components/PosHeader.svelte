<script lang="ts">
  import {
    ArrowLeft,
    Clock,
    Wifi,
    WifiOff,
    RefreshCw,
    Maximize2,
    Minimize2,
    Lock,
    Tag,
    X
  } from "lucide-svelte";
  import { authStore } from "$lib/stores/authStore.svelte";
  import { tenantStore } from "$lib/stores/tenantStore.svelte";
  import { networkStore } from "$lib/stores/networkStore.svelte";
  import type { Branch, CashierShift, PriceTier } from "../types";
  import { MODE_CONFIG } from "../utils";

  let {
    selectedBranch = null,
    branches = [],
    activeShift = null,
    isSyncingCatalog = false,
    isFullscreen = false,
    showModeBar = $bindable(false),
    customerTypeDropdown = "general",
    onBack,
    onOpenBranchModal,
    onOpenShiftModal,
    onSyncCatalog,
    onManualSync,
    onSelectPriceTier
  }: {
    selectedBranch?: Branch | null;
    branches?: Branch[];
    activeShift?: CashierShift | null;
    isSyncingCatalog?: boolean;
    isFullscreen?: boolean;
    showModeBar?: boolean;
    customerTypeDropdown?: PriceTier;
    onBack: () => void;
    onOpenBranchModal: () => void;
    onOpenShiftModal: () => void;
    onSyncCatalog: () => void;
    onManualSync: () => void;
    onSelectPriceTier: (tier: PriceTier) => void;
  } = $props();

  const priceTiers: PriceTier[] = ["general", "prescription", "member", "wholesale", "delivery"];
</script>

<!-- TOP APP HEADER -->
<header class="bg-white rounded-xl px-2.5 py-1.5 border border-slate-200/90 shadow-2xs flex items-center justify-between gap-3 flex-shrink-0">
  <!-- Left: Identity & Back Button -->
  <div class="flex items-center gap-2">
    <button
      type="button"
      onclick={onBack}
      class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-bold transition-all shadow-2xs cursor-pointer"
      title="Kembali ke Penjualan (Keluar Layar Penuh)"
    >
      <ArrowLeft class="w-4 h-4 text-[#1d63d8]" />
      <span>Kembali</span>
    </button>

    <div class="h-5 w-px bg-slate-200"></div>

    <!-- Header Text: Current Branch Data (Code, Name, Address) -->
    <div class="flex items-center gap-2.5">
      {#if authStore.canSelectBranch}
        <button
          type="button"
          onclick={onOpenBranchModal}
          class="h-8 px-2 rounded-lg bg-[#0c2e7a] hover:bg-[#1d63d8] active:scale-95 text-white flex items-center justify-center font-black text-xs sm:text-sm shadow-2xs transition-all cursor-pointer group relative border border-blue-900/40"
          title="Klik untuk memilih / ganti cabang aktif ({branches.length} cabang)"
        >
          <span>{selectedBranch?.code || tenantStore.current?.code || "HF"}</span>
        </button>
      {:else}
        <div
          class="h-8 px-2 rounded-lg bg-[#0c2e7a] text-white flex items-center justify-center font-black text-xs sm:text-sm shadow-2xs"
          title="Cabang Penugasan: {selectedBranch?.name || 'Cabang Utama'}"
        >
          {selectedBranch?.code || tenantStore.current?.code || "HF"}
        </div>
      {/if}
      <div>
        <div class="flex items-center gap-2">
          <h1 class="text-xs sm:text-sm font-black text-[#091b42] leading-tight">
            {selectedBranch?.name || tenantStore.current?.name || "Apotek Hafidz Farma"}
          </h1>
          <span class="text-[9px] font-bold px-1.5 py-0.2 rounded bg-blue-50 text-[#1d63d8] border border-blue-200">
            Terminal Kasir POS
          </span>
        </div>
        <div class="text-[10px] text-slate-500 font-medium">
          {selectedBranch?.address || tenantStore.current?.address || "Indihiang Tasikmalaya"}
        </div>
      </div>
    </div>
  </div>

  <!-- Right Controls: Ganti Cabang, Buka/Tutup Shift, Update Master, Sinkron Offline, Online/Offline, Lock Terminal -->
  <div class="flex items-center gap-2 text-xs">
    <!-- 1. Buka Tutup Shift Kasir -->
    <button
      type="button"
      onclick={onOpenShiftModal}
      class="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-xs font-semibold transition-all cursor-pointer {activeShift ? 'bg-slate-50 hover:bg-slate-100 border-slate-200 text-slate-700' : 'bg-amber-50 hover:bg-amber-100 border-amber-300 text-amber-800 animate-pulse'}"
      title="Klik untuk membuka atau menutup / rekonsiliasi shift kasir (F10)"
    >
      <Clock class="w-3.5 h-3.5 {activeShift ? 'text-slate-500' : 'text-amber-600'}" />
      <span class="text-[11px]">
        {authStore.user?.fullName || activeShift?.cashierName || "Kasir"}
        {#if activeShift}
          <strong class="text-[#0c2e7a]">({activeShift.shiftName || "Shift Pagi"})</strong>
        {:else}
          <strong class="text-amber-700 font-bold">(Belum Buka Shift)</strong>
        {/if}
      </span>
    </button>

    <!-- 2. Network / Offline Simulator Toggle -->
    <button
      type="button"
      onclick={() => networkStore.toggleOfflineSimulation()}
      class="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-[11px] font-bold border transition-all cursor-pointer {!networkStore.effectiveOnline ? 'bg-amber-50 text-amber-800 border-amber-300' : 'bg-emerald-50 text-emerald-800 border-emerald-300'}"
      title="Simulasi Mode Offline (Dexie.js) / Cloud Online"
    >
      {#if !networkStore.effectiveOnline}
        <WifiOff class="w-3.5 h-3.5 text-amber-600" />
        <span>Offline</span>
      {:else}
        <Wifi class="w-3.5 h-3.5 text-emerald-600" />
        <span>Online</span>
      {/if}
    </button>

    <!-- 3. Update Master Katalog dari Server Cloud -->
    {#if networkStore.effectiveOnline}
      <button
        type="button"
        onclick={onSyncCatalog}
        disabled={isSyncingCatalog}
        class="flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-semibold bg-white text-slate-700 border border-slate-200 hover:bg-slate-50 transition-colors cursor-pointer disabled:opacity-50"
        title="Tarik pembaruan master obat terbaru dari server cloud"
      >
        <RefreshCw class="w-3.5 h-3.5 text-slate-500 {isSyncingCatalog ? 'animate-spin text-[#1d63d8]' : ''}" />
        <span>{isSyncingCatalog ? 'Updating...' : 'Update'}</span>
      </button>
    {/if}

    <!-- 4. Indikator Antrean Offline Sync -->
    {#if networkStore.pendingCount > 0 || networkStore.isSyncing}
      <button
        type="button"
        onclick={onManualSync}
        disabled={networkStore.isSyncing}
        class="flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-bold bg-blue-50 text-[#1d63d8] border border-blue-200 hover:bg-blue-100 transition-colors animate-pulse cursor-pointer disabled:opacity-50"
        title="Klik untuk sinkronisasi transaksi offline ke server"
      >
        <RefreshCw class="w-3.5 h-3.5 {networkStore.isSyncing ? 'animate-spin' : ''}" />
        <span>Sinkron ({networkStore.pendingCount})</span>
      </button>
    {/if}
  </div>
</header>

<!-- DYNAMIC TRANSACTION MODE SELECTOR BAR (5 CHIPS BERBEDA) - Tampil saat tekan Alt -->
{#if showModeBar}
  <div class="flex items-center gap-1.5 bg-white p-1 rounded-xl border border-slate-200/90 shadow-2xs overflow-x-auto text-xs flex-shrink-0 animate-fadeIn">
    <div class="flex items-center gap-1 p-2 shrink-0 text-[11px] font-bold text-slate-500">
      <Tag class="w-3.5 h-3.5 text-slate-400" />
      <span>Kategori Transaksi:</span>
    </div>

    {#each priceTiers as tier, tIdx}
      {@const cfg = MODE_CONFIG[tier]}
      <button
        type="button"
        onclick={() => {
          onSelectPriceTier(tier);
          showModeBar = false;
        }}
        class="px-3 py-1 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 shrink-0 border cursor-pointer {customerTypeDropdown === tier ? `${cfg.badgeBg} ${cfg.borderActive} shadow-xs font-black` : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'}"
        title={cfg.hint}
      >
        <span>{cfg.badge}</span>
        <kbd class="text-[9px] font-mono px-1 rounded bg-white/90 border border-slate-300 text-slate-500">Alt+{tIdx + 1}</kbd>
      </button>
    {/each}

    <!-- Mode Specific Active Hint & Close Button -->
    <div class="ml-auto pr-2 text-[10px] text-slate-400 hidden xl:flex items-center gap-2 italic">
      <span>{MODE_CONFIG[customerTypeDropdown].hint}</span>
      <button
        type="button"
        onclick={() => (showModeBar = false)}
        class="text-slate-400 hover:text-slate-600 p-0.5 rounded cursor-pointer not-italic hover:bg-slate-100"
        title="Tutup (Alt / Esc)"
      >
        <X class="w-3.5 h-3.5" />
      </button>
    </div>
  </div>
{/if}
