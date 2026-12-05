<script lang="ts">
  import { Keyboard, X, Stethoscope } from "lucide-svelte";
  import { portal } from "$lib/actions/portal";

  let {
    open = $bindable(false),
    onClose
  }: {
    open?: boolean;
    onClose: () => void;
  } = $props();

  let closeBtnEl: HTMLButtonElement | null = $state(null);

  function handleModalKeydown(e: KeyboardEvent) {
    if (e.key === "Escape" || e.key === "Enter") {
      e.preventDefault();
      e.stopPropagation();
      onClose();
    }
  }

  $effect(() => {
    if (open) {
      setTimeout(() => closeBtnEl?.focus(), 50);
    }
  });
</script>

{#if open}
  <div
    use:portal
    data-modal-overlay
    class="modal-overlay print:!hidden fixed inset-0 bg-[#0a192f]/50 backdrop-blur-md z-[100] flex items-center justify-center p-4 overflow-y-auto"
    tabindex="-1"
    onkeydown={handleModalKeydown}
    role="presentation"
  >
    <div class="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 space-y-4 my-auto">
      <div class="flex items-center justify-between pb-3 border-b border-slate-100">
        <h3 class="text-sm font-bold text-slate-900 flex items-center gap-2">
          <Keyboard class="w-4 h-4 text-blue-600" />
          <span>Panduan Pintasan Keyboard Kasir (Shortcut)</span>
        </h3>
        <button onclick={onClose} class="text-slate-400 hover:text-slate-600 p-1 cursor-pointer">
          <X class="w-4 h-4" />
        </button>
      </div>

      <div class="space-y-3 text-xs">
        <!-- Shortcut Mode Transaksi -->
        <div>
          <div class="text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">Pintasan Mode Transaksi</div>
          <div class="grid grid-cols-2 gap-1.5">
            <div class="p-2 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between">
              <span class="font-bold text-slate-900 pl-2">Buka Panel Transaksi</span>
              <kbd class="px-1.5 py-0.5 rounded bg-white font-mono font-bold text-slate-800 border">Alt</kbd>
            </div>
            <div class="p-2 rounded-lg bg-emerald-50 border border-emerald-200 flex items-center justify-between">
              <span class="font-bold text-emerald-900">🟢 1. Penjualan Umum</span>
              <kbd class="px-1.5 py-0.5 rounded bg-white font-mono font-bold text-emerald-800 border">Alt+1</kbd>
            </div>
            <div class="p-2 rounded-lg bg-blue-50 border border-blue-200 flex items-center justify-between">
              <span class="font-bold text-blue-900">🔵 2. Resep Dokter</span>
              <kbd class="px-1.5 py-0.5 rounded bg-white font-mono font-bold text-blue-800 border">Alt+2</kbd>
            </div>
            <div class="p-2 rounded-lg bg-amber-50 border border-amber-200 flex items-center justify-between">
              <span class="font-bold text-amber-900">🟡 3. Pelanggan Member</span>
              <kbd class="px-1.5 py-0.5 rounded bg-white font-mono font-bold text-amber-800 border">Alt+3</kbd>
            </div>
            <div class="p-2 rounded-lg bg-purple-50 border border-purple-200 flex items-center justify-between">
              <span class="font-bold text-purple-900">🟣 4. Grosir / Faskes</span>
              <kbd class="px-1.5 py-0.5 rounded bg-white font-mono font-bold text-purple-800 border">Alt+4</kbd>
            </div>
            <div class="p-2 rounded-lg bg-orange-50 border border-orange-200 flex items-center justify-between">
              <span class="font-bold text-orange-900">🟠 5. Pesanan Antar / DO</span>
              <kbd class="px-1.5 py-0.5 rounded bg-white font-mono font-bold text-orange-800 border">Alt+5</kbd>
            </div>
          </div>
        </div>

        <!-- Shortcut Function Keys -->
        <div class="pt-2 border-t border-slate-100">
          <div class="text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">Pintasan Operasional</div>
          <div class="grid grid-cols-2 gap-2 text-xs">
            <div class="p-2 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between">
              <span>Bantuan Panduan</span>
              <kbd class="px-2 py-0.5 rounded bg-white font-mono font-bold text-slate-800 border">F1</kbd>
            </div>
            <div class="p-2 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-between text-emerald-900 font-bold">
              <span>Simpan & Bayar</span>
              <kbd class="px-2 py-0.5 rounded bg-emerald-600 text-white font-mono font-bold">F2</kbd>
            </div>
            <div class="p-2 rounded-xl bg-blue-50 border border-blue-200 flex items-center justify-between text-blue-900 font-bold">
              <span>Cek Harga & Katalog Stok</span>
              <kbd class="px-2 py-0.5 rounded bg-blue-600 text-white font-mono font-bold">F3</kbd>
            </div>
            <div class="p-2 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between">
              <span class="flex items-center gap-1.5">
                <Stethoscope class="w-3.5 h-3.5 text-emerald-600" />
                <span>Input Jasa & Tindakan Medis</span>
              </span>
              <kbd class="px-2 py-0.5 rounded bg-emerald-100 font-mono font-bold text-emerald-900 border border-emerald-300">F4</kbd>
            </div>
            <div class="p-2 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between">
              <span>Kas Keluar / Kas Kecil</span>
              <kbd class="px-2 py-0.5 rounded bg-white font-mono font-bold text-slate-800 border">F5</kbd>
            </div>
            <div class="p-2 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between">
              <span>Draft Baru (Buka Transaksi Baru)</span>
              <kbd class="px-2 py-0.5 rounded bg-white font-mono font-bold text-slate-800 border">F6</kbd>
            </div>
            <div class="p-2 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between">
              <span>Daftar Draft Transaksi</span>
              <kbd class="px-2 py-0.5 rounded bg-white font-mono font-bold text-slate-800 border">F7</kbd>
            </div>
            <div class="p-2 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between">
              <span>Pilih Pasien / Pelanggan</span>
              <kbd class="px-2 py-0.5 rounded bg-white font-mono font-bold text-slate-800 border">F8</kbd>
            </div>
            <div class="p-2 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between">
              <span>Retur Penjualan</span>
              <kbd class="px-2 py-0.5 rounded bg-white font-mono font-bold text-slate-800 border">F9</kbd>
            </div>
            <div class="p-2 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between">
              <span>Shift Kasir & Rekap</span>
              <kbd class="px-2 py-0.5 rounded bg-white font-mono font-bold text-slate-800 border">F10</kbd>
            </div>
            <div class="p-2 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between">
              <span>Layar Penuh (Fullscreen)</span>
              <kbd class="px-2 py-0.5 rounded bg-white font-mono font-bold text-slate-800 border">F11</kbd>
            </div>
            <div class="p-2 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between">
              <span>Kunci Layar Kasir</span>
              <kbd class="px-2 py-0.5 rounded bg-white font-mono font-bold text-slate-800 border">F12</kbd>
            </div>
          </div>
        </div>
      </div>

      <div class="pt-2 border-t border-slate-100 flex justify-end">
        <button
          bind:this={closeBtnEl}
          type="button"
          onclick={onClose}
          class="px-4 py-2 rounded-xl bg-blue-600 text-white font-bold text-xs cursor-pointer ring-2 ring-offset-2 ring-blue-500 transition-all scale-[1.01]"
        >
          Mengerti (Esc)
        </button>
      </div>
    </div>
  </div>
{/if}
