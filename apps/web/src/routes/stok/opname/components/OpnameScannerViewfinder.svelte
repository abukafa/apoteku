<script lang="ts">
  import { Loader2, Zap, X } from "lucide-svelte";

  let {
    videoEl = $bindable(null),
    isCameraStarting = false,
    isTorchSupported = false,
    isTorchOn = false,
    onToggleTorch,
    onStopCamera
  }: {
    videoEl: HTMLVideoElement | null;
    isCameraStarting: boolean;
    isTorchSupported: boolean;
    isTorchOn: boolean;
    onToggleTorch: () => void;
    onStopCamera: () => void;
  } = $props();
</script>

<div class="relative rounded-2xl overflow-hidden bg-slate-950 border-2 border-emerald-500 shadow-2xl h-72 sm:h-80 flex items-center justify-center animate-in fade-in zoom-in-95 duration-200">
  <!-- VIDEO ELEMENT UNTUK STREAM KAMERA HP -->
  <video
    bind:this={videoEl}
    autoplay
    playsinline
    muted
    class="w-full h-full object-cover"
  ></video>

  {#if isCameraStarting}
    <!-- LOADING STATE SAAT KAMERA SEDANG DIAKTIFKAN -->
    <div class="absolute inset-0 bg-slate-900/90 flex flex-col items-center justify-center gap-3 text-slate-200 z-20">
      <Loader2 class="w-8 h-8 animate-spin text-emerald-400" />
      <p class="text-xs font-bold text-white tracking-wide">Menghubungkan Kamera HP...</p>
      <p class="text-[11px] text-slate-400 text-center px-6">
        Bila muncul permintaan izin kamera di browser, pilih <strong>"Allow"</strong> atau <strong>"Izinkan"</strong>.
      </p>
    </div>
  {:else}
    <!-- SCANNER OVERLAY: TARGET FRAME & LASER -->
    <div class="absolute inset-0 pointer-events-none flex flex-col items-center justify-center z-10">
      <!-- Target Viewfinder Area -->
      <div class="relative w-64 h-36 rounded-2xl border-2 border-emerald-400/90 shadow-[0_0_20px_rgba(16,185,129,0.35)] flex items-center justify-center overflow-hidden">
        <!-- 4 Corners Visual Brackets -->
        <div class="absolute top-0 left-0 w-5 h-5 border-t-4 border-l-4 border-emerald-300 rounded-tl-lg"></div>
        <div class="absolute top-0 right-0 w-5 h-5 border-t-4 border-r-4 border-emerald-300 rounded-tr-lg"></div>
        <div class="absolute bottom-0 left-0 w-5 h-5 border-b-4 border-l-4 border-emerald-300 rounded-bl-lg"></div>
        <div class="absolute bottom-0 right-0 w-5 h-5 border-b-4 border-r-4 border-emerald-300 rounded-br-lg"></div>

        <!-- Animated Laser Beam -->
        <div class="absolute inset-x-0 top-1/2 -translate-y-1/2 h-0.5 bg-gradient-to-r from-transparent via-emerald-400 to-transparent shadow-[0_0_12px_#34d399] animate-pulse"></div>

        <!-- Central Guideline Label -->
        <span class="text-[10px] text-emerald-200 font-bold bg-black/70 px-3 py-1 rounded-full tracking-wider uppercase backdrop-blur-sm shadow border border-emerald-500/40">
          Arahkan Barcode ke Sini
        </span>
      </div>

      <!-- Bottom Helper Note -->
      <p class="text-[10px] text-slate-300 font-medium bg-black/60 px-3 py-1 rounded-full mt-3 backdrop-blur-sm border border-slate-700">
        Mendukung Barcode EAN-13, Code-128 & QR Code
      </p>
    </div>

    <!-- FLOATING TOP CONTROLS: TORCH & CLOSE -->
    <div class="absolute top-3 inset-x-3 flex items-center justify-between z-20 pointer-events-auto">
      {#if isTorchSupported}
        <button
          type="button"
          onclick={onToggleTorch}
          class="px-3 py-1.5 rounded-full text-xs font-bold flex items-center gap-1.5 transition-all shadow-md {isTorchOn ? 'bg-amber-400 text-slate-950 font-black shadow-amber-400/50' : 'bg-black/60 text-white hover:bg-black/80 backdrop-blur-sm'}"
          title="Nyalakan Lampu Senter / Flash HP"
        >
          <Zap class="w-3.5 h-3.5 fill-current" />
          <span>{isTorchOn ? "Senter ON" : "Senter"}</span>
        </button>
      {:else}
        <div class="w-1"></div>
      {/if}

      <button
        type="button"
        onclick={onStopCamera}
        class="bg-black/70 hover:bg-red-600 text-white px-3 py-1.5 rounded-full text-xs font-bold flex items-center gap-1.5 backdrop-blur-sm transition-colors shadow-lg border border-white/10"
        title="Tutup Kamera"
      >
        <X class="w-4 h-4" />
        <span>Tutup</span>
      </button>
    </div>
  {/if}
</div>
