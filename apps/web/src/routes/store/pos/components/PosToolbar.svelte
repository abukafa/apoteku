<script lang="ts">
  import { Stethoscope, Lock } from "lucide-svelte";
  import { networkStore } from "$lib/stores/networkStore.svelte";
  import { alertStore } from "$lib/stores/alertStore.svelte";

  let {
    heldCartsCount = 0,
    liveClock = "",
    onF1,
    onF2,
    onF3,
    onF4,
    onF5,
    onF6,
    onF7,
    onF8,
    onF10,
    onF11,
    onF12
  }: {
    heldCartsCount?: number;
    liveClock?: string;
    onF1: () => void;
    onF2: () => void;
    onF3: () => void;
    onF4: () => void;
    onF5: () => void;
    onF6: () => void;
    onF7: () => void;
    onF8: () => void;
    onF10: () => void;
    onF11?: () => void;
    onF12: () => void;
  } = $props();
</script>

<!-- BOTTOM FUNCTION KEYS TOOLBAR (F1 - F12) -->
<div class="bg-white rounded-xl px-2 py-1.5 border border-slate-200/90 shadow-2xs flex-shrink-0 flex items-center justify-between gap-1 overflow-x-auto text-xs">
  <div class="flex items-center gap-1 flex-wrap">
    <button
      type="button"
      onclick={onF1}
      class="px-2 py-1 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-[11px] border border-slate-200 flex items-center gap-1 cursor-pointer"
    >
      <kbd class="font-mono text-[9px] bg-white px-1 py-0.2 rounded border">F1</kbd>
      <span>Bantuan</span>
    </button>

    <button
      type="button"
      onclick={onF2}
      class="px-2.5 py-1.5 rounded-md bg-[#10b981] hover:bg-emerald-700 text-white font-bold text-[11px] shadow-2xs flex items-center gap-1 cursor-pointer"
    >
      <kbd class="font-mono text-[9px] bg-emerald-800 text-emerald-100 px-1 py-0.2 rounded">F2</kbd>
      <span>Simpan</span>
    </button>

    <button
      type="button"
      onclick={onF3}
      class="px-2 py-1 rounded-md bg-blue-50 hover:bg-blue-100 text-blue-800 font-bold text-[11px] border border-blue-200 flex items-center gap-1 cursor-pointer"
    >
      <kbd class="font-mono text-[9px] bg-white px-1 py-0.2 rounded border border-blue-300">F3</kbd>
      <span>Cek Obat</span>
    </button>

    <button
      type="button"
      onclick={onF4}
      class="px-2 py-1 rounded-md bg-emerald-50 hover:bg-emerald-100 text-emerald-800 font-bold text-[11px] border border-emerald-300 flex items-center gap-1 cursor-pointer"
      title="Input Jasa & Tindakan Medis (F4)"
    >
      <kbd class="font-mono text-[9px] bg-white px-1 py-0.2 rounded border border-emerald-300">F4</kbd>
      <Stethoscope class="w-3 h-3 text-emerald-600 inline" />
      <span>Jasa</span>
    </button>

    <button
      type="button"
      onclick={() => {
        if (!networkStore.effectiveOnline) {
          alertStore.toast({
            title: "Butuh Koneksi Internet",
            message: "Input Kas Keluar (F5) dinonaktifkan sementara saat perangkat offline.",
            type: "warning",
            duration: 2800
          });
          return;
        }
        onF5();
      }}
      title={networkStore.effectiveOnline ? "Input Kas Keluar (F5)" : "Kas Keluar membutuhkan koneksi internet"}
      class="px-2 py-1 rounded-md border font-bold text-[11px] flex items-center gap-1 {networkStore.effectiveOnline
        ? 'bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-200 cursor-pointer'
        : 'bg-slate-100 text-slate-400 border-slate-200 opacity-55 cursor-not-allowed'}"
    >
      {#if !networkStore.effectiveOnline}
        <Lock class="w-3 h-3 text-amber-500" />
      {:else}
        <kbd class="font-mono text-[9px] bg-white px-1 py-0.2 rounded border">F5</kbd>
      {/if}
      <span>Kas Keluar</span>
    </button>

    <button
      type="button"
      onclick={onF6}
      class="px-2 py-1 rounded-md bg-slate-100 hover:bg-blue-50 text-slate-700 font-bold text-[11px] border border-slate-200 flex items-center gap-1 cursor-pointer"
      title="Simpan draft dan buka transaksi baru untuk pelanggan berikutnya (F6)"
    >
      <kbd class="font-mono text-[9px] bg-white px-1 py-0.2 rounded border">F6</kbd>
      <span>Draft Baru</span>
    </button>

    <button
      type="button"
      onclick={onF7}
      class="px-2 py-1 rounded-md bg-slate-100 hover:bg-blue-50 text-slate-700 font-bold text-[11px] border border-slate-200 flex items-center gap-1 cursor-pointer"
      title="Daftar Draft Transaksi Kasir (F7)"
    >
      <kbd class="font-mono text-[9px] bg-white px-1 py-0.2 rounded border">F7</kbd>
      <span>Draft ({heldCartsCount})</span>
    </button>

    <button
      type="button"
      onclick={onF8}
      class="px-2 py-1 rounded-md bg-slate-100 hover:bg-blue-50 text-slate-700 font-bold text-[11px] border border-slate-200 flex items-center gap-1 cursor-pointer"
    >
      <kbd class="font-mono text-[9px] bg-white px-1 py-0.2 rounded border">F8</kbd>
      <span>Pasien</span>
    </button>

    {#if networkStore.effectiveOnline}
      <a
        href="/store/retur"
        class="px-2 py-1 rounded-md bg-slate-100 hover:bg-blue-50 text-slate-700 font-bold text-[11px] border border-slate-200 flex items-center gap-1 cursor-pointer"
        title="Buka Halaman Retur Penjualan (F9)"
      >
        <kbd class="font-mono text-[9px] bg-white px-1 py-0.2 rounded border">F9</kbd>
        <span>Retur</span>
      </a>
    {:else}
      <button
        type="button"
        onclick={() =>
          alertStore.toast({
            title: "Butuh Koneksi Internet",
            message: "Modul Retur Penjualan dinonaktifkan sementara saat offline.",
            type: "warning",
            duration: 2800
          })}
        title="Retur penjualan membutuhkan koneksi internet"
        class="px-2 py-1 rounded-md bg-slate-100 text-slate-400 font-bold text-[11px] border border-slate-200 flex items-center gap-1 opacity-60 cursor-not-allowed"
      >
        <Lock class="w-3 h-3 text-amber-500" />
        <span>Retur</span>
      </button>
    {/if}

    <button
      type="button"
      onclick={onF10}
      class="px-2 py-1 rounded-md bg-slate-100 hover:bg-blue-50 text-slate-700 font-bold text-[11px] border border-slate-200 flex items-center gap-1 cursor-pointer"
    >
      <kbd class="font-mono text-[9px] bg-white px-1 py-0.2 rounded border">F10</kbd>
      <span>Shift</span>
    </button>

    <button
      type="button"
      onclick={onF11}
      class="px-2 py-1 rounded-md bg-slate-100 hover:bg-blue-50 text-slate-700 font-bold text-[11px] border border-slate-200 flex items-center gap-1 cursor-pointer"
      title="Layar Penuh / Fullscreen Browser (F11)"
    >
      <kbd class="font-mono text-[9px] bg-white px-1 py-0.2 rounded border">F11</kbd>
      <span>Fullscreen</span>
    </button>

    <button
      type="button"
      onclick={onF12}
      class="px-2 py-1 rounded-md bg-slate-100 hover:bg-amber-50 text-slate-700 hover:text-amber-800 font-bold text-[11px] border border-slate-200 flex items-center gap-1 cursor-pointer"
    >
      <kbd class="font-mono text-[9px] bg-white px-1 py-0.2 rounded border">F12</kbd>
      <span>Kunci</span>
    </button>
  </div>

  <!-- Right Live Shift User -->
  <div class="text-xs text-slate-400 font-medium flex items-center gap-2 mr-3">
    <span class="font-mono">{liveClock}</span>
  </div>
</div>
