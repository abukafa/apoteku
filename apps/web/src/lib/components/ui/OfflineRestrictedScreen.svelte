<script lang="ts">
  import { WifiOff, ShoppingCart, LayoutDashboard, RefreshCw, Lock } from "lucide-svelte";

  interface Props {
    title?: string;
    reason?: string;
    isTabOnly?: boolean;
    onRetry?: () => void;
  }

  let {
    title = "Halaman Ini Membutuhkan Koneksi Internet",
    reason = "Fitur ini memerlukan koneksi langsung ke server agar data stok, faktur, dan keuangan tetap sinkron antar cabang.",
    isTabOnly = false,
    onRetry
  }: Props = $props();
</script>

<div class="{isTabOnly ? 'py-6 sm:py-10 px-3 sm:px-4' : 'min-h-[55vh] flex items-center justify-center p-3 sm:p-6'}">
  <div class="w-full {isTabOnly ? 'max-w-lg mx-auto' : 'max-w-md'} bg-white rounded-2xl border border-amber-200/80 shadow-sm p-4 sm:p-7 text-center space-y-3.5 sm:space-y-4">
    <div class="w-12 h-12 sm:w-14 sm:h-14 rounded-xl sm:rounded-2xl bg-amber-50 border border-amber-200 text-amber-600 flex items-center justify-center mx-auto relative">
      <WifiOff class="w-6 h-6 sm:w-7 sm:h-7" />
      <span class="absolute -bottom-1 -right-1 w-5 h-5 rounded-full bg-white border border-amber-300 flex items-center justify-center">
        <Lock class="w-3 h-3 text-amber-700" />
      </span>
    </div>

    <div class="space-y-1.5">
      <div class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-[10px] font-bold text-amber-800 uppercase tracking-wider">
        Mode Offline
      </div>
      <h2 class="text-sm sm:text-lg font-black text-slate-900 tracking-tight leading-snug">
        {title}
      </h2>
      <p class="text-[11px] sm:text-xs text-slate-600 leading-relaxed">
        {reason}
      </p>
    </div>

    {#if !isTabOnly}
      <div class="pt-1 flex flex-wrap items-center justify-center gap-2 sm:gap-2.5">
        <a
          href="/store/pos"
          class="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 sm:gap-2 px-3.5 sm:px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#0b409c] to-[#1d63d8] hover:opacity-95 text-white text-xs font-bold shadow-sm transition-all"
        >
          <ShoppingCart class="w-3.5 h-3.5 sm:w-4 sm:h-4" />
          <span class="sm:hidden">Kasir POS</span>
          <span class="hidden sm:inline">Buka Kasir POS</span>
        </a>
        <a
          href="/store"
          class="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 sm:gap-2 px-3.5 sm:px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold transition-colors"
        >
          <LayoutDashboard class="w-3.5 h-3.5 sm:w-4 sm:h-4" />
          <span class="sm:hidden">Dashboard</span>
          <span class="hidden sm:inline">Ringkasan Dashboard</span>
        </a>
      </div>
    {:else if onRetry}
      <button
        type="button"
        onclick={onRetry}
        class="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer"
      >
        <RefreshCw class="w-3.5 h-3.5" />
        <span class="sm:hidden">Cek Koneksi</span>
        <span class="hidden sm:inline">Periksa Koneksi</span>
      </button>
    {/if}
  </div>
</div>
