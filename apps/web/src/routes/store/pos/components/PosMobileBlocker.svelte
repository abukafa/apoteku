<script lang="ts">
  import { Monitor, ArrowLeft, ScanBarcode } from "lucide-svelte";

  let {
    onBack
  }: {
    onBack: () => void;
  } = $props();
</script>

<!-- BLOKIR RESOLUSI LAYAR KECIL (< LG / < 1024px) -->
<div class="pos-screen-blocker print:!hidden fixed inset-0 z-[9999] bg-slate-900 flex flex-col items-center justify-center p-6 text-center lg:hidden overflow-y-auto">
  <div class="max-w-md w-full bg-white rounded-3xl p-6 sm:p-8 border border-slate-200 shadow-2xl space-y-4">
    <div class="w-16 h-16 rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-center mx-auto text-amber-600">
      <Monitor class="w-8 h-8" />
    </div>
    <h2 class="text-base font-black text-slate-900 leading-snug">
      Terminal Kasir POS Memerlukan Layar PC / Tablet Landscape (&ge; 1024px)
    </h2>
    <p class="text-xs text-slate-600 leading-relaxed">
      Sistem antarmuka kasir farmasi didesain dengan format tabel multi-kolom berkecepatan tinggi sesuai standar operasional apotek.
    </p>
    <div class="pt-2 flex items-center justify-center gap-2.5 flex-wrap">
      <button
        type="button"
        onclick={onBack}
        class="inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-xl bg-slate-700 text-white text-xs font-bold shadow-md transition-all cursor-pointer"
      >
        <ArrowLeft class="w-4 h-4" />
        <span>Penjualan</span>
      </button>
      <a
        href="/store/stok/opname"
        class="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-teal-50 hover:bg-teal-100 border border-teal-200 text-teal-700 text-xs font-bold shadow-md transition-all cursor-pointer"
      >
        <ScanBarcode class="w-4 h-4 text-teal-600" />
        <span>Stok Opname</span>
      </a>
    </div>
  </div>
</div>
